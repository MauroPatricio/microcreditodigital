import { addDays, addWeeks, addMonths, startOfDay, isSunday, format } from 'date-fns';

import Simulation from '../models/Simulation.js';

const round2 = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

/**
 * Calcula a simulação de crédito com suporte a termos flexíveis e múltiplos modelos de amortização.
 * Garante conservação exacta de cêntimos: sum(schedule.principal) === principal e totalPayable === principal + totalInterest.
 *
 * @param {number} amount Valor principal
 * @param {number} term Número de períodos (ou dias para microcrédito bullet de curto prazo)
 * @param {number} interestRate Taxa de juros (%) por período selecionado (ou taxa global para bullet)
 * @param {string} periodicity 'daily', 'weekly', 'biweekly', 'monthly'
 * @param {Date} startDate Data de início
 * @param {string} amortizationType 'price', 'sac', 'declining_balance', 'flat', 'simples', 'composto', 'bullet'
 * @param {Object} options Opções adicionais (e.g. { bullet: boolean, skipSundays: boolean })
 */
export const calculateSimulation = (
    amount,
    term,
    interestRate,
    periodicity = 'monthly',
    startDate = new Date(),
    amortizationType = 'price',
    options = {}
) => {
    const principal = round2(parseFloat(amount));
    const rate = parseFloat(interestRate) || 0;
    const ratePerPeriod = rate / 100;
    const rawTerm = parseInt(term, 10);

    if (!principal || isNaN(principal) || principal <= 0) {
        throw new Error('O montante principal deve ser superior a zero.');
    }
    if (!rawTerm || isNaN(rawTerm) || rawTerm <= 0) {
        throw new Error('O prazo deve ser superior a zero.');
    }

    const normalizedType = (amortizationType || 'price').toLowerCase();
    // Modo bullet explícito ou microcrédito de curto prazo (15/21/30 dias com periodicidade diária)
    const isShortTermBullet =
        normalizedType === 'bullet' ||
        options.bullet === true ||
        (periodicity === 'daily' && [15, 21, 30].includes(rawTerm) && options.bullet !== false && options.installmentsCount === 1) ||
        (periodicity === 'daily' && [15, 21, 30].includes(rawTerm) && !options.multiInstallmentDaily);

    const effectiveInstallmentsCount = isShortTermBullet ? 1 : rawTerm;

    const currentDate = startOfDay(new Date(startDate));
    let lastDate = currentDate;
    let remainingBalance = principal;

    const installments = [];

    if (isShortTermBullet) {
        const dueDate = addDays(currentDate, rawTerm);
        const interestPart = round2(principal * ratePerPeriod);
        const paymentAmount = round2(principal + interestPart);

        installments.push({
            number: 1,
            dueDate,
            formattedDate: format(dueDate, 'dd/MM/yyyy'),
            amount: paymentAmount,
            principal: principal,
            interest: interestPart,
            balance: 0
        });
    } else {
        let fixedPaymentAmount = 0;
        let fixedPrincipalPart = 0;
        let fixedInterestPart = 0;

        if (ratePerPeriod > 0) {
            if (normalizedType === 'price') {
                // PMT Formula: P * (r * (1+r)^n) / ((1+r)^n - 1)
                fixedPaymentAmount =
                    principal *
                    (ratePerPeriod * Math.pow(1 + ratePerPeriod, effectiveInstallmentsCount)) /
                    (Math.pow(1 + ratePerPeriod, effectiveInstallmentsCount) - 1);
            } else if (normalizedType === 'sac' || normalizedType === 'declining_balance') {
                // SAC / Declining Balance: amortização constante + juros sobre saldo devedor
                fixedPrincipalPart = principal / effectiveInstallmentsCount;
            } else if (normalizedType === 'flat' || normalizedType === 'simples') {
                // Juros Simples/Flat por período: J = P * i * n
                const totalJuros = principal * ratePerPeriod * effectiveInstallmentsCount;
                fixedInterestPart = totalJuros / effectiveInstallmentsCount;
                fixedPrincipalPart = principal / effectiveInstallmentsCount;
                fixedPaymentAmount = fixedPrincipalPart + fixedInterestPart;
            } else if (normalizedType === 'composto') {
                // Juros Compostos: M = P * (1 + i)^n
                const montante = principal * Math.pow(1 + ratePerPeriod, effectiveInstallmentsCount);
                const totalJuros = montante - principal;
                fixedInterestPart = totalJuros / effectiveInstallmentsCount;
                fixedPrincipalPart = principal / effectiveInstallmentsCount;
                fixedPaymentAmount = fixedPrincipalPart + fixedInterestPart;
            } else {
                // Fallback seguro para Price
                fixedPaymentAmount =
                    principal *
                    (ratePerPeriod * Math.pow(1 + ratePerPeriod, effectiveInstallmentsCount)) /
                    (Math.pow(1 + ratePerPeriod, effectiveInstallmentsCount) - 1);
            }
        } else {
            fixedPrincipalPart = principal / effectiveInstallmentsCount;
            fixedInterestPart = 0;
            fixedPaymentAmount = fixedPrincipalPart;
        }

        for (let i = 1; i <= effectiveInstallmentsCount; i++) {
            let dueDate;

            if (periodicity === 'monthly') {
                dueDate = addMonths(currentDate, i);
            } else if (periodicity === 'biweekly') {
                dueDate = addDays(currentDate, i * 14);
            } else if (periodicity === 'weekly') {
                dueDate = addWeeks(currentDate, i);
            } else if (periodicity === 'daily') {
                let nextDay = addDays(lastDate, 1);
                while (isSunday(nextDay)) {
                    nextDay = addDays(nextDay, 1);
                }
                dueDate = nextDay;
                lastDate = nextDay;
            } else {
                dueDate = addMonths(currentDate, i);
            }

            let rawInterest = 0;
            let rawPrincipal = 0;

            if (ratePerPeriod > 0) {
                if (normalizedType === 'price' || !['sac', 'declining_balance', 'flat', 'simples', 'composto'].includes(normalizedType)) {
                    rawInterest = remainingBalance * ratePerPeriod;
                    rawPrincipal = fixedPaymentAmount - rawInterest;
                } else if (normalizedType === 'sac' || normalizedType === 'declining_balance') {
                    rawPrincipal = fixedPrincipalPart;
                    rawInterest = remainingBalance * ratePerPeriod;
                } else {
                    rawPrincipal = fixedPrincipalPart;
                    rawInterest = fixedInterestPart;
                }
            } else {
                rawPrincipal = fixedPrincipalPart;
                rawInterest = 0;
            }

            const interestPart = round2(Math.max(0, rawInterest));
            let principalPart = round2(Math.max(0, rawPrincipal));

            // Última parcela absorve qualquer diferença de arredondamento de cêntimos
            if (i === effectiveInstallmentsCount || principalPart > remainingBalance) {
                principalPart = round2(remainingBalance);
            }
            if (i === effectiveInstallmentsCount) {
                principalPart = round2(remainingBalance);
            }

            const paymentAmount = round2(principalPart + interestPart);
            remainingBalance = round2(Math.max(0, remainingBalance - principalPart));

            installments.push({
                number: i,
                dueDate,
                formattedDate: format(dueDate, 'dd/MM/yyyy'),
                amount: paymentAmount,
                principal: principalPart,
                interest: interestPart,
                balance: remainingBalance
            });
        }
    }

    const totalInterest = round2(installments.reduce((acc, curr) => acc + curr.interest, 0));
    const totalPayable = round2(installments.reduce((acc, curr) => acc + curr.amount, 0));
    const endDate = installments.length > 0 ? installments[installments.length - 1].dueDate : null;

    const periodLabel = periodicity === 'daily' ? 'dia' : periodicity === 'weekly' ? 'semana' : periodicity === 'biweekly' ? 'quinzena' : 'mês';
    const typeLabel = normalizedType.toUpperCase();
    const explanation = `Simulação de ${principal.toLocaleString()} MT com taxa de ${rate}% ao ${periodLabel} (${typeLabel}), paga em ${effectiveInstallmentsCount} parcela(s).`;

    const firstPaymentAmount = installments.length > 0 ? installments[0].amount : 0;

    return {
        summary: {
            amount: principal,
            totalPayable,
            totalInterest,
            term: rawTerm,
            installmentsCount: effectiveInstallmentsCount,
            periodicity,
            paymentAmount: round2(firstPaymentAmount),
            interestRate: rate,
            amortizationType: normalizedType,
            explanation,
            endDate,
            formattedEndDate: endDate ? format(endDate, 'dd/MM/yyyy') : null
        },
        schedule: installments
    };
};

/**
 * Salva uma simulação no banco de dados
 */
export const saveSimulation = async (data, user) => {
    const instId = user.institution?._id || user.institution;
    const simulation = new Simulation({
        ...data,
        institution: instId,
        agent: user._id
    });
    return await simulation.save();
};

/**
 * Busca uma simulação pelo ID com populado
 */
export const getSimulationById = async (id) => {
    return await Simulation.findById(id).populate('institution').populate('agent').populate('client');
};

export default { calculateSimulation, saveSimulation, getSimulationById };
