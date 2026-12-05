import nodemailer from 'nodemailer';
import PlatformConfig from '../models/PlatformConfig.js';
import Institution from '../models/Institution.js';

export const normalizeEmailList = (input) => {
    const rawList = Array.isArray(input)
        ? input
        : typeof input === 'string'
            ? input.split(/[,;\s]+/)
            : [];
    const seen = new Set();
    const cleaned = [];
    for (const item of rawList) {
        const email = String(item || '').trim().toLowerCase();
        if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && !seen.has(email)) {
            seen.add(email);
            cleaned.push(email);
        }
    }
    return cleaned;
};

export const escapeHtml = (value) => {
    if (value === null || value === undefined) return '';
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
};

class EmailService {
    constructor() {
        this.defaultUser = process.env.EMAIL_USER || '';
        this.defaultPass = process.env.EMAIL_PASSWORD || '';
        const rejectUnauthorized = process.env.SMTP_REJECT_UNAUTHORIZED !== 'false';
        this.transporter = (this.defaultUser && this.defaultPass)
            ? nodemailer.createTransport({
                host: process.env.EMAIL_HOST || 'smtp.gmail.com',
                port: Number(process.env.EMAIL_PORT) || 587,
                secure: process.env.EMAIL_PORT == 465,
                auth: {
                    user: this.defaultUser,
                    pass: this.defaultPass,
                },
                tls: {
                    rejectUnauthorized
                }
            })
            : null;
    }

    buildTransporter(smtpCfg = {}) {
        const host = smtpCfg.smtpHost || process.env.EMAIL_HOST || 'smtp.gmail.com';
        const port = Number(smtpCfg.smtpPort || process.env.EMAIL_PORT || 587);
        const secure = smtpCfg.smtpSecure !== undefined ? Boolean(smtpCfg.smtpSecure) : port === 465;
        const user = smtpCfg.smtpUser || this.defaultUser;
        const pass = smtpCfg.smtpPassword || this.defaultPass;
        if (!user || !pass) {
            return null;
        }
        return nodemailer.createTransport({
            host,
            port,
            secure,
            auth: { user, pass },
            tls: { rejectUnauthorized: process.env.SMTP_REJECT_UNAUTHORIZED !== 'false' },
        });
    }

    async resolveSenderConfig({ institutionId = null, overrideConfig = null } = {}) {
        if (overrideConfig && (overrideConfig.smtpUser || overrideConfig.fromEmail || overrideConfig.senderEmail)) {
            const fromEmail = overrideConfig.fromEmail || overrideConfig.senderEmail || overrideConfig.smtpUser || this.defaultUser;
            const fromName = overrideConfig.fromName || overrideConfig.senderName || 'Microcrédito Digital';
            return {
                transporter: (overrideConfig.smtpUser && overrideConfig.smtpPassword)
                    ? this.buildTransporter(overrideConfig)
                    : this.transporter,
                from: `"${fromName}" <${fromEmail}>`,
            };
        }

        try {
            if (institutionId) {
                const inst = await Institution.findById(institutionId);
                const instEmailCfg = inst?.settings?.notificationSettings?.emailConfig;
                if (instEmailCfg && instEmailCfg.smtpUser && instEmailCfg.smtpPassword) {
                    const fromName = instEmailCfg.senderName || inst.name || 'Microcrédito Digital';
                    const fromEmail = instEmailCfg.senderEmail || instEmailCfg.smtpUser;
                    return {
                        transporter: this.buildTransporter(instEmailCfg),
                        from: `"${fromName}" <${fromEmail}>`,
                    };
                }
            }

            const platformCfg = await PlatformConfig.findOne({ key: 'nhiquela_platform' });
            const pEmail = platformCfg?.emailSettings;
            if (pEmail && pEmail.smtpUser && pEmail.smtpPassword) {
                const fromName = pEmail.fromName || 'Nhiquela Microcrédito Digital';
                const fromEmail = pEmail.fromEmail || pEmail.smtpUser;
                return {
                    transporter: this.buildTransporter(pEmail),
                    from: `"${fromName}" <${fromEmail}>`,
                };
            }
        } catch (err) {
            // fallback para transporter padrão
        }

        return {
            transporter: this.transporter,
            from: this.defaultUser ? `"Microcrédito Digital" <${this.defaultUser}>` : null,
        };
    }

