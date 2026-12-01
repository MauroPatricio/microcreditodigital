import User from '../models/User.js';
import Institution from '../models/Institution.js';
import SubscriptionPackage from '../models/SubscriptionPackage.js';
import Role from '../models/Role.js';
import Credit from '../models/Credit.js';
import Payment from '../models/Payment.js';

export const getInstitutionUserLimits = async (institutionId) => {
    if (!institutionId) {
        return { maxUsers: 0, currentUsers: 0 };
    }
    const inst = await Institution.findById(institutionId);
    if (!inst) {
        return { maxUsers: 0, currentUsers: 0 };
    }

    let maxUsers = inst.subscription?.maxUsers;
    if (typeof maxUsers !== 'number') {
        let pkg = null;
        if (inst.subscription?.packageId) {
            pkg = await SubscriptionPackage.findById(inst.subscription.packageId);
        } else if (inst.subscription?.plan && !['trial', 'custom'].includes(inst.subscription.plan)) {
            pkg = await SubscriptionPackage.findOne({ slug: inst.subscription.plan });
        }
        maxUsers = typeof pkg?.limits?.maxUsers === 'number' ? pkg.limits.maxUsers : 0;
    }

    const currentUsers = await User.countDocuments({
        institution: institutionId,
        role: { $nin: ['client', 'super_admin'] },
        isBlocked: { $ne: true }
    });

    return { maxUsers, currentUsers };
};

// @desc    Obter todos os utilizadores da instituição
// @route   GET /api/users
// @access  Private (Admin/Owner)
export const getUsers = async (req, res) => {
    try {
        const query = req.user.role === 'super_admin' ? {} : { institution: req.institutionId };
        
        const users = await User.find(query).select('-password').sort({ createdAt: -1 });
        const userLimitInfo = req.user.role !== 'super_admin' && req.institutionId
            ? await getInstitutionUserLimits(req.institutionId)
            : { maxUsers: 0, currentUsers: users.filter((u) => !['client', 'super_admin'].includes(u.role) && !u.isBlocked).length };

        res.json({
            success: true,
            count: users.length,
            userLimitInfo,
            data: users
        });
    } catch (error) {
        console.error("GET USERS ERROR:", error);
        res.status(500).json({
            success: false,
            message: 'Erro ao buscar utilizadores',
            error: process.env.NODE_ENV === 'production' ? undefined : error.message
        });
    }
};

// @desc    Obter um utilizador específico
// @route   GET /api/users/:id
// @access  Private (Admin/Owner)
export const getUser = async (req, res) => {
    try {
        const user = await User.findById(req.params.id).select('-password');

        if (!user) {
            return res.status(404).json({ success: false, message: 'Utilizador não encontrado' });
        }

        // Verificar permissão
        const userInstId = user.institution?._id || user.institution;
        if (req.user.role !== 'super_admin' && String(userInstId) !== String(req.institutionId)) {
            return res.status(403).json({ success: false, message: 'Sem permissão para aceder a este utilizador' });
        }

        res.json({
            success: true,
            data: user
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao buscar utilizador',
            error: error.message
        });
    }
};

