import User from '../models/User.js';
import Credit from '../models/Credit.js';
import Institution from '../models/Institution.js';
import AuditLog from '../models/AuditLog.js';
import { differenceInDays } from 'date-fns';

/**
 * Retorna o limite de crédito efetivo autorizado para o cliente
 */
export const getClientEffectiveLimit = async (client, institution) => {
    if (!client) return 0;

    const instConfig = institution?.settings?.creditSimulator || {
        newClientLimit: 2000,
        initialAmount: 2000,
        maxAmount: 50000,
        recurringClientMaxLimit: 20000
    };

    // Se o cliente tem um limite explicitamente definido e maior que zero
    if (client.creditLimit?.current && client.creditLimit.current > 0) {
        return Math.min(client.creditLimit.current, instConfig.maxAmount || 50000);
    }

    // Caso contrário, limite inicial de novo cliente da instituição
    return instConfig.newClientLimit || instConfig.initialAmount || 2000;
};

/**
 * Avalia o histórico do cliente e calcula elegibilidade para aumento progressivo de limite
 */
export const evaluateClientLimit = async (clientId, institutionId, options = {}) => {
    const client = await User.findById(clientId);
    if (!client) throw new Error('Cliente não encontrado');

    const instId = institutionId || client.institution || client.activeInstitution;
    const institution = await Institution.findById(instId);
    if (!institution) throw new Error('Instituição não encontrada');

    const config = institution.settings?.creditSimulator || {};
    const progConfig = config.progressiveLimit || {
        minPaidCreditsForLevel2: 3,
        minDaysObservationLevel2: 60,
        level2IncreasePercentage: 15,
        minPaidCreditsForLevel3: 6,
        level3IncreasePercentage: 25,
        maxDebtToIncomeRatio: 40,
        autoApproveIncrease: false
    };

    const newClientLimit = config.newClientLimit || config.initialAmount || 2000;
    const recurringMax = config.recurringClientMaxLimit || config.maxAmount || 20000;
    const step = config.stepAmount || 100;

    // Buscar todos os créditos do cliente nesta instituição
    const credits = await Credit.find({
        client: clientId,
        institution: instId
    }).sort({ createdAt: 1 });

    const paidCredits = credits.filter(c => c.status === 'paid');
    const activeCredits = credits.filter(c => ['active', 'defaulted'].includes(c.status));
    const activeOverdue = activeCredits.filter(c => (c.overdueDays || 0) > 0 || c.status === 'defaulted');
    const creditsWithDelays = credits.filter(c => (c.overdueDays || 0) > 0 || c.lateFee > 0 || c.status === 'defaulted');

    const totalCreditsCount = credits.length;
    const totalPaidCount = paidCredits.length;
    const delinquencyHistoryCount = creditsWithDelays.length;

    // Taxa de pontualidade (%)
    const onTimeRate = totalCreditsCount > 0 
        ? Math.max(0, Math.min(100, Math.round(((totalCreditsCount - delinquencyHistoryCount) / totalCreditsCount) * 100)))
        : 100;

    // Tempo de relacionamento em dias (data de cadastro ou primeiro crédito, o que for mais antigo)
    const clientCreated = client.createdAt ? new Date(client.createdAt) : null;
    const firstCreditCreated = credits[0]?.createdAt ? new Date(credits[0].createdAt) : null;
    let firstDate = new Date();
    if (clientCreated && firstCreditCreated) {
        firstDate = clientCreated < firstCreditCreated ? clientCreated : firstCreditCreated;
    } else {
        firstDate = clientCreated || firstCreditCreated || new Date();
    }
    const relationshipDays = Math.max(0, differenceInDays(new Date(), firstDate));

    // Limite atual
    let currentLimit = client.creditLimit?.current && client.creditLimit.current > 0 
        ? client.creditLimit.current 
        : newClientLimit;

    // Determinar Nível (Tier)
    let determinedTier = 'level_1';
    let tierLabel = 'Nível 1 — Novo Cliente';

    if (totalPaidCount >= (progConfig.minPaidCreditsForLevel3 || 6) && delinquencyHistoryCount === 0 && relationshipDays >= 120) {
        determinedTier = 'level_3';
        tierLabel = 'Nível 3 — Cliente Recorrente';
    } else if (totalPaidCount >= (progConfig.minPaidCreditsForLevel2 || 3) && relationshipDays >= (progConfig.minDaysObservationLevel2 || 60)) {
        determinedTier = 'level_2';
        tierLabel = 'Nível 2 — Cliente com Histórico Positivo';
    }

    // Regra de atraso: se tiver crédito ativo em atraso ou incumprimento ativo
    const hasActiveOverdue = activeOverdue.length > 0;
    let increaseSuspended = false;
    let suspensionReason = null;

    if (hasActiveOverdue) {
        increaseSuspended = true;
        suspensionReason = `Possui ${activeOverdue.length} crédito(s) com dias de atraso ou em incumprimento ativo.`;
    } else if (delinquencyHistoryCount > 0 && totalPaidCount < (progConfig.minPaidCreditsForLevel2 || 3) + 2) {
        // Regularizou recentemente dívida antiga mas ainda requer período adicional de reabilitação
        increaseSuspended = true;
        suspensionReason = 'Histórico recente de atrasos regularizados. Necessita de novo ciclo de pontualidade.';
    }

    // Cálculo da Proposta de Limite
    let proposedLimit = null;
    let proposalRationale = null;
    let proposalStatus = client.creditLimit?.proposalStatus || 'none';

    if (!increaseSuspended && currentLimit < recurringMax) {
        let increasePercent = 0;
        if (determinedTier === 'level_2' && currentLimit <= newClientLimit) {
            increasePercent = progConfig.level2IncreasePercentage || 15;
            proposalRationale = `Cliente atingiu Nível 2 com ${totalPaidCount} créditos liquidados e ${relationshipDays} dias de histórico pontual. Aumento sugerido de ${increasePercent}%.`;
        } else if (determinedTier === 'level_3' && currentLimit < recurringMax) {
            increasePercent = progConfig.level3IncreasePercentage || 20;
            proposalRationale = `Cliente atingiu Nível 3 com relacionamento consolidado (${totalPaidCount} créditos liquidados, 100% pontualidade). Aumento sugerido de ${increasePercent}%.`;
        }

        if (increasePercent > 0) {
            let candidateLimit = currentLimit * (1 + increasePercent / 100);
            // Arredondar ao passo
            candidateLimit = Math.round(candidateLimit / step) * step;
            candidateLimit = Math.min(candidateLimit, recurringMax);

            // Validação de capacidade de pagamento se rendimento declarado
            const monthlyIncome = client.professionalInfo?.monthlyIncome || 0;
            const maxAllowedByRatio = monthlyIncome > 0 
                ? monthlyIncome * ((progConfig.maxDebtToIncomeRatio || 40) / 100) 
                : candidateLimit;

            if (monthlyIncome > 0 && candidateLimit > maxAllowedByRatio) {
                candidateLimit = Math.round(maxAllowedByRatio / step) * step;
                proposalRationale += ` (Ajustado pela taxa de esforço máxima de ${progConfig.maxDebtToIncomeRatio}% sobre renda declarada).`;
            }

            if (candidateLimit > currentLimit) {
                proposedLimit = candidateLimit;
                proposalStatus = 'proposed';
            }
        }
    }

    // Próxima data de elegibilidade (daqui a 30 dias se suspenso ou avaliado)
    const nextEligibilityDate = new Date();
    nextEligibilityDate.setDate(nextEligibilityDate.getDate() + 30);

    // Se a instituição configurou autoApproveIncrease = true e existe proposta válida
    let actionTaken = 're_evaluated';
    if (proposedLimit && progConfig.autoApproveIncrease && !increaseSuspended) {
        const previousLimit = currentLimit;
        currentLimit = proposedLimit;
        proposalStatus = 'approved';
        actionTaken = 'auto_increase';

        if (!client.creditLimit.history) client.creditLimit.history = [];
        client.creditLimit.history.push({
            previousLimit,
            newLimit: currentLimit,
            tier: determinedTier,
            action: 'auto_increase',
            changedByName: 'Sistema (Motor Automático)',
            rationale: proposalRationale,
            date: new Date()
        });
    }

    // Atualizar no modelo do User
    client.creditLimit = {
        current: currentLimit,
        tier: determinedTier,
        tierLabel,
        lastEvaluatedAt: new Date(),
        nextEligibilityDate,
        proposedLimit: proposalStatus === 'approved' ? null : proposedLimit,
        proposalStatus,
        proposalRationale,
        increaseSuspended,
        suspensionReason,
        totalPaidCreditsCount: totalPaidCount,
        onTimePaymentRate: onTimeRate,
        delinquencyHistoryCount,
        history: client.creditLimit?.history || []
    };

    await client.save();

    return {
        client: {
            _id: client._id,
            name: client.name,
            phone: client.phone,
            email: client.email
        },
        creditLimit: client.creditLimit,
        metrics: {
            totalCreditsCount,
            totalPaidCount,
            delinquencyHistoryCount,
            onTimeRate,
            relationshipDays
        }
    };
};

