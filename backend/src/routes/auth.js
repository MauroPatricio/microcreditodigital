import express from 'express';
import crypto from 'crypto';
import User from '../models/User.js';
import Institution from '../models/Institution.js';
import Credit from '../models/Credit.js';
import Notification from '../models/Notification.js';
import { getOrInitPlatformConfig } from '../models/PlatformConfig.js';
import { protect, authorize, generateToken, generateRefreshToken, verifyRefreshToken } from '../middleware/auth.js';
import { registerValidation, loginValidation, validate } from '../middleware/validation.js';
import { auditAction } from '../middleware/auditMiddleware.js';
import multer from 'multer';
import upload from '../middleware/uploadMiddleware.js';
import emailService, { escapeHtml } from '../services/emailService.js';
import { getUnverifiedAccountStatus, UNVERIFIED_GRACE_DAYS } from '../utils/accountVerificationHelper.js';
import { notifyInstitutionActivity } from '../services/institutionActivityNotifier.js';

const router = express.Router();

// Middleware com tratamento explicativo de erros de upload de logo (tamanho, formato)
const handleLogoUpload = (req, res, next) => {
    upload.single('logo')(req, res, (err) => {
        if (err) {
            if (err instanceof multer.MulterError) {
                if (err.code === 'LIMIT_FILE_SIZE') {
                    return res.status(400).json({
                        success: false,
                        message: 'O arquivo da logomarca excede o limite máximo permitido de 5 MB. Por favor, comprima ou envie uma imagem menor.'
                    });
                }
                return res.status(400).json({
                    success: false,
                    message: `Erro no upload da logomarca: ${err.message}`
                });
            }
            return res.status(400).json({
                success: false,
                message: err.message || 'Erro ao processar o upload da imagem.'
            });
        }
        next();
    });
};


