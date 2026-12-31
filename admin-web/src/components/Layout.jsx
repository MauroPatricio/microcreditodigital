import React, { useState, useEffect } from 'react';
import Sidebar from './Sidebar';
import { useAuth } from '../context/AuthContext';
import { FiAlertTriangle, FiBell, FiLock, FiMenu, FiX } from 'react-icons/fi';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import NotificationBell from './NotificationBell';
import api from '../api';

const ROLE_LABELS = {
    super_admin: 'Super Administrador',
    owner: 'Proprietário',
    admin: 'Administrador',
    manager: 'Gestor',
    supervisor: 'Supervisor',
    agent: 'Agente',
    representative: 'Representante',
    analyst: 'Analista de Crédito',
    approver: 'Aprovador',
    financial: 'Financeiro',
    collector: 'Cobrador',
    auditor: 'Auditor',
};

const Layout = ({ children }) => {
    const { user } = useAuth();
    const location = useLocation();
    const navigate = useNavigate();
    const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
    const [realtimeToast, setRealtimeToast] = useState(null);

    // Canal em tempo real (SSE) para atualizar telas e notificações instantaneamente
    useEffect(() => {
        if (!user?._id) return;
        const token = localStorage.getItem('token');
        if (!token) return;

        const baseUrl = String(api.defaults.baseURL || '').replace(/\/+$/, '');
        const streamUrl = `${baseUrl}/notifications/stream?token=${encodeURIComponent(token)}`;
        let eventSource;
        let toastTimer;

        try {
            eventSource = new EventSource(streamUrl);
            eventSource.addEventListener('activity', (event) => {
                try {
                    const data = JSON.parse(event.data);
                    window.dispatchEvent(new Event('badges:refresh'));
                    window.dispatchEvent(new CustomEvent('nhiquela:realtime', { detail: data }));

                    setRealtimeToast(data);
                    if (toastTimer) clearTimeout(toastTimer);
                    toastTimer = setTimeout(() => setRealtimeToast(null), 6500);
                } catch {
                    // ignore malformed SSE payload
                }
            });
        } catch {
            // EventSource unavailable
        }

        return () => {
            if (toastTimer) clearTimeout(toastTimer);
            if (eventSource) eventSource.close();
        };
    }, [user?._id]);

    // Fechar sidebar mobile ao navegar entre rotas
    useEffect(() => {
        setMobileSidebarOpen(false);
    }, [location.pathname]);

    // Garantir fundo claro do body enquanto estiver no layout autenticado (padrão TQM)
    useEffect(() => {
        const prevBg = document.body.style.backgroundColor;
        const prevColor = document.body.style.color;
        document.body.style.backgroundColor = '#f1f5f9';
        document.body.style.color = '#0f172a';
        return () => {
            document.body.style.backgroundColor = prevBg;
            document.body.style.color = prevColor;
        };
    }, []);

    const activeInst = user?.activeInstitution || user?.institution;
    const institutionName = user?.role === 'super_admin'
        ? 'Nhiquela Central'
        : (activeInst?.name || 'Microcrédito Digital');

    // Calculate subscription status
    const subscription = activeInst?.subscription;
    const expiresAt = subscription?.expiresAt ? new Date(subscription.expiresAt) : null;
    const now = new Date();
    const remainingDays = expiresAt ? Math.ceil((expiresAt - now) / (1000 * 60 * 60 * 24)) : 0;
    const blockedStatus = ['expired', 'cancelled', 'rejected', 'pending'].includes(subscription?.status);
    const isSubscriptionBlocked =
        (blockedStatus || (expiresAt && remainingDays <= 0)) &&
        user?.role !== 'super_admin';
    const isMySubscriptionPage = location.pathname === '/my-subscription';

    const blockedCopy = (() => {
        switch (subscription?.status) {
            case 'pending':
                return {
                    title: 'Subscrição Aguardando Aprovação',
                    message: 'O seu comprovativo de pagamento foi submetido e aguarda validação pelo Super Admin. Sem aprovação o acesso permanece bloqueado.'
                };
            case 'cancelled':
                return {
                    title: 'Subscrição Cancelada',
                    message: 'A subscrição desta instituição encontra-se cancelada. Active ou renove um pacote em Minha Subscrição para retomar o acesso.'
                };
            case 'rejected':
                return {
                    title: 'Pagamento de Subscrição Rejeitado',
                    message: 'O último pagamento submetido foi rejeitado. Por favor regularize o seu pacote em Minha Subscrição.'
                };
            default:
                return {
                    title: 'Subscrição Expirada',
                    message: 'A subscrição da sua instituição terminou. Para continuar a utilizar todas as funcionalidades da plataforma de Microcrédito Digital, por favor, proceda à renovação.'
                };
        }
    })();

    const initials = (user?.name || 'MC')
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase())
        .join('');

    const roleLabel = ROLE_LABELS[user?.role] || user?.role || 'Utilizador';
    const profileLink = ['owner', 'admin'].includes(user?.role) ? '/settings' : '/dashboard';

    return (
        <div className="app-shell">
            <Sidebar
                mobileOpen={mobileSidebarOpen}
                onCloseMobile={() => setMobileSidebarOpen(false)}
            />

            <div className="main-area">
                <header className="topbar no-print">
                    <div className="topbar-left">
                        <button
                            type="button"
                            className="mobile-menu-btn"
                            onClick={() => setMobileSidebarOpen((v) => !v)}
                            aria-label="Menu"
                            title="Abrir Menu"
                        >
                            <FiMenu size={20} />
                        </button>
                        <span className="topbar-title">
                            Plataforma de Gestão de Crédito — {institutionName}
                        </span>
                    </div>

                    <div className="topbar-user">
                        {subscription && !isSubscriptionBlocked && user?.role !== 'super_admin' && remainingDays > 0 && (
                            <Link
                                to="/my-subscription"
                                className="badge"
                                style={{
                                    background: remainingDays <= 7 ? '#fee2e2' : '#f8fafc',
                                    color: remainingDays <= 7 ? '#991b1b' : '#475569',
                                    border: `1px solid ${remainingDays <= 7 ? '#fecaca' : '#e2e8f0'}`,
                                    padding: '5px 10px',
                                    fontSize: '12px',
                                    fontWeight: 600,
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '5px',
                                    whiteSpace: 'nowrap',
                                }}
                                title="Estado da Subscrição"
                            >
                                {remainingDays <= 7 && <FiAlertTriangle size={13} />}
                                <span>{remainingDays}d</span>
                                <span className="desktop-only">restantes</span>
                            </Link>
                        )}

                        <NotificationBell />

                        <Link to={profileLink} className="user-pill">
                            <div className="user-avatar">{initials}</div>
                            <div className="user-pill-info">
                                <div style={{ fontWeight: 600, fontSize: 13, lineHeight: 1.2, color: '#0f172a' }}>
                                    {user?.name || 'Utilizador'}
                                </div>
                                <div style={{ fontSize: 11, color: '#64748b' }}>
                                    {roleLabel}
                                </div>
                            </div>
                        </Link>
                    </div>
                </header>

                <main className="page-content">
                    {isSubscriptionBlocked && !isMySubscriptionPage && user?.role !== 'super_admin' ? (
                        <div className="card" style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            justifyContent: 'center',
                            minHeight: '65vh',
                            padding: '3rem 2rem',
                            textAlign: 'center',
                        }}>
                            <div style={{
                                width: '72px',
                                height: '72px',
                                borderRadius: '50%',
                                background: '#fee2e2',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                marginBottom: '1.25rem'
                            }}>
                                <FiLock size={34} color="#dc2626" />
                            </div>
                            <h2 style={{ fontSize: '22px', fontWeight: 700, marginBottom: '0.75rem', color: '#0f172a' }}>
                                {blockedCopy.title}
                            </h2>
                            <p style={{ color: '#64748b', fontSize: '14px', maxWidth: '480px', marginBottom: '1.75rem', lineHeight: 1.6 }}>
                                {blockedCopy.message}
                            </p>
                            <button
                                className="btn-primary"
                                onClick={() => navigate('/my-subscription')}
                                style={{ padding: '10px 24px', fontSize: '14px' }}
                            >
                                Gerir Subscrição
                            </button>
                        </div>
                    ) : (
                        children
                    )}
                </main>
            </div>

            {realtimeToast && (
                <div
                    role="status"
                    onClick={() => {
                        const target = realtimeToast.link;
                        setRealtimeToast(null);
                        if (target) navigate(target);
                    }}
                    style={{
                        position: 'fixed',
                        top: '84px',
                        right: '24px',
                        zIndex: 9999,
                        maxWidth: '360px',
                        background: '#0f172a',
                        color: '#f8fafc',
                        border: '1px solid rgba(59,130,246,0.45)',
                        borderRadius: '14px',
                        padding: '0.9rem 1rem',
                        boxShadow: '0 16px 36px rgba(15, 23, 42, 0.35)',
                        cursor: realtimeToast.link ? 'pointer' : 'default',
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '0.75rem',
                    }}
                >
                    <div style={{ width: '34px', height: '34px', borderRadius: '10px', background: 'rgba(59,130,246,0.2)', color: '#60a5fa', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <FiBell size={18} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: '0.2rem' }}>{realtimeToast.title}</div>
                        <div style={{ fontSize: '0.78rem', color: '#cbd5e1', lineHeight: 1.4 }}>{realtimeToast.message}</div>
                    </div>
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            setRealtimeToast(null);
                        }}
                        style={{ background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: 2 }}
                        aria-label="Fechar alerta"
                    >
                        <FiX size={16} />
                    </button>
                </div>
            )}
        </div>
    );
};

export default Layout;
