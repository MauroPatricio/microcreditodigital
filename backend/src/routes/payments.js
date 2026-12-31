import express from 'express';
import path from 'path';
import Payment from '../models/Payment.js';
import Installment from '../models/Installment.js';
import Credit from '../models/Credit.js';
import Notification from '../models/Notification.js';
import User from '../models/User.js';
import Institution from '../models/Institution.js';
import smsService from '../services/sms.js';
import emailService from '../services/emailService.js';
import cashflowService from '../services/cashflowService.js';
import { mpesaService } from '../services/mpesaService.js';
import { protect, authorize } from '../middleware/auth.js';
import { requireFeature } from '../middleware/rbac.js';
import { auditAction } from '../middleware/auditMiddleware.js';
import { paymentValidation, validate } from '../middleware/validation.js';
import uploadPaymentReceipt from '../middleware/uploadPaymentMiddleware.js';
import { emitInstitutionRealtimeEvent } from '../services/realtimeEvents.js';
import fs from 'fs';

const router = express.Router();
router.use(protect, requireFeature('payments'));

const handlePaymentReceiptUpload = (req, res, next) => {
    uploadPaymentReceipt.single('receipt')(req, res, (err) => {
        if (err) {
            return res.status(400).json({ success: false, message: err.message || 'Erro no upload do comprovativo.' });
        }
        next();
    });
};

// @route   POST /api/payments/mpesa/c2b
// @desc    Iniciar pagamento M-Pesa C2B (STK Push) para prestação ou liquidação de crédito
// @access  Private (Client / Staff)
router.post('/mpesa/c2b', protect, async (req, res) => {
    try {
        const { creditId, installmentId, amount, customerNumber } = req.body || {};
        const numAmount = Math.round((Number(amount) + Number.EPSILON) * 100) / 100;

        if (!creditId || !customerNumber || !numAmount || Number.isNaN(numAmount) || numAmount <= 0) {
            return res.status(400).json({
                success: false,
                message: 'Crédito, número M-Pesa e valor válido superior a zero são obrigatórios.',
            });
        }

        const credit = await Credit.findById(creditId);
        if (!credit) {
            return res.status(404).json({ success: false, message: 'Crédito não encontrado' });
        }

        const currentInstId = (req.institutionId || req.institution?._id || req.institution || '').toString();
        const creditInstId = (credit.institution?._id || credit.institution || '').toString();

        if (
            (req.user.role !== 'super_admin' && creditInstId !== currentInstId) ||
            (req.user.role === 'client' && credit.client.toString() !== req.user._id.toString())
        ) {
            return res.status(403).json({ success: false, message: 'Acesso negado a este crédito' });
        }

        if (!['approved', 'active', 'overdue', 'disbursed', 'restructured'].includes(credit.status)) {
            return res.status(400).json({
                success: false,
                message: 'Não é possível registar pagamentos M-Pesa para um crédito neste estado.',
            });
        }

        let installment = null;
        if (installmentId) {
            installment = await Installment.findById(installmentId);
            if (!installment || installment.credit.toString() !== String(creditId)) {
                return res.status(404).json({ success: false, message: 'Parcela não encontrada' });
            }
        }

        const mpesaRes = await mpesaService.initiateC2B({
            amount: numAmount,
            phoneNumber: customerNumber,
            referenceId: credit.loanNumber || credit._id.toString(),
        });

        if (!mpesaRes.success) {
            return res.status(400).json({
                success: false,
                message: mpesaRes.errorMessage || 'Transação rejeitada pelo M-Pesa.',
            });
        }

        if (installment) {
            installment.status = 'in_analysis';
            await installment.save();
        }

        const effectiveClientId = req.user.role === 'client' ? req.user._id : (credit.client || req.user._id);
        const paymentInstitution = credit.institution?._id || credit.institution || req.institution?._id || req.institutionId;

        const payment = await Payment.create({
            credit: creditId,
            institution: paymentInstitution,
            installment: installmentId || null,
            client: effectiveClientId,
            amount: numAmount,
            paymentMethod: 'mpesa',
            transactionId: mpesaRes.transactionId || `MPESA-${Date.now()}`,
            status: 'pending',
            metadata: {
                mpesaVerified: true,
                mpesaChannel: 'c2b',
                mpesaSimulated: Boolean(mpesaRes.simulated),
                mpesaPhone: String(customerNumber).trim(),
                mpesaConversationId: mpesaRes.conversationId || '',
                mpesaReference: mpesaRes.reference || '',
                mpesaResponseCode: mpesaRes.responseCode || 'INS-0',
                registeredBy: req.user._id,
                collectorRole: req.user.role,
                collectorName: req.user.name,
            },
        });

        const staffRecipients = await User.find({
            institution: paymentInstitution,
            role: { $in: ['owner', 'admin', 'manager', 'financial', 'collector'] },
            isBlocked: { $ne: true },
        }).select('_id');

        const notifyUserIds = new Set(staffRecipients.map((u) => String(u._id)));
        if (credit.agent) notifyUserIds.add(String(credit.agent));

        await Promise.all(
            Array.from(notifyUserIds).map((uid) =>
                Notification.create({
                    user: uid,
                    institution: paymentInstitution,
                    type: 'payment_submitted',
                    title: 'Pagamento M-Pesa C2B Iniciado',
                    message: `${req.user?.name || 'Cliente'} iniciou pagamento M-Pesa C2B de ${numAmount.toLocaleString()} MT (Ref: ${payment.transactionId}).`,
                    metadata: { paymentId: payment._id, creditId: credit._id, amount: numAmount, link: '/payments' },
                }).catch(() => {})
            )
        );

        res.status(201).json({
            success: true,
            message: mpesaRes.simulated
                ? 'Pedido M-Pesa C2B simulado e registado com sucesso!'
                : 'Pedido de pagamento enviado para o seu M-Pesa! Confirme com o seu PIN no telemóvel.',
            data: {
                payment,
                mpesa: mpesaRes,
            },
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao iniciar pagamento M-Pesa C2B',
            error: error.message,
        });
    }
});

