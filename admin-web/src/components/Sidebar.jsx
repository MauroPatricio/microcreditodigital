import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../api';
import {
    FiHome, FiUsers, FiDollarSign, FiBarChart2, FiActivity,
    FiSettings, FiLogOut, FiBriefcase, FiTrendingUp,
    FiSmartphone, FiFileText, FiMessageCircle, FiServer, FiCreditCard,
    FiSend, FiCalendar, FiMail, FiBarChart, FiShield, FiPackage, FiLock, FiX, FiSliders,
    FiFilePlus, FiClipboard, FiCheckSquare
} from 'react-icons/fi';
import InstitutionSwitcher from './InstitutionSwitcher';

const Sidebar = ({ mobileOpen = false, onCloseMobile = () => {} }) => {
    const { user, logout, hasPermission, hasFeature } = useAuth();
    const navigate = useNavigate();
    const [pendingSubsCount, setPendingSubsCount] = React.useState(0);
    const [pendingPaymentsCount, setPendingPaymentsCount] = React.useState(0);
    const [pendingClientsCount, setPendingClientsCount] = React.useState(0);
    const [pendingDocsCount, setPendingDocsCount] = React.useState(0);
    const [pendingLoansCount, setPendingLoansCount] = React.useState(0);
    const [newUpdateByPath, setNewUpdateByPath] = React.useState({});

    // Calcular status e dias restantes da subscrição
    const activeInst = user?.activeInstitution || user?.institution;
    const subscription = activeInst?.subscription;
    const expiresAt = subscription?.expiresAt ? new Date(subscription.expiresAt) : null;
    const now = new Date();
    const remainingDays = expiresAt ? Math.max(0, Math.ceil((expiresAt - now) / (1000 * 60 * 60 * 24))) : 0;
    const isExpired =
        (['expired', 'cancelled', 'pending', 'rejected'].includes(subscription?.status) || (expiresAt && remainingDays <= 0)) &&
        user?.role !== 'super_admin';
    const blockedLabel =
        subscription?.status === 'cancelled'
            ? 'Cancelada'
            : subscription?.status === 'pending'
                ? 'Pendente'
                : subscription?.status === 'rejected'
                    ? 'Rejeitada'
                    : 'Expirada';

    React.useEffect(() => {
        if (!user) return;
        const fetchBadges = async () => {
            try {
                const res = await api.get('/notifications/badges');
                if (res.data?.success && res.data.data) {
                    setPendingSubsCount(res.data.data.pendingSubscriptions || 0);
                    setPendingPaymentsCount(res.data.data.pendingPayments || 0);
                    setPendingClientsCount(res.data.data.pendingClients || 0);
                    setPendingDocsCount(res.data.data.pendingDocuments || 0);
                    setPendingLoansCount(res.data.data.pendingLoans || 0);
                }
            } catch {
                if (user?.role === 'super_admin') {
                    api.get('/institutions/subscription-requests/all')
                        .then((r) => {
                            if (r.data?.success) setPendingSubsCount(r.data.data.length || 0);
                        })
                        .catch(() => {});
                }
            }
        };
        const handleRealtimeBadge = (e) => {
            const eventType = e?.detail?.eventType;
            const pathMap = {
                client_registered: '/clients',
                document_submitted: '/pending-documents',
                credit_requested: '/loans',
                credit_simulated: '/loans',
                payment_submitted: '/payments',
            };
            const targetPath = pathMap[eventType];
            if (targetPath) {
                setNewUpdateByPath((prev) => ({ ...prev, [targetPath]: true }));
            }
            fetchBadges();
        };
        fetchBadges();
        const timer = setInterval(fetchBadges, 25000);
        window.addEventListener('badges:refresh', fetchBadges);
        window.addEventListener('nhiquela:realtime', handleRealtimeBadge);
        return () => {
            clearInterval(timer);
            window.removeEventListener('badges:refresh', fetchBadges);
            window.removeEventListener('nhiquela:realtime', handleRealtimeBadge);
        };
    }, [user]);

    const sections = [
        {
            title: 'Principal',
            items: [
                { name: 'Visão Geral', icon: <FiBarChart2 size={17} />, path: '/global-dashboard', roles: ['owner', 'super_admin'], feature: 'multi_institution' },
                { name: 'Painel Inicial', icon: <FiHome size={17} />, path: '/dashboard', roles: ['owner', 'manager', 'agent', 'representative', 'supervisor', 'admin'], feature: 'dashboard' },
                { name: 'Caixa e Movimentos', icon: <FiCreditCard size={17} />, path: '/cashflow', roles: ['owner', 'manager', 'admin', 'financial'], feature: 'cashflow' },
                { name: 'Clientes', icon: <FiUsers size={17} />, path: '/clients', roles: ['owner', 'manager', 'agent', 'representative', 'supervisor', 'admin', 'analyst', 'collector', 'auditor'], feature: 'clients', badge: pendingClientsCount },
                { name: 'Documentos Pendentes', icon: <FiFileText size={17} />, path: '/pending-documents', roles: ['owner', 'manager', 'admin', 'supervisor', 'agent', 'analyst', 'representative'], feature: 'documents', badge: pendingDocsCount },
                { name: 'Empréstimos', icon: <FiBriefcase size={17} />, path: '/loans', roles: ['owner', 'manager', 'agent', 'representative', 'supervisor', 'admin', 'analyst', 'approver', 'collector', 'auditor'], feature: 'loans', badge: pendingLoansCount },
                { name: 'Modelos de Contratos', icon: <FiFileText size={17} />, path: '/contract-templates', roles: ['owner', 'manager', 'admin', 'super_admin', 'supervisor'], feature: 'contracts' },
                { name: 'Cobranças e Pagamentos', icon: <FiDollarSign size={17} />, path: '/payments', roles: ['owner', 'manager', 'agent', 'representative', 'supervisor', 'admin', 'financial', 'collector', 'auditor'], feature: 'payments', badge: pendingPaymentsCount },
                { name: 'Gestão de Risco', icon: <FiShield size={17} />, path: '/risk-management', roles: ['owner', 'manager', 'admin', 'supervisor', 'analyst', 'auditor'], feature: 'risk_management' },
            ]
        },
        {
            title: 'Retenção na Fonte (e-SISTAFE)',
            items: [
                { name: 'Painel e-SISTAFE', icon: <FiShield size={17} />, path: '/esistafe', roles: ['owner', 'manager', 'admin', 'financial', 'analyst', 'auditor', 'super_admin'], feature: 'esistafe_retention' },
                { name: 'Solicitação de Crédito', icon: <FiFilePlus size={17} />, path: '/esistafe/solicitar-credito', roles: ['owner', 'manager', 'admin', 'financial', 'analyst', 'agent', 'representative', 'supervisor', 'super_admin'], feature: 'esistafe_retention' },
                { name: 'Situação Financeira', icon: <FiFileText size={17} />, path: '/esistafe/situacao-financeira', roles: ['owner', 'manager', 'admin', 'financial', 'analyst', 'agent', 'representative', 'supervisor', 'auditor', 'super_admin'], feature: 'esistafe_retention' },
                { name: 'Solicitar Fixação de Desconto', icon: <FiSend size={17} />, path: '/esistafe/solicitar-fixacao', roles: ['owner', 'manager', 'admin', 'financial', 'analyst', 'super_admin'], feature: 'esistafe_retention' },
                { name: 'Fixações de Desconto', icon: <FiClipboard size={17} />, path: '/esistafe/fixacoes', roles: ['owner', 'manager', 'admin', 'financial', 'analyst', 'auditor', 'super_admin'], feature: 'esistafe_retention' },
                { name: 'Conceder Crédito', icon: <FiCheckSquare size={17} />, path: '/esistafe/conceder-credito', roles: ['owner', 'manager', 'admin', 'financial', 'super_admin'], feature: 'esistafe_retention' },
                { name: 'Relatório de Fixações de Desconto', icon: <FiBarChart2 size={17} />, path: '/esistafe/relatorio-fixacoes', roles: ['owner', 'manager', 'admin', 'financial', 'analyst', 'auditor', 'super_admin'], feature: 'esistafe_retention' },
            ]
        },
        {
            title: 'Relatórios',
            items: [
                { name: 'Relatórios Gerais', icon: <FiTrendingUp size={17} />, path: '/reports', roles: ['owner', 'manager', 'admin', 'supervisor', 'representative', 'auditor'], feature: 'reports' },
                { name: 'Relatório Mensal', icon: <FiBarChart2 size={17} />, path: '/reports/monthly', roles: ['owner', 'manager', 'admin'], feature: 'reports' },
                { name: 'Relatório Trimestral', icon: <FiBarChart2 size={17} />, path: '/reports/quarterly', roles: ['owner', 'manager', 'admin'], feature: 'reports' },
                { name: 'Relatórios Banco de Moçambique', icon: <FiFileText size={17} />, path: '/reports/bom', roles: ['owner', 'manager', 'admin'], feature: 'reports' },
                { name: 'Comissões', icon: <FiDollarSign size={17} />, path: '/commissions', roles: ['owner', 'manager', 'admin', 'supervisor'], feature: 'commissions' },
                { name: 'Meus Ganhos', icon: <FiTrendingUp size={17} />, path: '/my-commissions', roles: ['agent', 'representative'], feature: 'commissions' },
            ]
        },
        {
            title: 'Comunicação',
            items: [
                { name: 'Painel de Comunicação', icon: <FiBarChart size={17} />, path: '/communication', roles: ['owner', 'manager', 'agent', 'representative', 'supervisor', 'admin', 'super_admin'], feature: 'communication' },
                { name: 'Ligação ao WhatsApp', icon: <FiMessageCircle size={17} />, path: '/whatsapp-settings', roles: ['owner', 'manager', 'agent', 'representative', 'supervisor', 'admin', 'super_admin'], feature: 'whatsapp' },
                { name: 'Enviar Mensagens', icon: <FiSend size={17} />, path: '/communication/send', roles: ['owner', 'manager', 'agent', 'representative', 'supervisor', 'admin', 'super_admin'], feature: 'communication' },
                { name: 'Mensagens Agendadas', icon: <FiCalendar size={17} />, path: '/communication/schedules', roles: ['owner', 'manager', 'agent', 'representative', 'supervisor', 'admin', 'super_admin'], feature: 'communication' },
                { name: 'Modelos de Mensagens', icon: <FiMail size={17} />, path: '/communication/templates', roles: ['owner', 'manager', 'admin', 'super_admin', 'supervisor'], feature: 'communication' },
                { name: 'Histórico de Comunicação', icon: <FiActivity size={17} />, path: '/communication/history', roles: ['owner', 'manager', 'agent', 'representative', 'supervisor', 'admin', 'super_admin'], feature: 'communication' },
            ]
        },
        {
            title: 'Sistema',
            items: [
                { name: 'Utilizadores', icon: <FiUsers size={17} />, path: '/users', permission: 'utilizadores.view', roles: ['owner', 'admin', 'supervisor', 'manager', 'super_admin'] },
                { name: 'Perfis e Permissões', icon: <FiShield size={17} />, path: '/roles', permission: 'roles.view', roles: ['owner', 'admin', 'manager', 'super_admin'], feature: 'rbac' },
                { name: 'Registos de SMS', icon: <FiSmartphone size={17} />, path: '/sms-logs', roles: ['owner', 'manager', 'admin'], feature: 'sms' },
                { name: 'Registos de Auditoria', icon: <FiActivity size={17} />, path: '/audit-logs', permission: 'auditoria.view', roles: ['owner', 'admin', 'auditor'], feature: 'audit' },
                { name: 'Desempenho dos Operadores', icon: <FiTrendingUp size={17} />, path: '/agent-performance', roles: ['owner', 'manager', 'supervisor', 'admin'], feature: 'commissions' },
                { name: 'Minha Subscrição', icon: <FiCreditCard size={17} />, path: '/my-subscription', roles: ['owner', 'admin'] },
                { name: 'Simulador de Crédito', icon: <FiSliders size={17} />, path: '/settings/credit-simulator', roles: ['owner', 'admin', 'manager'] },
            ]
        },
        {
            title: 'Super Admin Nhiquela',
            items: [
                { name: 'Gestão de Subscrições', icon: <FiCreditCard size={17} />, path: '/superadmin-subscriptions', roles: ['super_admin'], badge: pendingSubsCount },
                { name: 'Pacotes & Contas Nhiquela', icon: <FiPackage size={17} />, path: '/superadmin-packages', roles: ['super_admin'] },
                { name: 'Perfis de Acesso (RBAC)', icon: <FiShield size={17} />, path: '/roles', roles: ['super_admin'] },
                { name: 'Emails de Pagamento', icon: <FiMail size={17} />, path: '/superadmin-emails', roles: ['super_admin'] },
                { name: 'Dashboard Global', icon: <FiBarChart2 size={17} />, path: '/global-dashboard', roles: ['super_admin'] },
                { name: 'Instituições', icon: <FiServer size={17} />, path: '/institution-management', roles: ['super_admin'] },
                { name: 'Utilizadores', icon: <FiUsers size={17} />, path: '/users', roles: ['super_admin'] },
            ]
        }
    ];

    const brandTitle = user?.role === 'super_admin'
        ? 'NHIQUELA'
        : (activeInst?.name || 'MICROCRÉDITO').toUpperCase();

    const brandSub = user?.role === 'super_admin'
        ? 'Gestão Central'
        : 'Gestão de Crédito';

    const brandInitial = (user?.role === 'super_admin' ? 'N' : (activeInst?.name || 'M'))
        .trim()
        .charAt(0)
        .toUpperCase();

    const daysColor = isExpired ? '#f87171' : remainingDays <= 5 ? '#fbbf24' : '#34d399';
    const canSeeSettings = user?.role === 'owner' || user?.role === 'admin' || hasPermission('configuracoes.view');

    const handleLogout = () => {
        if (onCloseMobile) onCloseMobile();
        logout();
        navigate('/login');
    };

    return (
        <>
            {mobileOpen && (
                <div
                    className="sidebar-backdrop"
                    onClick={onCloseMobile}
                    aria-hidden="true"
                />
            )}

            <aside className={`sidebar ${mobileOpen ? 'open' : ''}`}>
                <div className="sidebar-brand">
                    <div className="sidebar-brand-mark">
                        {activeInst?.settings?.appearance?.logoUrl ? (
                            <img
                                src={`${api.defaults.baseURL.replace('/api', '')}${activeInst.settings.appearance.logoUrl}`}
                                alt="Logo"
                                style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                            />
                        ) : (
                            brandInitial
                        )}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="sidebar-brand-title" title={brandTitle}>{brandTitle}</div>
                        <div className="sidebar-brand-sub">{brandSub}</div>
                    </div>
                    <button
                        type="button"
                        className="mobile-menu-btn"
                        style={{ border: 'none', color: '#cbd5e1' }}
                        onClick={onCloseMobile}
                        aria-label="Fechar Menu"
                    >
                        <FiX size={18} />
                    </button>
                </div>

                {user?.role !== 'super_admin' && (
                    <div style={{ padding: '12px 12px 0' }}>
                        <InstitutionSwitcher />
                    </div>
                )}

                {user?.role !== 'super_admin' && activeInst && subscription && (
                    <div style={{ padding: '10px 12px 0' }}>
                        <NavLink
                            to="/my-subscription"
                            onClick={onCloseMobile}
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                padding: '8px 10px',
                                borderRadius: '8px',
                                background: 'rgba(255, 255, 255, 0.04)',
                                border: '1px solid rgba(255, 255, 255, 0.08)',
                                textDecoration: 'none',
                                color: '#ffffff'
                            }}
                        >
                            <div style={{ minWidth: 0 }}>
                                <div style={{ fontSize: '10px', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 600, letterSpacing: '0.04em' }}>
                                    {subscription?.plan === 'trial' || !subscription?.plan || (subscription?.packageName && subscription.packageName.toLowerCase().includes('trial'))
                                        ? 'Período de Teste'
                                        : (subscription?.packageName || subscription?.plan || 'Subscrição')}
                                </div>
                                <div style={{ fontSize: '12px', fontWeight: 700, color: daysColor }}>
                                    {isExpired ? blockedLabel : `${remainingDays} ${remainingDays === 1 ? 'dia restante' : 'dias restantes'}`}
                                </div>
                            </div>
                            <span style={{ fontSize: '11px', color: '#38bdf8', fontWeight: 600, flexShrink: 0 }}>Gerir →</span>
                        </NavLink>
                    </div>
                )}

                <nav className="sidebar-nav">
                    {sections.map((section, idx) => {
                        const visibleItems = section.items.filter((item) => {
                            if (user?.role === 'super_admin') {
                                return item.roles && item.roles.includes('super_admin');
                            }
                            const roleAllowed = item.permission
                                ? hasPermission(item.permission)
                                : (item.roles ? item.roles.includes(user?.role) : false);
                            if (!roleAllowed) return false;
                            if (item.feature && !hasFeature(item.feature)) {
                                return user?.role === 'owner';
                            }
                            return true;
                        });
                        if (visibleItems.length === 0) return null;

                        return (
                            <div key={idx}>
                                <div className="nav-section-title">{section.title}</div>
                                {visibleItems.map((item) => {
                                    const featureLocked = item.feature && !hasFeature(item.feature) && user?.role !== 'super_admin';
                                    const blockedBySub = (isExpired && item.path !== '/my-subscription') || featureLocked;

                                    return (
                                        <NavLink
                                            key={item.path + item.name}
                                            to={featureLocked ? '/my-subscription' : item.path}
                                            end={item.path === '/dashboard' || item.path === '/reports' || item.path === '/communication' || item.path === '/esistafe'}
                                            onClick={(e) => {
                                                if (isExpired && item.path !== '/my-subscription') {
                                                    e.preventDefault();
                                                    return;
                                                }
                                                if (newUpdateByPath[item.path]) {
                                                    setNewUpdateByPath((prev) => {
                                                        const next = { ...prev };
                                                        delete next[item.path];
                                                        return next;
                                                    });
                                                }
                                                if (onCloseMobile) onCloseMobile();
                                            }}
                                            title={featureLocked ? 'Funcionalidade não incluída no pacote actual. Clique para fazer upgrade.' : item.name}
                                            className={({ isActive }) =>
                                                `nav-item ${isActive && !featureLocked ? 'active' : ''} ${blockedBySub ? 'locked' : ''}`
                                            }
                                            style={{
                                                cursor: isExpired && item.path !== '/my-subscription' ? 'not-allowed' : 'pointer'
                                            }}
                                        >
                                            <span className="nav-item-main">
                                                <span className="nav-item-icon">{item.icon}</span>
                                                <span className="nav-item-label">{item.name}</span>
                                            </span>
                                            {featureLocked && <FiLock size={13} color="#f59e0b" />}
                                            {!featureLocked && (newUpdateByPath[item.path] || item.badge > 0) && (
                                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                                    {newUpdateByPath[item.path] && (
                                                        <span
                                                            style={{
                                                                fontSize: '0.62rem',
                                                                fontWeight: 800,
                                                                padding: '2px 6px',
                                                                borderRadius: '999px',
                                                                background: '#10b981',
                                                                color: '#ffffff',
                                                                letterSpacing: '0.02em',
                                                                textTransform: 'uppercase',
                                                            }}
                                                        >
                                                            Novo
                                                        </span>
                                                    )}
                                                    {item.badge > 0 && (
                                                        <span className="nav-item-badge">
                                                            {item.badge > 99 ? '99+' : item.badge}
                                                        </span>
                                                    )}
                                                </span>
                                            )}
                                        </NavLink>
                                    );
                                })}
                            </div>
                        );
                    })}
                </nav>

                <div className="sidebar-footer">
                    {canSeeSettings && user?.role !== 'super_admin' && (
                        <NavLink
                            to="/settings"
                            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                            onClick={onCloseMobile}
                        >
                            <span className="nav-item-main">
                                <span className="nav-item-icon"><FiSettings size={17} /></span>
                                <span className="nav-item-label">Configurações</span>
                            </span>
                        </NavLink>
                    )}
                    <button type="button" className="nav-item" onClick={handleLogout}>
                        <span className="nav-item-main">
                            <span className="nav-item-icon"><FiLogOut size={17} /></span>
                            <span className="nav-item-label">Terminar Sessão</span>
                        </span>
                    </button>
                </div>
            </aside>
        </>
    );
};

export default Sidebar;