// @route   POST /api/auth/register
// @desc    Registrar novo usuário (Cliente ou Owner)
// @access  Public
router.post('/register', handleLogoUpload, auditAction('User', 'register', 'high'), registerValidation, validate, async (req, res) => {
    try {
        const {
            name, email, phone, password, identityDocument,
            dateOfBirth, address, role, institutionId,
            institutionName, institutionNuit, // Apenas para Owners
            nuit, professionalInfo, businessInfo, references, onboardingStep,
            guarantor, termsAccepted, termsVersion
        } = req.body;

        const userRole = role === 'owner' ? 'owner' : 'client';

        if (userRole === 'owner' && process.env.ALLOW_PUBLIC_OWNER_REGISTER === 'false') {
            return res.status(403).json({
                success: false,
                message: 'O registo público de instituições encontra-se desactivado. Contacte a administração.'
            });
        }

        // Verificar se usuário já existe
        if (email) {
            const existingEmail = await User.findOne({ email });
            if (existingEmail) {
                return res.status(400).json({
                    success: false,
                    message: 'Este email já está registado. Por favor, use outro email ou faça login.'
                });
            }
        }

        if (phone) {
            const existingPhone = await User.findOne({ phone });
            if (existingPhone) {
                return res.status(400).json({
                    success: false,
                    message: 'Este número de telefone já está registado. Por favor, use outro número ou faça login.'
                });
            }
        }

        if (identityDocument) {
            const existingDoc = await User.findOne({ identityDocument });
            if (existingDoc) {
                return res.status(400).json({
                    success: false,
                    message: 'Este número de BI já está registado no sistema.'
                });
            }
        }

        // Criar usuário
        const user = new User({
            name,
            email,
            phone,
            password,
            identityDocument,
            nuit,
            dateOfBirth,
            address,
            role: userRole,
            professionalInfo,
            businessInfo,
            references,
            guarantor,
            onboardingStep: onboardingStep || 1,
            ...(termsAccepted !== undefined ? {
                termsAccepted: Boolean(termsAccepted),
                termsAcceptedAt: termsAccepted ? new Date() : null,
                termsVersion: termsVersion || '1.0'
            } : {})
        });

        // Se for Owner, criar instituição
        if (userRole === 'owner') {
            if (!institutionName || !institutionNuit) {
                return res.status(400).json({
                    success: false,
                    message: 'Dados da instituição são obrigatórios para Owner'
                });
            }

            const trialExpiresAt = new Date();
            trialExpiresAt.setDate(trialExpiresAt.getDate() + 7);

            const institutionData = {
                name: institutionName,
                nuit: institutionNuit,
                email: email,
                owner: user._id,
                subscription: {
                    plan: 'trial',
                    packageName: 'Período Experimental (7 Dias)',
                    status: 'active',
                    expiresAt: trialExpiresAt
                }
            };

            if (req.file) {
                // Configurar o logoUrl no appearance settings
                institutionData.settings = {
                    appearance: {
                        logoUrl: `/uploads/logos/${req.file.filename}`
                    }
                };
            }

            const institution = await Institution.create(institutionData);

            user.institution = institution._id;
        } else if (userRole === 'client' && institutionId) {
            // Se for Cliente e enviou um institutionId, verificar se existe
            const institution = await Institution.findById(institutionId);
            if (!institution || !institution.isActive) {
                return res.status(400).json({
                    success: false,
                    message: 'A instituição selecionada é inválida ou inativa'
                });
            }
            user.institution = institution._id;
        }

        await user.save();

        // Se for novo cliente de uma instituição, atualizar painel em tempo real e notificar proprietário + email configurado
        if (userRole === 'client' && user.institution) {
            notifyInstitutionActivity({
                institutionId: user.institution,
                eventType: 'client_registered',
                notificationType: 'general',
                title: 'Novo Cliente Registado',
                message: `O cliente ${user.name} (${user.phone || user.email || 'sem contacto'}) acabou de criar conta.`,
                link: '/clients',
                client: user,
                detailsRows: [
                    { label: 'Nome do Cliente', value: user.name },
                    { label: 'Telefone', value: user.phone || '—' },
                    { label: 'Email', value: user.email || '—' },
                    { label: 'Nº do BI', value: user.identityDocument || 'Pendente' },
                    { label: 'Origem', value: 'Registo na Aplicação / Web' },
                ],
            });
        }

        // Se for nova instituição registada por owner, notificar Super Admins (email configurado + in-app)
        if (userRole === 'owner' && user.institution) {
            (async () => {
                try {
                    const [inst, platformConfig, superAdmins] = await Promise.all([
                        Institution.findById(user.institution),
                        getOrInitPlatformConfig().catch(() => null),
                        User.find({ role: 'super_admin', isBlocked: { $ne: true } }).select('_id email paymentNotificationEmail receivePaymentEmails'),
                    ]);
                    if (Array.isArray(superAdmins) && superAdmins.length > 0 && inst) {
                        await Promise.all(
                            superAdmins.map((sa) =>
                                Notification.create({
                                    user: sa._id,
                                    institution: inst._id,
                                    type: 'general',
                                    title: 'Nova Instituição Cadastrada',
                                    message: `A instituição ${inst.name} acabou de se cadastrar (Responsável: ${user.name}).`,
                                    metadata: { institutionId: inst._id, link: '/superadmin-subscriptions' },
                                }).catch(() => {})
                            )
                        );
                    }
                    const saEmails = (superAdmins || [])
                        .filter((sa) => sa.receivePaymentEmails !== false)
                        .map((sa) => sa.paymentNotificationEmail || sa.email)
                        .filter(Boolean);
                    if (inst) {
                        await emailService.sendNewInstitutionAlert({
                            institution: inst,
                            owner: user,
                            platformConfig,
                            extraRecipients: saEmails,
                        });
                    }
                } catch (alertErr) {
                    console.error('[Register] Falha ao enviar alerta de nova instituição:', alertErr.message);
                }
            })();
        }

        // Popular as instituições para retornar no payload
        await user.populate('institution');
        await user.populate('activeInstitution');

        // Gerar tokens
        const token = generateToken(user._id, user.tokenVersion || 0);
        const refreshToken = generateRefreshToken(user._id, user.tokenVersion || 0);

        res.status(201).json({
            success: true,
            message: userRole === 'owner' ? 'Instituição e Owner registrados com sucesso' : 'Usuário registrado com sucesso',
            data: {
                user: user.toJSON(),
                token,
                refreshToken
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao registrar usuário',
            error: error.message
        });
    }
});

// @route   POST /api/auth/login
// @desc    Login de usuário
// @access  Public
router.post('/login', auditAction('User', 'login', 'medium'), loginValidation, validate, async (req, res) => {
    try {
        const { email, password, isMobile, twoFactorToken } = req.body;

        if (typeof email !== 'string' || typeof password !== 'string') {
            return res.status(400).json({
                success: false,
                message: 'Credenciais inválidas'
            });
        }

        const loginIdentifier = email.trim();

        // Buscar usuário com senha e segredo 2FA (por email ou por telefone)
        const user = await User.findOne({
            $or: [
                { email: loginIdentifier.toLowerCase() },
                { phone: loginIdentifier }
            ]
        }).select('+password +twoFactorSecret').populate('institution').populate('activeInstitution').populate('customRole');

        if (!user) {
            return res.status(401).json({
                success: false,
                message: 'Credenciais inválidas'
            });
        }

        // Verificar senha
        const isMatch = await user.comparePassword(password);

        if (!isMatch) {
            return res.status(401).json({
                success: false,
                message: 'Credenciais inválidas'
            });
        }

        // Verificar 2FA
        if (user.isTwoFactorEnabled) {
            if (!twoFactorToken) {
                return res.json({
                    success: true,
                    require2FA: true,
                    message: 'Autenticação de Dois Fatores obrigatória'
                });
            }

            const speakeasy = await import('speakeasy');
            const verified = speakeasy.default.totp.verify({
                secret: user.twoFactorSecret,
                encoding: 'base32',
                token: twoFactorToken
            });

            if (!verified) {
                return res.status(401).json({
                    success: false,
                    message: 'Código 2FA inválido ou expirado'
                });
            }
        }

        // Verificar se usuário está bloqueado
        if (user.isBlocked) {
            return res.status(403).json({
                success: false,
                message: 'Usuário bloqueado. Contate o suporte.'
            });
        }

        // Verificar se a conta foi inativada (ex.: após 7 dias sem validação)
        if (user.isActive === false) {
            return res.status(403).json({
                success: false,
                accountInactivated: true,
                message: user.inactivationReason || `A sua conta foi inativada por não ter sido validada no prazo de ${UNVERIFIED_GRACE_DAYS} dias.`
            });
        }

        const unverifiedWarning = getUnverifiedAccountStatus(user);
        if (unverifiedWarning?.expired) {
            const reason = `Conta inativada automaticamente por não ter sido validada no prazo de ${UNVERIFIED_GRACE_DAYS} dias.`;
            user.isActive = false;
            user.inactivatedAt = new Date();
            user.inactivationReason = reason;
            await user.save();
            return res.status(403).json({
                success: false,
                accountInactivated: true,
                message: reason
            });
        }

        const { DEFAULT_ROLE_PERMISSIONS, resolveInstitutionFeatures } = await import('../middleware/rbac.js');
        const { ALL_FEATURE_CODES } = await import('../config/packageFeatures.js');

        const currentInstitution = user.activeInstitution || user.institution;
        const effectiveFeatures = user.role === 'super_admin'
            ? ALL_FEATURE_CODES
            : await resolveInstitutionFeatures(currentInstitution);

        // Restrição de Acesso Mobile baseada nas funcionalidades do pacote contratado
        if (isMobile && user.role !== 'super_admin') {
            if (!effectiveFeatures.includes('mobile_app') && !effectiveFeatures.includes('*')) {
                return res.status(403).json({
                    success: false,
                    message: 'O seu pacote actual não inclui acesso à aplicação móvel. Use a plataforma Web ou contacte a Nhiquela para actualizar o seu pacote.'
                });
            }
        }

        // Atualizar último login
        user.lastLogin = new Date();
        await user.save();

        // Gerar tokens
        const token = generateToken(user._id, user.tokenVersion || 0);
        const refreshToken = generateRefreshToken(user._id, user.tokenVersion || 0);

        const userData = user.toJSON();
        if (user.role === 'super_admin') {
            userData.effectivePermissions = ['*'];
        } else if (user.customRole && user.customRole.permissions) {
            userData.effectivePermissions = user.customRole.permissions;
        } else {
            userData.effectivePermissions = DEFAULT_ROLE_PERMISSIONS[user.role] || [];
        }
        userData.effectiveFeatures = effectiveFeatures;
        userData.mustChangePassword = Boolean(user.mustChangePassword);
        if (unverifiedWarning) {
            userData.unverifiedWarning = unverifiedWarning;
        }

        res.json({
            success: true,
            message: 'Login realizado com sucesso',
            data: {
                user: userData,
                token,
                refreshToken,
                mustChangePassword: Boolean(user.mustChangePassword)
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao fazer login',
            error: error.message
        });
    }
});

// @route   POST /api/auth/refresh
// @desc    Refresh access token
// @access  Public
router.post('/refresh', async (req, res) => {
    try {
        const { refreshToken } = req.body;

        if (!refreshToken || typeof refreshToken !== 'string') {
            return res.status(400).json({
                success: false,
                message: 'Refresh token não fornecido'
            });
        }

        // Verificar refresh token
        const decoded = verifyRefreshToken(refreshToken);

        if (!decoded) {
            return res.status(401).json({
                success: false,
                message: 'Refresh token inválido ou expirado'
            });
        }

        const user = await User.findById(decoded.id);
        if (!user || user.isBlocked) {
            return res.status(401).json({
                success: false,
                message: 'Utilizador inválido ou bloqueado'
            });
        }

        if (decoded.tv !== undefined && (user.tokenVersion || 0) !== decoded.tv) {
            return res.status(401).json({
                success: false,
                message: 'Sessão revogada. Faça login novamente.'
            });
        }

        // Gerar novo access token
        const token = generateToken(user._id, user.tokenVersion || 0);

        res.json({
            success: true,
            data: {
                token
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao renovar token',
            error: error.message
        });
    }
});

// @route   GET /api/auth/me
// @desc    Obter usuário atual
// @access  Private
router.get('/me', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id)
            .populate('documents')
            .populate('institution')
            .populate('activeInstitution')
            .populate('customRole');

        const userData = user.toJSON();

        const { DEFAULT_ROLE_PERMISSIONS, resolveInstitutionFeatures } = await import('../middleware/rbac.js');
        const { ALL_FEATURE_CODES } = await import('../config/packageFeatures.js');

        // Calcular permissões efetivas do utilizador
        let effectivePermissions = [];
        if (user.role === 'super_admin') {
            effectivePermissions = ['*'];
        } else if (user.customRole && user.customRole.permissions) {
            effectivePermissions = user.customRole.permissions;
        } else {
            effectivePermissions = DEFAULT_ROLE_PERMISSIONS[user.role] || [];
        }

        const activeInst = user.activeInstitution || user.institution;
        const effectiveFeatures = user.role === 'super_admin'
            ? ALL_FEATURE_CODES
            : await resolveInstitutionFeatures(activeInst);

        userData.effectivePermissions = effectivePermissions;
        userData.effectiveFeatures = effectiveFeatures;
        const unverifiedWarning = getUnverifiedAccountStatus(user);
        if (unverifiedWarning) {
            userData.unverifiedWarning = unverifiedWarning;
        }

        res.json({
            success: true,
            data: {
                user: userData
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao obter dados do usuário',
            error: error.message
        });
    }
});

// @route   DELETE /api/auth/me
// @desc    Desativar conta do usuário atual (Soft Delete)
// @access  Private
router.delete('/me', protect, auditAction('User', 'delete_account', 'critical'), async (req, res) => {
    try {
        const { password } = req.body || {};
        const user = await User.findById(req.user._id).select('+password');
        if (!user) {
            return res.status(404).json({ success: false, message: 'Usuário não encontrado' });
        }

        if (!password) {
            return res.status(400).json({
                success: false,
                message: 'É obrigatório confirmar a sua senha actual para desactivar a conta.'
            });
        }

        const isMatch = await user.comparePassword(password);
        if (!isMatch) {
            return res.status(401).json({
                success: false,
                message: 'Senha incorrecta.'
            });
        }

        const blockingCredits = await Credit.countDocuments({
            client: user._id,
            status: { $in: ['pending', 'submitted', 'under_analysis', 'under_review', 'approved', 'active', 'overdue', 'defaulted'] }
        });

        if (blockingCredits > 0) {
            return res.status(400).json({
                success: false,
                message: 'Não é possível desactivar a conta enquanto existirem pedidos em curso ou créditos activos/em atraso.'
            });
        }

        user.isBlocked = true;
        user.tokenVersion = (user.tokenVersion || 0) + 1;
        await user.save();

        res.json({
            success: true,
            message: 'Conta desativada com sucesso'
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao desativar conta',
            error: process.env.NODE_ENV === 'production' ? undefined : error.message
        });
    }
});

// @route   POST /api/auth/forgot-password
// @desc    Request password reset
// @access  Public
router.post('/forgot-password', async (req, res) => {
    try {
        const { email } = req.body;

        if (!email || typeof email !== 'string') {
            return res.status(400).json({
                success: false,
                message: 'Email é obrigatório'
            });
        }

        const cleanEmail = email.trim().toLowerCase();
        const user = await User.findOne({ email: cleanEmail });

        if (!user) {
            // Por segurança, não revelar se o usuário existe
            return res.json({
                success: true,
                message: 'Se o email existir, você receberá instruções para redefinir a senha'
            });
        }

        // Gerar token de reset aleatório e armazenar apenas o hash SHA-256 na BD
        const resetToken = crypto.randomBytes(32).toString('hex');
        const resetTokenHash = crypto.createHash('sha256').update(resetToken).digest('hex');

        user.resetPasswordToken = resetTokenHash;
        user.resetPasswordExpires = Date.now() + 3600000; // 1 hora
        await user.save();

        // Enviar email com o link de recuperação
        const clientUrl = process.env.CLIENT_URL || 'http://localhost:5173';
        const resetLink = `${clientUrl}/reset-password/${resetToken}`;

        try {
            await emailService.sendEmail(
                user.email,
                'Recuperação de Palavra-passe - Microcrédito Digital',
                `
                <h2>Olá, ${escapeHtml(user.name)}</h2>
                <p>Recebemos um pedido para redefinir a palavra-passe da sua conta.</p>
                <p>Clique no botão ou link abaixo para prosseguir:</p>
                <p style="margin: 20px 0;">
                    <a href="${resetLink}" style="background-color: #3b82f6; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">
                        Redefinir Palavra-passe
                    </a>
                </p>
                <p>Ou copie e cole o seguinte link no seu navegador:</p>
                <p><a href="${resetLink}">${resetLink}</a></p>
                <p><small>Este link é válido por 1 hora. Se não solicitou esta redefinição, por favor ignore este email.</small></p>
                <br/>
                <p>Com os melhores cumprimentos,<br/>A Equipa do Microcrédito Digital</p>
                `
            );
        } catch (emailErr) {
            console.error('Erro ao enviar email de reset de senha:', emailErr.message);
        }

        res.json({
            success: true,
            message: 'Se o email existir, você receberá instruções para redefinir a senha'
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao processar solicitação',
            error: process.env.NODE_ENV === 'production' ? undefined : error.message
        });
    }
});

// @route   POST /api/auth/reset-password/:token
// @desc    Reset password with token
// @access  Public
router.post('/reset-password/:token', async (req, res) => {
    try {
        const { token } = req.params;
        const { password } = req.body;

        if (!password || typeof password !== 'string') {
            return res.status(400).json({
                success: false,
                message: 'Nova senha é obrigatória'
            });
        }

        if (password.length < 6) {
            return res.status(400).json({
                success: false,
                message: 'A senha deve ter no mínimo 6 caracteres'
            });
        }

        const hashedToken = crypto.createHash('sha256').update(String(token)).digest('hex');

        // Buscar usuário com token válido (com suporte a hash e fallback legado)
        const user = await User.findOne({
            $or: [
                { resetPasswordToken: hashedToken },
                { resetPasswordToken: String(token) }
            ],
            resetPasswordExpires: { $gt: Date.now() }
        }).select('+password +resetPasswordToken');

        if (!user) {
            return res.status(400).json({
                success: false,
                message: 'Token inválido ou expirado'
            });
        }

        // Atualizar senha e revogar tokens anteriores
        user.password = password;
        user.resetPasswordToken = null;
        user.resetPasswordExpires = null;
        user.mustChangePassword = false;
        user.tokenVersion = (user.tokenVersion || 0) + 1;
        await user.save();

        res.json({
            success: true,
            message: 'Senha redefinida com sucesso'
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao redefinir senha',
            error: process.env.NODE_ENV === 'production' ? undefined : error.message
        });
    }
});

// @route   POST /api/auth/first-access-change-password
// @desc    Definir nova senha no primeiro acesso após reset
// @access  Private (usuário autenticado via Bearer token ou temp token)
router.post('/first-access-change-password', protect, async (req, res) => {
    try {
        const { newPassword, confirmPassword } = req.body;

        if (!newPassword || !confirmPassword) {
            return res.status(400).json({
                success: false,
                message: 'Por favor, informe a nova senha e a confirmação.'
            });
        }

        if (newPassword.length < 6) {
            return res.status(400).json({
                success: false,
                message: 'A nova senha deve ter no mínimo 6 caracteres.'
            });
        }

        if (newPassword === 'Password123') {
            return res.status(400).json({
                success: false,
                message: 'Por motivos de segurança, a nova senha não pode ser a senha padrão "Password123". Escolha uma senha pessoal diferente.'
            });
        }

        if (newPassword !== confirmPassword) {
            return res.status(400).json({
                success: false,
                message: 'A confirmação de senha não coincide com a nova senha digitada.'
            });
        }

        const user = await User.findById(req.user._id).select('+password').populate('institution').populate('activeInstitution').populate('customRole');
        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'Utilizador não encontrado.'
            });
        }

        // Atualizar senha e remover obrigatoriedade de troca
        user.password = newPassword;
        user.mustChangePassword = false;
        user.tokenVersion = (user.tokenVersion || 0) + 1;
        await user.save();

        // Gerar novos tokens
        const token = generateToken(user._id, user.tokenVersion);
        const refreshToken = generateRefreshToken(user._id, user.tokenVersion);

        const userData = user.toJSON();
        userData.mustChangePassword = false;

        const { DEFAULT_ROLE_PERMISSIONS, resolveInstitutionFeatures } = await import('../middleware/rbac.js');
        const { ALL_FEATURE_CODES } = await import('../config/packageFeatures.js');

        const currentInstitution = user.activeInstitution || user.institution;
        const effectiveFeatures = user.role === 'super_admin'
            ? ALL_FEATURE_CODES
            : await resolveInstitutionFeatures(currentInstitution);

        if (user.role === 'super_admin') {
            userData.effectivePermissions = ['*'];
        } else if (user.customRole && user.customRole.permissions) {
            userData.effectivePermissions = user.customRole.permissions;
        } else {
            userData.effectivePermissions = DEFAULT_ROLE_PERMISSIONS[user.role] || [];
        }
        userData.effectiveFeatures = effectiveFeatures;

        res.json({
            success: true,
            message: 'Palavra-passe alterada com sucesso! Bem-vindo ao sistema.',
            data: {
                user: userData,
                token,
                refreshToken,
                mustChangePassword: false
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao redefinir a palavra-passe',
            error: error.message
        });
    }
});