// @route   POST /api/payments
// @desc    Registrar pagamento com comprovativo
// @access  Private (Client / Staff)
router.post('/', protect, handlePaymentReceiptUpload, paymentValidation, validate, async (req, res) => {
    try {
        const { creditId, installmentId, amount, paymentMethod, transactionId } = req.body;
        const numAmount = Math.round((Number(amount) + Number.EPSILON) * 100) / 100;

        const receiptUrl = req.file ? `/uploads/receipts/${req.file.filename}` : null;

        // Verificar se crédito existe
        const credit = await Credit.findById(creditId);

        if (!credit) {
            if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
            return res.status(404).json({ success: false, message: 'Crédito não encontrado' });
        }

        const currentInstId = (req.institutionId || req.institution?._id || req.institution || '').toString();
        const creditInstId = (credit.institution?._id || credit.institution || '').toString();

        if ((req.user.role !== 'super_admin' && creditInstId !== currentInstId) ||
           (req.user.role === 'client' && credit.client.toString() !== req.user._id.toString())) {
            if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
            return res.status(403).json({ success: false, message: 'Acesso negado' });
        }

        if (!['approved', 'active', 'overdue', 'disbursed', 'restructured'].includes(credit.status)) {
            if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
            return res.status(400).json({ success: false, message: 'Não é possível registar pagamentos para um crédito neste estado.' });
        }

        let installment = null;
        if (installmentId) {
            installment = await Installment.findById(installmentId);
            if (!installment || installment.credit.toString() !== String(creditId)) {
                if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
                return res.status(404).json({ success: false, message: 'Parcela não encontrada' });
            }

            // Alterar estado da parcela para indicar que está em análise
            installment.status = 'in_analysis';
            await installment.save();
        }

        const effectiveClientId = req.user.role === 'client' ? req.user._id : (credit.client || req.body.clientId || req.user._id);
        const paymentInstitution = credit.institution?._id || credit.institution || req.institution?._id || req.institutionId;

        const payment = await Payment.create({
            credit: creditId,
            institution: paymentInstitution,
            installment: installmentId || null,
            client: effectiveClientId,
            amount: numAmount,
            paymentMethod,
            transactionId: transactionId || `PAY-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            status: 'pending',
            receiptUrl,
            metadata: {
                registeredBy: req.user._id,
                collectorRole: req.user.role,
                collectorName: req.user.name
            }
        });

        // Notificar gestores, admins e equipa financeira da instituição (in-app + email configurado)
        const [institutionDoc, staffRecipients] = await Promise.all([
            Institution.findById(paymentInstitution),
            User.find({
                institution: paymentInstitution,
                role: { $in: ['owner', 'admin', 'manager', 'financial', 'collector'] },
                isBlocked: { $ne: true },
            }).select('_id email name paymentNotificationEmail receivePaymentEmails'),
        ]);

        const notifyUserIds = new Set(staffRecipients.map((u) => String(u._id)));
        if (credit.agent) notifyUserIds.add(String(credit.agent));

        const clientDisplayName = req.user?.name || 'Cliente';
        await Promise.all(
            Array.from(notifyUserIds).map((uid) =>
                Notification.create({
                    user: uid,
                    institution: paymentInstitution,
                    type: 'payment_submitted',
                    title: 'Novo pagamento recebido',
                    message: `${clientDisplayName} submeteu um pagamento de ${numAmount.toLocaleString()} MT (${payment.transactionId}) pendente de confirmação.`,
                    metadata: { paymentId: payment._id, creditId: credit._id, amount: numAmount, link: '/payments' }
                }).catch(() => {})
            )
        );

        const adminStaffEmails = staffRecipients
            .filter((u) => u.receivePaymentEmails !== false)
            .map((u) => u.paymentNotificationEmail || u.email)
            .filter(Boolean);
        emailService.sendPaymentReceivedAlert({
            institution: institutionDoc || req.institution,
            payment,
            client: req.user,
            recipients: adminStaffEmails,
        }).catch(() => {});

        emitInstitutionRealtimeEvent(institutionId, {
            eventType: 'payment_submitted',
            title: 'Novo Comprovativo de Pagamento',
            message: `${req.user?.name || 'Cliente'} submeteu um pagamento de ${Number(payment.amount || 0).toLocaleString()} MT.`,
            link: '/payments',
            clientId: req.user?._id?.toString() || null,
            timestamp: new Date().toISOString(),
        });

        res.status(201).json({
            success: true,
            message: 'Pagamento submetido e pendente de confirmação',
            data: { payment }
        });
    } catch (error) {
        if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
        res.status(500).json({ success: false, message: 'Erro ao registrar pagamento', error: error.message });
    }
});

// @route   GET /api/payments/pending
// @desc    Listar pagamentos pendentes
// @access  Private (Admin/Manager/Financial/Super Admin)
router.get('/pending', protect, authorize('admin', 'manager', 'owner', 'financial', 'super_admin'), async (req, res) => {
    try {
        const query = req.user?.role === 'super_admin' && !req.institution
            ? { status: 'pending' }
            : { institution: req.institution?._id || req.institutionId, status: 'pending' };

        const payments = await Payment.find(query)
            .populate('client', 'name email phone')
            .populate('credit', 'loanNumber amount status')
            .populate('installment', 'installmentNumber dueDate')
            .sort({ createdAt: -1 });

        res.json({ success: true, data: { payments } });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao listar pagamentos pendentes', error: error.message });
    }
});

// @route   PUT /api/payments/:id/confirm
// @desc    Confirmar pagamento com lock atómico (idempotência) e alocação multa -> juros -> capital
// @access  Private (Admin/Manager/Financial/Super Admin)
router.put('/:id/confirm', protect, authorize('admin', 'manager', 'owner', 'financial', 'super_admin'), auditAction('Payment', 'confirm', 'high'), async (req, res) => {
    let lockedPayment = null;
    try {
        const round2 = (v) => Math.round((Number(v || 0) + Number.EPSILON) * 100) / 100;
        const query = req.user?.role === 'super_admin' && !req.institution
            ? { _id: req.params.id }
            : { _id: req.params.id, institution: req.institution?._id || req.institutionId };

        const existing = await Payment.findOne(query);
        if (!existing) return res.status(404).json({ success: false, message: 'Pagamento não encontrado' });
        if (existing.status !== 'pending') {
            return res.status(400).json({ success: false, message: 'Pagamento não está pendente ou já foi processado' });
        }

        // Lock condicional atómico (evita dupla confirmação concorrente)
        if (typeof Payment.findOneAndUpdate === 'function') {
            lockedPayment = await Payment.findOneAndUpdate(
                { ...query, status: 'pending' },
                { $set: { status: 'in_analysis' } },
                { new: true }
            );
            if (!lockedPayment) {
                return res.status(409).json({ success: false, message: 'Pagamento já está a ser confirmado por outro pedido.' });
            }
        } else {
            lockedPayment = existing;
        }

        const payment = lockedPayment;
        const credit = await Credit.findById(payment.credit);
        if (!credit) {
            return res.status(404).json({ success: false, message: 'Crédito associado não encontrado' });
        }

        const instId = payment.institution || credit.institution || req.institution?._id || req.institutionId;
        let installment = null;
        let lateFeePaid = 0;
        let interestPaid = 0;
        let principalPaid = payment.amount;

        if (payment.installment) {
            installment = await Installment.findById(payment.installment);
            if (installment) {
                const prevPaid = Number(installment.paidAmount || 0);
                const instLate = Number(installment.lateFee || 0);
                const instInterest = Number(installment.interest || 0);
                const instPrincipal = Number(installment.principal || 0);

                // Determinar quanto já havia sido alocado anteriormente
                let remPrev = prevPaid;
                const prevLatePaid = Math.min(instLate, remPrev); remPrev = Math.max(0, remPrev - prevLatePaid);
                const prevIntPaid = Math.min(instInterest, remPrev); remPrev = Math.max(0, remPrev - prevIntPaid);
                const prevCapPaid = Math.min(instPrincipal, remPrev);

                const dueLate = Math.max(0, round2(instLate - prevLatePaid));
                const dueInt = Math.max(0, round2(instInterest - prevIntPaid));
                const dueCap = Math.max(0, round2(instPrincipal - prevCapPaid));

                let remainingPay = Number(payment.amount || 0);
                lateFeePaid = round2(Math.min(remainingPay, dueLate));
                remainingPay = round2(Math.max(0, remainingPay - lateFeePaid));

                interestPaid = round2(Math.min(remainingPay, dueInt));
                remainingPay = round2(Math.max(0, remainingPay - interestPaid));

                principalPaid = round2(Math.min(remainingPay, dueCap));
                const surplus = round2(Math.max(0, remainingPay - principalPaid));
                principalPaid = round2(principalPaid + surplus);

                installment.paidAmount = round2(prevPaid + payment.amount);
                if (!Array.isArray(installment.payments)) installment.payments = [];
                installment.payments.push(payment._id);

                if (installment.paidAmount >= installment.totalAmount) {
                    installment.status = 'paid';
                    installment.paidAt = new Date();
                } else {
                    installment.status = 'partially_paid';
                }
                await installment.save();
            }
        }

        credit.totalPaid = round2((credit.totalPaid || 0) + payment.amount);
        credit.lastPaymentDate = new Date();
        credit.remainingBalance = Math.max(0, round2((credit.totalPayable || credit.approvedAmount || credit.amount) - credit.totalPaid));

        if (credit.totalPaid >= (credit.totalPayable || credit.approvedAmount || credit.amount)) {
            credit.status = 'paid';
            credit.remainingBalance = 0;
        } else if (credit.status === 'overdue') {
            const remainingOverdue = await Installment.countDocuments({
                credit: credit._id,
                status: 'overdue'
            });
            if (remainingOverdue === 0) {
                credit.status = 'active';
                credit.overdueDays = 0;
            }
        }
        await credit.save();

        payment.status = 'confirmed';
        payment.processedAt = new Date();
        payment.confirmedBy = req.user._id;
        await payment.save();

        // Notificar cliente
        await Notification.create({
            user: payment.client,
            institution: instId,
            type: 'payment_confirmed',
            title: 'Pagamento Confirmado',
            message: `O seu pagamento de ${payment.amount} MT foi confirmado com sucesso.`,
            metadata: { paymentId: payment._id }
        });

        const [creditClient, institutionDoc] = await Promise.all([
            User.findById(credit.client),
            Institution.findById(instId),
        ]);
        const clientName = creditClient ? creditClient.name : 'Cliente';

        emailService.sendPaymentConfirmedReceipt({
            institution: institutionDoc || req.institution,
            payment,
            client: creditClient,
            confirmed: true,
        }).catch(() => {});

        const isFullLiquidation = credit.status === 'paid';
        const txDescription = isFullLiquidation
            ? `Liquidação do empréstimo de ${clientName}`
            : `Pagamento de parcela do empréstimo de ${clientName}${installment ? ` (Parcela ${installment.installmentNumber})` : ''}`;

        const cashMethodMap = {
            bank_transfer: 'transferencia',
            cash: 'dinheiro',
            mpesa: 'mpesa',
            emola: 'emola',
        };
        const cashMethod = cashMethodMap[payment.paymentMethod] || payment.paymentMethod || 'outro';

        if (lateFeePaid > 0) {
            await cashflowService.registerTransaction({
                institution: instId,
                type: 'entrada',
                category: 'multa',
                amount: lateFeePaid,
                description: txDescription + ' (Multa de Mora)',
                reference: credit.loanNumber || credit._id.toString(),
                paymentMethod: cashMethod,
                date: new Date(),
                createdBy: req.user._id
            });
        }

        if (interestPaid > 0) {
            await cashflowService.registerTransaction({
                institution: instId,
                type: 'entrada',
                category: 'juros',
                amount: interestPaid,
                description: txDescription + ' (Juros/Lucro)',
                reference: credit.loanNumber || credit._id.toString(),
                paymentMethod: cashMethod,
                date: new Date(),
                createdBy: req.user._id
            });
        }

        if (principalPaid > 0) {
            await cashflowService.registerTransaction({
                institution: instId,
                type: 'entrada',
                category: 'reembolso_emprestimo',
                amount: principalPaid,
                description: txDescription + ' (Capital)',
                reference: credit.loanNumber || credit._id.toString(),
                paymentMethod: cashMethod,
                date: new Date(),
                createdBy: req.user._id
            });
        }

        res.json({ success: true, message: 'Pagamento confirmado com sucesso', data: { payment } });
    } catch (error) {
        if (lockedPayment && lockedPayment.status === 'in_analysis') {
            await Payment.findByIdAndUpdate(lockedPayment._id, { $set: { status: 'pending' } }).catch(() => {});
        }
        res.status(500).json({ success: false, message: 'Erro ao confirmar pagamento', error: error.message });
    }
});

// @route   PUT /api/payments/:id/reject
// @desc    Rejeitar pagamento
// @access  Private (Admin/Manager/Financial/Super Admin)
router.put('/:id/reject', protect, authorize('admin', 'manager', 'owner', 'financial', 'super_admin'), auditAction('Payment', 'reject', 'high'), async (req, res) => {
    try {
        const { reason } = req.body;
        if (!reason) return res.status(400).json({ success: false, message: 'Motivo da rejeição é obrigatório' });

        const query = req.user?.role === 'super_admin' && !req.institution
            ? { _id: req.params.id }
            : { _id: req.params.id, institution: req.institution?._id || req.institutionId };

        const payment = await Payment.findOne(query);

        if (!payment) return res.status(404).json({ success: false, message: 'Pagamento não encontrado' });
        if (payment.status !== 'pending') return res.status(400).json({ success: false, message: 'Pagamento não está pendente' });

        payment.status = 'rejected';
        payment.rejectionReason = reason;
        payment.confirmedBy = req.user._id;
        payment.processedAt = new Date();
        await payment.save();

        if (payment.installment) {
            const installment = await Installment.findById(payment.installment);
            if (installment) {
                // Reverter status in_analysis
                if(installment.paidAmount > 0) {
                    installment.status = 'partially_paid';
                } else if (new Date() > installment.dueDate) {
                    installment.status = 'overdue';
                } else {
                    installment.status = 'pending';
                }
                await installment.save();
            }
        }

        const instId = payment.institution || req.institution?._id || req.institutionId;
        await Notification.create({
            user: payment.client,
            institution: instId,
            type: 'payment_rejected',
            title: 'Pagamento Rejeitado',
            message: `O seu pagamento de ${payment.amount} MT não foi confirmado. Motivo: ${reason}`,
            metadata: { paymentId: payment._id, link: '/payments' }
        });

        Promise.all([
            User.findById(payment.client),
            Institution.findById(instId),
        ]).then(([creditClient, institutionDoc]) =>
            emailService.sendPaymentConfirmedReceipt({
                institution: institutionDoc || req.institution,
                payment,
                client: creditClient,
                confirmed: false,
                reason,
            })
        ).catch(() => {});

        res.json({ success: true, message: 'Pagamento rejeitado', data: { payment } });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao rejeitar pagamento', error: error.message });
    }
});

// @route   GET /api/payments
// @desc    Listar pagamentos
// @access  Private
router.get('/', protect, async (req, res) => {
    try {
        const { creditId, status, page = 1, limit = 20 } = req.query;
        let query = {};
        const instId = req.institutionId || req.institution?._id;
        if (instId) {
            query.institution = instId;
        } else if (req.user.role !== 'super_admin') {
            return res.status(400).json({ success: false, message: 'Instituição não identificada' });
        }
        if (req.user.role === 'client') query.client = req.user._id;
        if (creditId) query.credit = creditId;
        if (status) query.status = status;

        const skip = (parseInt(page) - 1) * parseInt(limit);
        const payments = await Payment.find(query)
            .populate('client', 'name email')
            .populate('credit', 'loanNumber amount status')
            .populate('installment', 'installmentNumber dueDate status')
            .sort({ createdAt: -1 })
            .limit(parseInt(limit))
            .skip(skip);

        const total = await Payment.countDocuments(query);

        res.json({
            success: true,
            data: {
                payments,
                pagination: { total, page: parseInt(page), pages: Math.ceil(total / parseInt(limit)) }
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao listar pagamentos', error: error.message });
    }
});

// @route   GET /api/payments/:id/receipt
// @desc    Download/visualização autenticada do comprovativo do pagamento
// @access  Private
router.get('/:id/receipt', protect, async (req, res) => {
    try {
        const payment = await Payment.findById(req.params.id);
        if (!payment) return res.status(404).json({ success: false, message: 'Pagamento não encontrado' });

        const currentInstId = (req.institutionId || req.institution?._id || '').toString();
        const isSuperAdmin = req.user.role === 'super_admin';
        const isSameInst = Boolean(payment.institution && currentInstId && payment.institution.toString() === currentInstId);
        const isOwn = payment.client?.toString() === req.user._id.toString();

        if (!isSuperAdmin && (!isSameInst || (req.user.role === 'client' && !isOwn))) {
            return res.status(403).json({ success: false, message: 'Acesso negado a este comprovativo' });
        }

        if (!payment.receiptUrl) {
            return res.status(404).json({ success: false, message: 'Este pagamento não possui comprovativo anexado' });
        }

        const uploadsRoot = path.resolve(process.cwd(), 'uploads');
        const cleaned = payment.receiptUrl.replace(/^\/+/, '');
        const resolved = path.resolve(process.cwd(), cleaned);

        if (!resolved.startsWith(uploadsRoot + path.sep) || !fs.existsSync(resolved)) {
            return res.status(404).json({ success: false, message: 'Ficheiro do comprovativo não encontrado no servidor' });
        }

        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.sendFile(resolved);
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao carregar comprovativo', error: error.message });
    }
});

// @route   GET /api/payments/:id
// @desc    Obter detalhes de pagamento
// @access  Private
router.get('/:id', protect, async (req, res) => {
    try {
        const payment = await Payment.findById(req.params.id)
            .populate('client', 'name email phone')
            .populate('credit')
            .populate('installment');

        if (!payment) return res.status(404).json({ success: false, message: 'Pagamento não encontrado' });

        const currentInstId = (req.institutionId || req.institution?._id || '').toString();
        const isSameInst = req.user.role === 'super_admin' || (payment.institution?.toString() === currentInstId);
        const isOwn = payment.client?._id?.toString() === req.user._id.toString();

        if (!isSameInst || (req.user.role === 'client' && !isOwn)) {
            return res.status(403).json({ success: false, message: 'Acesso negado' });
        }

        res.json({ success: true, data: { payment } });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao obter pagamento', error: error.message });
    }
});

export default router;
