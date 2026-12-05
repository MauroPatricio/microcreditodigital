/**
 * confidenceService.js
 * Motor de Scoring Automático para Microcrédito (Premium) - Escala 0 a 1000
 */
import { differenceInDays } from 'date-fns';
import { analyzeStatementBuffer } from './statementAnalysisService.js';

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

export const simulateOnboardingRisk = async (profile = {}, uploadedFile = null) => {
    const prof = profile?.professionalInfo || {};
    const biz = profile?.businessInfo || {};
    const addr = profile?.address || {};
    const refs = Array.isArray(profile?.references) ? profile.references : [];

    const declaredMonthlyIncome = Math.max(0, Number(prof.monthlyIncome) || 0);
    const monthlyRevenue = Math.max(0, Number(biz.monthlyRevenue) || 0);
    const yearsInOperation = Math.max(0, Number(biz.yearsInOperation) || 0);
    const declaredEffectiveIncome = Math.round(declaredMonthlyIncome + (monthlyRevenue > 0 ? monthlyRevenue * 0.4 : 0));

    let score = 450;
    const factors = [];

    // 1. Situação profissional
    const empStatus = prof.employmentStatus || 'employed';
    const empWeights = {
        civil_servant: { delta: 120, label: 'Vínculo como Funcionário Público', detail: 'Estabilidade laboral elevada' },
        employed: { delta: 90, label: 'Empregado por Conta de Outrem', detail: 'Rendimento assalariado regular' },
        self_employed: { delta: 65, label: 'Conta Própria / Empreendedor', detail: 'Rendimento variável por atividade própria' },
        retired: { delta: 50, label: 'Reformado / Pensionista', detail: 'Pensão recorrente' },
        student: { delta: -30, label: 'Estudante', detail: 'Capacidade de rendimento limitada' },
        unemployed: { delta: -140, label: 'Sem Vínculo Laboral', detail: 'Sem fonte salarial declarada' },
    };
    const empInfo = empWeights[empStatus] || { delta: 40, label: 'Perfil Profissional', detail: empStatus };
    score += empInfo.delta;
    factors.push({
        key: 'employment',
        label: empInfo.label,
        detail: empInfo.detail,
        impact: empInfo.delta,
        type: empInfo.delta >= 0 ? 'positive' : 'negative',
    });

    // 2. Análise do Extrato e Movimentos (Fórmula Existente: Regra Prudencial dos 30%)
    let statementAnalysis = null;
    if (uploadedFile && uploadedFile.buffer) {
        const referenceLoanAmount = Math.max(5000, declaredEffectiveIncome || 15000);
        statementAnalysis = await analyzeStatementBuffer(
            uploadedFile.buffer,
            uploadedFile.originalname || 'extrato.pdf',
            uploadedFile.mimetype || '',
            {
                declaredIncome: declaredEffectiveIncome,
                requestedAmount: referenceLoanAmount,
                requestedTerm: 3,
                clientName: profile?.name || 'Cliente'
            }
        );
    }

    const effectiveIncome = (statementAnalysis?.analyzed && statementAnalysis.averageMonthlyIncome > 0)
        ? statementAnalysis.averageMonthlyIncome
        : declaredEffectiveIncome;

    // 3. Capacidade financeira
    let incomeDelta = 0;
    let incomeDetail = `Renda efetiva avaliada: ${effectiveIncome.toLocaleString('pt-MZ')} MT/mês`;
    if (effectiveIncome >= 50000) incomeDelta = 140;
    else if (effectiveIncome >= 25000) incomeDelta = 110;
    else if (effectiveIncome >= 12000) incomeDelta = 80;
    else if (effectiveIncome >= 5000) incomeDelta = 45;
    else if (effectiveIncome > 0) incomeDelta = 15;
    else {
        incomeDelta = -80;
        incomeDetail = 'Nenhuma renda mensal comprovada até ao momento';
    }
    score += incomeDelta;
    factors.push({
        key: 'income',
        label: statementAnalysis?.analyzed ? 'Renda Média Apurada no Extrato' : 'Capacidade Financeira Declarada',
        detail: incomeDetail,
        impact: incomeDelta,
        type: incomeDelta > 20 ? 'positive' : (incomeDelta < 0 ? 'negative' : 'neutral'),
    });

    if (monthlyRevenue > 0 && yearsInOperation >= 1) {
        const bizDelta = yearsInOperation >= 3 ? 35 : 20;
        score += bizDelta;
        factors.push({
            key: 'business',
            label: 'Histórico de Negócio',
            detail: `${yearsInOperation} ano(s) de operação declarado(s)`,
            impact: bizDelta,
            type: 'positive',
        });
    }

    // 4. Ponderação dos movimentos extraídos e Regra dos 30%
    if (statementAnalysis) {
        if (statementAnalysis.analyzed && statementAnalysis.transactionCount > 0) {
            let cashflowDelta = 0;
            if (statementAnalysis.riskLevel === 'LOW' && statementAnalysis.isEligible) {
                cashflowDelta = 135;
            } else if (statementAnalysis.riskLevel === 'MEDIUM' && statementAnalysis.isEligible) {
                cashflowDelta = 65;
            } else {
                cashflowDelta = -110;
            }

            // Penalização se as saídas excederem muito as entradas ou rendimento nulo
            if (statementAnalysis.netCashFlow < 0) {
                cashflowDelta -= 55;
            }

            // Bónus por consistência de movimentos e comparação com renda declarada
            if (declaredEffectiveIncome > 0 && statementAnalysis.averageMonthlyIncome < declaredEffectiveIncome * 0.45) {
                cashflowDelta -= 45;
            } else if (statementAnalysis.transactionCount >= 6 && statementAnalysis.netCashFlow >= 0) {
                cashflowDelta += 25;
            }

            score += cashflowDelta;
            factors.push({
                key: 'statement_movements',
                label: `Análise de ${statementAnalysis.transactionCount} Movimentos (${statementAnalysis.monthsAnalyzed} mês(es))`,
                detail: `Entradas: ${statementAnalysis.totalInflows.toLocaleString('pt-MZ')} MT | Saídas: ${statementAnalysis.totalOutflows.toLocaleString('pt-MZ')} MT | Esforço: ${statementAnalysis.debtToIncomeRatio}% (Máx. 30%)`,
                impact: cashflowDelta,
                type: cashflowDelta >= 30 ? 'positive' : (cashflowDelta < 0 ? 'negative' : 'neutral'),
            });
        } else {
            // Ficheiro anexado mas sem camada textual estruturada (PDF escaneado/imagem)
            score += 10;
            factors.push({
                key: 'statement_movements',
                label: 'Extrato Anexado (Verificação Manual)',
                detail: statementAnalysis.recommendationMessage,
                impact: 10,
                type: 'neutral',
            });
        }
    } else {
        score -= 40;
        factors.push({
            key: 'statement_movements',
            label: 'Extrato / Mapa de Movimentos Ausente',
            detail: 'Sem extrato bancário para confirmar entradas e fluxo líquido mensal',
            impact: -40,
            type: 'negative',
        });
    }

    // 5. Referências pessoais
    const validRefs = refs.filter((r) => r?.name?.trim() && r?.phone?.trim()).length;
    let refDelta = -40;
    if (validRefs >= 2) refDelta = 45;
    else if (validRefs === 1) refDelta = 20;
    score += refDelta;
    factors.push({
        key: 'references',
        label: 'Rede de Referências Pessoais',
        detail: validRefs > 0 ? `${validRefs} referência(s) válida(s) indicada(s)` : 'Sem referências pessoais validadas',
        impact: refDelta,
        type: refDelta > 0 ? 'positive' : 'negative',
    });

    // 6. Consistência cadastral e morada
    let completenessDelta = 0;
    if (profile?.identityDocument?.trim()) completenessDelta += 15;
    if (profile?.nuit?.trim()) completenessDelta += 15;
    if (addr?.city?.trim() && addr?.street?.trim()) completenessDelta += 15;
    if (prof?.employerName?.trim() || biz?.name?.trim()) completenessDelta += 15;
    if (completenessDelta > 0) {
        score += completenessDelta;
        factors.push({
            key: 'completeness',
            label: 'Consistência de Identificação e Morada',
            detail: 'BI/NUIT, morada e entidade pagadora preenchidos',
            impact: completenessDelta,
            type: 'positive',
        });
    }

    score = Math.max(0, Math.min(1000, Math.round(score)));
    const percentage = Math.round(score / 10);

    let confidenceLevel = 1;
    let label = 'Muito Arriscado';
    let riskTier = 'Risco Elevado';

    if (score >= 800) {
        confidenceLevel = 5;
        label = 'Muito Confiável';
        riskTier = 'Baixo Risco';
    } else if (score >= 600) {
        confidenceLevel = 4;
        label = 'Confiável';
        riskTier = 'Baixo Risco';
    } else if (score >= 400) {
        confidenceLevel = 3;
        label = 'Moderado';
        riskTier = 'Risco Moderado';
    } else if (score >= 200) {
        confidenceLevel = 2;
        label = 'Arriscado';
        riskTier = 'Risco Elevado';
    }

    const isReliable = confidenceLevel >= 4;
    const verdict = confidenceLevel >= 4 ? 'RELIABLE' : (confidenceLevel === 3 ? 'REVIEW' : 'UNRELIABLE');
    const verdictLabel = confidenceLevel >= 4
        ? 'Cliente Confiável'
        : (confidenceLevel === 3 ? 'Confiabilidade Moderada — Requer Análise' : 'Cliente Não Confiável — Alto Risco');

    const recommendation = getRiskRecommendation({ confidenceLevel, score });
    const limitMultipliers = { 5: 3.0, 4: 2.2, 3: 1.5, 2: 0.8, 1: 0 };
    const maxMonthlyInstallment = statementAnalysis?.analyzed
        ? statementAnalysis.maxRecommendedInstallment
        : Math.round(effectiveIncome * 0.30);
    const estimatedCreditLimit = statementAnalysis?.analyzed
        ? statementAnalysis.maxRecommendedLoanAmount
        : Math.round(effectiveIncome * (limitMultipliers[confidenceLevel] ?? 1.0));

    return {
        score,
        percentage,
        confidenceLevel,
        label,
        riskTier,
        isReliable,
        verdict,
        verdictLabel,
        effectiveIncome,
        maxMonthlyInstallment,
        estimatedCreditLimit,
        factors,
        recommendation,
        statementAnalysis,
    };
};
