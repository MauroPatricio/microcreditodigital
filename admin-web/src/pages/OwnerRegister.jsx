import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { FiUser, FiMail, FiPhone, FiLock, FiFileText, FiCalendar, FiMapPin, FiBriefcase, FiArrowLeft, FiCheck, FiEye, FiEyeOff, FiImage, FiInfo, FiAlertCircle, FiX } from 'react-icons/fi';
import api from '../api';

const formatDateDisplay = (dateString) => {
    if (!dateString) return 'DD/MM/AAAA';
    const date = new Date(dateString);
    return date.toLocaleDateString('pt-MZ');
};

// Ícone customizado de Moedas em Crescimento (pilhas progressivas de moedas com seta ascendente)
const GrowingCoinsIcon = ({ size = 34, color = 'currentColor' }) => (
    <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        style={{ display: 'block' }}
    >
        {/* Pilha 1 (Inicial - 1 moeda) */}
        <ellipse cx="5" cy="18" rx="3.2" ry="1.4" fill={color} fillOpacity="0.32" stroke={color} strokeWidth="1.3" />
        <path d="M1.8 18v2.2c0 .77 1.43 1.4 3.2 1.4s3.2-.63 3.2-1.4V18" stroke={color} strokeWidth="1.3" />

        {/* Pilha 2 (Média - 2 moedas) */}
        <ellipse cx="12" cy="14" rx="3.2" ry="1.4" fill={color} fillOpacity="0.32" stroke={color} strokeWidth="1.3" />
        <path d="M8.8 14v2.2c0 .77 1.43 1.4 3.2 1.4s3.2-.63 3.2-1.4V14" stroke={color} strokeWidth="1.3" />
        <path d="M8.8 17.6v2.2c0 .77 1.43 1.4 3.2 1.4s3.2-.63 3.2-1.4v-2.2" stroke={color} strokeWidth="1.3" />

        {/* Pilha 3 (Alta - 3 moedas em crescimento) */}
        <ellipse cx="19" cy="10" rx="3.2" ry="1.4" fill={color} fillOpacity="0.32" stroke={color} strokeWidth="1.3" />
        <path d="M15.8 10v2.2c0 .77 1.43 1.4 3.2 1.4s3.2-.63 3.2-1.4V10" stroke={color} strokeWidth="1.3" />
        <path d="M15.8 13.6v2.2c0 .77 1.43 1.4 3.2 1.4s3.2-.63 3.2-1.4v-2.2" stroke={color} strokeWidth="1.3" />
        <path d="M15.8 17.2v2.2c0 .77 1.43 1.4 3.2 1.4s3.2-.63 3.2-1.4v-2.2" stroke={color} strokeWidth="1.3" />

        {/* Seta de Crescimento Ascendente */}
        <path
            d="M2 13L8 7.5L13.5 10.5L21.5 2.5"
            stroke={color}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
        />
        <path
            d="M16.5 2.5H21.5V7.5"
            stroke={color}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
        />
    </svg>
);

// Regras e limites para upload do logotipo da instituição
const MAX_LOGO_SIZE_MB = 5;
const MAX_LOGO_SIZE_BYTES = MAX_LOGO_SIZE_MB * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = [
    'image/png',
    'image/jpeg',
    'image/jpg',
    'image/webp',
    'image/svg+xml',
    'image/gif'
];
const ALLOWED_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.svg', '.gif'];

