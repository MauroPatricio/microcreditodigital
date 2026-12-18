import Role from '../models/Role.js';
import User from '../models/User.js';
import SubscriptionPackage from '../models/SubscriptionPackage.js';
import {
    ALL_FEATURE_CODES,
    DEFAULT_FEATURES_BY_LEGACY_PLAN,
    PREMIUM_PLAN_SLUGS,
} from '../config/packageFeatures.js';

// Catálogo Mestre de Permissões
export const PERMISSIONS_CATALOG = [
    {
        module: 'clientes',
        name: 'Clientes',
        actions: [
            { code: 'clientes.view', name: 'Visualizar Clientes' },
            { code: 'clientes.create', name: 'Registar Cliente' },
            { code: 'clientes.edit', name: 'Editar Cliente' },
            { code: 'clientes.delete', name: 'Eliminar Cliente' },
            { code: 'clientes.history', name: 'Ver Histórico do Cliente' }
        ]
    },
    {
        module: 'creditos',
        name: 'Créditos e Solicitações',
        actions: [
            { code: 'creditos.view', name: 'Visualizar Créditos' },
            { code: 'creditos.create', name: 'Criar Solicitação' },
            { code: 'creditos.analyze', name: 'Analisar Crédito' },
            { code: 'creditos.recommend', name: 'Recomendar Aprovação/Rejeição' },
            { code: 'creditos.approve', name: 'Aprovar Crédito' },
            { code: 'creditos.reject', name: 'Rejeitar Crédito' },
            { code: 'creditos.disburse', name: 'Desembolsar Crédito' },
            { code: 'creditos.cancel', name: 'Cancelar Crédito' }
        ]
    },
    {
        module: 'pagamentos',
        name: 'Pagamentos e Tesouraria',
        actions: [
            { code: 'pagamentos.view', name: 'Visualizar Pagamentos' },
            { code: 'pagamentos.create', name: 'Registar Pagamento' },
            { code: 'pagamentos.reconcile', name: 'Conciliar Pagamentos' },
            { code: 'pagamentos.delete', name: 'Anular Pagamento' }
        ]
    },
    {
        module: 'cobrancas',
        name: 'Gestão de Cobranças',
        actions: [
            { code: 'cobrancas.view', name: 'Visualizar Carteira de Cobranças' },
            { code: 'cobrancas.contact', name: 'Registar Contacto' },
            { code: 'cobrancas.negotiate', name: 'Registar Promessa/Renegociação' },
            { code: 'cobrancas.payment', name: 'Receber Pagamento de Cobrança' }
        ]
    },
    {
        module: 'relatorios',
        name: 'Relatórios e Métricas',
        actions: [
            { code: 'relatorios.view', name: 'Consultar Relatórios' },
            { code: 'relatorios.export', name: 'Exportar Relatórios (PDF/Excel)' }
        ]
    },
    {
        module: 'utilizadores',
        name: 'Utilizadores e Roles',
        actions: [
            { code: 'utilizadores.view', name: 'Visualizar Utilizadores' },
            { code: 'utilizadores.create', name: 'Criar Utilizador' },
            { code: 'utilizadores.edit', name: 'Editar Utilizador' },
            { code: 'utilizadores.block', name: 'Bloquear/Desbloquear Utilizador' },
            { code: 'roles.view', name: 'Visualizar Perfis/Roles' },
            { code: 'roles.manage', name: 'Gerir Perfis e Permissões' }
        ]
    },
    {
        module: 'auditoria',
        name: 'Auditoria e Segurança',
        actions: [
            { code: 'auditoria.view', name: 'Visualizar Audit Logs' },
            { code: 'configuracoes.view', name: 'Visualizar Configurações' },
            { code: 'configuracoes.edit', name: 'Editar Configurações Críticas' }
        ]
    },
    {
        module: 'marketing',
        name: 'Marketing e Campanhas',
        actions: [
            { code: 'marketing.view', name: 'Visualizar Promoções e Pacotes' },
            { code: 'marketing.create', name: 'Criar Promoções e Pacotes' },
            { code: 'marketing.edit', name: 'Editar Promoções e Pacotes' },
            { code: 'marketing.delete', name: 'Eliminar Promoções e Pacotes' },
            { code: 'marketing.reports', name: 'Relatórios de Marketing e Campanhas' }
        ]
    }
];