// @route   POST /api/auth/logout
// @desc    Logout (invalidar token)
// @access  Private
router.post('/logout', protect, async (req, res) => {
    try {
        await User.findByIdAndUpdate(req.user._id, { $inc: { tokenVersion: 1 } });
        res.json({
            success: true,
            message: 'Logout realizado com sucesso'
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao fazer logout',
            error: error.message
        });
    }
});

// @route   GET /api/auth/users
// @desc    Obter usuários filtrados (ex: por role)
// @access  Private (Manager/Owner)
router.get('/users', protect, authorize('manager', 'owner', 'super_admin'), async (req, res) => {
    try {
        const { role } = req.query;
        let query = { institution: req.institutionId };

        if (role) {
            query.role = role;
        }

        const users = await User.find(query).select('-password');

        res.json({
            success: true,
            data: users
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao buscar usuários',
            error: error.message
        });
    }
});

// @route   PUT /api/auth/push-token
// @desc    Update push token for the current user
// @access  Private
router.put('/push-token', protect, async (req, res) => {
    try {
        const { pushToken } = req.body;
        
        if (!pushToken) {
            return res.status(400).json({
                success: false,
                message: 'Push token é obrigatório'
            });
        }

        const user = await User.findById(req.user._id);
        if (!user) {
            return res.status(404).json({ success: false, message: 'Usuário não encontrado' });
        }

        user.pushToken = pushToken;
        await user.save();

        res.json({
            success: true,
            message: 'Push token atualizado com sucesso'
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao atualizar push token',
            error: error.message
        });
    }
});

