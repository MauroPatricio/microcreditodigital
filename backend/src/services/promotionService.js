import Promotion from '../models/Promotion.js';
import CreditPackage from '../models/CreditPackage.js';
import ClientBonus from '../models/ClientBonus.js';
import PromotionUsage from '../models/PromotionUsage.js';
import Credit from '../models/Credit.js';
import Notification from '../models/Notification.js';

class PromotionService {
    /**
     * Valida a elegibilidade de um cliente e proposta de crédito para uma promoção específica
     */
    async checkEligibility(promotion, client, loanAmount, loanPackageId = null) {
        if (!promotion) {
            return { eligible: false, reason: 'Promoção não encontrada.' };
        }

        const now = new Date();

        // 1. Estado da Campanha
        if (promotion.status !== 'active') {
            return { eligible: false, reason: `Campanha promocional encontra-se ${promotion.status}.` };
        }

        // 2. Período de Validade
        if (new Date(promotion.startDate) > now) {
            return { eligible: false, reason: 'Esta campanha ainda não iniciou.' };
        }
        if (new Date(promotion.endDate) < now) {
            return { eligible: false, reason: 'Esta campanha promocional já expirou.' };
        }

        // 3. Limite Máximo de Utilizações Globais
        if (promotion.maxUsage > 0 && promotion.currentUsage >= promotion.maxUsage) {
            return { eligible: false, reason: 'O limite máximo de utilizações desta campanha foi atingido.' };
        }

        // 4. Limite de Utilizações por Cliente (Idempotência / Prevenção de Abuso)
        if (client?._id) {
            const clientUsages = await PromotionUsage.countDocuments({
                promotion: promotion._id,
                client: client._id
            });

            if (promotion.maxUsagePerClient > 0 && clientUsages >= promotion.maxUsagePerClient) {
                return { eligible: false, reason: 'Já atingiu o limite de utilizações permitido para esta promoção.' };
            }
        }

        // 5. Montantes de Crédito Elegíveis
        const amount = Number(loanAmount) || 0;
        if (amount > 0) {
            if (promotion.minAmount > 0 && amount < promotion.minAmount) {
                return { eligible: false, reason: `O montante mínimo de crédito para esta promoção é de ${promotion.minAmount.toLocaleString('pt-MZ')} MT.` };
            }
            if (promotion.maxAmount > 0 && amount > promotion.maxAmount) {
                return { eligible: false, reason: `O montante máximo de crédito para esta promoção é de ${promotion.maxAmount.toLocaleString('pt-MZ')} MT.` };
            }
        }

        // 6. Público-Alvo / Segmentação de Clientes
        if (client?._id && promotion.targetAudience !== 'all') {
            const clientCreditsCount = await Credit.countDocuments({
                client: client._id,
                status: { $in: ['active', 'paid', 'defaulted'] }
            });

            if (promotion.targetAudience === 'new_clients' && clientCreditsCount > 0) {
                return { eligible: false, reason: 'Esta promoção é exclusiva para novos clientes que realizam o seu 1º crédito.' };
            }

            if (promotion.targetAudience === 'recurrent_clients' && clientCreditsCount === 0) {
                return { eligible: false, reason: 'Esta promoção de fidelização é exclusiva para clientes recorrentes com histórico.' };
            }

            if (promotion.targetAudience === 'specific_clients') {
                const isSelected = (promotion.specificClients || []).some(
                    sc => sc.toString() === client._id.toString()
                );
                if (!isSelected) {
                    return { eligible: false, reason: 'Esta oferta é exclusiva para clientes seleccionados pela instituição.' };
                }
            }
        }

        // 7. Pacotes de Crédito Abrangidos
        if (loanPackageId && promotion.eligiblePackages && promotion.eligiblePackages.length > 0) {
            const isPackageEligible = promotion.eligiblePackages.some(
                pkg => pkg.toString() === loanPackageId.toString()
            );
            if (!isPackageEligible) {
                return { eligible: false, reason: 'Esta promoção não é aplicável ao pacote de crédito seleccionado.' };
            }
        }

        return { eligible: true };
    }