    async sendEmail(to, subject, html, options = {}) {
        try {
            const recipients = normalizeEmailList(to);
            if (recipients.length === 0) {
                return { success: false, error: 'Nenhum email válido informado' };
            }
            if (process.env.NODE_ENV === 'test' && !options.forceInTest) {
                return { success: true, messageId: `test-msg-${Date.now()}`, to: recipients };
            }
            const { transporter, from } = await this.resolveSenderConfig({
                institutionId: options.institutionId || null,
                overrideConfig: options.overrideConfig || null,
            });
            if (!transporter || !from) {
                console.warn('[EmailService] SMTP não configurado (EMAIL_USER / EMAIL_PASSWORD ausentes). Envio ignorado.');
                return { success: false, skipped: true, error: 'SMTP não configurado' };
            }
            const info = await transporter.sendMail({
                from: options.from || from,
                to: recipients.join(', '),
                subject,
                html,
            });
            console.log(`[EmailService] Email sent to ${recipients.join(', ')}: ${info.messageId}`);
            return { success: true, messageId: info.messageId, to: recipients };
        } catch (error) {
            console.error(`[EmailService] Failed to send email to ${to}:`, error.message);
            return { success: false, error: error.message };
        }
    }

    async sendPaymentReceivedAlert({ institution, payment, client, recipients = [] }) {
        const instEmailCfg = institution?.settings?.notificationSettings?.emailConfig || {};
        if (institution?.settings?.notificationSettings?.channels?.email === false) return { skipped: true };
        if (instEmailCfg.notifyOnPaymentReceived === false) return { skipped: true };

        const targetList = normalizeEmailList([
            ...(Array.isArray(recipients) ? recipients : []),
            ...(Array.isArray(instEmailCfg.alertRecipients) ? instEmailCfg.alertRecipients : []),
        ]);
        if (targetList.length === 0 && institution?.email) {
            targetList.push(...normalizeEmailList(institution.email));
        }
        if (targetList.length === 0) return { skipped: true };

        const html = `
            <h2>Novo Pagamento Recebido</h2>
            <p>A instituição <strong>${escapeHtml(institution?.name || 'Microcrédito')}</strong> recebeu um novo pagamento de empréstimo.</p>
            <ul>
                <li><strong>Cliente:</strong> ${escapeHtml(client?.name || 'Cliente')}</li>
                <li><strong>Valor:</strong> ${Number(payment.amount || 0).toLocaleString()} MT</li>
                <li><strong>Método:</strong> ${escapeHtml(payment.paymentMethod || 'N/A')}</li>
                <li><strong>Referência:</strong> ${escapeHtml(payment.transactionId || payment._id)}</li>
            </ul>
            <p>Aceda à página <strong>Cobranças</strong> para rever e confirmar o pagamento.</p>
        `;
        return this.sendEmail(targetList, `Novo Pagamento Recebido (${Number(payment.amount || 0).toLocaleString()} MT)`, html, {
            institutionId: institution?._id,
        });
    }

