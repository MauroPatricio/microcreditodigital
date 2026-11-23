import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import Layout from '../components/Layout';
import api from '../api';
import { FiSave, FiSettings, FiBriefcase, FiPercent, FiGlobe, FiMapPin, FiUpload, FiImage, FiUser, FiPhone, FiMail, FiDollarSign } from 'react-icons/fi';
import Modal from '../components/Modal';
import WhatsAppConnect from '../components/WhatsAppConnect';
import TwoFactorSetup from '../components/TwoFactorSetup';

const InstitutionSettings = () => {
    const { user, updateUser } = useAuth();
    const [institution, setInstitution] = useState(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [uploadingLogo, setUploadingLogo] = useState(false);
    const [logoPreview, setLogoPreview] = useState(null);
    const [modal, setModal] = useState({ isOpen: false, title: '', message: '', type: 'error' });
    const [testingEmail, setTestingEmail] = useState(false);
    const [testEmailAddress, setTestEmailAddress] = useState('');
    const [alertRecipientsText, setAlertRecipientsText] = useState('');
    const [formData, setFormData] = useState({
        name: '',
        email: '',
        phone: '',
        nuit: '',
        address: { street: '', city: '' },
        settings: {
            interestRates: { default: 15, management: 2, late: 10 },
            currency: 'MT',
            paymentAccounts: [],
            guaranteeSettings: { isRequired: false, requiredDocuments: [] },
            notificationSettings: {
                channels: { sms: true, email: true, push: true },
                remindersBeforeDue: [7, 3, 1],
                overdueReminderFrequency: 'weekly',
                emailConfig: {
                    senderName: '',
                    senderEmail: '',
                    smtpHost: '',
                    smtpPort: 587,
                    smtpSecure: false,
                    smtpUser: '',
                    smtpPassword: '',
                    hasSmtpPassword: false,
                    alertRecipients: [],
                    notifyOnPaymentReceived: true,
                    notifyOnPaymentConfirmed: true,
                }
            }
        }
    });
    const [ownerData, setOwnerData] = useState({ name: '', email: '', phone: '' });

    useEffect(() => {
        const fetchInstitution = async () => {
            try {
                const res = await api.get('/institutions/my');
                if (res.data.success) {
                    const inst = res.data.data;
                    setInstitution(inst);
                    setFormData(inst);
                    const recips = inst?.settings?.notificationSettings?.emailConfig?.alertRecipients || [];
                    setAlertRecipientsText(Array.isArray(recips) ? recips.join(', ') : '');
                }
                // Fetch owner/representative profile
                const userRes = await api.get('/auth/me');
                if (userRes.data.success) {
                    const u = userRes.data.data.user;
                    setOwnerData({ name: u.name || '', email: u.email || '', phone: u.phone || '' });
                }
            } catch (error) {
                console.error("Error fetching institution", error);
            } finally {
                setLoading(false);
            }
        };

        fetchInstitution();
    }, []);

    const handleChange = (e) => {
        const { name, value } = e.target;
        if (name.includes('.')) {
            const [parent, child] = name.split('.');
            setFormData({
                ...formData,
                [parent]: { ...formData[parent], [child]: value }
            });
        } else {
            setFormData({ ...formData, [name]: value });
        }
    };

    const handleRateChange = (rateName, value) => {
        const num = parseFloat(value);
        const safeNum = isNaN(num) ? 0 : Math.max(0, num);
        setFormData({
            ...formData,
            settings: {
                ...formData.settings,
                interestRates: {
                    ...formData.settings.interestRates,
                    [rateName]: safeNum
                }
            }
        });
    };

    const handleAddRecipient = (emailToAdd) => {
        const clean = emailToAdd?.trim().toLowerCase();
        if (!clean) return;
        const currentList = alertRecipientsText
            .split(/[,;\s]+/)
            .map(s => s.trim())
            .filter(Boolean);
        if (!currentList.includes(clean)) {
            const newList = [...currentList, clean];
            setAlertRecipientsText(newList.join(', '));
        }
    };

    const handleRemoveRecipient = (emailToRemove) => {
        const currentList = alertRecipientsText
            .split(/[,;\s]+/)
            .map(s => s.trim())
            .filter(Boolean);
        const newList = currentList.filter(e => e.toLowerCase() !== emailToRemove.toLowerCase());
        setAlertRecipientsText(newList.join(', '));
    };

    const handleLogoUpload = async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        // Preview local
        const reader = new FileReader();
        reader.onloadend = () => {
            setLogoPreview(reader.result);
        };
        reader.readAsDataURL(file);

        const formDataFile = new FormData();
        formDataFile.append('logo', file);

        setUploadingLogo(true);
        try {
            const res = await api.post('/institutions/my/logo', formDataFile, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });
            if (res.data.success) {
                // Atualizar o estado global ou o formData se necessário
                setFormData(prev => ({
                    ...prev,
                    settings: {
                        ...prev.settings,
                        appearance: {
                            ...prev.settings?.appearance,
                            logoUrl: res.data.data.logoUrl
                        }
                    }
                }));
                // Atualizar dados globais do usuário para atualizar Sidebar, etc.
                updateUser();
            }
        } catch (error) {
            console.error("Error uploading logo", error);
            setModal({
                isOpen: true,
                title: 'Erro de Upload',
                message: 'Não foi possível enviar o logo. Verifique se o arquivo é uma imagem válida e tem menos de 2MB.',
                type: 'error'
            });
        } finally {
            setUploadingLogo(false);
        }
    };

    const addPaymentAccount = () => {
        setFormData(prev => ({
            ...prev,
            settings: {
                ...prev.settings,
                paymentAccounts: [
                    ...(prev.settings.paymentAccounts || []),
                    { provider: 'mpesa', accountName: '', accountNumber: '', isActive: true }
                ]
            }
        }));
    };

    const updatePaymentAccount = (index, field, value) => {
        setFormData(prev => {
            const newAccounts = [...(prev.settings.paymentAccounts || [])];
            newAccounts[index][field] = value;
            return {
                ...prev,
                settings: { ...prev.settings, paymentAccounts: newAccounts }
            };
        });
    };

    const removePaymentAccount = (index) => {
        setFormData(prev => {
            const newAccounts = [...(prev.settings.paymentAccounts || [])];
            newAccounts.splice(index, 1);
            return {
                ...prev,
                settings: { ...prev.settings, paymentAccounts: newAccounts }
            };
        });
    };

    const toggleGuaranteeRequired = (isRequired) => {
        setFormData(prev => ({
            ...prev,
            settings: {
                ...prev.settings,
                guaranteeSettings: {
                    ...prev.settings.guaranteeSettings,
                    isRequired
                }
            }
        }));
    };

    const updateEmailConfig = (field, value) => {
        setFormData((prev) => ({
            ...prev,
            settings: {
                ...prev.settings,
                notificationSettings: {
                    ...(prev.settings?.notificationSettings || {}),
                    emailConfig: {
                        ...(prev.settings?.notificationSettings?.emailConfig || {}),
                        [field]: value,
                    },
                },
            },
        }));
    };

    const toggleNotificationChannel = (channel, checked) => {
        setFormData((prev) => ({
            ...prev,
            settings: {
                ...prev.settings,
                notificationSettings: {
                    ...(prev.settings?.notificationSettings || {}),
                    channels: {
                        ...(prev.settings?.notificationSettings?.channels || {}),
                        [channel]: checked,
                    },
                },
            },
        }));
    };

    const handleTestEmail = async () => {
        setTestingEmail(true);
        try {
            const parsedRecipients = alertRecipientsText
                .split(/[,;\s]+/)
                .map((s) => s.trim())
                .filter(Boolean);
            const emailConfigPayload = {
                ...(formData.settings?.notificationSettings?.emailConfig || {}),
                alertRecipients: parsedRecipients,
            };
            const res = await api.post('/institutions/my/test-email', {
                to: testEmailAddress.trim() || undefined,
                emailConfig: emailConfigPayload,
            });
            setModal({
                isOpen: true,
                title: 'Email Enviado',
                message: res.data.message || 'Email de teste enviado com sucesso!',
                type: 'success',
            });
        } catch (error) {
            setModal({
                isOpen: true,
                title: 'Erro no Envio de Email',
                message: error.response?.data?.message || 'Não foi possível enviar o email de teste.',
                type: 'error',
            });
        } finally {
            setTestingEmail(false);
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        // Não permitir valores negativos
        const rates = formData.settings?.interestRates || {};
        if ((rates.default !== undefined && Number(rates.default) < 0) ||
            (rates.management !== undefined && Number(rates.management) < 0) ||
            (rates.late !== undefined && Number(rates.late) < 0)) {
            setModal({
                isOpen: true,
                title: 'Validação',
                message: 'As taxas de juro, taxa de gestão e multas não podem ser valores negativos.',
                type: 'error'
            });
            return;
        }

        setSaving(true);
        try {
            const parsedRecipients = alertRecipientsText
                .split(/[,;\s]+/)
                .map((s) => s.trim())
                .filter(Boolean);
            const payload = {
                ...formData,
                settings: {
                    ...formData.settings,
                    notificationSettings: {
                        ...(formData.settings?.notificationSettings || {}),
                        emailConfig: {
                            ...(formData.settings?.notificationSettings?.emailConfig || {}),
                            alertRecipients: parsedRecipients,
                        },
                    },
                },
            };
            const res = await api.put('/institutions/my', payload);
            if (res.data.success) {
                setModal({
                    isOpen: true,
                    title: 'Sucesso!',
                    message: 'As configurações da instituição foram atualizadas com sucesso.',
                    type: 'success'
                });
                updateUser(); // Refrescar dados do topo/sidebar
            }
        } catch (error) {
            console.error("Error updating settings", error);
            setModal({
                isOpen: true,
                title: 'Erro',
                message: error.response?.data?.message || 'Erro ao salvar configurações.',
                type: 'error'
            });
        } finally {
            setSaving(false);
        }
    };

    if (loading) return <Layout><div style={{ color: 'var(--accent)' }}>Carregando configurações...</div></Layout>;

    return (
        <Layout>
            <div style={{ marginBottom: '2rem' }}>
                <h1 style={{ fontSize: '1.8rem', fontWeight: 800 }}>Configurações da Instituição</h1>
                <p style={{ color: 'var(--text-muted)' }}>Gerencie as regras de negócio e a identidade da sua firma.</p>
            </div>

            <div style={{
                backgroundColor: '#eff6ff',
                border: '1px solid #bfdbfe',
                borderRadius: '14px',
                padding: '1rem 1.25rem',
                marginBottom: '1.75rem',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.75rem'
            }}>
                <div>
                    <strong style={{ color: '#1e40af', fontSize: '0.95rem' }}>Simulador de Crédito & Limites Progressivos</strong>
                    <p style={{ margin: '2px 0 0', fontSize: '0.82rem', color: '#2563eb' }}>
                        Configure os prazos ativos (15, 21 e 30 dias), limites para novos clientes e regras de aumento progressivo.
                    </p>
                </div>
                <a
                    href="/settings/credit-simulator"
                    className="btn btn-primary"
                    style={{ fontSize: '0.85rem', fontWeight: 800, textDecoration: 'none', display: 'inline-block' }}
                >
                    Configurar Simulador
                </a>
            </div>

            <form onSubmit={handleSubmit}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2rem' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
                        {/* Identidade */}
                        <div className="card">
                            <h3 style={{ marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '1rem', fontWeight: 700 }}>
                                <FiBriefcase style={{ color: 'var(--accent)' }} /> Identidade Corporativa
                            </h3>

                            {/* Logo Upload — Large Centered Square */}
                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: '1.75rem' }}>
                                <input type="file" id="logo-settings-upload" hidden accept="image/*" onChange={handleLogoUpload} disabled={uploadingLogo} />
                                <label
                                    htmlFor="logo-settings-upload"
                                    style={{
                                        width: '140px',
                                        height: '140px',
                                        borderRadius: '16px',
                                        background: 'var(--bg-main)',
                                        border: '2px dashed var(--border-light)',
                                        display: 'flex',
                                        flexDirection: 'column',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        cursor: uploadingLogo ? 'not-allowed' : 'pointer',
                                        overflow: 'hidden',
                                        position: 'relative',
                                        transition: 'border-color 0.2s',
                                        color: 'var(--text-muted)'
                                    }}
                                    onMouseEnter={(e) => { if (!uploadingLogo) e.currentTarget.style.borderColor = 'var(--accent)'; }}
                                    onMouseLeave={(e) => { e.currentTarget.style.borderColor = 'rgba(255,255,255,0.12)'; }}
                                >
                                    {(logoPreview || formData.settings?.appearance?.logoUrl) ? (
                                        <img
                                            src={logoPreview || `${api.defaults.baseURL.replace('/api', '')}${formData.settings?.appearance?.logoUrl}`}
                                            alt="Logo"
                                            style={{ width: '100%', height: '100%', objectFit: 'contain', padding: '0.75rem' }}
                                        />
                                    ) : (
                                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem', padding: '1rem' }}>
                                            <FiImage size={30} />
                                            <span style={{ fontSize: '0.75rem', textAlign: 'center', fontWeight: 500 }}>Clique para
uplodar logo</span>
                                        </div>
                                    )}
                                    {uploadingLogo && (
                                        <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                            <div style={{ width: '20px', height: '20px', border: '2px solid white', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }}></div>
                                        </div>
                                    )}
                                </label>
                                <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.75rem', textAlign: 'center' }}>PNG ou JPEG, máx 2MB. Recomendado 400×400px.</p>
                            </div>

                            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>

                                <div>
                                    <label style={{ display: 'block', fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.5rem' }}>Nome da Instituição</label>
                                    <input
                                        type="text" name="name" value={formData.name} onChange={handleChange}
                                        style={{ width: '100%', padding: '0.75rem', background: 'var(--bg-main)', border: '1px solid var(--border-light)', borderRadius: '8px', color: 'var(--text-main)' }}
                                    />
                                </div>
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                                    <div>
                                        <label style={{ display: 'block', fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.5rem' }}>NUIT / Registro</label>
                                        <input
                                            type="text" name="nuit" value={formData.nuit} onChange={handleChange}
                                            style={{ width: '100%', padding: '0.75rem', background: 'var(--bg-main)', border: '1px solid var(--border-light)', borderRadius: '8px', color: 'var(--text-main)' }}
                                        />
                                    </div>
                                    <div>
                                        <label style={{ display: 'block', fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.5rem' }}>Telefone</label>
                                        <input
                                            type="text" name="phone" value={formData.phone} onChange={handleChange}
                                            style={{ width: '100%', padding: '0.75rem', background: 'var(--bg-main)', border: '1px solid var(--border-light)', borderRadius: '8px', color: 'var(--text-main)' }}
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label style={{ display: 'block', fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.5rem' }}>Email de Contato</label>
                                    <input
                                        type="email" name="email" value={formData.email} onChange={handleChange}
                                        style={{ width: '100%', padding: '0.75rem', background: 'var(--bg-main)', border: '1px solid var(--border-light)', borderRadius: '8px', color: 'var(--text-main)' }}
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Personalização Visual */}
                        <div className="card">
                            <h3 style={{ marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                <FiImage style={{ color: 'var(--accent)' }} /> Identidade Visual
                            </h3>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                                <div>
                                    <label style={{ display: 'block', fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.75rem' }}>Cor Primária do Sistema</label>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                                        <input
                                            type="color"
                                            name="settings.appearance.primaryColor"
                                            value={formData.settings?.appearance?.primaryColor || '#00FF00'}
                                            onChange={(e) => {
                                                setFormData({
                                                    ...formData,
                                                    settings: {
                                                        ...formData.settings,
                                                        appearance: {
                                                            ...formData.settings?.appearance,
                                                            primaryColor: e.target.value
                                                        }
                                                    }
                                                });
                                            }}
                                            style={{
                                                width: '50px',
                                                height: '50px',
                                                padding: '0',
                                                border: 'none',
                                                borderRadius: '8px',
                                                background: 'none',
                                                cursor: 'pointer'
                                            }}
                                        />
                                        <div>
                                            <p style={{ fontWeight: 700, fontSize: '0.9rem' }}>{formData.settings?.appearance?.primaryColor || '#0A2540'}</p>
                                            <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Esta cor será usada em botões, ícones e destaques.</p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Dados do Representante */}
                        <div className="card">
                            <h3 style={{ marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '1rem', fontWeight: 700 }}>
                                <FiUser style={{ color: 'var(--accent)' }} /> Dados do Representante
                            </h3>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                                <div>
                                    <label>Nome Completo</label>
                                    <div style={{ position: 'relative' }}>
                                        <FiUser style={{ position: 'absolute', left: '0.85rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', fontSize: '0.9rem' }} />
                                        <input type="text" value={ownerData.name} onChange={(e) => setOwnerData({ ...ownerData, name: e.target.value })} style={{ paddingLeft: '2.5rem' }} placeholder="Nome do representante" />
                                    </div>
                                </div>
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                                    <div>
                                        <label>Email</label>
                                        <div style={{ position: 'relative' }}>
                                            <FiMail style={{ position: 'absolute', left: '0.85rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', fontSize: '0.9rem' }} />
                                            <input type="email" value={ownerData.email} onChange={(e) => setOwnerData({ ...ownerData, email: e.target.value })} style={{ paddingLeft: '2.5rem' }} placeholder="email@empresa.com" />
                                        </div>
                                    </div>
                                    <div>
                                        <label>Telefone</label>
                                        <div style={{ position: 'relative' }}>
                                            <FiPhone style={{ position: 'absolute', left: '0.85rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', fontSize: '0.9rem' }} />
                                            <input type="text" value={ownerData.phone} onChange={(e) => setOwnerData({ ...ownerData, phone: e.target.value })} style={{ paddingLeft: '2.5rem' }} placeholder="+258 8x xxx xxxx" />
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Configuração de 2FA */}
                        <TwoFactorSetup />

                        {/* Endereço */}
                        <div className="card">
                            <h3 style={{ marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                <FiMapPin style={{ color: 'var(--accent)' }} /> Localização
                            </h3>
                            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '1rem' }}>
                                <div>
                                    <label style={{ display: 'block', fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.5rem' }}>Endereço / Rua</label>
                                    <input
                                        type="text" name="address.street" value={formData.address?.street} onChange={handleChange}
                                        style={{ width: '100%', padding: '0.75rem', background: 'var(--bg-main)', border: '1px solid var(--border-light)', borderRadius: '8px', color: 'var(--text-main)' }}
                                    />
                                </div>
                                <div>
                                    <label style={{ display: 'block', fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.5rem' }}>Cidade</label>
                                    <input
                                        type="text" name="address.city" value={formData.address?.city} onChange={handleChange}
                                        style={{ width: '100%', padding: '0.75rem', background: 'var(--bg-main)', border: '1px solid var(--border-light)', borderRadius: '8px', color: 'var(--text-main)' }}
                                    />
                                </div>
                            </div>
                        </div>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
                        {/* Taxas e Regras */}

                        {/* Taxas e Regras */}
                        <div className="card">
                            <h3 style={{ marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                <FiPercent style={{ color: 'var(--accent)' }} /> Taxas e Regras de Negócio
                            </h3>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                                <div>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                                        <label style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-muted)' }}>Taxa de Juros Padrão (%)</label>
                                        <span style={{
                                            color: 'var(--text-heading)',
                                            fontWeight: 800,
                                            fontSize: '1.2rem',
                                            background: 'linear-gradient(135deg, var(--accent) 0%, var(--primary-light) 100%)',
                                            padding: '0.25rem 0.8rem',
                                            borderRadius: '8px',
                                            minWidth: '70px',
                                            textAlign: 'center',
                                            boxShadow: '0 4px 10px rgba(0,0,0,0.2)'
                                        }}>{Math.max(0, formData.settings?.interestRates?.default || 0)}%</span>
                                    </div>
                                    <input
                                        type="range" min="0" max="100" step="0.5"
                                        value={Math.max(0, formData.settings?.interestRates?.default || 0)}
                                        onChange={(e) => handleRateChange('default', e.target.value)}
                                        style={{ width: '100%', accentColor: 'var(--accent)' }}
                                    />
                                    <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.5rem' }}>Aplicada mensalmente sobre o montante aprovado.</p>
                                </div>

                                <div style={{ paddingTop: '1rem', borderTop: '1px solid var(--border-light)' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '1rem' }}>
                                        <div>
                                            <p style={{ fontSize: '0.9rem', fontWeight: 600 }}>Taxa de Gestão</p>
                                            <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Custo fixo por contrato</p>
                                        </div>
                                        <input
                                            type="number"
                                            min="0"
                                            step="any"
                                            value={Math.max(0, formData.settings?.interestRates?.management ?? 0)}
                                            onChange={(e) => handleRateChange('management', e.target.value)}
                                            onKeyDown={(e) => {
                                                if (e.key === '-' || e.key === 'e') e.preventDefault();
                                            }}
                                            style={{ width: '80px', padding: '0.5rem', background: 'var(--bg-main)', border: '1px solid var(--border-light)', borderRadius: '6px', color: 'var(--text-main)', textAlign: 'center' }}
                                        />
                                    </div>
                                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                        <div>
                                            <p style={{ fontSize: '0.9rem', fontWeight: 600 }}>Multa por Atraso (%)</p>
                                            <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Sobre o valor da parcela</p>
                                        </div>
                                        <input
                                            type="number"
                                            min="0"
                                            step="any"
                                            value={Math.max(0, formData.settings?.interestRates?.late ?? 0)}
                                            onChange={(e) => handleRateChange('late', e.target.value)}
                                            onKeyDown={(e) => {
                                                if (e.key === '-' || e.key === 'e') e.preventDefault();
                                            }}
                                            style={{ width: '80px', padding: '0.5rem', background: 'var(--bg-main)', border: '1px solid var(--border-light)', borderRadius: '6px', color: 'var(--text-main)', textAlign: 'center' }}
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Garantia */}
                        <div className="card">
                            <h3 style={{ marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                <FiBriefcase style={{ color: 'var(--accent)' }} /> Configurações de Garantia
                            </h3>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                <div>
                                    <p style={{ fontSize: '0.9rem', fontWeight: 600 }}>Exigir Garante</p>
                                    <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Os clientes deverão adicionar um fiador.</p>
                                </div>
                                <label style={{ display: 'flex', alignItems: 'center', cursor: 'pointer' }}>
                                    <input 
                                        type="checkbox" 
                                        checked={formData.settings?.guaranteeSettings?.isRequired || false}
                                        onChange={(e) => toggleGuaranteeRequired(e.target.checked)}
                                        style={{ width: '18px', height: '18px', accentColor: 'var(--accent)' }}
                                    />
                                    <span style={{ marginLeft: '0.5rem', fontSize: '0.85rem' }}>Obrigatório</span>
                                </label>
                            </div>
                        </div>

                        {/* Contas de Pagamento */}
                        <div className="card">
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                                <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', margin: 0 }}>
                                    <FiDollarSign style={{ color: 'var(--accent)' }} /> Contas de Pagamento
                                </h3>
                                <button type="button" onClick={addPaymentAccount} style={{ background: 'var(--accent)', color: '#fff', border: 'none', padding: '0.4rem 0.8rem', borderRadius: '6px', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer' }}>
                                    + Adicionar Conta
                                </button>
                            </div>
                            
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                                {formData.settings?.paymentAccounts?.map((account, index) => (
                                    <div key={index} style={{ padding: '1rem', border: '1px solid var(--border-light)', borderRadius: '8px', background: 'var(--bg-main)' }}>
                                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr 1fr auto', gap: '1rem', alignItems: 'end' }}>
                                            <div>
                                                <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '0.25rem', display: 'block' }}>Provedor</label>
                                                <select 
                                                    value={account.provider} 
                                                    onChange={(e) => updatePaymentAccount(index, 'provider', e.target.value)}
                                                    style={{ width: '100%', padding: '0.5rem', background: 'var(--bg-panel)', border: '1px solid var(--border-light)', borderRadius: '6px', color: 'var(--text-main)' }}
                                                >
                                                    <option value="mpesa">M-Pesa</option>
                                                    <option value="emola">E-mola</option>
                                                    <option value="bank">Conta Bancária</option>
                                                </select>
                                            </div>
                                            <div>
                                                <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '0.25rem', display: 'block' }}>Nome da Conta</label>
                                                <input 
                                                    type="text" value={account.accountName} placeholder="Nome do Titular"
                                                    onChange={(e) => updatePaymentAccount(index, 'accountName', e.target.value)}
                                                    style={{ width: '100%', padding: '0.5rem', background: 'var(--bg-panel)', border: '1px solid var(--border-light)', borderRadius: '6px', color: 'var(--text-main)' }}
                                                />
                                            </div>
                                            <div>
                                                <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '0.25rem', display: 'block' }}>Número</label>
                                                <input 
                                                    type="text" value={account.accountNumber} placeholder="Número"
                                                    onChange={(e) => updatePaymentAccount(index, 'accountNumber', e.target.value)}
                                                    style={{ width: '100%', padding: '0.5rem', background: 'var(--bg-panel)', border: '1px solid var(--border-light)', borderRadius: '6px', color: 'var(--text-main)' }}
                                                />
                                            </div>
                                            <button type="button" onClick={() => removePaymentAccount(index)} style={{ background: 'transparent', border: 'none', color: 'var(--error)', padding: '0.5rem', cursor: 'pointer' }}>
                                                Remover
                                            </button>
                                        </div>
                                    </div>
                                ))}
                                {(!formData.settings?.paymentAccounts || formData.settings?.paymentAccounts?.length === 0) && (
                                    <p style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}>Nenhuma conta configurada. Adicione contas para os clientes realizarem pagamentos.</p>
                                )}
                            </div>
                        </div>

                        {/* Notificações & Emails (Envio e Recepção de Alertas) */}
                        <div className="card">
                            <h3 style={{ marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                <FiMail style={{ color: 'var(--accent)' }} /> Emails de Notificação & Alertas
                            </h3>
                            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '1.25rem' }}>
                                Configure quais emails da microcrédito recebem notificações automáticas de registos, créditos e pagamentos.
                            </p>

                            <div style={{ display: 'flex', gap: '1.25rem', flexWrap: 'wrap', marginBottom: '1.25rem' }}>
                                {[
                                    { key: 'email', label: 'Alertas por Email' },
                                    { key: 'push', label: 'Notificações Push / App' },
                                    { key: 'sms', label: 'Alertas por SMS' },
                                ].map((ch) => (
                                    <label key={ch.key} style={{ display: 'flex', alignItems: 'center', gap: '6px', margin: 0, cursor: 'pointer', fontSize: '0.85rem' }}>
                                        <input
                                            type="checkbox"
                                            checked={formData.settings?.notificationSettings?.channels?.[ch.key] !== false}
                                            onChange={(e) => toggleNotificationChannel(ch.key, e.target.checked)}
                                            style={{ width: 'auto' }}
                                        />
                                        {ch.label}
                                    </label>
                                ))}
                            </div>

                            <div style={{ marginBottom: '1.25rem' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                                    <label style={{ margin: 0, fontWeight: 700, fontSize: '0.88rem' }}>
                                        Emails para Recepção de Notificações e Alertas *
                                    </label>
                                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                        Separe múltiplos emails com vírgula
                                    </span>
                                </div>

                                {/* Botões de Preenchimento Rápido com 1 clique */}
                                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '0.65rem' }}>
                                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Adicionar rapidamente:</span>
                                    {formData.email && (
                                        <button
                                            type="button"
                                            onClick={() => handleAddRecipient(formData.email)}
                                            style={{
                                                background: 'rgba(56, 189, 248, 0.1)',
                                                border: '1px solid rgba(56, 189, 248, 0.3)',
                                                color: 'var(--accent)',
                                                borderRadius: '20px',
                                                padding: '0.2rem 0.65rem',
                                                fontSize: '0.75rem',
                                                fontWeight: 600,
                                                cursor: 'pointer',
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                gap: '0.35rem',
                                                transition: 'all 0.15s ease'
                                            }}
                                            title="Clique para adicionar o email da instituição"
                                        >
                                            + Email da Instituição ({formData.email})
                                        </button>
                                    )}
                                    {ownerData.email && ownerData.email !== formData.email && (
                                        <button
                                            type="button"
                                            onClick={() => handleAddRecipient(ownerData.email)}
                                            style={{
                                                background: 'rgba(16, 185, 129, 0.1)',
                                                border: '1px solid rgba(16, 185, 129, 0.3)',
                                                color: '#10b981',
                                                borderRadius: '20px',
                                                padding: '0.2rem 0.65rem',
                                                fontSize: '0.75rem',
                                                fontWeight: 600,
                                                cursor: 'pointer',
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                gap: '0.35rem',
                                                transition: 'all 0.15s ease'
                                            }}
                                            title="Clique para adicionar o email do administrador"
                                        >
                                            + Email do Administrador ({ownerData.email})
                                        </button>
                                    )}
                                </div>

                                {/* Visualizador de Tags dos Emails Ativos */}
                                {(() => {
                                    const parsed = alertRecipientsText
                                        .split(/[,;\s]+/)
                                        .map(s => s.trim())
                                        .filter(Boolean);
                                    if (parsed.length === 0) return null;
                                    return (
                                        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginBottom: '0.65rem' }}>
                                            {parsed.map(em => (
                                                <span key={em} style={{
                                                    display: 'inline-flex', alignItems: 'center', gap: '0.35rem',
                                                    padding: '0.25rem 0.65rem', borderRadius: '8px',
                                                    background: 'rgba(56, 189, 248, 0.12)', color: 'var(--accent)',
                                                    border: '1px solid rgba(56, 189, 248, 0.28)', fontSize: '0.8rem', fontWeight: 600
                                                }}>
                                                    <FiMail size={12} /> {em}
                                                    <button
                                                        type="button"
                                                        onClick={() => handleRemoveRecipient(em)}
                                                        style={{
                                                            background: 'none', border: 'none', color: 'inherit',
                                                            cursor: 'pointer', padding: '0 2px', display: 'flex', alignItems: 'center',
                                                            opacity: 0.75
                                                        }}
                                                        title="Remover este email"
                                                    >
                                                        ✕
                                                    </button>
                                                </span>
                                            ))}
                                        </div>
                                    );
                                })()}

                                <input
                                    type="text"
                                    placeholder="ex: financeiro@empresa.co.mz, gerente@empresa.co.mz"
                                    value={alertRecipientsText}
                                    onChange={(e) => setAlertRecipientsText(e.target.value)}
                                    style={{
                                        width: '100%',
                                        padding: '0.75rem',
                                        background: 'var(--bg-main)',
                                        border: '1px solid var(--border-light)',
                                        borderRadius: '8px',
                                        color: 'var(--text-main)',
                                        fontSize: '0.88rem'
                                    }}
                                />
                                <p style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>
                                    💡 Se deixar este campo vazio, os alertas serão enviados automaticamente para o email principal da instituição (<strong>{formData.email || 'email cadastrado'}</strong>).
                                </p>
                            </div>

                            {/* Seleção Granular dos Eventos que Disparam Notificação */}
                            <div style={{ marginBottom: '1.25rem', padding: '1rem', background: 'var(--bg-main)', borderRadius: '10px', border: '1px solid var(--border-light)' }}>
                                <p style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-heading)', marginBottom: '0.75rem' }}>
                                    Eventos que disparam envio de notificação por email para a microcrédito:
                                </p>
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '0.75rem' }}>
                                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: 0, cursor: 'pointer', fontSize: '0.82rem' }}>
                                        <input
                                            type="checkbox"
                                            checked={formData.settings?.notificationSettings?.emailConfig?.notifyOnClientRegistration !== false}
                                            onChange={(e) => updateEmailConfig('notifyOnClientRegistration', e.target.checked)}
                                            style={{ width: 'auto' }}
                                        />
                                        <span><strong>Novos registos de clientes</strong> (receber dados de novos clientes)</span>
                                    </label>
                                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: 0, cursor: 'pointer', fontSize: '0.82rem' }}>
                                        <input
                                            type="checkbox"
                                            checked={formData.settings?.notificationSettings?.emailConfig?.notifyOnCreditRequest !== false}
                                            onChange={(e) => updateEmailConfig('notifyOnCreditRequest', e.target.checked)}
                                            style={{ width: 'auto' }}
                                        />
                                        <span><strong>Novas solicitações de crédito</strong> (pedidos de empréstimo)</span>
                                    </label>
                                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: 0, cursor: 'pointer', fontSize: '0.82rem' }}>
                                        <input
                                            type="checkbox"
                                            checked={formData.settings?.notificationSettings?.emailConfig?.notifyOnPaymentReceived !== false}
                                            onChange={(e) => updateEmailConfig('notifyOnPaymentReceived', e.target.checked)}
                                            style={{ width: 'auto' }}
                                        />
                                        <span><strong>Pagamentos recebidos</strong> (comprovativos de clientes)</span>
                                    </label>
                                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: 0, cursor: 'pointer', fontSize: '0.82rem' }}>
                                        <input
                                            type="checkbox"
                                            checked={formData.settings?.notificationSettings?.emailConfig?.notifyOnPaymentConfirmed !== false}
                                            onChange={(e) => updateEmailConfig('notifyOnPaymentConfirmed', e.target.checked)}
                                            style={{ width: 'auto' }}
                                        />
                                        <span><strong>Confirmação de pagamentos</strong> (recibos gerados)</span>
                                    </label>
                                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: 0, cursor: 'pointer', fontSize: '0.82rem' }}>
                                        <input
                                            type="checkbox"
                                            checked={formData.settings?.notificationSettings?.emailConfig?.notifyOnDocumentUploaded !== false}
                                            onChange={(e) => updateEmailConfig('notifyOnDocumentUploaded', e.target.checked)}
                                            style={{ width: 'auto' }}
                                        />
                                        <span><strong>Submissão de documentos</strong> (alerta para verificação)</span>
                                    </label>
                                </div>
                            </div>

                            <div style={{ borderTop: '1px solid var(--border-light)', paddingTop: '1rem', marginBottom: '1rem' }}>
                                <p style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.75rem' }}>
                                    Configuração de Envio (SMTP Próprio — opcional; se vazio usa o servidor padrão da Nhiquela)
                                </p>
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', marginBottom: '0.75rem' }}>
                                    <div>
                                        <label>Nome do Remetente</label>
                                        <input
                                            type="text"
                                            placeholder={formData.name || 'Microcrédito Digital'}
                                            value={formData.settings?.notificationSettings?.emailConfig?.senderName || ''}
                                            onChange={(e) => updateEmailConfig('senderName', e.target.value)}
                                        />
                                    </div>
                                    <div>
                                        <label>Email Remetente</label>
                                        <input
                                            type="email"
                                            placeholder="notificacoes@suaempresa.co.mz"
                                            value={formData.settings?.notificationSettings?.emailConfig?.senderEmail || ''}
                                            onChange={(e) => updateEmailConfig('senderEmail', e.target.value)}
                                        />
                                    </div>
                                    <div>
                                        <label>Servidor SMTP (Host)</label>
                                        <input
                                            type="text"
                                            placeholder="smtp.gmail.com"
                                            value={formData.settings?.notificationSettings?.emailConfig?.smtpHost || ''}
                                            onChange={(e) => updateEmailConfig('smtpHost', e.target.value)}
                                        />
                                    </div>
                                    <div>
                                        <label>Porta SMTP</label>
                                        <input
                                            type="number"
                                            placeholder="587"
                                            value={formData.settings?.notificationSettings?.emailConfig?.smtpPort || 587}
                                            onChange={(e) => updateEmailConfig('smtpPort', Number(e.target.value))}
                                        />
                                    </div>
                                    <div>
                                        <label>Utilizador SMTP</label>
                                        <input
                                            type="text"
                                            placeholder="utilizador@gmail.com"
                                            value={formData.settings?.notificationSettings?.emailConfig?.smtpUser || ''}
                                            onChange={(e) => updateEmailConfig('smtpUser', e.target.value)}
                                        />
                                    </div>
                                    <div>
                                        <label>
                                            Senha / App Password {formData.settings?.notificationSettings?.emailConfig?.hasSmtpPassword ? '(já configurada)' : ''}
                                        </label>
                                        <input
                                            type="password"
                                            placeholder="Deixe em branco para manter a actual"
                                            value={formData.settings?.notificationSettings?.emailConfig?.smtpPassword || ''}
                                            onChange={(e) => updateEmailConfig('smtpPassword', e.target.value)}
                                        />
                                    </div>
                                </div>
                            </div>

                            <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap' }}>
                                <input
                                    type="email"
                                    placeholder="Email para teste (opcional)"
                                    value={testEmailAddress}
                                    onChange={(e) => setTestEmailAddress(e.target.value)}
                                    style={{ flex: '1 1 200px' }}
                                />
                                <button
                                    type="button"
                                    onClick={handleTestEmail}
                                    disabled={testingEmail}
                                    className="btn-secondary"
                                >
                                    <FiMail /> {testingEmail ? 'A enviar teste...' : 'Testar Envio de Email'}
                                </button>
                            </div>
                        </div>

                        {/* Integração WhatsApp */}
                        <WhatsAppConnect />

                        {/* Botão Salvar */}
                        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1rem' }}>
                            <button
                                type="submit"
                                disabled={saving}
                                className="btn-primary"
                                style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', width: '100%', justifyContent: 'center', padding: '1rem', fontWeight: 800, fontSize: '1.1rem' }}
                            >
                                <FiSave /> {saving ? 'Salvando...' : 'Salvar Tudo'}
                            </button>
                        </div>
                    </div>
                </div>
            </form>

            <Modal
                isOpen={modal.isOpen}
                onClose={() => setModal({ ...modal, isOpen: false })}
                title={modal.title}
                message={modal.message}
                type={modal.type}
            />
        </Layout>
    );
};

export default InstitutionSettings;