// Permissões padrão por role nativa
export const DEFAULT_ROLE_PERMISSIONS = {
    super_admin: ['*'],
    owner: [
        'clientes.view', 'clientes.create', 'clientes.edit', 'clientes.delete', 'clientes.history',
        'creditos.view', 'creditos.create', 'creditos.analyze', 'creditos.recommend', 'creditos.approve', 'creditos.reject', 'creditos.disburse', 'creditos.cancel',
        'pagamentos.view', 'pagamentos.create', 'pagamentos.reconcile',
        'cobrancas.view', 'cobrancas.contact', 'cobrancas.negotiate', 'cobrancas.payment',
        'relatorios.view', 'relatorios.export',
        'utilizadores.view', 'utilizadores.create', 'utilizadores.edit', 'utilizadores.block',
        'roles.view', 'roles.manage',
        'auditoria.view', 'configuracoes.view', 'configuracoes.edit',
        'marketing.view', 'marketing.create', 'marketing.edit', 'marketing.delete', 'marketing.reports'
    ],
    admin: [
        'clientes.view', 'clientes.create', 'clientes.edit', 'clientes.history',
        'creditos.view', 'creditos.create', 'creditos.analyze', 'creditos.recommend', 'creditos.approve', 'creditos.reject',
        'pagamentos.view', 'pagamentos.create', 'pagamentos.reconcile',
        'cobrancas.view', 'cobrancas.contact', 'cobrancas.negotiate',
        'relatorios.view', 'relatorios.export',
        'utilizadores.view', 'utilizadores.create', 'utilizadores.edit',
        'roles.view', 'auditoria.view',
        'marketing.view', 'marketing.create', 'marketing.edit', 'marketing.reports'
    ],
    manager: [
        'clientes.view', 'clientes.create', 'clientes.edit', 'clientes.history',
        'creditos.view', 'creditos.create', 'creditos.analyze', 'creditos.recommend', 'creditos.approve', 'creditos.reject',
        'pagamentos.view', 'pagamentos.create',
        'cobrancas.view', 'cobrancas.contact', 'cobrancas.negotiate',
        'relatorios.view', 'relatorios.export',
        'marketing.view', 'marketing.create', 'marketing.edit', 'marketing.reports'
    ],
    agent: [
        'clientes.view', 'clientes.create', 'clientes.edit', 'clientes.history',
        'creditos.view', 'creditos.create',
        'relatorios.view'
    ],
    representative: [
        'clientes.view', 'clientes.create', 'clientes.edit', 'clientes.history',
        'creditos.view', 'creditos.create',
        'relatorios.view'
    ],
    analyst: [
        'clientes.view', 'clientes.history',
        'creditos.view', 'creditos.analyze', 'creditos.recommend'
    ],
    approver: [
        'clientes.view', 'clientes.history',
        'creditos.view', 'creditos.approve', 'creditos.reject'
    ],
    supervisor: [
        'clientes.view', 'clientes.history',
        'creditos.view', 'creditos.analyze', 'creditos.recommend', 'creditos.approve', 'creditos.reject',
        'relatorios.view'
    ],
    financial: [
        'creditos.view', 'creditos.disburse',
        'pagamentos.view', 'pagamentos.create', 'pagamentos.reconcile',
        'relatorios.view'
    ],
    collector: [
        'clientes.view', 'clientes.history',
        'creditos.view',
        'cobrancas.view', 'cobrancas.contact', 'cobrancas.negotiate', 'cobrancas.payment'
    ],
    support: [
        'clientes.view', 'clientes.history',
        'creditos.view', 'pagamentos.view'
    ],
    auditor: [
        'clientes.view', 'clientes.history',
        'creditos.view', 'pagamentos.view', 'cobrancas.view',
        'relatorios.view', 'relatorios.export',
        'utilizadores.view', 'roles.view', 'auditoria.view', 'configuracoes.view'
    ],
    client: [
        'client_area.view', 'creditos.create_my_request'
    ]
};