// @desc    Criar novo utilizador (Admin/Owner)
// @route   POST /api/users
// @access  Private (Admin/Owner)
export const createUser = async (req, res) => {
    try {
        const { name, email, phone, password, identityDocument, dateOfBirth, role, isActive, guarantor, professionalInfo, paymentNotificationEmail, receivePaymentEmails, approvalLimit, customRole } = req.body;

        // Validar role permitido e impedir escalação de privilégio
        const allowedRoles = ['agent', 'manager', 'admin', 'representative', 'supervisor', 'analyst', 'approver', 'financial', 'collector', 'support', 'auditor', 'client'];
        if (!allowedRoles.includes(role)) {
            return res.status(400).json({ success: false, message: 'Perfil inválido' });
        }

        if (req.user.role === 'manager' && ['owner', 'admin', 'super_admin'].includes(role)) {
            return res.status(403).json({ success: false, message: 'Gestores não podem criar utilizadores Admin ou Owner.' });
        }

        if (customRole) {
            const roleDoc = await Role.findById(customRole);
            if (!roleDoc || (req.user.role !== 'super_admin' && roleDoc.institution?.toString() !== req.institutionId?.toString())) {
                return res.status(403).json({ success: false, message: 'Perfil personalizado inválido ou pertence a outra instituição.' });
            }
        }

        // Enforce maxUsers limit for active staff accounts (excluding clients and super_admin)
        if (req.user.role !== 'super_admin' && role !== 'client' && isActive !== false) {
            const { maxUsers, currentUsers } = await getInstitutionUserLimits(req.institutionId);
            if (maxUsers > 0 && currentUsers >= maxUsers) {
                return res.status(403).json({
                    success: false,
                    limitReached: true,
                    currentUsers,
                    maxUsers,
                    message: `Limite de utilizadores atingido (${currentUsers}/${maxUsers}). Actualize o pacote de subscrição ou contacte o suporte para aumentar o limite.`
                });
            }
        }

        // Verificar se usuário já existe
        if (email) {
            const existingEmail = await User.findOne({ email });
            if (existingEmail) {
                return res.status(400).json({
                    success: false,
                    message: 'Conta já existe'
                });
            }
        }

        const matchCriteria = [{ phone }, { identityDocument }];
        const existingUser = await User.findOne({ $or: matchCriteria });

        if (existingUser) {
            return res.status(400).json({
                success: false,
                message: 'Já existe um utilizador com este telefone ou BI'
            });
        }

        const user = await User.create({
            name,
            email,
            phone,
            password,
            identityDocument: identityDocument || ('ID-' + Date.now() + Math.floor(Math.random() * 1000)),
            nuit: 'N/A-' + Date.now() + Math.floor(Math.random() * 1000),
            dateOfBirth: dateOfBirth || new Date('1990-01-01'),
            role,
            approvalLimit: approvalLimit !== undefined ? Number(approvalLimit) : undefined,
            customRole: customRole || undefined,
            isBlocked: isActive === false,
            isVerified: true,
            institution: req.institutionId,
            registeredBy: req.user._id,
            guarantor,
            professionalInfo,
            paymentNotificationEmail: paymentNotificationEmail !== undefined ? String(paymentNotificationEmail).trim().toLowerCase() : '',
            receivePaymentEmails: receivePaymentEmails !== undefined ? Boolean(receivePaymentEmails) : true
        });

        res.status(201).json({
            success: true,
            data: user.toJSON()
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao criar utilizador',
            error: error.message
        });
    }
};

