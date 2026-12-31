import React, { useState, useEffect } from 'react';
import { FiAlertTriangle, FiX } from 'react-icons/fi';

const PREDEFINED_REASONS = [
    'Imagem desfocada',
    'Documento incompleto',
    'Documento ilegível',
    'Dados inconsistentes',
    'Documento incorrecto',
    'Documento expirado',
    'Necessidade de nova submissão',
];

const DEFAULT_CLIENT_MSG =
    'O documento submetido necessita de correcção. Consulte o motivo indicado e efectue uma nova submissão.';

export default function SmartRejectModal({
    isOpen,
    docLabel = 'Documento',
    systemProblem = '',
    submitting = false,
    onClose,
    onConfirm,
}) {
    const [reason, setReason] = useState(PREDEFINED_REASONS[0]);
    const [notes, setNotes] = useState('');
    const [clientMessage, setClientMessage] = useState(DEFAULT_CLIENT_MSG);

    useEffect(() => {
        if (isOpen) {
            setReason(systemProblem ? 'Dados inconsistentes' : PREDEFINED_REASONS[0]);
            setNotes('');
            setClientMessage(
                systemProblem
                    ? `${DEFAULT_CLIENT_MSG} Detalhe: ${systemProblem}`
                    : DEFAULT_CLIENT_MSG
            );
        }
    }, [isOpen, systemProblem]);

    if (!isOpen) return null;

    return (
        <div
            style={{
                position: 'fixed',
                inset: 0,
                background: 'rgba(15, 23, 42, 0.72)',
                backdropFilter: 'blur(4px)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: 3000,
                padding: '1rem',
            }}
        >
            <div
                style={{
                    width: '100%',
                    maxWidth: '540px',
                    background: 'var(--bg-card, #ffffff)',
                    borderRadius: '18px',
                    border: '1px solid var(--border-light, #e2e8f0)',
                    padding: '1.5rem',
                    boxShadow: '0 24px 48px rgba(15, 23, 42, 0.28)',
                }}
            >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#dc2626' }}>
                        <FiAlertTriangle size={20} />
                        <h3 style={{ margin: 0, fontWeight: 800, fontSize: '1.05rem', color: 'var(--text-main, #0f172a)' }}>
                            Rejeição Inteligente — {docLabel}
                        </h3>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={submitting}
                        style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text-muted, #64748b)' }}
                    >
                        <FiX size={20} />
                    </button>
                </div>

                {systemProblem ? (
                    <div
                        style={{
                            marginBottom: '1rem',
                            padding: '0.75rem',
                            borderRadius: '10px',
                            background: 'rgba(239, 68, 68, 0.08)',
                            border: '1px solid rgba(239, 68, 68, 0.25)',
                            fontSize: '0.82rem',
                            color: '#b91c1c',
                        }}
                    >
                        <strong>Problema identificado pelo sistema:</strong> {systemProblem}
                    </div>
                ) : null}

                <div style={{ marginBottom: '0.9rem' }}>
                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, marginBottom: '0.35rem' }}>
                        Motivo da rejeição *
                    </label>
                    <select
                        className="form-control"
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                    >
                        {PREDEFINED_REASONS.map((r) => (
                            <option key={r} value={r}>
                                {r}
                            </option>
                        ))}
                    </select>
                </div>

                <div style={{ marginBottom: '0.9rem' }}>
                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, marginBottom: '0.35rem' }}>
                        Observações adicionais (auditoria interna)
                    </label>
                    <textarea
                        className="form-control"
                        rows={2}
                        placeholder="Notas para registo interno..."
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                    />
                </div>

                <div style={{ marginBottom: '1.15rem' }}>
                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, marginBottom: '0.35rem' }}>
                        Mensagem que será enviada ao cliente *
                    </label>
                    <textarea
                        className="form-control"
                        rows={3}
                        value={clientMessage}
                        onChange={(e) => setClientMessage(e.target.value)}
                    />
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={submitting}
                        style={{
                            padding: '0.55rem 1rem',
                            borderRadius: '10px',
                            border: '1px solid var(--border-light, #cbd5e1)',
                            background: 'var(--bg-main, #f8fafc)',
                            color: 'var(--text-main, #0f172a)',
                            fontWeight: 700,
                            cursor: 'pointer',
                        }}
                    >
                        Cancelar
                    </button>
                    <button
                        type="button"
                        disabled={submitting || !reason || !clientMessage.trim()}
                        onClick={() =>
                            onConfirm({
                                reason,
                                systemProblem,
                                notes,
                                clientMessage: clientMessage.trim(),
                            })
                        }
                        style={{
                            padding: '0.55rem 1.1rem',
                            borderRadius: '10px',
                            border: 'none',
                            background: '#dc2626',
                            color: '#ffffff',
                            fontWeight: 700,
                            cursor: submitting ? 'not-allowed' : 'pointer',
                            opacity: submitting ? 0.65 : 1,
                        }}
                    >
                        {submitting ? 'A enviar...' : 'Confirmar Rejeição'}
                    </button>
                </div>
            </div>
        </div>
    );
}
