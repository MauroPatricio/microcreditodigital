/**
 * confidenceService.js
 * Motor de Scoring Automático para Microcrédito (Premium) - Escala 0 a 1000
 */
import { differenceInDays } from 'date-fns';

export const calculateConfidence = async (user, credits = [], installments = []) => {
    const now = new Date();
    const excludedStatuses = ['rejected', 'cancelled', 'draft'];

    let defaultRate = 0;
    let lateDaysAverage = 0;
    let totalPaidVolume = 0;
    let totalExpectedVolume = 0;

    let totalLateDays = 0;
    let lateInstallmentsCount = 0;
    let defaultedCreditsCount = 0;
    let overdueCreditsCount = 0;
    let paidCreditsCount = 0;
    let onTimeActiveCount = 0;

    const effectiveCredits = credits.filter(credit => !excludedStatuses.includes(credit.status));
    const loanFrequency = effectiveCredits.length;

    // Processar Histórico de Crédito
    effectiveCredits.forEach(credit => {
        const expectedAmount = credit.totalPayable || credit.approvedAmount || credit.amount || 0;
        totalPaidVolume += (credit.totalPaid || 0);
        totalExpectedVolume += expectedAmount;

        if (credit.status === 'defaulted' || credit.status === 'uncollectible') {
            defaultedCreditsCount++;
        } else if (credit.status === 'overdue') {
            overdueCreditsCount++;
        } else if (credit.status === 'paid') {
            paidCreditsCount++;
        } else if (['active', 'disbursed', 'approved'].includes(credit.status) && !(credit.overdueDays > 0)) {
            onTimeActiveCount++;
        }

        // Fallback quando parcelas não são passadas diretamente
        if (installments.length === 0) {
            const derivedLateDays = credit.overdueDays || ((credit.delayPenalties || 0) / 100);
            if (derivedLateDays > 0) {
                totalLateDays += derivedLateDays;
                lateInstallmentsCount += Math.max(1, credit.timesLate || 1);
            } else if (credit.timesLate > 0) {
                lateInstallmentsCount += credit.timesLate;
            }
        }
    });

    // Avaliar parcelas reais (pagamentos no prazo vs atrasos)
    let paidOnTime = 0;
    let paidLate = 0;
    let currentlyOverdue = 0;

    if (installments.length > 0) {
        installments.forEach(inst => {
            const dueDate = inst.dueDate ? new Date(inst.dueDate) : null;
            const paidAt = inst.paidAt ? new Date(inst.paidAt) : null;

            if (inst.status === 'paid' || paidAt) {
                if (!paidAt || !dueDate || paidAt <= dueDate) {
                    paidOnTime++;
                } else {
                    const daysLate = Math.max(1, differenceInDays(paidAt, dueDate));
                    paidLate++;
                    totalLateDays += daysLate;
                    lateInstallmentsCount++;
                }
            } else if (inst.status === 'overdue' || (dueDate && dueDate < now)) {
                const daysLate = dueDate ? Math.max(1, differenceInDays(now, dueDate)) : 1;
                currentlyOverdue++;
                totalLateDays += daysLate;
                lateInstallmentsCount++;
            }
        });
    }

    const evaluatedInstallments = paidOnTime + paidLate + currentlyOverdue;
    const onTimePaymentRate = evaluatedInstallments > 0
        ? Math.round((paidOnTime / evaluatedInstallments) * 1000) / 10
        : null;

    if (loanFrequency > 0) {
        defaultRate = ((defaultedCreditsCount + overdueCreditsCount) / loanFrequency) * 100;
    }

    if (lateInstallmentsCount > 0) {
        lateDaysAverage = totalLateDays / lateInstallmentsCount;
    }

    const paymentRatio = totalExpectedVolume > 0
        ? Math.min(1, totalPaidVolume / totalExpectedVolume)
        : 0;

    // -- Algoritmo de Score (0 - 1000) --
    // Base inicial para perfis "crus" sem histórico = 500 (Nível 3 - Moderado)
    let score = 500;

    // Bónus Positivos (créditos pagos, pagamentos em dia e volume recuperado)
    score += (paidCreditsCount * 60);
    score += (onTimeActiveCount * 20);
    score += Math.min(150, Math.floor(totalPaidVolume / 5000) * 10);
    if (onTimePaymentRate !== null) {
        score += Math.round((onTimePaymentRate - 70) * 2);
    }

    // Punições (atrasos, prestações vencidas e incumprimento)
    score -= (lateDaysAverage * 6);
    score -= (overdueCreditsCount * 120);
    score -= (defaultedCreditsCount * 250);
    score -= (defaultRate * 4);
    score -= (lateInstallmentsCount * 15);

    // Limites de Segurança
    if (score > 1000) score = 1000;
    if (score < 0) score = 0;
    score = Math.round(score);

    // Determinar Nível de Confiança e Label
    let confidenceLevel = 1;
    let label = 'Muito Arriscado';

    if (score >= 800) {
        confidenceLevel = 5;
        label = 'Muito Confiável';
    } else if (score >= 600) {
        confidenceLevel = 4;
        label = 'Confiável';
    } else if (score >= 400) {
        confidenceLevel = 3;
        label = 'Moderado';
    } else if (score >= 200) {
        confidenceLevel = 2;
        label = 'Arriscado';
    }

    return {
        score,
        confidenceLevel,
        label,
        metrics: {
            defaultRate: Math.round(defaultRate * 100) / 100,
            lateDaysAverage: Math.round(lateDaysAverage * 100) / 100,
            totalPaidVolume: Math.round(totalPaidVolume * 100) / 100,
            loanFrequency,
            paidCreditsCount,
            onTimePaymentRate,
            paymentRatio: Math.round(paymentRatio * 100)
        },
        lastCalculated: new Date()
    };
};

export const getRiskRecommendation = (confidenceData) => {
    // confidenceData comes from user.riskProfile
    const level = confidenceData.confidenceLevel || 3;
    const score = confidenceData.score || 500;

    if (level === 5) {
        return {
            recommendation: 'APPROVE',
            message: `🌟 Excelente histórico (Score: ${score}). Baixo risco de inadimplência.`,
            maxAmountParams: 1.5,
            interestRateDiscount: 0.1
        };
    } else if (level === 4) {
        return {
            recommendation: 'APPROVE',
            message: `🔵 Cliente estável (Score: ${score}), bom histórico de pagamentos.`,
            maxAmountParams: 1.2,
            interestRateDiscount: 0.05
        };
    } else if (level === 3) {
        return {
            recommendation: 'REVIEW',
            message: `🟡 Risco médio (Score: ${score}). Pode ser aprovado com acompanhamento.`,
            maxAmountParams: 1.0,
            interestRateDiscount: 0
        };
    } else if (level === 2) {
        return {
            recommendation: 'WARN',
            message: `🟠 Cliente com histórico instável (Score: ${score}). Crédito apenas com garantia.`,
            maxAmountParams: 0.7,
            interestRateDiscount: 0
        };
    } else {
        return {
            recommendation: 'REJECT',
            message: `🔴 Alto risco de inadimplência (Score: ${score}). Recusa recomendada.`,
            maxAmountParams: 0,
            interestRateDiscount: 0
        };
    }
};
