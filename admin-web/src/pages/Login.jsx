import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate, Link } from 'react-router-dom';
import Modal from '../components/Modal';
import { 
    FiLock, 
    FiMail, 
    FiEye, 
    FiEyeOff, 
    FiShield, 
    FiCheckCircle, 
    FiLogIn, 
    FiAlertCircle,
    FiSmartphone,
    FiKey
} from 'react-icons/fi';
import './Login.css';

const Login = () => {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [require2FA, setRequire2FA] = useState(false);
    const [twoFactorToken, setTwoFactorToken] = useState('');
    const { login, logout, completeFirstAccessPassword } = useAuth();
    const navigate = useNavigate();

    // Estados para Modal de Primeiro Acesso / Redefinição Obrigatória de Senha
    const [mustChangePassword, setMustChangePassword] = useState(false);
    const [tempToken, setTempToken] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showNewPassword, setShowNewPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);
    const [changingPassword, setChangingPassword] = useState(false);
    const [changeSuccess, setChangeSuccess] = useState('');
    const [changeError, setChangeError] = useState('');

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        setLoading(true);
        try {
            const res = await login(email, password, require2FA ? twoFactorToken : undefined);
            if (res.success && res.require2FA) {
                setRequire2FA(true);
                setError('');
                return;
            } else if (res.success && res.mustChangePassword) {
                setMustChangePassword(true);
                setTempToken(res.tempToken);
                setError('');
                return;
            } else if (res.success) {
                if (res.user?.role === 'super_admin') {
                    navigate('/global-dashboard');
                } else {
                    navigate('/dashboard');
                }
            } else {
                setError(res.message);
            }
        } catch (err) {
            setError('Ocorreu um erro ao tentar entrar. Verifique sua conexão.');
        } finally {
            setLoading(false);
        }
    };

    const handleChangePasswordSubmit = async (e) => {
        e.preventDefault();
        setChangeError('');
        setChangeSuccess('');

        if (!newPassword || !confirmPassword) {
            setChangeError('Por favor, preencha todos os campos.');
            return;
        }

        if (newPassword.length < 6) {
            setChangeError('A nova palavra-passe deve ter pelo menos 6 caracteres.');
            return;
        }

        if (newPassword === password) {
            setChangeError('A nova palavra-passe deve ser diferente da senha provisória utilizada.');
            return;
        }

        if (newPassword !== confirmPassword) {
            setChangeError('A confirmação da nova palavra-passe não coincide.');
            return;
        }

        setChangingPassword(true);
        try {
            const tokenToUse = tempToken || localStorage.getItem('token');
            const res = await completeFirstAccessPassword(tokenToUse, newPassword, confirmPassword);
            if (res.success) {
                setChangeSuccess('Palavra-passe definida com sucesso! A entrar no sistema...');
                setTimeout(() => {
                    if (res.user?.role === 'super_admin') {
                        navigate('/global-dashboard');
                    } else {
                        navigate('/dashboard');
                    }
                }, 1200);
            } else {
                setChangeError(res.message || 'Erro ao alterar a palavra-passe.');
            }
        } catch (err) {
            setChangeError('Erro de conexão ao alterar a palavra-passe.');
        } finally {
            setChangingPassword(false);
        }
    };

    const handleClosePasswordModal = () => {
        setMustChangePassword(false);
        setTempToken('');
        setNewPassword('');
        setConfirmPassword('');
        setChangeError('');
        setChangeSuccess('');
        logout();
    };

    return (
        <div className="institutional-login-wrapper">
            <div className="institutional-login-card">
                {/* LEFT PANEL - INSTITUTIONAL BLUEPRINT & FEATURES */}
                <div className="login-left-panel">
                    {/* AMBIENT GLOWS & ASCENDING FINANCIAL GROWTH CHART */}
                    <div className="login-bg-ambient">
                        <div className="login-ambient-orb-blue"></div>
                        <div className="login-ambient-orb-green"></div>
                        <svg
                            className="growth-chart-svg"
                            viewBox="0 0 500 320"
                            fill="none"
                            xmlns="http://www.w3.org/2000/svg"
                            preserveAspectRatio="none"
                        >
                            <defs>
                                <linearGradient id="growthAreaGrad" x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="0%" stopColor="#10b981" stopOpacity="0.25" />
                                    <stop offset="60%" stopColor="#059669" stopOpacity="0.08" />
                                    <stop offset="100%" stopColor="#0284c7" stopOpacity="0" />
                                </linearGradient>
                                <linearGradient id="growthLineGrad" x1="0" y1="1" x2="1" y2="0">
                                    <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.3" />
                                    <stop offset="40%" stopColor="#06b6d4" stopOpacity="0.75" />
                                    <stop offset="75%" stopColor="#10b981" stopOpacity="0.95" />
                                    <stop offset="100%" stopColor="#34d399" stopOpacity="1" />
                                </linearGradient>
                                <filter id="glowGreenDot" x="-50%" y="-50%" width="200%" height="200%">
                                    <feGaussianBlur stdDeviation="6" result="blur" />
                                    <feComposite in="SourceGraphic" in2="blur" operator="over" />
                                </filter>
                            </defs>

                            {/* Shaded Area Below Upward Growth Curve */}
                            <path
                                d="M0,280 C90,275 160,255 240,210 C320,165 380,150 440,75 L440,320 L0,320 Z"
                                fill="url(#growthAreaGrad)"
                            />

                            {/* Ascending Trend Line */}
                            <path
                                d="M0,280 C90,275 160,255 240,210 C320,165 380,150 440,75"
                                stroke="url(#growthLineGrad)"
                                strokeWidth="3.5"
                                strokeLinecap="round"
                                className="growth-trend-line"
                            />

                            {/* Vertical Projection Dotted Line */}
                            <line
                                x1="440"
                                y1="75"
                                x2="440"
                                y2="300"
                                stroke="rgba(16, 185, 129, 0.25)"
                                strokeWidth="1.5"
                                strokeDasharray="4 4"
                            />

                            {/* Pulsing Green Point on Top of the Growth Graph */}
                            <g transform="translate(440, 75)">
                                <circle r="26" fill="rgba(16, 185, 129, 0.15)" className="growth-pulse-wave-2" />
                                <circle r="16" fill="rgba(16, 185, 129, 0.3)" className="growth-pulse-wave-1" />
                                <circle r="8" fill="#10b981" filter="url(#glowGreenDot)" />
                                <circle r="4" fill="#ffffff" />
                            </g>
                        </svg>
                    </div>

                    <div className="left-panel-content">
                        <div className="portal-badge">
                            <FiShield className="badge-shield-icon" />
                            <span>MicrocreditoDigital</span>
                        </div>

                        <h1 className="left-panel-title">Área do Operador</h1>
                        <div className="gold-accent-line"></div>

                        <p className="left-panel-description">
                            Centralize a gestão da sua carteira, continue processos iniciados e acompanhe o estado das suas operações num único portal digital.
                        </p>

                        <div className="left-features-list">
                            <div className="feature-list-item">
                                <FiCheckCircle className="feature-check-icon" />
                                <span>Gestão de clientes</span>
                            </div>
                            <div className="feature-list-item">
                                <FiCheckCircle className="feature-check-icon" />
                                <span>Simulação de créditos</span>
                            </div>
                            <div className="feature-list-item">
                                <FiCheckCircle className="feature-check-icon" />
                                <span>Gestão de pagamentos e cobranças</span>
                            </div>
                        </div>
                    </div>

                    <div className="left-panel-footer">
                        <FiShield className="footer-shield-icon" />
                        <span>Ambiente regulado e em conformidade com as normas financeiras de Moçambique.</span>
                    </div>
                </div>

                {/* RIGHT PANEL - CLEAN AUTH FORM WITH SMOOTH MODERN INPUTS */}
                <div className="login-right-panel">
                    <div className="form-inner-wrapper">
                        <div className="form-header">
                            <span className="form-eyebrow">ACESSO DO OPERADOR</span>
                            <h2 className="form-title">Entrar</h2>
                            <p className="form-subtitle">
                                Entre para aceder à sua conta e gerir a sua carteira de crédito.
                            </p>
                        </div>

                        {error && (
                            <div className="login-error-banner">
                                <FiAlertCircle className="error-alert-icon" />
                                <span>{error}</span>
                            </div>
                        )}

                        <form onSubmit={handleSubmit} className="auth-form">
                            {/* Email / User Input */}
                            <div className="field-group">
                                <label className="field-label">Email ou Código de Operador</label>
                                <div className="field-input-box">
                                    <FiMail className="field-leading-icon" />
                                    <input
                                        type="text"
                                        placeholder="admin@instituicao.com ou operador"
                                        value={email}
                                        onChange={(e) => setEmail(e.target.value)}
                                        required
                                        className="native-input"
                                    />
                                </div>
                            </div>

                            {/* Password Input */}
                            <div className="field-group">
                                <div className="field-label-row">
                                    <label className="field-label">Senha</label>
                                    <Link to="/forgot-password" className="forgot-password-link">
                                        Esqueceu a password?
                                    </Link>
                                </div>
                                <div className="field-input-box">
                                    <FiLock className="field-leading-icon" />
                                    <input
                                        type={showPassword ? "text" : "password"}
                                        placeholder="••••••••••••"
                                        value={password}
                                        onChange={(e) => setPassword(e.target.value)}
                                        required
                                        className="native-input"
                                    />
                                    <button
                                        type="button"
                                        className="eye-toggle-btn"
                                        onClick={() => setShowPassword(!showPassword)}
                                        title={showPassword ? "Ocultar senha" : "Ver senha"}
                                    >
                                        {showPassword ? <FiEyeOff size={18} /> : <FiEye size={18} />}
                                    </button>
                                </div>
                            </div>

                            {/* 2FA Code Input if enabled */}
                            {require2FA && (
                                <div className="field-group">
                                    <label className="field-label">Código 2FA (Google Authenticator)</label>
                                    <div className="field-input-box">
                                        <FiLock className="field-leading-icon" />
                                        <input
                                            type="text"
                                            placeholder="000000"
                                            value={twoFactorToken}
                                            onChange={(e) => setTwoFactorToken(e.target.value)}
                                            required
                                            style={{ letterSpacing: '4px', textAlign: 'center', fontWeight: 'bold' }}
                                            className="native-input"
                                        />
                                    </div>
                                </div>
                            )}

                            {/* Submit Button */}
                            <button type="submit" disabled={loading} className="btn-institutional-submit">
                                {loading ? (
                                    <span>A autenticar...</span>
                                ) : (
                                    <>
                                        <FiLogIn size={18} />
                                        <span>Entrar</span>
                                    </>
                                )}
                            </button>
                        </form>

                        {/* Registration link */}
                        <div className="register-cta-text">
                            Não tem conta?{' '}
                            <Link to="/register-owner" className="register-cta-link">
                                Crie uma conta para a sua instituição.
                            </Link>
                        </div>

                        {/* Bottom Security Notice Card */}
                        <div className="security-notice-box">
                            <FiShield className="security-box-icon" size={20} />
                            <div className="security-box-text">
                                <strong>Está a aceder ao portal oficial de gestão de microcrédito.</strong> Por segurança, evite iniciar sessão em dispositivos públicos ou partilhados.
                            </div>
                        </div>

                        {/* Mobile App Reminder */}
                        <div className="mobile-app-subnote">
                            <FiSmartphone size={16} style={{ marginRight: 6, color: '#059669' }} />
                            <span>
                                É cliente individual? Aceda ao aplicativo móvel{' '}
                                <a
                                    href="https://cliente.gestaomodernaonline.com/"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    style={{ color: '#2563eb', fontWeight: 700, textDecoration: 'underline' }}
                                >
                                    TaquiMola (iOS & Android)
                                </a>.
                            </span>
                        </div>
                    </div>
                </div>
            </div>

            {/* MODAL DE PRIMEIRO ACESSO / DEFINIÇÃO OBRIGATÓRIA DE NOVA PALAVRA-PASSE */}
            <Modal
                isOpen={mustChangePassword}
                onClose={handleClosePasswordModal}
                title="Primeiro Acesso • Definição Obrigatória de Senha"
                type="info"
                maxWidth="480px"
            >
                <div style={{ textAlign: 'left', color: 'var(--text-main)' }}>
                    <div style={{
                        background: 'rgba(245, 158, 11, 0.12)',
                        border: '1px solid rgba(245, 158, 11, 0.3)',
                        borderRadius: '10px',
                        padding: '10px 14px',
                        marginBottom: '1.25rem',
                        fontSize: '0.85rem',
                        lineHeight: '1.45',
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '10px'
                    }}>
                        <FiKey size={18} style={{ color: '#d97706', flexShrink: 0, marginTop: '2px' }} />
                        <div>
                            A sua palavra-passe actual é provisória. Por motivos de segurança, defina e confirme uma nova senha pessoal forte antes de entrar.
                        </div>
                    </div>

                    {changeError && (
                        <div className="login-error-banner" style={{ marginBottom: '1rem' }}>
                            <FiAlertCircle className="error-alert-icon" />
                            <span>{changeError}</span>
                        </div>
                    )}

                    {changeSuccess && (
                        <div style={{
                            background: 'rgba(16, 185, 129, 0.1)',
                            border: '1px solid rgba(16, 185, 129, 0.3)',
                            borderRadius: '10px',
                            padding: '10px 14px',
                            color: '#059669',
                            fontSize: '0.85rem',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            marginBottom: '1rem',
                            fontWeight: 600
                        }}>
                            <FiCheckCircle size={16} />
                            <span>{changeSuccess}</span>
                        </div>
                    )}

                    <form onSubmit={handleChangePasswordSubmit} className="auth-form" style={{ gap: '1rem' }}>
                        {/* Nova Senha */}
                        <div className="field-group">
                            <label className="field-label">Nova Palavra-passe</label>
                            <div className="field-input-box">
                                <FiLock className="field-leading-icon" />
                                <input
                                    type={showNewPassword ? "text" : "password"}
                                    placeholder="•••••••••••• (mínimo 6 caracteres)"
                                    value={newPassword}
                                    onChange={(e) => setNewPassword(e.target.value)}
                                    required
                                    className="native-input"
                                />
                                <button
                                    type="button"
                                    className="eye-toggle-btn"
                                    onClick={() => setShowNewPassword(!showNewPassword)}
                                    title={showNewPassword ? "Ocultar senha" : "Ver senha"}
                                >
                                    {showNewPassword ? <FiEyeOff size={18} /> : <FiEye size={18} />}
                                </button>
                            </div>
                        </div>

                        {/* Confirmar Nova Senha */}
                        <div className="field-group">
                            <label className="field-label">Confirmar Nova Palavra-passe</label>
                            <div className="field-input-box">
                                <FiLock className="field-leading-icon" />
                                <input
                                    type={showConfirmPassword ? "text" : "password"}
                                    placeholder="Repita a nova palavra-passe"
                                    value={confirmPassword}
                                    onChange={(e) => setConfirmPassword(e.target.value)}
                                    required
                                    className="native-input"
                                />
                                <button
                                    type="button"
                                    className="eye-toggle-btn"
                                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                                    title={showConfirmPassword ? "Ocultar senha" : "Ver senha"}
                                >
                                    {showConfirmPassword ? <FiEyeOff size={18} /> : <FiEye size={18} />}
                                </button>
                            </div>
                        </div>

                        {/* Requisitos de Validação Visuais */}
                        <div style={{
                            background: '#f8fafc',
                            border: '1px solid #e2e8f0',
                            borderRadius: '10px',
                            padding: '0.75rem 0.95rem',
                            fontSize: '0.8rem',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '0.35rem'
                        }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', color: newPassword.length >= 6 ? '#059669' : '#94a3b8', fontWeight: newPassword.length >= 6 ? 600 : 400 }}>
                                <FiCheckCircle size={14} /> Pelo menos 6 caracteres
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', color: (newPassword && newPassword !== password) ? '#059669' : '#94a3b8', fontWeight: (newPassword && newPassword !== password) ? 600 : 400 }}>
                                <FiCheckCircle size={14} /> Diferente da senha provisória atribuída
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', color: (confirmPassword && newPassword === confirmPassword) ? '#059669' : '#94a3b8', fontWeight: (confirmPassword && newPassword === confirmPassword) ? 600 : 400 }}>
                                <FiCheckCircle size={14} /> Confirmação coincide perfeitamente
                            </div>
                        </div>

                        {/* Botões */}
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
                            <button
                                type="button"
                                className="btn-secondary"
                                onClick={handleClosePasswordModal}
                                disabled={changingPassword}
                            >
                                Cancelar
                            </button>
                            <button
                                type="submit"
                                disabled={changingPassword || !newPassword || !confirmPassword || newPassword.length < 6 || newPassword === password || newPassword !== confirmPassword}
                                className="btn-institutional-submit"
                                style={{
                                    marginTop: 0,
                                    width: 'auto',
                                    padding: '0.75rem 1.4rem',
                                    opacity: (!newPassword || !confirmPassword || newPassword.length < 6 || newPassword === password || newPassword !== confirmPassword) ? 0.6 : 1
                                }}
                            >
                                {changingPassword ? 'A guardar...' : 'Guardar e Entrar'}
                            </button>
                        </div>
                    </form>
                </div>
            </Modal>
        </div>
    );
};

export default Login;