/**
 * Operador aprova, rejeita ou ajusta manualmente o limite de crédito com justificação obrigatória
 */
export const reviewCreditLimitProposal = async (clientId, { action, newLimit, rationale, reviewerUser }) => {
    if (!['approve', 'reject', 'adjust'].includes(action)) {
        throw new Error('Ação inválida. Utilize "approve", "reject" ou "adjust".');
    }

    if (!rationale || rationale.trim().length < 5) {
        throw new Error('A justificação é obrigatória (mínimo 5 caracteres).');
    }

    const client = await User.findById(clientId);
    if (!client) throw new Error('Cliente não encontrado');

    const previousLimit = client.creditLimit?.current || 2000;
    let finalLimit = previousLimit;
    let historyAction = 'manual_adjustment';

    if (action === 'approve') {
        if (!client.creditLimit?.proposedLimit) {
            throw new Error('Não existe proposta pendente para este cliente.');
        }
        finalLimit = client.creditLimit.proposedLimit;
        client.creditLimit.current = finalLimit;
        client.creditLimit.proposedLimit = null;
        client.creditLimit.proposalStatus = 'approved';
        client.creditLimit.increaseSuspended = false;
        client.creditLimit.suspensionReason = null;
        historyAction = 'proposal_approved';
    } else if (action === 'reject') {
        client.creditLimit.proposedLimit = null;
        client.creditLimit.proposalStatus = 'rejected';
        historyAction = 'proposal_rejected';
    } else if (action === 'adjust') {
        const parsedLimit = parseFloat(newLimit);
        if (isNaN(parsedLimit) || parsedLimit <= 0) {
            throw new Error('Valor de limite ajustado inválido.');
        }
        finalLimit = parsedLimit;
        client.creditLimit.current = finalLimit;
        client.creditLimit.proposedLimit = null;
        client.creditLimit.proposalStatus = 'approved';
        client.creditLimit.increaseSuspended = false;
        client.creditLimit.suspensionReason = null;
        historyAction = 'manual_adjustment';
    }

    const historyEntry = {
        previousLimit,
        newLimit: finalLimit,
        tier: client.creditLimit?.tier || 'level_1',
        action: historyAction,
        changedBy: reviewerUser?._id,
        changedByName: reviewerUser?.name || 'Operador Autorizado',
        rationale: rationale.trim(),
        date: new Date()
    };

    if (!client.creditLimit.history) client.creditLimit.history = [];
    client.creditLimit.history.push(historyEntry);

    client.creditLimit.lastEvaluatedAt = new Date();
    await client.save();

    // Registar em Auditoria global
    try {
        await AuditLog.create({
            user: reviewerUser?._id,
            institution: client.institution || reviewerUser?.institution,
            action: `credit_limit_${action}`,
            entityType: 'User',
            entityId: client._id,
            changes: {
                before: { limit: previousLimit },
                after: { limit: finalLimit, tier: client.creditLimit.tier, rationale: rationale.trim() }
            },
            severity: 'high'
        });
    } catch (auditErr) {
        console.error('Erro ao gravar log de auditoria de limite:', auditErr);
    }

    return client.creditLimit;
};
