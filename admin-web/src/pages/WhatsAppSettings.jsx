import React, { useState, useEffect } from 'react';
import Layout from '../components/Layout';
import { FiMessageSquare, FiPlus, FiSave, FiTrash2, FiClock, FiSettings, FiCheckCircle, FiAlertCircle, FiX, FiSmartphone } from 'react-icons/fi';
import api from '../api';
import Modal from '../components/Modal';
import WhatsAppConnect from '../components/WhatsAppConnect';
import { useAuth } from '../context/AuthContext';

const WhatsAppSettings = () => {
    const { user, hasFeature, isSubscriptionBlocked } = useAuth();
    const canUseWhatsApp = user?.role === 'super_admin' || (!isSubscriptionBlocked && hasFeature('whatsapp'));

    const [activeTab, setActiveTab] = useState('connect'); // 'connect' | 'templates'
    const [templates, setTemplates] = useState([]);
    const [loading, setLoading] = useState(true);
    const [templatesError, setTemplatesError] = useState(null);
    const [saving, setSaving] = useState(false);
    const [editingTemplate, setEditingTemplate] = useState(null);
    const [modal, setModal] = useState({ isOpen: false, title: '', message: '', type: 'error' });

    useEffect(() => {
        if (!canUseWhatsApp) {
            setLoading(false);
            return;
        }
        fetchTemplates();
    }, [canUseWhatsApp]);

    const fetchTemplates = async () => {
        try {
            const response = await api.get('/whatsapp/templates');
            setTemplatesError(null);
            setTemplates(response.data.data);
            setLoading(false);
        } catch (error) {
            setTemplatesError(
                error.response?.data?.message ||
                'Não foi possível carregar os templates de WhatsApp.'
            );
            setLoading(false);
        }
    };

    const handleSave = async (e) => {
        e.preventDefault();
        setSaving(true);
        try {
            if (editingTemplate._id) {
                await api.put(`/whatsapp/templates/${editingTemplate._id}`, editingTemplate);
            } else {
                await api.post('/whatsapp/templates', editingTemplate);
            }
            setModal({
                isOpen: true,
                title: 'Sucesso!',
                message: 'O template de WhatsApp foi salvo com sucesso.',
                type: 'success'
            });
            setEditingTemplate(null);
            fetchTemplates();
        } catch (error) {
            setModal({
                isOpen: true,
                title: 'Erro ao Salvar',
                message: 'Ocorreu um problema ao tentar salvar o template. Tente novamente.',
                type: 'error'
            });
        } finally {
            setSaving(false);
        }
    };

    const deleteTemplate = async (id) => {
        setModal({
            isOpen: true,
            title: 'Excluir Template?',
            message: 'Esta ação não pode ser desfeita. Deseja realmente remover este template?',
            type: 'info',
            onConfirm: async () => {
                try {
                    // await api.delete(`/whatsapp/templates/${id}`);
                    setModal({
                        isOpen: true,
                        title: 'Excluído',
                        message: 'Template removido com sucesso.',
                        type: 'success'
                    });
                    fetchTemplates();
                } catch (error) {
                    setModal({
                        isOpen: true,
                        title: 'Erro',
                        message: 'Não foi possível excluir o template.',
                        type: 'error'
                    });
                }
            }
        });
    };

    const triggerOptions = [
        { value: 'before_due', label: 'Antes do Vencimento' },
        { value: 'on_due_date', label: 'No Dia do Vencimento' },
        { value: 'after_due', label: 'Após Vencimento (Atraso)' },
        { value: 'manual', label: 'Envio Manual' }
    ];

    return (
        <Layout>
            <div style={{ padding: '2rem', maxWidth: '1200px', margin: '0 auto' }}>
                <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2.5rem', flexWrap: 'wrap', gap: '1.5rem' }}>
                    <div>
                        <h1 style={{ fontSize: '2rem', fontWeight: 800, marginBottom: '0.25rem', letterSpacing: '-0.5px', color: 'var(--text-heading)' }}>
                            Integração & Configurações de WhatsApp
                        </h1>
                        <p style={{ color: 'var(--text-muted)', fontSize: '1rem' }}>Conecte o seu número por QR Code e gerencie templates de notificação automática</p>
                    </div>
                    {activeTab === 'templates' && (
                        <button
                            onClick={() => setEditingTemplate({ name: '', title: '', body: '', triggerType: 'before_due', triggerDays: 3 })}
                            className="btn-primary"
                            style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '1rem 1.5rem', borderRadius: '16px' }}
                        >
                            <FiPlus size={20} /> Novo Template
                        </button>
                    )}
                </header>

                {/* Tabs de Navegação */}
                <div style={{
                    display: 'flex',
                    gap: '1rem',
                    marginBottom: '2rem',
                    borderBottom: '1px solid var(--border-light)',
                    paddingBottom: '0.75rem',
                    flexWrap: 'wrap'
                }}>
                    <button
                        onClick={() => setActiveTab('connect')}
                        style={{
                            padding: '0.8rem 1.5rem',
                            borderRadius: '14px',
                            background: activeTab === 'connect' ? 'var(--primary-dim)' : 'var(--bg-card)',
                            color: activeTab === 'connect' ? '#ffffff' : 'var(--text-main)',
                            border: activeTab === 'connect' ? '1px solid var(--primary)' : '1px solid var(--border-color)',
                            boxShadow: activeTab === 'connect' ? 'var(--shadow-sm)' : 'none',
                            fontWeight: 800,
                            fontSize: '0.95rem',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.6rem',
                            transition: 'all 0.2s'
                        }}
                    >
                        <FiSmartphone size={18} /> Conexão WhatsApp (QR Code)
                    </button>
                    <button
                        onClick={() => setActiveTab('templates')}
                        style={{
                            padding: '0.8rem 1.5rem',
                            borderRadius: '14px',
                            background: activeTab === 'templates' ? 'var(--primary-dim)' : 'var(--bg-card)',
                            color: activeTab === 'templates' ? '#ffffff' : 'var(--text-main)',
                            border: activeTab === 'templates' ? '1px solid var(--primary)' : '1px solid var(--border-color)',
                            boxShadow: activeTab === 'templates' ? 'var(--shadow-sm)' : 'none',
                            fontWeight: 800,
                            fontSize: '0.95rem',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.6rem',
                            transition: 'all 0.2s'
                        }}
                    >
                        <FiMessageSquare size={18} /> Modelos de Mensagens ({templates.length})
                    </button>
                </div>

                {/* Conteúdo Aba 1: Conexão QR Code */}
                {activeTab === 'connect' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
                        <WhatsAppConnect />
                    </div>
                )}

                {/* Conteúdo Aba 2: Templates de Mensagens */}
                {activeTab === 'templates' && (
                    <div style={{ display: 'grid', gridTemplateColumns: editingTemplate ? '1fr 450px' : '1fr', gap: '2.5rem', alignItems: 'start' }}>
                        {templatesError && (
                            <div style={{
                                gridColumn: '1 / -1',
                                padding: '1rem 1.25rem',
                                borderRadius: '14px',
                                background: 'rgba(244, 63, 94, 0.12)',
                                border: '1px solid rgba(244, 63, 94, 0.3)',
                                color: 'var(--danger)',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.75rem',
                                fontWeight: 600
                            }}>
                                <FiAlertCircle size={20} style={{ flexShrink: 0 }} />
                                <span>{templatesError}</span>
                            </div>
                        )}
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1.5rem' }}>
                            {loading ? (
                                <div style={{ display: 'flex', justifyContent: 'center', padding: '4rem', gridColumn: '1/-1' }}>
                                    <div className="spinner" style={{ width: '40px', height: '40px', border: '3px solid var(--primary)', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 1s linear infinite' }}></div>
                                </div>
                            ) : !canUseWhatsApp ? (
                                <div className="glass" style={{ gridColumn: '1/-1', textAlign: 'center', padding: '4rem 2rem', borderRadius: '24px', background: 'var(--bg-card)', border: '1px solid var(--border-light)' }}>
                                    <FiAlertCircle size={40} style={{ color: 'var(--warning)', marginBottom: '1rem' }} />
                                    <h3 style={{ fontSize: '1.2rem', fontWeight: 700, marginBottom: '0.5rem', color: 'var(--text-heading)' }}>Modelos indisponíveis</h3>
                                    <p style={{ color: 'var(--text-muted)' }}>
                                        {isSubscriptionBlocked
                                            ? 'Regularize a sua subscrição em Minha Subscrição para gerir os modelos de WhatsApp.'
                                            : 'Os modelos de WhatsApp não estão incluídos no seu pacote actual.'}
                                    </p>
                                </div>
                            ) : templates.length === 0 ? (
                                <div className="glass" style={{ gridColumn: '1/-1', textAlign: 'center', padding: '5rem 2rem', borderRadius: '24px', background: 'var(--bg-card)', border: '1px solid var(--border-light)' }}>
                                    <div style={{
                                        width: '80px',
                                        height: '80px',
                                        background: 'var(--primary-glow)',
                                        borderRadius: '50%',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        margin: '0 auto 1.5rem'
                                    }}>
                                        <FiMessageSquare size={40} style={{ color: 'var(--primary)' }} />
                                    </div>
                                    <h3 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: '0.5rem', color: 'var(--text-heading)' }}>Nenhum template configurado</h3>
                                    <p style={{ color: 'var(--text-muted)' }}>Comece criando um novo template para automatizar suas cobranças.</p>
                                </div>
                            ) : templates.map(t => (
                                <div key={t._id || t.key || t.name} className="glass" style={{ padding: '1.75rem', borderRadius: '24px', transition: 'all 0.3s', background: 'var(--bg-card)', border: '1px solid var(--border-light)', boxShadow: 'var(--shadow-sm)' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', gap: '0.75rem' }}>
                                        <span style={{ fontSize: '0.75rem', padding: '0.35rem 0.75rem', borderRadius: '10px', background: 'var(--primary-glow)', color: 'var(--primary)', border: '1px solid var(--border-light)', fontWeight: 800, letterSpacing: '0.5px' }}>
                                            {(t.name || t.key || 'TEMPLATE').toUpperCase()}
                                        </span>
                                        <div style={{ display: 'flex', gap: '0.5rem' }}>
                                            <button
                                                onClick={() => setEditingTemplate({
                                                    ...t,
                                                    name: t.name || t.key || '',
                                                    title: t.title || (t.name ? t.name.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) : ''),
                                                    body: t.body || t.preview || '',
                                                    triggerType: t.triggerType || 'manual',
                                                    triggerDays: t.triggerDays ?? 0
                                                })}
                                                className="btn-icon-premium"
                                                title="Editar"
                                            >
                                                <FiSettings />
                                            </button>
                                            <button onClick={() => deleteTemplate(t._id || t.key)} className="btn-icon-premium danger" title="Excluir"><FiTrash2 /></button>
                                        </div>
                                    </div>
                                    <h3 style={{ fontSize: '1.2rem', fontWeight: 800, marginBottom: '0.75rem', letterSpacing: '-0.3px', color: 'var(--text-heading)' }}>
                                        {t.title || (t.name ? t.name.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) : 'Template')}
                                    </h3>
                                    <p style={{ fontSize: '0.95rem', color: 'var(--text-muted)', marginBottom: '1.75rem', lineHeight: '1.6', minHeight: '4.8rem', overflow: 'hidden', display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 3 }}>
                                        {t.body || t.preview || 'Sem pré-visualização configurada.'}
                                    </p>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', fontSize: '0.85rem', color: 'var(--text-muted)', background: 'var(--bg-secondary)', border: '1px solid var(--border-light)', padding: '0.75rem 1rem', borderRadius: '12px' }}>
                                        <FiClock color="var(--primary)" />
                                        <span>Gatilho: <strong style={{ color: 'var(--text-main)' }}>{triggerOptions.find(o => o.value === t.triggerType)?.label || 'Automático (Evento)'}</strong></span>
                                        <span style={{ marginLeft: 'auto', color: 'var(--text-main)', fontWeight: 600 }}>
                                            {t.triggerDays !== undefined && t.triggerDays !== null && t.triggerDays !== '' ? `${t.triggerDays} dias` : 'Imediato'}
                                        </span>
                                    </div>
                                </div>
                            ))}
                        </div>

                        {editingTemplate && (
                            <div className="glass" style={{ padding: '2.5rem 2rem', borderRadius: '32px', position: 'sticky', top: '2rem', background: 'var(--bg-card)', border: '1px solid var(--border-color)', boxShadow: 'var(--shadow-lg)' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
                                    <h2 style={{ fontSize: '1.5rem', fontWeight: 800, letterSpacing: '-0.5px', color: 'var(--text-heading)' }}>
                                        {editingTemplate._id ? 'Editar Layout' : 'Novo Template'}
                                    </h2>
                                    <button
                                        onClick={() => setEditingTemplate(null)}
                                        style={{
                                            background: 'var(--bg-secondary)',
                                            border: '1px solid var(--border-color)',
                                            color: 'var(--text-main)',
                                            borderRadius: '10px',
                                            padding: '0.4rem',
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            cursor: 'pointer'
                                        }}
                                    >
                                        <FiX size={20} />
                                    </button>
                                </div>

                                <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                                    <div>
                                        <label style={{ display: 'block', marginBottom: '0.6rem', fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '1px' }}>Identificador (Slug)</label>
                                        <input
                                            type="text"
                                            value={editingTemplate.name}
                                            onChange={e => setEditingTemplate({ ...editingTemplate, name: e.target.value })}
                                            placeholder="ex: lembrete_atraso"
                                            required
                                            style={{ width: '100%', padding: '1.1rem', background: 'var(--bg-main)', border: '1px solid var(--border-color)', borderRadius: '16px', color: 'var(--text-main)', fontSize: '1rem', outline: 'none' }}
                                        />
                                    </div>
                                    <div>
                                        <label style={{ display: 'block', marginBottom: '0.6rem', fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '1px' }}>Assunto / Título</label>
                                        <input
                                            type="text"
                                            value={editingTemplate.title}
                                            onChange={e => setEditingTemplate({ ...editingTemplate, title: e.target.value })}
                                            placeholder="ex: Aviso de Vencimento Próximo"
                                            required
                                            style={{ width: '100%', padding: '1.1rem', background: 'var(--bg-main)', border: '1px solid var(--border-color)', borderRadius: '16px', color: 'var(--text-main)', fontSize: '1rem', outline: 'none' }}
                                        />
                                    </div>
                                    <div>
                                        <label style={{ display: 'block', marginBottom: '0.6rem', fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '1px' }}>Corpo da Mensagem</label>
                                        <textarea
                                            value={editingTemplate.body}
                                            onChange={e => setEditingTemplate({ ...editingTemplate, body: e.target.value })}
                                            rows="6"
                                            placeholder="Use {{name}}, {{amount}}, etc para personalizar."
                                            required
                                            style={{ width: '100%', padding: '1.1rem', background: 'var(--bg-main)', border: '1px solid var(--border-color)', borderRadius: '16px', color: 'var(--text-main)', fontSize: '1rem', outline: 'none', resize: 'none', lineHeight: '1.6' }}
                                        ></textarea>
                                        <div style={{ marginTop: '0.75rem', display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                                            {['name', 'amount', 'date', 'institution', 'institution_logo', 'contract'].map(tag => (
                                                <span key={tag} style={{ fontSize: '0.7rem', padding: '0.25rem 0.55rem', background: 'var(--primary-glow)', border: '1px solid var(--border-light)', borderRadius: '6px', color: 'var(--primary)', fontWeight: 600 }}>
                                                    {`{{${tag}}}`}
                                                </span>
                                            ))}
                                        </div>
                                    </div>
                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                                        <div>
                                            <label style={{ display: 'block', marginBottom: '0.6rem', fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '1px' }}>Gatilho</label>
                                            <select
                                                value={editingTemplate.triggerType}
                                                onChange={e => setEditingTemplate({ ...editingTemplate, triggerType: e.target.value })}
                                                style={{ width: '100%', padding: '1.1rem', background: 'var(--bg-main)', border: '1px solid var(--border-color)', borderRadius: '16px', color: 'var(--text-main)', fontSize: '1rem', appearance: 'none' }}
                                            >
                                                {triggerOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                                            </select>
                                        </div>
                                        <div>
                                            <label style={{ display: 'block', marginBottom: '0.6rem', fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '1px' }}>Antecedência</label>
                                            <div style={{ position: 'relative' }}>
                                                <input
                                                    type="number"
                                                    value={editingTemplate.triggerDays ?? ''}
                                                    onChange={e => setEditingTemplate({ ...editingTemplate, triggerDays: e.target.value === '' ? '' : parseInt(e.target.value) })}
                                                    style={{ width: '100%', padding: '1.1rem', background: 'var(--bg-main)', border: '1px solid var(--border-color)', borderRadius: '16px', color: 'var(--text-main)', fontSize: '1rem', textAlign: 'center' }}
                                                />
                                                <span style={{ position: 'absolute', right: '1rem', top: '50%', transform: 'translateY(-50%)', fontSize: '0.8rem', color: 'var(--text-muted)' }}>dias</span>
                                            </div>
                                        </div>
                                    </div>
                                    <div style={{ display: 'flex', gap: '1rem', marginTop: '1rem' }}>
                                        <button
                                            type="submit"
                                            disabled={saving}
                                            className="btn-primary"
                                            style={{ flex: 2, padding: '1.1rem', borderRadius: '16px', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '0.75rem', fontWeight: 800 }}
                                        >
                                            {saving ? <div className="spinner-small" /> : <><FiSave /> Salvar Template</>}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setEditingTemplate(null)}
                                            style={{ flex: 1, padding: '1.1rem', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', borderRadius: '16px', color: 'var(--text-main)', fontWeight: 600, cursor: 'pointer' }}
                                        >
                                            Cancelar
                                        </button>
                                    </div>
                                </form>
                            </div>
                        )}
                    </div>
                )}
            </div>

            <Modal
                isOpen={modal.isOpen}
                onClose={() => setModal({ ...modal, isOpen: false })}
                title={modal.title}
                message={modal.message}
                type={modal.type}
                onConfirm={modal.onConfirm}
            />
        </Layout>
    );
};

export default WhatsAppSettings;
