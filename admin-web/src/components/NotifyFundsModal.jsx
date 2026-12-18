import React, { useState, useEffect } from 'react';
import { FiBell, FiSend, FiX, FiCheckCircle, FiAlertTriangle } from 'react-icons/fi';
import api from '../api';

const formatMT = (v) =>
    `${new Intl.NumberFormat('pt-MZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(v) || 0)} MT`;

const NotifyFundsModal = ({ isOpen, onClose, currentBalance = 0, institutionName = '' }) => {
    const cleanInstName = institutionName || 'a nossa instituição';
    const [title, setTitle] = useState('Saldo Disponível!');
    const [message, setMessage] = useState('');
    const [onlyVerified, setOnlyVerified] = useState(false);
    const [sending, setSending] = useState(false);
    const [result, setResult] = useState(null);
    const [errorMsg, setErrorMsg] = useState('');

    useEffect(() => {
        if (isOpen) {
            setTitle('Saldo Disponível!');
            setMessage(
                `A ${cleanInstName} tem saldo disponível para novos empréstimos! Aceda à app TaquiMola para simular e solicitar o seu crédito.`
            );
            setResult(null);
            setErrorMsg('');
        }
    }, [isOpen, cleanInstName]);

    if (!isOpen) return null;

    const numericBalance = Number(currentBalance) || 0;

    const handleSubmit = async (e) => {
        e.preventDefault();
        setSending(true);
        setErrorMsg('');
        setResult(null);
        try {
            const res = await api.post('/notifications/notify-funds-available', {
                title: title.trim() || 'Saldo Disponível!',
                message: message.trim(),
                onlyVerified,
            });
            if (res.data?.success) {
                setResult(res.data);
            } else {
                setErrorMsg(res.data?.message || 'Não foi possível enviar a notificação.');
            }
        } catch (err) {
            setErrorMsg(err.response?.data?.message || err.message || 'Erro ao notificar os clientes.');
        } finally {
            setSending(false);
        }
    };

    return (
        <div
            style={{
                position: 'fixed',
                inset: 0,
                background: 'rgba(15, 23, 42, 0.65)',
                backdropFilter: 'blur(3px)',
                zIndex: 9999,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '1rem',
            }}
            onClick={onClose}
        >
            <div
                className="glass"
                style={{
                    width: '100%',
                    maxWidth: '500px',
                    padding: '1.75rem',
                    borderRadius: '18px',
                    position: 'relative',
                    border: '1px solid var(--border-light)',
                    maxHeight: '92vh',
                    overflowY: 'auto',
                }}
                onClick={(e) => e.stopPropagation()}
            >
                <button
                    type="button"
                    onClick={onClose}
                    style={{
                        position: 'absolute',
                        top: '1rem',
                        right: '1rem',
                        background: 'none',
                        border: 'none',
                        color: 'var(--text-muted)',
                        cursor: 'pointer',
                    }}
                    aria-label="Fechar"
                >
                    <FiX size={20} />
                </button>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem' }}>
                    <div
                        style={{
                            width: 42,
                            height: 42,
                            borderRadius: '12px',
                            background: 'rgba(16, 185, 129, 0.14)',
                            color: '#10b981',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                        }}
                    >
                        <FiBell size={20} />
                    </div>
                    <div>
                        <h3 style={{ margin: 0, fontWeight: 800, fontSize: '1.15rem', color: 'var(--text-heading)' }}>
                            Notificar Clientes — Saldo Disponível
                        </h3>
                        <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                            Envia notificação na aplicação (Android, iOS e PWA) para os clientes.
                        </p>
                    </div>
                </div>

                <div
                    style={{
                        padding: '0.75rem 1rem',
                        borderRadius: '12px',
                        marginBottom: '1rem',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        background: numericBalance > 0 ? 'rgba(16, 185, 129, 0.1)' : 'rgba(245, 158, 11, 0.12)',
                        border: `1px solid ${numericBalance > 0 ? 'rgba(16, 185, 129, 0.3)' : 'rgba(245, 158, 11, 0.35)'}`,
                    }}
                >
                    <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-muted)' }}>
                        Saldo em Caixa Atual:
                    </span>
                    <strong style={{ fontSize: '1rem', color: numericBalance > 0 ? '#10b981' : '#f59e0b' }}>
                        {formatMT(numericBalance)}
                    </strong>
                </div>

                {numericBalance <= 0 && (
                    <div
                        style={{
                            padding: '0.65rem 0.9rem',
                            borderRadius: '10px',
                            marginBottom: '1rem',
                            background: 'rgba(245, 158, 11, 0.12)',
                            border: '1px solid rgba(245, 158, 11, 0.35)',
                            color: '#fbbf24',
                            fontSize: '0.8rem',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.5rem',
                        }}
                    >
                        <FiAlertTriangle size={16} style={{ flexShrink: 0 }} />
                        <span>Atenção: o saldo de caixa registado é igual ou inferior a zero. Pode ainda assim enviar o aviso manualmente.</span>
                    </div>
                )}

                {result && (
                    <div
                        style={{
                            padding: '0.9rem 1rem',
                            borderRadius: '12px',
                            marginBottom: '1rem',
                            background: 'rgba(16, 185, 129, 0.12)',
                            border: '1px solid rgba(16, 185, 129, 0.35)',
                            color: '#34d399',
                            fontSize: '0.84rem',
                        }}
                    >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700, marginBottom: '0.3rem' }}>
                            <FiCheckCircle size={16} />
                            <span>{result.message}</span>
                        </div>
                        {result.data && (
                            <div style={{ fontSize: '0.78rem', opacity: 0.92 }}>
                                Clientes alvo: <strong>{result.data.totalClients}</strong> · Push Nativo:{' '}
                                <strong>{result.data.nativeTokensTargeted}</strong> · Web Push PWA:{' '}
                                <strong>{result.data.webPushSent}</strong>
                            </div>
                        )}
                    </div>
                )}

                {errorMsg && (
                    <div
                        style={{
                            padding: '0.8rem 1rem',
                            borderRadius: '10px',
                            marginBottom: '1rem',
                            background: 'rgba(239, 68, 68, 0.14)',
                            border: '1px solid rgba(239, 68, 68, 0.35)',
                            color: '#fca5a5',
                            fontSize: '0.84rem',
                            fontWeight: 600,
                        }}
                    >
                        {errorMsg}
                    </div>
                )}

                <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
                    <div>
                        <label style={labelStyle}>Título da Notificação</label>
                        <input
                            type="text"
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            required
                            maxLength={100}
                            style={inputStyle}
                            placeholder="Saldo Disponível!"
                        />
                    </div>

                    <div>
                        <label style={labelStyle}>Mensagem para os Clientes</label>
                        <textarea
                            rows={3}
                            value={message}
                            onChange={(e) => setMessage(e.target.value)}
                            required
                            maxLength={400}
                            style={{ ...inputStyle, resize: 'vertical' }}
                        />
                    </div>

                    <label
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.5rem',
                            fontSize: '0.84rem',
                            color: 'var(--text-main)',
                            cursor: 'pointer',
                        }}
                    >
                        <input
                            type="checkbox"
                            checked={onlyVerified}
                            onChange={(e) => setOnlyVerified(e.target.checked)}
                        />
                        <span>Enviar apenas para clientes com conta verificada</span>
                    </label>

                    <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.35rem' }}>
                        <button
                            type="button"
                            onClick={onClose}
                            style={{
                                flex: 1,
                                padding: '0.75rem',
                                borderRadius: '10px',
                                background: 'var(--bg-main)',
                                color: 'var(--text-muted)',
                                border: '1px solid var(--border-light)',
                                cursor: 'pointer',
                                fontWeight: 600,
                            }}
                        >
                            Fechar
                        </button>
                        <button
                            type="submit"
                            disabled={sending}
                            className="btn-primary"
                            style={{
                                flex: 2,
                                padding: '0.75rem',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '0.5rem',
                                background: '#10b981',
                                border: 'none',
                            }}
                        >
                            <FiSend size={15} />
                            {sending ? 'A notificar clientes...' : 'Enviar Aviso de Saldo Disponível'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

const inputStyle = {
    width: '100%',
    padding: '0.65rem 0.9rem',
    borderRadius: '10px',
    border: '1px solid var(--border-light)',
    background: 'var(--bg-main)',
    color: 'var(--text-main)',
    fontSize: '0.9rem',
    boxSizing: 'border-box',
};

const labelStyle = {
    display: 'block',
    fontSize: '0.75rem',
    fontWeight: 700,
    color: 'var(--text-muted)',
    marginBottom: '0.35rem',
    textTransform: 'uppercase',
    letterSpacing: '0.4px',
};

export default NotifyFundsModal;