    async sendPaymentConfirmedReceipt({ institution, payment, client, confirmed = true, reason = '' }) {
        const instEmailCfg = institution?.settings?.notificationSettings?.emailConfig || {};
        if (institution?.settings?.notificationSettings?.channels?.email === false) return { skipped: true };
        if (instEmailCfg.notifyOnPaymentConfirmed === false) return { skipped: true };

        const targets = normalizeEmailList([
            client?.email,
            ...(confirmed ? [] : (instEmailCfg.alertRecipients || [])),
        ]);
        if (targets.length === 0) return { skipped: true };

        const html = confirmed
            ? `
                <h2>Pagamento Confirmado</h2>
                <p>Olá, <strong>${escapeHtml(client?.name || 'Cliente')}</strong>,</p>
                <p>O seu pagamento de <strong>${Number(payment.amount || 0).toLocaleString()} MT</strong> (${escapeHtml(payment.transactionId)}) na instituição <strong>${escapeHtml(institution?.name || 'Microcrédito Digital')}</strong> foi confirmado com sucesso.</p>
            `
            : `
                <h2>Pagamento Rejeitado</h2>
                <p>Olá, <strong>${escapeHtml(client?.name || 'Cliente')}</strong>,</p>
                <p>O pagamento de <strong>${Number(payment.amount || 0).toLocaleString()} MT</strong> (${escapeHtml(payment.transactionId)}) não foi confirmado.</p>
                <p><strong>Motivo:</strong> ${escapeHtml(reason || 'Comprovativo inválido')}</p>
            `;
        return this.sendEmail(
            targets,
            confirmed ? `Pagamento Confirmado - ${Number(payment.amount || 0).toLocaleString()} MT` : 'Pagamento Rejeitado - Acção Necessária',
            html,
            { institutionId: institution?._id }
        );
    }

    async sendSubscriptionPaymentAlert({ institution, requestDoc, platformConfig = null, extraRecipients = [] }) {
        const cfg = platformConfig || await PlatformConfig.findOne({ key: 'nhiquela_platform' }).catch(() => null);
        const emailCfg = cfg?.emailSettings || {};
        if (emailCfg.notifyOnSubscriptionPayment === false) return { skipped: true };

        const recipients = normalizeEmailList([
            ...(Array.isArray(emailCfg.notificationEmails) ? emailCfg.notificationEmails : []),
            ...(Array.isArray(extraRecipients) ? extraRecipients : []),
            cfg?.supportEmail,
        ]);
        if (recipients.length === 0) return { skipped: true };

        const html = `
            <h2>Novo Pagamento de Subscrição Recebido</h2>
            <p>A instituição <strong>${escapeHtml(institution?.name || 'Instituição')}</strong> submeteu um comprovativo de pagamento para aprovação.</p>
            <ul>
                <li><strong>Pacote:</strong> ${escapeHtml(requestDoc?.packageName || requestDoc?.planRequested)}</li>
                <li><strong>Valor Pago:</strong> ${Number(requestDoc?.amountPaid || 0).toLocaleString()} MT</li>
                <li><strong>Método:</strong> ${escapeHtml(requestDoc?.paymentMethod || 'Transferência')}</li>
                <li><strong>Referência:</strong> ${escapeHtml(requestDoc?.referenceCode || 'N/A')}</li>
                <li><strong>Comprovativo:</strong> ${requestDoc?.proofOfPaymentUrl ? 'Anexado (disponível no painel Super Admin)' : 'N/A'}</li>
            </ul>
            <p>Aceda à central do Super Admin para validar e aprovar a subscrição.</p>
        `;
        return this.sendEmail(
            recipients,
            `[Subscrição] Pagamento de ${institution?.name || 'Instituição'} (${Number(requestDoc?.amountPaid || 0).toLocaleString()} MT)`,
            html
        );
    }