// @route   GET /api/auth/2fa/generate
// @desc    Generate 2FA secret and QR code
// @access  Private
router.get('/2fa/generate', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id);
        if (!user) {
            return res.status(404).json({ success: false, message: 'Utilizador não encontrado' });
        }
        if (user.isTwoFactorEnabled) {
            return res.status(400).json({
                success: false,
                message: 'A autenticação 2FA já está activa. Desactive-a primeiro antes de gerar um novo segredo.'
            });
        }

        const speakeasy = await import('speakeasy');
        const qrcode = await import('qrcode');

        const secret = speakeasy.default.generateSecret({
            name: `MicrocreditoDigital (${req.user.email || req.user.phone})`
        });

        // Atualiza o secret no user temporariamente, ainda não ativo
        user.twoFactorSecret = secret.base32;
        await user.save();

        qrcode.default.toDataURL(secret.otpauth_url, (err, data_url) => {
            if (err) throw err;
            res.json({
                success: true,
                data: {
                    secret: secret.base32,
                    qrcode: data_url
                }
            });
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao gerar 2FA',
            error: error.message
        });
    }
});

// @route   POST /api/auth/2fa/enable
// @desc    Enable 2FA with token
// @access  Private
router.post('/2fa/enable', protect, async (req, res) => {
    try {
        const { token } = req.body;
        const user = await User.findById(req.user._id).select('+twoFactorSecret');

        if (!user.twoFactorSecret) {
            return res.status(400).json({ success: false, message: '2FA não foi gerado' });
        }

        const speakeasy = await import('speakeasy');
        const verified = speakeasy.default.totp.verify({
            secret: user.twoFactorSecret,
            encoding: 'base32',
            token: token
        });

        if (verified) {
            user.isTwoFactorEnabled = true;
            await user.save();
            res.json({ success: true, message: '2FA ativado com sucesso' });
        } else {
            res.status(400).json({ success: false, message: 'Código 2FA inválido' });
        }
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao ativar 2FA',
            error: error.message
        });
    }
});

// @route   POST /api/auth/2fa/disable
// @desc    Disable 2FA
// @access  Private
router.post('/2fa/disable', protect, async (req, res) => {
    try {
        const { token, password } = req.body;
        const user = await User.findById(req.user._id).select('+password +twoFactorSecret');

        // Requer password para desativar
        const isMatch = await user.comparePassword(password);
        if (!isMatch) {
            return res.status(401).json({ success: false, message: 'Senha incorreta' });
        }

        // Verifica o código atual do 2FA
        const speakeasy = await import('speakeasy');
        const verified = speakeasy.default.totp.verify({
            secret: user.twoFactorSecret,
            encoding: 'base32',
            token: token
        });

        if (verified) {
            user.isTwoFactorEnabled = false;
            user.twoFactorSecret = null;
            await user.save();
            res.json({ success: true, message: '2FA desativado com sucesso' });
        } else {
            res.status(400).json({ success: false, message: 'Código 2FA inválido' });
        }
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao desativar 2FA',
            error: error.message
        });
    }
});

export default router;