// @desc    Atualizar utilizador
// @route   PUT /api/users/:id
// @access  Private (Admin/Owner)
export const updateUser = async (req, res) => {
    try {
        let user = await User.findById(req.params.id);

        if (!user) {
            return res.status(404).json({ success: false, message: 'Utilizador não encontrado' });
        }

        const userInstId = user.institution?._id || user.institution;
        if (req.user.role !== 'super_admin' && String(userInstId) !== String(req.institutionId)) {
            return res.status(403).json({ success: false, message: 'Sem permissão' });
        }

        // Impedir que manager/admin modifiquem owner/super_admin, ou que o utilizador auto-escale privilégios
        if (req.user.role !== 'super_admin') {
            if (user.role === 'super_admin' || (user.role === 'owner' && req.user.role !== 'owner')) {
                return res.status(403).json({ success: false, message: 'Sem permissão para alterar o proprietário da instituição.' });
            }
            if (String(user._id) === String(req.user._id) && req.user.role !== 'owner') {
                if (req.body.role && req.body.role !== user.role) {
                    return res.status(403).json({ success: false, message: 'Não pode alterar o seu próprio perfil de acesso.' });
                }
                if (req.body.approvalLimit !== undefined && Number(req.body.approvalLimit) !== user.approvalLimit) {
                    return res.status(403).json({ success: false, message: 'Não pode alterar o seu próprio limite de aprovação.' });
                }
            }
            if (req.body.role && req.user.role === 'manager' && ['owner', 'admin', 'super_admin'].includes(req.body.role)) {
                return res.status(403).json({ success: false, message: 'Gestores não podem promover utilizadores para Admin ou Owner.' });
            }
        }

        const { name, email, phone, role, isBlocked, password, guarantor, professionalInfo, identityDocument, paymentNotificationEmail, receivePaymentEmails, approvalLimit, customRole } = req.body;

        if (customRole) {
            const roleDoc = await Role.findById(customRole);
            if (!roleDoc || (req.user.role !== 'super_admin' && roleDoc.institution?.toString() !== String(userInstId || req.institutionId))) {
                return res.status(403).json({ success: false, message: 'Perfil personalizado inválido ou de outra instituição.' });
            }
        }

        const allValidRoles = ['agent', 'manager', 'admin', 'representative', 'supervisor', 'analyst', 'approver', 'financial', 'collector', 'support', 'auditor', 'client'];
        const nextRole = (role && allValidRoles.includes(role))
            ? role
            : user.role;
        const nextIsBlocked = isBlocked !== undefined ? isBlocked : user.isBlocked;
        const wasCounted = !['client', 'super_admin'].includes(user.role) && user.isBlocked !== true;
        const willBeCounted = !['client', 'super_admin'].includes(nextRole) && nextIsBlocked !== true;

        if (req.user.role !== 'super_admin' && !wasCounted && willBeCounted) {
            const { maxUsers, currentUsers } = await getInstitutionUserLimits(userInstId || req.institutionId);
            if (maxUsers > 0 && currentUsers >= maxUsers) {
                return res.status(403).json({
                    success: false,
                    limitReached: true,
                    currentUsers,
                    maxUsers,
                    message: `Limite de utilizadores atingido (${currentUsers}/${maxUsers}). Actualize o pacote de subscrição ou contacte o suporte para aumentar o limite.`
                });
            }
        }

        if (email && email !== user.email) {
            const existingEmail = await User.findOne({ email });
            if (existingEmail) {
                return res.status(400).json({ success: false, message: 'Conta já existe' });
            }
        }

        user.name = name || user.name;
        user.email = email || user.email;
        user.phone = phone || user.phone;
        user.isBlocked = isBlocked !== undefined ? isBlocked : user.isBlocked;
        if (identityDocument) user.identityDocument = identityDocument;
        if (paymentNotificationEmail !== undefined) {
            user.paymentNotificationEmail = String(paymentNotificationEmail || '').trim().toLowerCase();
        }
        if (receivePaymentEmails !== undefined) {
            user.receivePaymentEmails = Boolean(receivePaymentEmails);
        }
        if (approvalLimit !== undefined) {
            user.approvalLimit = Number(approvalLimit);
        }
        if (customRole !== undefined) {
            user.customRole = customRole || null;
        }

        if (role && allValidRoles.includes(role)) {
            user.role = role;
        }
        
        if (guarantor) {
            user.guarantor = guarantor;
        }
        
        if (professionalInfo) {
            user.professionalInfo = professionalInfo;
        }

        if (password) {
            user.password = password; // pre-save hook fará o hash
        }

        await user.save();

        res.json({
            success: true,
            data: user.toJSON()
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao atualizar utilizador',
            error: error.message
        });
    }
};

// @desc    Eliminar utilizador
// @route   DELETE /api/users/:id
// @access  Private (Admin/Owner)
export const deleteUser = async (req, res) => {
    try {
        const user = await User.findById(req.params.id);

        if (!user) {
            return res.status(404).json({ success: false, message: 'Utilizador não encontrado' });
        }

        const userInstId = user.institution?._id || user.institution;
        if (req.user.role !== 'super_admin' && String(userInstId) !== String(req.institutionId)) {
            return res.status(403).json({ success: false, message: 'Sem permissão' });
        }

        if (user._id.toString() === req.user._id.toString()) {
            return res.status(400).json({ success: false, message: 'Não pode eliminar o seu próprio utilizador' });
        }

        if (req.user.role !== 'super_admin' && (user.role === 'owner' || user.role === 'super_admin')) {
            return res.status(403).json({ success: false, message: 'Sem permissão para eliminar este utilizador' });
        }

        const [linkedCredits, linkedPayments] = await Promise.all([
            Credit.countDocuments({ $or: [{ client: user._id }, { agent: user._id }, { createdBy: user._id }, { approvedBy: user._id }] }),
            Payment.countDocuments({ $or: [{ client: user._id }, { confirmedBy: user._id }] })
        ]);

        if (linkedCredits > 0 || linkedPayments > 0) {
            user.isBlocked = true;
            user.tokenVersion = (user.tokenVersion || 0) + 1;
            await user.save();
            return res.json({
                success: true,
                softDeleted: true,
                message: 'Utilizador possui histórico financeiro e foi desactivado/bloqueado para preservar auditoria.'
            });
        }

        await User.findByIdAndDelete(req.params.id);

        res.json({
            success: true,
            message: 'Utilizador eliminado'
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao eliminar utilizador',
            error: error.message
        });
    }
};