    async sendNewInstitutionAlert({ institution, owner = null, platformConfig = null, extraRecipients = [] }) {
        const cfg = platformConfig || await PlatformConfig.findOne({ key: 'nhiquela_platform' }).catch(() => null);
        const emailCfg = cfg?.emailSettings || {};
        if (emailCfg.notifyOnNewInstitution === false) return { skipped: true };

        const dedicatedRecipients = normalizeEmailList(emailCfg.newInstitutionNotificationEmails || []);
        const fallbackRecipients = normalizeEmailList(emailCfg.notificationEmails || []);
        const recipients = normalizeEmailList([
            ...(dedicatedRecipients.length > 0 ? dedicatedRecipients : fallbackRecipients),
            ...(Array.isArray(extraRecipients) ? extraRecipients : []),
            ...(dedicatedRecipients.length === 0 && fallbackRecipients.length === 0 && cfg?.supportEmail ? [cfg.supportEmail] : []),
        ]);
        if (recipients.length === 0) return { skipped: true };

        const addrParts = [institution?.address?.street, institution?.address?.city, institution?.address?.province]
            .filter(Boolean)
            .map(escapeHtml)
            .join(', ');
        const ownerName = owner?.name || 'Não informado';
        const ownerContact = [owner?.email, owner?.phone].filter(Boolean).map(escapeHtml).join(' • ');
        const registeredAt = new Date(institution?.createdAt || Date.now()).toLocaleString('pt-MZ');

        const html = `
            <h2>Nova Instituição Cadastrada na Plataforma</h2>
            <p>Uma nova instituição realizou o registo no sistema:</p>
            <ul>
                <li><strong>Instituição:</strong> ${escapeHtml(institution?.name || 'N/A')}</li>
                <li><strong>NUIT:</strong> ${escapeHtml(institution?.nuit || 'N/A')}</li>
                <li><strong>Email Institucional:</strong> ${escapeHtml(institution?.email || 'N/A')}</li>
                <li><strong>Telefone:</strong> ${escapeHtml(institution?.phone || 'N/A')}</li>
                ${addrParts ? `<li><strong>Morada:</strong> ${addrParts}</li>` : ''}
                <li><strong>Responsável / Owner:</strong> ${escapeHtml(ownerName)}${ownerContact ? ` (${ownerContact})` : ''}</li>
                <li><strong>Plano Inicial:</strong> ${escapeHtml(institution?.subscription?.packageName || 'Período Experimental (7 Dias)')}</li>
                <li><strong>Data de Registo:</strong> ${escapeHtml(registeredAt)}</li>
            </ul>
            <p>Aceda ao painel do Super Admin para acompanhar o onboarding desta instituição.</p>
        `;
        return this.sendEmail(
            recipients,
            `[Nova Instituição] ${institution?.name || 'Nova Microcrédito'} cadastrada`,
            html
        );
    }

    async sendSubscriptionDecisionEmail({ institution, requestDoc, approved = true, reason = '' }) {
        const instAlertEmails = institution?.settings?.notificationSettings?.emailConfig?.alertRecipients || [];
        const targets = normalizeEmailList([institution?.email, ...instAlertEmails]);
        if (targets.length === 0) return { skipped: true };

        const html = approved
            ? `
                <h2>Subscrição Aprovada!</h2>
                <p>O pagamento da instituição <strong>${escapeHtml(institution?.name)}</strong> para o pacote <strong>${escapeHtml(requestDoc?.packageName || requestDoc?.planRequested)}</strong> foi aprovado pela Nhiquela.</p>
                <p>O acesso às funcionalidades do pacote encontra-se activo.</p>
            `
            : `
                <h2>Comprovativo de Subscrição Rejeitado</h2>
                <p>O pedido da instituição <strong>${escapeHtml(institution?.name)}</strong> para o pacote <strong>${escapeHtml(requestDoc?.packageName || requestDoc?.planRequested)}</strong> foi rejeitado.</p>
                <p><strong>Motivo:</strong> ${escapeHtml(reason || 'Não especificado')}</p>
                <p>Pode submeter um novo comprovativo em <strong>Minha Subscrição</strong>.</p>
            `;
        return this.sendEmail(
            targets,
            approved ? `Subscrição Activada - ${requestDoc?.packageName || 'Nhiquela'}` : 'Subscrição Rejeitada - Novo Envio Necessário',
            html
        );
    }

    async sendCreditRequestClient(client, credit) {
        if (!client.email) return;
        const html = `
            <h2>Olá, ${escapeHtml(client.name)}</h2>
            <p>Recebemos a sua solicitação de crédito no valor de <strong>${escapeHtml(credit.amount)} MT</strong>.</p>
            <p>A sua solicitação encontra-se em análise. Entraremos em contacto em breve.</p>
            <br/>
            <p>Com os melhores cumprimentos,<br/>A Equipa do Microcrédito Digital</p>
        `;
        return this.sendEmail(client.email, 'Confirmação de Solicitação de Crédito', html);
    }

