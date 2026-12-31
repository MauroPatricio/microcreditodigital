import Institution from '../models/Institution.js';
import User from '../models/User.js';
import Notification from '../models/Notification.js';
import emailService, { escapeHtml } from './emailService.js';
import { emitInstitutionRealtimeEvent } from './realtimeEvents.js';

function collectUniqueEmails(list) {
    const seen = new Set();
    const out = [];
    for (const raw of list) {
        if (!raw) continue;
        const parts = String(raw).split(/[,;\s]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
        for (const email of parts) {
            if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && !seen.has(email)) {
                seen.add(email);
                out.push(email);
            }
        }
    }
    return out;
}

/**
 * Notifica em tempo real (SSE), cria notificação no painel (NotificationBell)
 * e envia e-mail para o proprietário cadastrado e para o email configurado nas definições da instituição.
 */
export async function notifyInstitutionActivity({
    institutionId,
    eventType = 'activity',
    notificationType = 'general',
    title,
    message,
    link = '/dashboard',
    client = null,
    emailSubject = null,
    detailsRows = [],
    sendEmail = true,
}) {
    if (!institutionId) return;
    const instIdStr = institutionId.toString();

    // 1. Atualização instantânea em tempo real (SSE) para o painel Web conectado
    try {
        emitInstitutionRealtimeEvent(instIdStr, {
            eventType,
            title,
            message,
            link,
            clientId: client?._id?.toString() || null,
            clientName: client?.name || null,
            timestamp: new Date().toISOString(),
        });
    } catch (sseErr) {
        console.warn('[ActivityNotifier] Erro SSE:', sseErr?.message || sseErr);
    }

    // 2. Persistir notificação in-app e enviar e-mail em background
    setImmediate(async () => {
        try {
            const [institution, staffUsers] = await Promise.all([
                Institution.findById(instIdStr).populate('owner', 'name email paymentNotificationEmail receivePaymentEmails'),
                User.find({
                    $or: [{ institution: instIdStr }, { activeInstitution: instIdStr }],
                    role: { $in: ['owner', 'admin', 'manager', 'supervisor'] },
                    isBlocked: { $ne: true },
                    isActive: { $ne: false },
                }).select('_id role email paymentNotificationEmail receivePaymentEmails'),
            ]);

            if (!institution) return;

            // Criar notificações in-app para o proprietário e gestores da instituição
            const staffIds = new Set(staffUsers.map((u) => u._id.toString()));
            if (institution.owner?._id) {
                staffIds.add(institution.owner._id.toString());
            }

            if (staffIds.size > 0) {
                await Promise.all(
                    Array.from(staffIds).map((uid) =>
                        Notification.create({
                            user: uid,
                            institution: institution._id,
                            type: notificationType,
                            title,
                            message,
                            metadata: {
                                eventType,
                                clientId: client?._id || null,
                                link,
                            },
                        }).catch(() => {})
                    )
                );
            }

            if (!sendEmail) return;
            if (institution?.settings?.notificationSettings?.channels?.email === false) return;

            const instEmailCfg = institution?.settings?.notificationSettings?.emailConfig || {};
            if (eventType === 'client_registered' && instEmailCfg.notifyOnClientRegistration === false) return;

            const owner = institution.owner;
            const ownerEmails =
                owner && owner.receivePaymentEmails !== false
                    ? [owner.paymentNotificationEmail, owner.email]
                    : [];

            const recipients = collectUniqueEmails([
                institution.email, // Email de Contato nas Configurações
                ...ownerEmails, // Email do Proprietário cadastrado/configurado
                ...(Array.isArray(instEmailCfg.alertRecipients) ? instEmailCfg.alertRecipients : []),
            ]);

            if (recipients.length === 0) return;

            const rowsHtml = Array.isArray(detailsRows) && detailsRows.length > 0
                ? `<table style="width:100%;border-collapse:collapse;margin-top:14px;font-size:14px;">
                    ${detailsRows
                        .filter((r) => r && r.label && r.value !== undefined && r.value !== null && r.value !== '')
                        .map(
                            (r) =>
                                `<tr>
                                    <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;color:#475569;font-weight:600;width:38%;">${escapeHtml(r.label)}</td>
                                    <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;color:#0f172a;">${escapeHtml(String(r.value))}</td>
                                </tr>`
                        )
                        .join('')}
                   </table>`
                : '';

            const html = `
                <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:20px;border:1px solid #e2e8f0;border-radius:12px;background:#ffffff;">
                    <div style="border-bottom:2px solid #2563eb;padding-bottom:12px;margin-bottom:16px;">
                        <h2 style="margin:0;color:#0f172a;font-size:18px;">${escapeHtml(title)}</h2>
                        <p style="margin:4px 0 0;color:#64748b;font-size:13px;">${escapeHtml(institution.name || 'Microcrédito Digital')}</p>
                    </div>
                    <p style="margin:0 0 12px;color:#1e293b;font-size:14px;line-height:1.5;">${escapeHtml(message)}</p>
                    ${rowsHtml}
                    <p style="margin:18px 0 0;color:#64748b;font-size:12px;">Aceda ao painel administrativo para acompanhar e processar esta operação em tempo real.</p>
                </div>
            `;

            await emailService.sendEmail(
                recipients,
                emailSubject || `[${institution.name || 'Nhiquela'}] ${title}`,
                html,
                { institutionId: institution._id }
            );
        } catch (err) {
            console.error('[ActivityNotifier] Erro ao notificar proprietário:', err?.message || err);
        }
    });
}

export default {
    notifyInstitutionActivity,
};