// Helper para verificar se um objeto utilizador possui determinada permissão
export const checkUserPermission = async (user, permissionCode) => {
    if (!user) return false;

    // Super admin possui permissão universal
    if (user.role === 'super_admin') return true;

    let userPermissions = [];

    // Se o utilizador possui uma role personalizada vinculada
    if (user.customRole) {
        try {
            const roleObj = typeof user.customRole === 'object' && user.customRole.permissions
                ? user.customRole
                : await Role.findById(user.customRole);

            if (roleObj && roleObj.permissions) {
                userPermissions = roleObj.permissions;
            }
        } catch (e) {
            console.error('Erro ao buscar customRole do utilizador:', e);
        }
    }

    // Se não encontrou permissões da customRole, usa as permissões padrão da role base
    if (userPermissions.length === 0) {
        userPermissions = DEFAULT_ROLE_PERMISSIONS[user.role] || [];
    }

    if (userPermissions.includes('*')) return true;

    // Tratar wildcard por módulo (ex: 'creditos.*')
    if (permissionCode.includes('.')) {
        const [mod] = permissionCode.split('.');
        if (userPermissions.includes(`${mod}.*`)) return true;
    }

    return userPermissions.includes(permissionCode);
};

// Middleware para verificar permissão do backend
export const requirePermission = (permissionCode) => {
    return async (req, res, next) => {
        try {
            if (!req.user) {
                return res.status(401).json({
                    success: false,
                    message: 'Não autenticado'
                });
            }

            const hasPerm = await checkUserPermission(req.user, permissionCode);

            if (!hasPerm) {
                return res.status(403).json({
                    success: false,
                    message: `Acesso negado. Ação '${permissionCode}' não é permitida para o seu perfil.`
                });
            }

            next();
        } catch (error) {
            return res.status(500).json({
                success: false,
                message: 'Erro ao verificar permissão',
                error: error.message
            });
        }
    };
};

const toIdStr = (val) => {
    if (!val) return '';
    if (typeof val === 'object' && val._id) return val._id.toString();
    return val.toString();
};

export const evaluateSegregationForUser = async (user, credit) => {
    if (!user || !credit) {
        return { allowed: true, isMaker: false, overrideReason: null, message: null };
    }

    const currentUserId = toIdStr(user._id);
    const creatorId = toIdStr(credit.createdBy) || toIdStr(credit.agent);
    const analystId = toIdStr(credit.makerChecker?.analyzedBy) || toIdStr(credit.analyzedBy);

    const isCreator = Boolean(creatorId && currentUserId && creatorId === currentUserId);
    const isAnalyst = Boolean(analystId && currentUserId && analystId === currentUserId);

    if (!isCreator && !isAnalyst) {
        return { allowed: true, isMaker: false, overrideReason: null, message: null };
    }

    if (user.role === 'super_admin') {
        return { allowed: true, isMaker: true, overrideReason: 'super_admin_override', message: null };
    }

    if (user.role === 'owner') {
        return { allowed: true, isMaker: true, overrideReason: 'owner_override', message: null };
    }

    const instId = toIdStr(credit.institution) || toIdStr(user.activeInstitution) || toIdStr(user.institution);
    if (!instId) {
        return { allowed: true, isMaker: true, overrideReason: 'single_approver_override', message: null };
    }

    const candidates = await User.find({
        $or: [{ institution: instId }, { activeInstitution: instId }],
        isBlocked: { $ne: true },
        _id: { $ne: user._id },
        role: { $nin: ['client', 'super_admin'] }
    }).populate('customRole');

    let hasOtherApprover = false;
    for (const candidate of candidates) {
        if (await checkUserPermission(candidate, 'creditos.approve')) {
            hasOtherApprover = true;
            break;
        }
    }

    if (!hasOtherApprover) {
        return { allowed: true, isMaker: true, overrideReason: 'single_approver_override', message: null };
    }

    return {
        allowed: false,
        isMaker: true,
        overrideReason: null,
        message: isCreator
            ? 'Segregação de Funções: O criador da solicitação não pode aprovar o seu próprio crédito.'
            : 'Segregação de Funções: O analista que avaliou a solicitação não pode aprovar o próprio crédito.'
    };
};