    /**
     * Calcula o benefício promocional (nova taxa de juros, desconto ou bónus estimado)
     */
    calculateBenefit(promotion, amount, baseInterestRate) {
        let effectiveRate = baseInterestRate;
        let discountRateAmount = 0;
        let estimatedBonus = 0;
        let feeDiscount = promotion.feeDiscountPercentage || 0;

        if (promotion.promotionalInterestRate !== null && promotion.promotionalInterestRate !== undefined) {
            effectiveRate = promotion.promotionalInterestRate;
            discountRateAmount = Math.max(0, baseInterestRate - effectiveRate);
        } else if (promotion.interestDiscountPercentage > 0) {
            discountRateAmount = (baseInterestRate * promotion.interestDiscountPercentage) / 100;
            effectiveRate = Math.max(0, baseInterestRate - discountRateAmount);
        }

        if (promotion.bonusType === 'fixed') {
            estimatedBonus = promotion.bonusValue || 0;
        } else if (promotion.bonusType === 'percentage' && amount > 0) {
            estimatedBonus = (amount * (promotion.bonusValue || 0)) / 100;
        }

        return {
            originalRate: baseInterestRate,
            effectiveRate,
            discountRateAmount,
            feeDiscountPercentage: feeDiscount,
            bonusType: promotion.bonusType,
            bonusValue: promotion.bonusValue,
            estimatedBonus
        };
    }

    /**
     * Valida um código de cupom promocional
     */
    async validateCoupon(code, client, loanAmount, institutionId, loanPackageId = null) {
        if (!code || !code.trim()) {
            throw new Error('Código do cupom é obrigatório.');
        }

        const normalizedCode = code.trim().toUpperCase();
        const promotion = await Promotion.findOne({
            institution: institutionId,
            code: normalizedCode
        });

        if (!promotion) {
            return {
                valid: false,
                message: `Cupom '${normalizedCode}' não foi encontrado ou não pertence a esta instituição.`
            };
        }

        const eligibility = await this.checkEligibility(promotion, client, loanAmount, loanPackageId);
        if (!eligibility.eligible) {
            return {
                valid: false,
                message: eligibility.reason,
                promotion: {
                    _id: promotion._id,
                    name: promotion.name,
                    code: promotion.code,
                    type: promotion.type
                }
            };
        }

        const benefit = this.calculateBenefit(promotion, loanAmount, 10);

        return {
            valid: true,
            message: `Cupom '${normalizedCode}' validado com sucesso!`,
            promotion: {
                _id: promotion._id,
                name: promotion.name,
                code: promotion.code,
                type: promotion.type,
                description: promotion.description,
                benefit
            }
        };
    }

    /**
     * Regista a aplicação de uma promoção a um crédito (idempotente)
     */
    async applyPromotionToCredit(credit, client, promotionId, couponCode = null) {
        if (!promotionId && !couponCode) return null;

        const query = promotionId 
            ? { _id: promotionId, institution: credit.institution }
            : { code: couponCode.trim().toUpperCase(), institution: credit.institution };

        const promotion = await Promotion.findOne(query);
        if (!promotion) return null;

        // Verificar idempotência: se este crédito já tem registo de uso, não duplicar
        const existingUsage = await PromotionUsage.findOne({
            credit: credit._id,
            promotion: promotion._id
        });

        if (existingUsage) {
            return existingUsage;
        }

        const benefit = this.calculateBenefit(promotion, credit.amount, credit.interestRate);

        // Criar registo de utilização
        const usage = await PromotionUsage.create({
            institution: credit.institution,
            promotion: promotion._id,
            client: client._id,
            credit: credit._id,
            code: promotion.code,
            benefitApplied: {
                type: promotion.type,
                discountAmount: benefit.discountRateAmount,
                promotionalRate: benefit.effectiveRate,
                bonusAwarded: benefit.estimatedBonus
            }
        });

        // Incrementar contador de utilizações da promoção
        await Promotion.findByIdAndUpdate(promotion._id, {
            $inc: { currentUsage: 1 }
        });

        // Se a promoção conceder bónus monetário ou benefício de saldo:
        if (['hiring_bonus', 'loyalty_bonus', 'referral_bonus'].includes(promotion.type) && benefit.estimatedBonus > 0) {
            const expiresAt = new Date();
            expiresAt.setMonth(expiresAt.getMonth() + 6); // Válido por 6 meses

            await ClientBonus.create({
                institution: credit.institution,
                client: client._id,
                promotion: promotion._id,
                credit: credit._id,
                bonusType: 'promotional_credit',
                amount: benefit.estimatedBonus,
                balance: benefit.estimatedBonus,
                status: 'pending', // Pendente até desembolso do crédito
                originPromotionName: promotion.name,
                expiresAt,
                usageHistory: [{
                    action: 'received',
                    amount: benefit.estimatedBonus,
                    credit: credit._id,
                    notes: `Bónus de contratação gerado via campanha ${promotion.name}`
                }]
            });
        }

        return usage;
    }

