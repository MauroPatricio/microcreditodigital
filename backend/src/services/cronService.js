import cron from 'node-cron';
import Installment from '../models/Installment.js';
import Credit from '../models/Credit.js';
import Institution from '../models/Institution.js';
import User from '../models/User.js';
import CommunicationTemplate from '../models/CommunicationTemplate.js';
import MessageSchedule from '../models/MessageSchedule.js';
import communicationService from './communicationService.js';
import Notification from '../models/Notification.js';
import { UNVERIFIED_GRACE_DAYS } from '../utils/accountVerificationHelper.js';
import {
    apiGatewayResponse,
    startEsistafeGatewayResponseJob
} from '../jobs/esistafeGatewayResponseJob.js';
import { differenceInDays, startOfDay } from 'date-fns';

class CronService {
    constructor() {
        this.dailyJob = null;
        this.queueJob = null;
        this.esistafeResponseJob = null;
    }

    start() {
        console.log('[CronService] A iniciar serviços de agendamento automático...');

        // 1. Job Diário (Corre todos os dias às 08:00)
        // Expressão: '0 8 * * *'
        this.dailyJob = cron.schedule('0 8 * * *', async () => {
            console.log('[CronService] A executar a rotina diária de avaliação de carteira e subscrições...');
            try {
                await this.processDailyCollectionRules();
                await this.processExpiredSubscriptions();
                await this.processUnverifiedInactiveAccounts();
            } catch (error) {
                console.error('[CronService] Erro na rotina diária:', error);
            }
        });

        // Verificar contas não validadas há mais de 7 dias logo após o arranque
        setTimeout(() => {
            this.processUnverifiedInactiveAccounts().catch((err) => {
                console.error('[CronService] Erro ao inativar contas não validadas no arranque:', err);
            });
        }, 15000);

        // 2. Job de Fila (Corre a cada minuto)
        // Expressão: '* * * * *'
        this.queueJob = cron.schedule('* * * * *', async () => {
            try {
                await communicationService.processQueue();
            } catch (error) {
                console.error('[CronService] Erro no processamento da fila de mensagens:', error);
            }
        });

        // 3. Job e-SISTAFE / API Gateway Response (Corre a cada 5 minutos por padrão — espelho de Kuyakana apiGatewayResponse)
        this.esistafeResponseJob = startEsistafeGatewayResponseJob();

        console.log('[CronService] Serviços iniciados com sucesso.');
    }

    async runEsistafeGatewayResponse(options = {}) {
        return apiGatewayResponse(options);
    }

    async processUnverifiedInactiveAccounts() {
        const now = new Date();
        const cutoffDate = new Date(now.getTime() - UNVERIFIED_GRACE_DAYS * 24 * 60 * 60 * 1000);
        const reason = `Conta inativada automaticamente por não ter sido validada no prazo de ${UNVERIFIED_GRACE_DAYS} dias.`;

        const result = await User.updateMany(
            {
                role: 'client',
                isVerified: { $ne: true },
                isActive: { $ne: false },
                createdAt: { $lte: cutoffDate }
            },
            {
                $set: {
                    isActive: false,
                    inactivatedAt: now,
                    inactivationReason: reason
                }
            }
        );

        const modifiedCount = result?.modifiedCount || 0;
        if (modifiedCount > 0) {
            console.log(`[CronService] ${modifiedCount} conta(s) não verificada(s) inativada(s) após ${UNVERIFIED_GRACE_DAYS} dias.`);
        }
        return modifiedCount;
    }

    async processDailyCollectionRules() {
        const now = startOfDay(new Date());
        const todayStart = new Date(now);
        const tomorrowStart = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);

        // Buscar apenas parcelas de créditos efectivamente desembolsados (active / overdue)
        const activeInstallments = await Installment.find({ status: { $in: ['pending', 'overdue', 'partially_paid'] } })
            .populate({ path: 'credit', populate: { path: 'client institution' } });

        const overdueCreditsToUpdate = new Map();