export const evaluateDisbursementSegregation = async (user, credit) => {
    if (!user || !credit) {
        return { allowed: true, isMaker: false, overrideReason: null, message: null };
    }

    const currentUserId = toIdStr(user._id);
    const requesterId = toIdStr(credit.makerChecker?.requestedBy);
    const isRequester = Boolean(requesterId && currentUserId && requesterId === currentUserId);

    if (!isRequester) {
        return { allowed: true, isMaker: false, overrideReason: null, message: null };
    }

    if (user.role === 'super_admin') {
        return { allowed: true, isMaker: true, overrideReason: 'super_admin_override', message: null };
    }

    if (user.role === 'owner') {
        return { allowed: true, isMaker: true, overrideReason: 'owner_override', message: null };
    }

    const instId = toIdStr(credit.institution) || toIdStr(user.activeInstitution) || toIdStr(user.institution);
    if (!instId) {
        return { allowed: true, isMaker: true, overrideReason: 'single_operator_override', message: null };
    }

    const otherAuthorizerCount = await User.countDocuments({
        $or: [{ institution: instId }, { activeInstitution: instId }],
        isBlocked: { $ne: true },
        _id: { $ne: user._id },
        role: { $in: ['manager', 'owner', 'financial', 'admin'] }
    });

    if (otherAuthorizerCount === 0) {
        return { allowed: true, isMaker: true, overrideReason: 'single_operator_override', message: null };
    }

    return {
        allowed: false,
        isMaker: true,
        overrideReason: null,
        message: 'Acesso Negado: O utilizador que solicitou o desembolso (Maker) não pode ser o mesmo a autorizar (Checker).'
    };
};

// Middleware para segregação de funções em aprovações de crédito
export const enforceSegregationOfDuties = (creditResolverFn) => {
    return async (req, res, next) => {
        try {
            const credit = await creditResolverFn(req);
            if (!credit) return next();

            const result = await evaluateSegregationForUser(req.user, credit);
            if (!result.allowed) {
                return res.status(403).json({
                    success: false,
                    message: result.message
                });
            }

            req.segregationOverride = result.overrideReason;
            next();
        } catch (error) {
            return res.status(500).json({
                success: false,
                message: 'Erro na validação de segregação de funções',
                error: error.message
            });
        }
    };
};

// Middleware para verificar limite de valor de aprovação
export const requireApprovalLimit = (amountResolverFn) => {
    return async (req, res, next) => {
        try {
            if (req.user.role === 'super_admin' || req.user.role === 'owner') return next();

            const amount = await amountResolverFn(req);
            if (!amount || isNaN(amount)) return next();

            let userLimit = req.user.approvalLimit;

            // Se o limite individual for nulo, tenta obter da customRole
            if ((userLimit === null || userLimit === undefined) && req.user.customRole) {
                const roleObj = typeof req.user.customRole === 'object' && req.user.customRole.approvalLimit !== undefined
                    ? req.user.customRole
                    : await Role.findById(req.user.customRole);

                if (roleObj) {
                    userLimit = roleObj.approvalLimit;
                }
            }

            // Se o limite for definido (> 0) e o valor ultrapassar o limite
            if (userLimit && userLimit > 0 && amount > userLimit) {
                return res.status(403).json({
                    success: false,
                    message: `Limite de Aprovação Excedido: O seu perfil permite aprovações até ${userLimit.toLocaleString()} MT. Esta solicitação é de ${amount.toLocaleString()} MT e requer escalamento para aprovação superior.`
                });
            }

            next();
        } catch (error) {
            return res.status(500).json({
                success: false,
                message: 'Erro na verificação de limite de aprovação',
                error: error.message
            });
        }
    };
};