    async sendCreditRequestOwner(ownerEmail, client, credit, institution = null) {
        const instEmailCfg = institution?.settings?.notificationSettings?.emailConfig || {};
        if (institution?.settings?.notificationSettings?.channels?.email === false) return { skipped: true };
        if (instEmailCfg.notifyOnCreditRequest === false) return { skipped: true };

        const targetList = normalizeEmailList([
            ...(ownerEmail ? [ownerEmail] : []),
            ...(Array.isArray(instEmailCfg.alertRecipients) ? instEmailCfg.alertRecipients : []),
        ]);
        if (targetList.length === 0 && institution?.email) {
            targetList.push(...normalizeEmailList(institution.email));
        }
        if (targetList.length === 0) return { skipped: true };

        const html = `
            <h2>Nova Solicitação de Crédito</h2>
            <p>O cliente <strong>${escapeHtml(client.name)}</strong> solicitou um crédito de <strong>${escapeHtml(credit.amount?.toLocaleString ? credit.amount.toLocaleString() : credit.amount)} MT</strong> na instituição <strong>${escapeHtml(institution?.name || 'Microcrédito')}</strong>.</p>
            <p><strong>Detalhes:</strong></p>
            <ul>
                <li><strong>Montante:</strong> ${escapeHtml(credit.amount?.toLocaleString ? credit.amount.toLocaleString() : credit.amount)} MT</li>
                <li><strong>Prazo:</strong> ${escapeHtml(credit.term)} ${credit.periodicity === 'daily' ? 'dias' : 'períodos'}</li>
                <li><strong>Finalidade:</strong> ${escapeHtml(credit.purpose || 'Geral')}</li>
                <li><strong>Telefone do Cliente:</strong> ${escapeHtml(client.phone)}</li>
                <li><strong>Email do Cliente:</strong> ${escapeHtml(client.email || 'Não informado')}</li>
            </ul>
            <p>Aceda ao portal de administração para analisar e aprovar esta solicitação.</p>
        `;
        return this.sendEmail(targetList, 'Nova Solicitação de Crédito - ' + client.name, html, {
            institutionId: institution?._id,
        });
    }

    async sendClientRegistrationAlert({ institution, client, recipients = [] }) {
        const instEmailCfg = institution?.settings?.notificationSettings?.emailConfig || {};
        if (institution?.settings?.notificationSettings?.channels?.email === false) return { skipped: true };
        if (instEmailCfg.notifyOnClientRegistration === false) return { skipped: true };

        const targetList = normalizeEmailList([
            ...(Array.isArray(recipients) ? recipients : []),
            ...(Array.isArray(instEmailCfg.alertRecipients) ? instEmailCfg.alertRecipients : []),
        ]);
        if (targetList.length === 0 && institution?.email) {
            targetList.push(...normalizeEmailList(institution.email));
        }
        if (targetList.length === 0) return { skipped: true };

        const html = `
            <h2>Novo Registo de Cliente</h2>
            <p>Um novo cliente realizou o seu registo na instituição <strong>${escapeHtml(institution?.name || 'Microcrédito')}</strong>.</p>
            <ul>
                <li><strong>Nome do Cliente:</strong> ${escapeHtml(client?.name || 'Cliente')}</li>
                <li><strong>Telefone:</strong> ${escapeHtml(client?.phone || 'N/A')}</li>
                <li><strong>Email:</strong> ${escapeHtml(client?.email || 'N/A')}</li>
                <li><strong>BI / NUIT:</strong> ${escapeHtml(client?.identityDocument || client?.nuit || 'Pendente')}</li>
                <li><strong>Data de Registo:</strong> ${new Date().toLocaleDateString('pt-MZ')}</li>
            </ul>
            <p>Aceda ao painel de administração da sua microcrédito para validar a documentação e autorizar o cliente.</p>
        `;
        return this.sendEmail(targetList, `Novo Registo de Cliente - ${client?.name || 'Cliente'}`, html, {
            institutionId: institution?._id,
        });
    }
}

export default new EmailService();