        for (const inst of activeInstallments) {
            if (!inst.credit || !['active', 'overdue', 'disbursed'].includes(inst.credit.status)) continue;
            if (!inst.credit.client) continue;

            const client = inst.credit.client;
            const dueDate = startOfDay(new Date(inst.dueDate));
            const diffDays = differenceInDays(dueDate, now);

            const simSettings = inst.credit?.institution?.settings?.creditSimulator || {};
            const graceDays = Math.max(0, Number(simSettings.gracePeriodDays) || 0);

            // Cálculo de Multas Automáticas respeitando período de carência (mesmo sem telefone registado)
            if (diffDays < 0) {
                const daysPastDue = Math.abs(diffDays);
                const billableDays = Math.max(0, daysPastDue - graceDays);
                const dailyPenalty = Number(simSettings.dailyLateFee) || 100;
                const newLateFee = Math.round(dailyPenalty * billableDays * 100) / 100;

                if (inst.lateFee !== newLateFee || inst.status !== 'overdue' || inst.daysPastDue !== daysPastDue) {
                    inst.lateFee = newLateFee;
                    inst.status = 'overdue';
                    inst.daysPastDue = daysPastDue;
                    await inst.save();
                }

                const cid = inst.credit._id.toString();
                const prev = overdueCreditsToUpdate.get(cid) || { maxDays: 0, totalLateFee: 0 };
                overdueCreditsToUpdate.set(cid, {
                    maxDays: Math.max(prev.maxDays, daysPastDue),
                    totalLateFee: Math.round((prev.totalLateFee + newLateFee) * 100) / 100
                });
            }

            if (!client.phone) continue;

            const amountLeft = Math.max(0, (inst.totalAmount || 0) - (inst.paidAmount || 0)).toFixed(2);
            const templateData = {
                name: client.name,
                amount: `${amountLeft} MT`,
                date: new Date(inst.dueDate).toLocaleDateString('pt-MZ'),
                contractNumber: inst.credit.loanNumber || 'N/A',
                penalty: (inst.lateFee || 0).toFixed(2) + ' MT'
            };

            let templateType = null;
            let priority = 'medium';

            const notificationSettings = inst.credit.institution?.settings?.notificationSettings || {
                remindersBeforeDue: [7, 3, 1],
                remindOnDueDate: true,
                remindAfterDue: true,
                channels: { push: true, email: true, sms: false, whatsapp: true }
            };

            const remindersBeforeDue = notificationSettings.remindersBeforeDue || [7, 3, 1];

            if (diffDays > 0 && remindersBeforeDue.includes(diffDays)) {
                templateType = 'reminder_pre_due';
            } else if (diffDays === 0 && notificationSettings.remindOnDueDate) {
                templateType = 'reminder_due';
                priority = 'high';
            } else if (diffDays < 0 && notificationSettings.remindAfterDue) {
                if (diffDays === -1 || diffDays === -3 || diffDays === -7) {
                    templateType = 'overdue_notice';
                    priority = 'critical';
                }
            }

            if (templateType) {
                // Deduplicação diária por crédito, tipo e parcela
                const alreadyScheduled = await MessageSchedule.findOne({
                    credit: inst.credit._id,
                    type: templateType,
                    'metadata.installmentId': String(inst._id),
                    createdAt: { $gte: todayStart, $lt: tomorrowStart }
                });
                if (!alreadyScheduled) {
                    await this.dispatchMessage(
                        inst.credit,
                        client,
                        templateType,
                        templateData,
                        priority,
                        notificationSettings.channels,
                        { installmentId: String(inst._id), ruleDiffDays: diffDays }
                    );
                }
            }
        }

        // Actualizar estado/dias de atraso dos créditos afectos
        for (const [creditId, stats] of overdueCreditsToUpdate.entries()) {
            await Credit.findByIdAndUpdate(creditId, {
                status: 'overdue',
                overdueDays: stats.maxDays,
                lateFee: stats.totalLateFee
            }).catch(() => {});
        }
    }

    async processExpiredSubscriptions() {
        try {
            console.log('[CronService] A verificar subscrições expiradas...');
            const now = new Date();
            
            // Find all active institutions that have a subscription active but past the expiration date
            const result = await Institution.updateMany(
                {
                    'subscription.status': 'active',
                    'subscription.expiresAt': { $lt: now }
                },
                {
                    $set: { 'subscription.status': 'expired' }
                }
            );

            if (result.modifiedCount > 0) {
                console.log(`[CronService] ${result.modifiedCount} instituições tiveram as suas subscrições marcadas como expiradas.`);
            }
        } catch (error) {
            console.error('[CronService] Erro ao processar subscrições expiradas:', error);
        }
    }

    async dispatchMessage(credit, client, templateType, data, priority, channels, metadata = {}) {
        // Encontra o template mais adequado para a instituição e o tipo
        let template = await CommunicationTemplate.findOne({ 
            institution: credit.institution._id, 
            type: templateType 
        });

        // Fallback genérico caso a instituição não tenha personalizado
        if (!template) {
            template = await CommunicationTemplate.findOne({ institution: null, type: templateType });
        }

        if (!template) {
            console.warn(`[CronService] Nenhum template encontrado para o tipo ${templateType}`);
            return;
        }

        const messageContent = communicationService.replaceVariables(template.content, data);
        
        // Notificação In-App + Push Notification automática via hook post-save de Notification
        if (channels && channels.push && client?._id) {
            await Notification.create({
                user: client._id,
                institution: credit.institution?._id || credit.institution || null,
                type: templateType.includes('overdue') ? 'overdue_notice' : 'payment_reminder',
                title: templateType.includes('overdue') ? 'Pagamento em Atraso' : 'Lembrete de Pagamento',
                message: messageContent,
                channel: 'push',
                metadata: {
                    type: templateType,
                    creditId: String(credit._id),
                    ...metadata
                }
            }).catch((err) => console.error('[CronService] Erro ao criar notificação:', err.message));
        }

        // WhatsApp / SMS via Communication Queue
        let channelToUse = 'whatsapp';
        if (channels) {
            if (channels.whatsapp) channelToUse = 'whatsapp';
            else if (channels.sms) channelToUse = 'sms';
            else if (channels.email) channelToUse = 'email';
        }

        await communicationService.scheduleMessage({
            clientId: client._id,
            agentId: credit.agent || null,
            institutionId: credit.institution._id,
            creditId: credit._id,
            channel: channelToUse,
            message: messageContent,
            type: templateType,
            scheduledFor: new Date(),
            priority: priority,
            metadata
        });
    }
}

export default new CronService();