    /**
     * Liberta e ativa os bónus pendentes quando o crédito é desembolsado
     */
    async activatePendingBonusesOnDisbursement(credit) {
        const bonuses = await ClientBonus.find({
            credit: credit._id,
            status: 'pending'
        });

        for (const bonus of bonuses) {
            bonus.status = 'available';
            await bonus.save();

            // Notificar o cliente
            await Notification.create({
                user: bonus.client,
                institution: credit.institution,
                type: 'bonus_received',
                title: '🎉 Parabéns! Bónus Disponível',
                message: `Recebeu um bónus de ${bonus.amount.toLocaleString('pt-MZ')} MT referente à campanha "${bonus.originPromotionName}".`,
                metadata: {
                    bonusId: bonus._id,
                    creditId: credit._id,
                    amount: bonus.amount
                }
            }).catch(() => {});
        }
    }

    /**
     * Relatório e Indicadores de Desempenho das Campanhas
     */
    async getCampaignReports(institutionId, filters = {}) {
        const query = { institution: institutionId };

        if (filters.status) query.status = filters.status;
        if (filters.type) query.type = filters.type;

        const promotions = await Promotion.find(query).sort({ createdAt: -1 });

        const totalPromotions = promotions.length;
        const now = new Date();
        const activePromotions = promotions.filter(p => p.status === 'active' && p.startDate <= now && p.endDate >= now).length;
        const expiredPromotions = promotions.filter(p => p.status === 'expired' || p.endDate < now).length;

        // Obter métricas de utilizações
        const usages = await PromotionUsage.find({ institution: institutionId }).populate('credit', 'amount status totalPaid');

        const totalUsages = usages.length;
        const uniqueClients = new Set(usages.map(u => u.client?.toString())).size;
        const totalCreditVolume = usages.reduce((acc, u) => acc + (u.credit?.amount || 0), 0);

        // Bónus atribuídos e utilizados
        const bonuses = await ClientBonus.find({ institution: institutionId });
        const totalBonusAwarded = bonuses.reduce((acc, b) => acc + (b.amount || 0), 0);
        const totalBonusAvailable = bonuses.filter(b => b.status === 'available').reduce((acc, b) => acc + (b.balance || 0), 0);
        const totalBonusUsed = totalBonusAwarded - totalBonusAvailable;

        // Ranking das melhores campanhas
        const campaignRankings = promotions.map(p => {
            const promoUsages = usages.filter(u => u.promotion?.toString() === p._id.toString());
            const volume = promoUsages.reduce((acc, u) => acc + (u.credit?.amount || 0), 0);
            return {
                id: p._id,
                name: p.name,
                code: p.code || 'N/A',
                type: p.type,
                status: p.status,
                usageCount: promoUsages.length,
                creditVolume: volume,
                conversionRate: promoUsages.length > 0 ? ((promoUsages.length / (p.maxUsage || promoUsages.length)) * 100).toFixed(1) : '0.0'
            };
        }).sort((a, b) => b.usageCount - a.usageCount);

        return {
            kpis: {
                totalPromotions,
                activePromotions,
                expiredPromotions,
                totalUsages,
                uniqueClientsReached: uniqueClients,
                totalCreditVolume,
                totalBonusAwarded,
                totalBonusUsed,
                totalBonusAvailable
            },
            rankings: campaignRankings
        };
    }
}

export default new PromotionService();