// Resolver funcionalidades habilitadas pelo pacote da instituição
export const resolveInstitutionFeatures = async (institution) => {
    if (!institution || !institution.subscription) {
        return ALL_FEATURE_CODES;
    }

    const sub = institution.subscription;
    const normalizedPlan = String(sub.plan || '').toLowerCase().trim();

    if (PREMIUM_PLAN_SLUGS.includes(normalizedPlan)) {
        const current = Array.isArray(sub.enabledFeatures) ? sub.enabledFeatures : [];
        return Array.from(new Set([...current, ...ALL_FEATURE_CODES]));
    }

    if (Array.isArray(sub.enabledFeatures) && sub.enabledFeatures.length > 0) {
        return sub.enabledFeatures;
    }

    if (sub.packageId) {
        try {
            const pkg = typeof sub.packageId === 'object' && sub.packageId.features
                ? sub.packageId
                : await SubscriptionPackage.findById(sub.packageId);
            if (pkg && Array.isArray(pkg.features)) {
                return pkg.features;
            }
        } catch (e) {
            console.error('Erro ao resolver funcionalidades do pacote:', e.message);
        }
    }

    if (sub.plan) {
        try {
            const pkgBySlug = await SubscriptionPackage.findOne({ slug: sub.plan.toLowerCase() });
            if (pkgBySlug && Array.isArray(pkgBySlug.features)) {
                return pkgBySlug.features;
            }
        } catch (e) {
            // fallback para mapa estático
        }
        if (DEFAULT_FEATURES_BY_LEGACY_PLAN[sub.plan]) {
            return DEFAULT_FEATURES_BY_LEGACY_PLAN[sub.plan];
        }
    }

    return ALL_FEATURE_CODES;
};

// Middleware para verificar se a subscrição da instituição está ativa e inclui a funcionalidade
export const requireFeature = (featureCode) => {
    return async (req, res, next) => {
        try {
            if (!req.user) {
                return res.status(401).json({ success: false, message: 'Não autenticado' });
            }

            if (req.user.role === 'super_admin') {
                return next();
            }

            const inst = req.institution || req.user.activeInstitution || req.user.institution;
            if (!inst) {
                return res.status(403).json({
                    success: false,
                    message: 'Instituição não identificada ou não associada a este utilizador.'
                });
            }

            const sub = inst.subscription || {};
            const now = new Date();
            const isExpired =
                sub.status === 'expired' ||
                sub.status === 'rejected' ||
                sub.status === 'cancelled' ||
                (sub.expiresAt && new Date(sub.expiresAt) < now);

            if (isExpired) {
                return res.status(403).json({
                    success: false,
                    subscriptionBlocked: true,
                    message: 'A subscrição da sua instituição expirou ou aguarda regularização. Por favor actualize o pacote em Minha Subscrição.'
                });
            }

            if (sub.status === 'pending') {
                return res.status(403).json({
                    success: false,
                    subscriptionBlocked: true,
                    message: 'Pagamento submetido a aguardar aprovação pelo Super Admin. Sem aprovação o acesso permanece bloqueado.'
                });
            }

            if (featureCode) {
                const enabledFeatures = await resolveInstitutionFeatures(inst);
                if (!enabledFeatures.includes('*') && !enabledFeatures.includes(featureCode)) {
                    return res.status(403).json({
                        success: false,
                        featureBlocked: true,
                        requiredFeature: featureCode,
                        message: `O seu pacote actual (${sub.packageName || sub.plan || 'Trial'}) não inclui acesso à funcionalidade '${featureCode}'. Actualize o seu plano para desbloquear.`
                    });
                }
            }

            next();
        } catch (error) {
            return res.status(500).json({
                success: false,
                message: 'Erro ao validar funcionalidades do pacote',
                error: error.message
            });
        }
    };
};