// @desc    Eliminar múltiplos utilizadores (Batch delete)
// @route   POST /api/users/batch-delete
// @access  Private (Admin/Owner/SuperAdmin)
export const deleteUsersBatch = async (req, res) => {
    try {
        const { userIds } = req.body;
        if (!Array.isArray(userIds) || userIds.length === 0) {
            return res.status(400).json({ success: false, message: 'Nenhum utilizador selecionado para eliminação.' });
        }

        // Não permitir que o próprio utilizador logado seja eliminado
        const currentUserIdStr = req.user._id.toString();
        const validIds = userIds.filter(id => String(id) !== currentUserIdStr);

        if (validIds.length === 0) {
            return res.status(400).json({ success: false, message: 'Não pode eliminar o seu próprio utilizador.' });
        }

        // Construir query de segurança de acordo com o papel e instituição
        const query = { _id: { $in: validIds } };
        if (req.user.role !== 'super_admin') {
            query.institution = req.institutionId;
            query.role = { $nin: ['super_admin'] }; // Admins normais não podem apagar super_admin
        }

        const usersToDelete = await User.find(query).select('_id name email role');
        if (usersToDelete.length === 0) {
            return res.status(404).json({ success: false, message: 'Nenhum utilizador elegível para eliminação foi encontrado.' });
        }

        const idsToDelete = usersToDelete.map(u => u._id);
        const result = await User.deleteMany({ _id: { $in: idsToDelete } });

        res.json({
            success: true,
            message: `${result.deletedCount} utilizador(es) eliminado(s) com sucesso.`,
            deletedCount: result.deletedCount,
            deletedUsers: usersToDelete
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao eliminar utilizadores em lote.',
            error: error.message
        });
    }
};

// @desc    Resetar password de um utilizador para a senha padrão ('password123')
// @route   POST /api/users/:id/reset-password
// @access  Private (Admin/Owner/SuperAdmin)
export const resetUserPassword = async (req, res) => {
    const DEFAULT_RESET_PASSWORD = 'password123';
    try {
        const user = await User.findById(req.params.id).select('+password');

        if (!user) {
            return res.status(404).json({ success: false, message: 'Utilizador não encontrado' });
        }

        const userInstId = user.institution?._id || user.institution;
        if (req.user.role !== 'super_admin' && String(userInstId) !== String(req.institutionId)) {
            return res.status(403).json({ success: false, message: 'Sem permissão' });
        }

        if (user._id.toString() === req.user._id.toString()) {
            return res.status(400).json({ success: false, message: 'Não pode resetar a sua própria password por esta ação.' });
        }

        if (req.user.role !== 'super_admin' && user.role === 'super_admin') {
            return res.status(403).json({ success: false, message: 'Sem permissão para resetar a password deste utilizador' });
        }

        if (req.user.role === 'admin' && user.role === 'owner') {
            return res.status(403).json({ success: false, message: 'Sem permissão para resetar a password do proprietário' });
        }

        user.password = DEFAULT_RESET_PASSWORD;
        user.mustChangePassword = true;
        user.tokenVersion = (user.tokenVersion || 0) + 1;
        user.resetPasswordToken = null;
        user.resetPasswordExpires = null;
        await user.save();

        res.json({
            success: true,
            message: `Password de "${user.name}" redefinida com sucesso para "${DEFAULT_RESET_PASSWORD}". No próximo acesso será solicitada a alteração da senha.`,
            defaultPassword: DEFAULT_RESET_PASSWORD,
            user: {
                _id: user._id,
                name: user.name,
                email: user.email,
                mustChangePassword: true
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao resetar password do utilizador',
            error: error.message
        });
    }
};
