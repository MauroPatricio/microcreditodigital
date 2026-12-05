import React, { useEffect, useState } from 'react';
import Modal from './Modal';
import api from '../api';
import { FiExternalLink, FiDownload, FiAlertCircle, FiFileText } from 'react-icons/fi';

const SubscriptionProofModal = ({ isOpen, onClose, requestId, title = 'Comprovativo de Pagamento', proofUrl = '' }) => {
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [blobUrl, setBlobUrl] = useState('');
    const [mimeType, setMimeType] = useState('');

    useEffect(() => {
        if (!isOpen || !requestId) {
            setBlobUrl('');
            setMimeType('');
            setError('');
            return undefined;
        }

        let cancelled = false;
        let objectUrl = '';

        const fetchProof = async () => {
            setLoading(true);
            setError('');
            try {
                const res = await api.get(`/subscriptions/requests/${requestId}/proof`, { responseType: 'blob' });
                if (!cancelled && res.data) {
                    objectUrl = URL.createObjectURL(res.data);
                    setBlobUrl(objectUrl);
                    setMimeType(res.data.type || '');
                }
            } catch (err) {
                if (!cancelled) {
                    const serverMsg = err.response?.status === 404
                        ? 'O ficheiro do comprovativo não foi encontrado no servidor.'
                        : 'Não foi possível carregar o comprovativo. Verifique a sua ligação ou sessão.';
                    setError(serverMsg);
                    setBlobUrl('');
                    setMimeType('');
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        };

        fetchProof();

        return () => {
            cancelled = true;
            if (objectUrl) {
                URL.revokeObjectURL(objectUrl);
            }
        };
    }, [isOpen, requestId]);

    const isPdf = mimeType.toLowerCase().includes('pdf') || String(proofUrl || '').toLowerCase().endsWith('.pdf');
    const fileName = (proofUrl && String(proofUrl).split('/').pop()) || `comprovativo-${requestId || 'ficheiro'}`;

    return (
        <Modal isOpen={isOpen} onClose={onClose} title={title} maxWidth="820px">
            {loading ? (
                <div style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-muted)' }}>
                    <FiFileText size={32} style={{ marginBottom: '0.75rem', opacity: 0.7 }} />
                    <div>A carregar comprovativo...</div>
                </div>
            ) : error ? (
                <div style={{ textAlign: 'center', padding: '2.5rem 1rem' }}>
                    <FiAlertCircle size={36} color="var(--danger)" style={{ marginBottom: '0.75rem' }} />
                    <div style={{ color: 'var(--danger)', fontWeight: 700, marginBottom: '0.5rem' }}>{error}</div>
                    <button type="button" className="btn-secondary" onClick={onClose} style={{ marginTop: '0.75rem' }}>
                        Fechar
                    </button>
                </div>
            ) : blobUrl ? (
                <div>
                    <div style={{
                        border: '1px solid var(--border-light)',
                        borderRadius: '12px',
                        overflow: 'hidden',
                        background: 'var(--bg-main)',
                        display: 'flex',
                        justifyContent: 'center',
                        alignItems: 'center',
                        minHeight: '300px'
                    }}>
                        {isPdf ? (
                            <iframe
                                src={blobUrl}
                                title={title}
                                style={{ width: '100%', height: '68vh', border: 'none' }}
                            />
                        ) : (
                            <img
                                src={blobUrl}
                                alt={title}
                                style={{ maxWidth: '100%', maxHeight: '68vh', objectFit: 'contain', display: 'block' }}
                            />
                        )}
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1.25rem', flexWrap: 'wrap' }}>
                        <button
                            type="button"
                            className="btn-secondary"
                            onClick={() => window.open(blobUrl, '_blank', 'noopener,noreferrer')}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                        >
                            <FiExternalLink size={14} /> Abrir em Nova Aba
                        </button>
                        <a
                            href={blobUrl}
                            download={fileName}
                            className="btn-primary"
                            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', textDecoration: 'none' }}
                        >
                            <FiDownload size={14} /> Baixar Ficheiro
                        </a>
                        <button type="button" className="btn-secondary" onClick={onClose}>
                            Fechar
                        </button>
                    </div>
                </div>
            ) : null}
        </Modal>
    );
};

export default SubscriptionProofModal;