const OwnerRegister = () => {
    const navigate = useNavigate();
    const [step, setStep] = useState(1);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);
    const [logoPreview, setLogoPreview] = useState(null);
    const [logoError, setLogoError] = useState('');

    // Dados pessoais
    const [formData, setFormData] = useState({
        name: '',
        email: '',
        phone: '',
        password: '',
        confirmPassword: '',
        identityDocument: '',
        dateOfBirth: '',
        address: '',
        institutionName: '',
        institutionNuit: '',
        logo: null
    });

    const handleChange = (e) => {
        setFormData({ ...formData, [e.target.name]: e.target.value });
    };

    const handleFileChange = (e) => {
        const file = e.target.files[0];
        setLogoError('');
        setError('');

        if (!file) return;

        // 1. Validar formato de imagem (extensão e mimetype)
        const fileExtension = '.' + file.name.split('.').pop().toLowerCase();
        const isValidType = ALLOWED_IMAGE_TYPES.includes(file.type) || ALLOWED_EXTENSIONS.includes(fileExtension);

        if (!isValidType) {
            const currentExt = file.name.includes('.') ? fileExtension : 'desconhecido';
            setLogoError(
                `Formato "${currentExt}" não suportado. Por favor, envie uma imagem nos formatos válidos: PNG, JPG, JPEG, WEBP ou SVG.`
            );
            e.target.value = '';
            return;
        }

        // 2. Validar limite máximo aceitável (5 MB)
        if (file.size > MAX_LOGO_SIZE_BYTES) {
            const currentMB = (file.size / (1024 * 1024)).toFixed(2);
            setLogoError(
                `O arquivo tem ${currentMB} MB e excede o limite máximo permitido de ${MAX_LOGO_SIZE_MB} MB. Por favor, comprima a imagem ou selecione outro arquivo.`
            );
            e.target.value = '';
            return;
        }

        // 3. Validar se o arquivo não está corrompido ou vazio (0 bytes)
        if (file.size === 0) {
            setLogoError('O arquivo selecionado está vazio (0 bytes). Por favor, escolha uma imagem válida.');
            e.target.value = '';
            return;
        }

        // Arquivo validado com sucesso
        setFormData(prev => ({ ...prev, [e.target.name]: file }));
        if (logoPreview) {
            URL.revokeObjectURL(logoPreview);
        }
        setLogoPreview(URL.createObjectURL(file));
    };

    const handleRemoveLogo = (e) => {
        if (e) {
            e.preventDefault();
            e.stopPropagation();
        }
        if (logoPreview) {
            URL.revokeObjectURL(logoPreview);
        }
        setFormData(prev => ({ ...prev, logo: null }));
        setLogoPreview(null);
        setLogoError('');
        const fileInput = document.getElementById('logo-upload');
        if (fileInput) fileInput.value = '';
    };

    const handleNextStep = (e) => {
        e.preventDefault();
        setError('');

        if (step === 1) {
            if (formData.password !== formData.confirmPassword) {
                setError('As senhas não correspondem');
                return;
            }
            if (formData.password.length < 6) {
                setError('A senha deve ter no mínimo 6 caracteres');
                return;
            }
        }

        setStep(step + 1);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        setLoading(true);

        try {
            const data = new FormData();
            data.append('name', formData.name);
            data.append('email', formData.email);
            data.append('phone', formData.phone);
            data.append('password', formData.password);
            data.append('identityDocument', formData.identityDocument);
            data.append('dateOfBirth', formData.dateOfBirth);
            data.append('address', formData.address);
            data.append('role', 'owner');
            data.append('institutionName', formData.institutionName);
            data.append('institutionNuit', formData.institutionNuit);
            if (!formData.logo) {
                setLogoError('A logomarca da instituição é obrigatória. Por favor, faça o upload de uma imagem nos formatos aceites.');
                setError('Por favor, adicione a logomarca da instituição no Passo 2 antes de concluir.');
                setLoading(false);
                return;
            }
            data.append('logo', formData.logo);

            const res = await api.post('/auth/register', data, {
                headers: {
                    'Content-Type': 'multipart/form-data'
                }
            });

            if (res.data.success) {
                // Mostrar mensagem de sucesso
                setSuccess(true);
                // Login automático após registro
                localStorage.setItem('token', res.data.data.token);
                localStorage.setItem('refreshToken', res.data.data.refreshToken);
                localStorage.setItem('user', JSON.stringify(res.data.data.user));
                // Redirecionar após 3 segundos
                setTimeout(() => {
                    navigate('/dashboard');
                }, 3000);
            }
        } catch (err) {
            setError(err.response?.data?.message || 'Erro ao criar conta');
        } finally {
            setLoading(false);
        }
    };

    const inputStyle = {
        width: '100%',
        padding: '1rem 1rem 1rem 3rem',
        background: 'var(--bg-main)',
        borderRadius: '12px',
        color: 'var(--text-main)',
        fontSize: '0.95rem'
    };

    const iconStyle = {
        position: 'absolute',
        left: '1rem',
        top: '50%',
        transform: 'translateY(-50%)',
        color: 'var(--text-muted)'
    };

    // Tela de sucesso
    if (success) {
        return (
            <div style={{
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                minHeight: '100vh',
            background: '#080F1E',
                padding: '2rem 1rem'
            }}>
                <div className="glass" style={{
                    width: '100%',
                    maxWidth: '520px',
                    padding: '3rem 2.5rem',
                    borderRadius: '24px',
                    textAlign: 'center',
                    background: '#1E293B',
                    boxShadow: '0 8px 32px rgba(0, 0, 0, 0.4)',
                    border: '1px solid var(--border-light)'
                }}>
                    <div style={{
                        width: '80px',
                        height: '80px',
                        background: '#10b981',
                        borderRadius: '50%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '2.5rem',
                        color: 'var(--text-main)',
                        margin: '0 auto 2rem'
                    }}>
                        <FiCheck />
                    </div>
                    <h1 style={{ fontSize: '2rem', fontWeight: 800, marginBottom: '1rem', color: '#10b981' }}>
                        ✅ Conta Criada com Sucesso!
                    </h1>
                    <p style={{
                        color: 'var(--text-main)',
                        fontSize: '1.15rem',
                        marginBottom: '0.5rem',
                        fontWeight: 600
                    }}>
                        Instituição: <span style={{ color: 'var(--accent)' }}>"{formData.institutionName}"</span>
                    </p>
                    <p style={{ color: 'var(--text-muted)', marginBottom: '2rem', lineHeight: 1.6, fontSize: '0.95rem' }}>
                        Foi registrada com sucesso no sistema de microcrédito digital!
                        <br />
                        Redirecionando para o dashboard...
                    </p>
                    <div style={{
                        width: '100%',
                        height: '4px',
                        background: 'var(--bg-card-hover)',
                        borderRadius: '2px',
                        overflow: 'hidden'
                    }}>
                        <div style={{
                            height: '100%',
                            width: '100%',
                            background: 'linear-gradient(90deg, var(--accent) 0%, #10b981 100%)'
                        }} />
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div style={{
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            minHeight: '100vh',
            background: '#080F1E',
            padding: '2rem 1rem'
        }}>
            <div className="glass" style={{
                width: '100%',
                maxWidth: '520px',
                padding: '3rem 2.5rem',
                borderRadius: '24px',
                background: '#1E293B',
                boxShadow: '0 8px 32px rgba(0, 0, 0, 0.4)',
                border: '1px solid var(--border-light)'
            }}>
                <div style={{ textAlign: 'center', marginBottom: '2.5rem' }}>
                    <div style={{
                        width: '60px',
                        height: '60px',
                        background: 'linear-gradient(135deg, #06b6d4 0%, #0284c7 100%)',
                        borderRadius: '16px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: '#ffffff',
                        margin: '0 auto 1.5rem',
                        boxShadow: '0 8px 22px rgba(6, 182, 212, 0.35)'
                    }}>
                        <GrowingCoinsIcon size={34} />
                    </div>
                    <h1 style={{ fontSize: '1.8rem', fontWeight: 800, marginBottom: '0.5rem' }}>Criar conta da Instituição</h1>
                    <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem' }}>
                        Passo {step} de 2 - {step === 1 ? 'Dados pessoais do Representante' : 'Dados da Instituição'}
                    </p>
                </div>

                {/* Progress Bar */}
                <div style={{
                    height: '4px',
                    background: 'var(--bg-card-hover)',
                    borderRadius: '2px',
                    marginBottom: '2rem',
                    overflow: 'hidden'
                }}>
                    <div style={{
                        height: '100%',
                        width: step === 1 ? '50%' : '100%',
                        background: 'var(--accent)',
                        transition: 'width 0.3s ease',
                        borderRadius: '2px'
                    }} />
                </div>

                {step === 1 ? (
                    <form onSubmit={handleNextStep} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                        <div style={{ position: 'relative' }}>
                            <FiUser style={iconStyle} />
                            <input
                                type="text"
                                name="name"
                                placeholder="Nome completo"
                                value={formData.name}
                                onChange={handleChange}
                                required
                                style={inputStyle}
                            />
                        </div>

                        <div style={{ position: 'relative' }}>
                            <FiMail style={iconStyle} />
                            <input
                                type="email"
                                name="email"
                                placeholder="Email"
                                value={formData.email}
                                onChange={handleChange}
                                required
                                style={inputStyle}
                            />
                        </div>

                        <div style={{ position: 'relative' }}>
                            <FiPhone style={iconStyle} />
                            <input
                                type="tel"
                                name="phone"
                                placeholder="Telefone"
                                value={formData.phone}
                                onChange={handleChange}
                                required
                                style={inputStyle}
                            />
                        </div>

                        <div style={{ position: 'relative' }}>
                            <FiFileText style={iconStyle} />
                            <input
                                type="text"
                                name="identityDocument"
                                placeholder="Número do BI"
                                value={formData.identityDocument}
                                onChange={handleChange}
                                required
                                style={inputStyle}
                            />
                        </div>

                        <div>
                            <label style={{
                                display: 'block',
                                fontSize: '0.85rem',
                                fontWeight: 600,
                                color: 'var(--text-muted, #94a3b8)',
                                marginBottom: '0.4rem',
                                textAlign: 'left',
                                letterSpacing: '0.01em'
                            }}>
                                Data de Aniversário
                            </label>
                            <div style={{ position: 'relative' }}>
                                <FiCalendar style={iconStyle} />
                                <div className="date-input-wrapper" style={{ '--date-padding-left': '3rem' }} data-date={formatDateDisplay(formData.dateOfBirth)}>
                                    <input
                                        type="date"
                                        name="dateOfBirth"
                                        className="premium-date-input"
                                        placeholder="Data de aniversário"
                                        value={formData.dateOfBirth}
                                        onChange={handleChange}
                                        required
                                        style={{ ...inputStyle, background: 'transparent' }}
                                    />
                                </div>
                            </div>
                        </div>

                        <div style={{ position: 'relative' }}>
                            <FiMapPin style={iconStyle} />
                            <input
                                type="text"
                                name="address"
                                placeholder="Endereço"
                                value={formData.address}
                                onChange={handleChange}
                                required
                                style={inputStyle}
                            />
                        </div>

                        <div style={{ position: 'relative' }}>
                            <FiLock style={iconStyle} />
                            <input
                                type={showPassword ? "text" : "password"}
                                name="password"
                                placeholder="Senha"
                                value={formData.password}
                                onChange={handleChange}
                                required
                                style={{ ...inputStyle, paddingRight: '3rem' }}
                            />
                            <button
                                type="button"
                                onClick={() => setShowPassword(!showPassword)}
                                style={{
                                    position: 'absolute',
                                    right: '1rem',
                                    top: '50%',
                                    transform: 'translateY(-50%)',
                                    background: 'none',
                                    border: 'none',
                                    color: 'var(--text-muted)',
                                    cursor: 'pointer',
                                    padding: '0.5rem',
                                    display: 'flex',
                                    alignItems: 'center',
                                    transition: 'color 0.2s'
                                }}
                                onMouseEnter={(e) => e.currentTarget.style.color = 'var(--accent)'}
                                onMouseLeave={(e) => e.currentTarget.style.color = 'var(--text-muted)'}
                            >
                                {showPassword ? <FiEyeOff size={18} /> : <FiEye size={18} />}
                            </button>
                        </div>

                        <div style={{ position: 'relative' }}>
                            <FiLock style={iconStyle} />
                            <input
                                type={showConfirmPassword ? "text" : "password"}
                                name="confirmPassword"
                                placeholder="Confirmar senha"
                                value={formData.confirmPassword}
                                onChange={handleChange}
                                required
                                style={{ ...inputStyle, paddingRight: '3rem' }}
                            />
                            <button
                                type="button"
                                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                                style={{
                                    position: 'absolute',
                                    right: '1rem',
                                    top: '50%',
                                    transform: 'translateY(-50%)',
                                    background: 'none',
                                    border: 'none',
                                    color: 'var(--text-muted)',
                                    cursor: 'pointer',
                                    padding: '0.5rem',
                                    display: 'flex',
                                    alignItems: 'center',
                                    transition: 'color 0.2s'
                                }}
                                onMouseEnter={(e) => e.currentTarget.style.color = 'var(--accent)'}
                                onMouseLeave={(e) => e.currentTarget.style.color = 'var(--text-muted)'}
                            >
                                {showConfirmPassword ? <FiEyeOff size={18} /> : <FiEye size={18} />}
                            </button>
                        </div>

                        <button
                            type="submit"
                            className="btn-primary"
                            style={{
                                marginTop: '0.5rem',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '0.5rem'
                            }}
                        >
                            Próximo Passo →
                        </button>
                    </form>
                ) : (
                    <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                        
                        {/* Upload de Logotipo com Validação e Mensagens Explicativas */}
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: '1.25rem', width: '100%' }}>
                            <input 
                                type="file" 
                                id="logo-upload"
                                name="logo" 
                                accept=".png,.jpg,.jpeg,.webp,.svg,.gif,image/png,image/jpeg,image/webp,image/svg+xml,image/gif" 
                                onChange={handleFileChange}
                                style={{ display: 'none' }}
                            />
                            <label 
                                htmlFor="logo-upload"
                                style={{
                                    width: '130px',
                                    height: '130px',
                                    borderRadius: '20px',
                                    background: 'var(--bg-main)',
                                    border: logoError 
                                        ? '2px dashed var(--danger, #f43f5e)' 
                                        : logoPreview 
                                            ? '2px solid var(--success, #10b981)' 
                                            : '2px dashed var(--border-light, rgba(255,255,255,0.2))',
                                    boxShadow: logoError 
                                        ? '0 0 16px rgba(244, 63, 94, 0.25)' 
                                        : logoPreview 
                                            ? '0 0 16px rgba(16, 185, 129, 0.2)' 
                                            : 'none',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    cursor: 'pointer',
                                    overflow: 'hidden',
                                    position: 'relative',
                                    transition: 'all 0.3s ease',
                                    color: logoError ? 'var(--danger)' : 'var(--text-muted)'
                                }}
                                onMouseEnter={(e) => {
                                    if (!logoError) {
                                        e.currentTarget.style.borderColor = 'var(--accent)';
                                        e.currentTarget.style.color = 'var(--accent)';
                                    }
                                }}
                                onMouseLeave={(e) => {
                                    if (!logoError) {
                                        e.currentTarget.style.borderColor = logoPreview ? 'var(--success, #10b981)' : 'var(--border-light, rgba(255,255,255,0.2))';
                                        e.currentTarget.style.color = 'var(--text-muted)';
                                    }
                                }}
                            >
                                {logoPreview ? (
                                    <div style={{ position: 'relative', width: '100%', height: '100%', padding: '0.5rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                        <img src={logoPreview} alt="Logo Preview" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
                                    </div>
                                ) : (
                                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '1rem' }}>
                                        <FiImage size={32} style={{ marginBottom: '0.75rem', color: logoError ? 'var(--danger)' : 'inherit' }} />
                                        <span style={{ fontSize: '0.8rem', textAlign: 'center', fontWeight: 600 }}>Upload Logo</span>
                                        <span style={{ fontSize: '0.7rem', color: 'var(--danger)', marginTop: '0.25rem', fontWeight: 600 }}>* Obrigatório</span>
                                    </div>
                                )}
                            </label>

                            {/* Informações de Limite e Formatos Aceitos */}
                            <div style={{ 
                                marginTop: '0.65rem', 
                                textAlign: 'center',
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                gap: '0.2rem'
                            }}>
                                <span style={{ 
                                    fontSize: '0.78rem', 
                                    color: 'var(--text-muted)', 
                                    display: 'flex', 
                                    alignItems: 'center', 
                                    gap: '0.35rem' 
                                }}>
                                    <FiInfo size={13} style={{ color: 'var(--accent)' }} />
                                    Formatos válidos: <strong style={{ color: 'var(--text-main)' }}>PNG, JPG, WEBP, SVG</strong>
                                </span>
                                <span style={{ 
                                    fontSize: '0.74rem', 
                                    color: 'var(--text-muted)' 
                                }}>
                                    Limite máximo de tamanho: <strong style={{ color: 'var(--accent)' }}>{MAX_LOGO_SIZE_MB} MB</strong>
                                </span>
                            </div>

                            {/* Detalhes do Ficheiro Carregado + Botão Remover */}
                            {formData.logo && !logoError && (
                                <div style={{
                                    marginTop: '0.6rem',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '0.5rem',
                                    background: 'rgba(16, 185, 129, 0.12)',
                                    border: '1px solid rgba(16, 185, 129, 0.35)',
                                    padding: '0.4rem 0.75rem',
                                    borderRadius: '8px',
                                    fontSize: '0.78rem',
                                    color: '#10b981'
                                }}>
                                    <FiCheck size={14} />
                                    <span style={{ maxWidth: '220px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 500 }}>
                                        {formData.logo.name} ({(formData.logo.size / (1024 * 1024)).toFixed(2)} MB)
                                    </span>
                                    <button
                                        type="button"
                                        onClick={handleRemoveLogo}
                                        title="Remover logotipo"
                                        style={{
                                            background: 'none',
                                            border: 'none',
                                            cursor: 'pointer',
                                            color: 'var(--danger)',
                                            display: 'flex',
                                            alignItems: 'center',
                                            padding: '2px',
                                            marginLeft: '0.25rem'
                                        }}
                                    >
                                        <FiX size={15} />
                                    </button>
                                </div>
                            )}

                            {/* Mensagem de Erro Explicativa para o Cliente */}
                            {logoError && (
                                <div style={{
                                    marginTop: '0.75rem',
                                    padding: '0.7rem 0.9rem',
                                    background: 'rgba(239, 68, 68, 0.12)',
                                    border: '1px solid rgba(239, 68, 68, 0.35)',
                                    borderRadius: '10px',
                                    color: '#f87171',
                                    fontSize: '0.82rem',
                                    display: 'flex',
                                    alignItems: 'flex-start',
                                    gap: '0.5rem',
                                    lineHeight: 1.45,
                                    width: '100%',
                                    maxWidth: '380px',
                                    textAlign: 'left'
                                }}>
                                    <FiAlertCircle size={16} style={{ minWidth: '16px', marginTop: '2px', color: '#f87171' }} />
                                    <div>
                                        <strong style={{ color: '#ffffff' }}>Erro no upload da logomarca:</strong>
                                        <div style={{ marginTop: '0.2rem' }}>{logoError}</div>
                                    </div>
                                </div>
                            )}
                        </div>

                        <div style={{ position: 'relative' }}>
                            <FiBriefcase style={iconStyle} />
                            <input
                                type="text"
                                name="institutionName"
                                placeholder="Nome da Instituição"
                                value={formData.institutionName}
                                onChange={handleChange}
                                required
                                style={inputStyle}
                            />
                        </div>

                        <div style={{ position: 'relative' }}>
                            <FiFileText style={iconStyle} />
                            <input
                                type="text"
                                name="institutionNuit"
                                placeholder="NUIT da Instituição"
                                value={formData.institutionNuit}
                                onChange={handleChange}
                                required
                                style={inputStyle}
                            />
                        </div>

                        <div style={{ display: 'flex', gap: '1rem', marginTop: '0.5rem' }}>
                            <button
                                type="button"
                                onClick={() => setStep(1)}
                                className="btn-primary"
                                style={{
                                    flex: 1,
                                    background: 'var(--bg-main)',
                                    color: 'var(--text-main)',
                                    border: '1px solid var(--border-light, var(--border-light))',
                                    boxShadow: 'none',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: '0.5rem'
                                }}
                            >
                                ← Voltar
                            </button>
                            <button
                                type="submit"
                                disabled={loading}
                                className="btn-primary"
                                style={{
                                    flex: 2,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: '0.5rem'
                                }}
                            >
                                {loading ? 'Criando...' : 'Criar Conta'}
                            </button>
                        </div>
                    </form>
                )}

                {error && (
                    <div style={{
                        marginTop: '1.5rem',
                        padding: '0.75rem',
                        background: 'rgba(239, 68, 68, 0.1)',
                        color: 'var(--danger)',
                        borderRadius: '8px',
                        fontSize: '0.85rem',
                        fontWeight: 500
                    }}>
                        {error}
                    </div>
                )}

                <Link
                    to="/login"
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '0.5rem',
                        marginTop: '2rem',
                        color: 'var(--text-muted)',
                        textDecoration: 'none',
                        fontSize: '0.9rem',
                        transition: 'color 0.2s'
                    }}
                    onMouseEnter={(e) => e.currentTarget.style.color = 'var(--accent)'}
                    onMouseLeave={(e) => e.currentTarget.style.color = 'var(--text-muted)'}
                >
                    <FiArrowLeft />
                    Já tem uma conta? Fazer login
                </Link>
            </div>
        </div>
    );
};

export default OwnerRegister;
