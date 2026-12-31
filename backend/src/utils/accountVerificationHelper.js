export const UNVERIFIED_GRACE_DAYS = 7;

export function getUnverifiedAccountStatus(user) {
    if (!user || user.role !== 'client' || user.isVerified || user.isActive === false) {
        return null;
    }

    const createdAt = user.createdAt ? new Date(user.createdAt) : new Date();
    const graceMs = UNVERIFIED_GRACE_DAYS * 24 * 60 * 60 * 1000;
    const deadlineAt = new Date(createdAt.getTime() + graceMs);
    const msRemaining = deadlineAt.getTime() - Date.now();
    const expired = msRemaining <= 0;
    const daysRemaining = expired
        ? 0
        : Math.max(1, Math.ceil(msRemaining / (24 * 60 * 60 * 1000)));
    const hasSubmittedDocs = Array.isArray(user.documents) && user.documents.length > 0;

    const daysLabel = daysRemaining === 1 ? '1 dia' : `${daysRemaining} dias`;
    const message = expired
        ? 'O prazo de 7 dias para validação da sua conta expirou.'
        : `A sua conta ainda não está validada. As contas que não estejam validadas ou sem documentação submetida são automaticamente inativadas/removidas após ${UNVERIFIED_GRACE_DAYS} dias. Tempo restante: ${daysLabel}.`;

    return {
        isUnverified: true,
        expired,
        daysRemaining,
        totalGraceDays: UNVERIFIED_GRACE_DAYS,
        deadlineAt: deadlineAt.toISOString(),
        hasSubmittedDocs,
        message,
    };
}
