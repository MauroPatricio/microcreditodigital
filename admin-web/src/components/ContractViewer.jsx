import React, { useState, useEffect } from 'react';
import api from '../api';
import { FiFileText, FiDownload, FiSend, FiCheckCircle, FiClock, FiXCircle, FiPenTool, FiExternalLink, FiRefreshCw, FiAlertCircle } from 'react-icons/fi';
import SignatureModal from './SignatureModal';

const ContractViewer = ({ creditId, loanNumber, clientName, onUpdate, embedded = false }) => {
    const [contract, setContract] = useState(null);
    const [loading, setLoading] = useState(true);
    const [errorMessage, setErrorMessage] = useState('');
    const [feedback, setFeedback] = useState(null);
    const [sending, setSending] = useState(false);
    const [generating, setGenerating] = useState(false);
    const [isSignModalOpen, setIsSignModalOpen] = useState(false);
    const [cacheKey, setCacheKey] = useState(Date.now());
    const [pdfBlobUrl, setPdfBlobUrl] = useState('');
    const [pdfLoading, setPdfLoading] = useState(false);
    const [signedBlobUrl, setSignedBlobUrl] = useState('');
    const [signedMimeType, setSignedMimeType] = useState('');
    const [signedLoading, setSignedLoading] = useState(false);
    const [activeDocTab, setActiveDocTab] = useState('template');
    const [reviewing, setReviewing] = useState(false);
    const [showRejectBox, setShowRejectBox] = useState(false);
    const [rejectReason, setRejectReason] = useState('');

    useEffect(() => {
        if (creditId) {
            fetchContract();
        }
    }, [creditId]);

    useEffect(() => {
        let activeUrl = '';
        let cancelled = false;

        const loadPdfBlob = async () => {
            if (!contract?._id || !contract?.fileUrl) {
                setPdfBlobUrl('');
                return;
            }
            setPdfLoading(true);
            try {
                const res = await api.get(`/contracts/${contract._id}/file`, {
                    params: { v: cacheKey },
                    responseType: 'blob'
                });
                if (!cancelled && res.data) {
                    activeUrl = URL.createObjectURL(res.data);
                    setPdfBlobUrl(activeUrl);
                }
            } catch (error) {
                console.error('Erro ao carregar PDF autenticado:', error);
                if (!cancelled) setPdfBlobUrl('');
            } finally {
                if (!cancelled) setPdfLoading(false);
            }
        };

        loadPdfBlob();

        return () => {
            cancelled = true;
            if (activeUrl) {
                URL.revokeObjectURL(activeUrl);
            }
        };
    }, [contract?._id, contract?.fileUrl, cacheKey]);

    useEffect(() => {
        if (contract?.signedFileUrl) {
            setActiveDocTab('signed');
        } else {
            setActiveDocTab('template');
        }
    }, [contract?._id, contract?.signedFileUrl]);

    useEffect(() => {
        let activeSignedUrl = '';
        let cancelled = false;

        const loadSignedBlob = async () => {
            if (!contract?._id || !contract?.signedFileUrl) {
                setSignedBlobUrl('');
                setSignedMimeType('');
                return;
            }
            setSignedLoading(true);
            try {
                const res = await api.get(`/contracts/${contract._id}/signed-file`, {
                    params: { v: cacheKey },
                    responseType: 'blob'
                });
                if (!cancelled && res.data) {
                    const mime = contract.signedFileMimeType || res.data.type || 'application/pdf';
                    activeSignedUrl = URL.createObjectURL(res.data);
                    setSignedBlobUrl(activeSignedUrl);
                    setSignedMimeType(mime);
                }
            } catch (error) {
                console.error('Erro ao carregar contrato assinado:', error);
                if (!cancelled) {
                    setSignedBlobUrl('');
                    setSignedMimeType('');
                }
            } finally {
                if (!cancelled) setSignedLoading(false);
            }
        };

        loadSignedBlob();

        return () => {
            cancelled = true;
            if (activeSignedUrl) {
                URL.revokeObjectURL(activeSignedUrl);
            }
        };
    }, [contract?._id, contract?.signedFileUrl, contract?.signedFileMimeType, cacheKey]);

    const fetchContract = async () => {
        setLoading(true);
        setErrorMessage('');
        try {
            const res = await api.get(`/contracts/credit/${creditId}`);
            if (res.data.success) {
                setContract(res.data.data.contract);
                setCacheKey(Date.now());
            }
        } catch (error) {
            if (error.response?.status === 404) {
                setContract(null);
            } else {
                console.error('Erro ao carregar contrato:', error);
                setErrorMessage(error.response?.data?.message || 'Não foi possível carregar o contrato associado.');
                setContract(null);
            }
        } finally {
            setLoading(false);
        }
    };

    const handleGenerate = async () => {
        setGenerating(true);
        setFeedback(null);
        try {
            const res = await api.post(`/contracts/generate/${creditId}`);
            if (res.data.success) {
                setContract(res.data.data.contract);
                setCacheKey(Date.now());
                setFeedback({ type: 'success', text: 'Contrato PDF gerado com sucesso.' });
                if (onUpdate) onUpdate();
            }
        } catch (error) {
            setFeedback({
                type: 'error',
                text: error.response?.data?.message || 'Erro ao gerar o contrato.'
            });
        } finally {
            setGenerating(false);
        }
    };

    const handleSendForSignature = async () => {
        if (!contract) return;
        setSending(true);
        setFeedback(null);
        try {
            const res = await api.post(`/contracts/${contract._id}/send-for-signature`);
            if (res.data.success) {
                setFeedback({ type: 'success', text: 'Contrato enviado para assinatura via email/SMS.' });
                fetchContract();
                if (onUpdate) onUpdate();
            }
        } catch (error) {
            setFeedback({
                type: 'error',
                text: error.response?.data?.message || 'Erro ao enviar contrato para assinatura.'
            });
        } finally {
            setSending(false);
        }
    };

    const handleAgentSign = async (base64Image) => {
        if (!contract) return;
        setFeedback(null);
        try {
            const res = await api.post(`/contracts/${contract._id}/agent-sign`, { signatureImage: base64Image });
            if (res.data.success) {
                setIsSignModalOpen(false);
                setContract(res.data.data.contract);
                setCacheKey(Date.now());
                setFeedback({ type: 'success', text: 'Contrato assinado com sucesso!' });
                if (onUpdate) onUpdate();
            }
        } catch (error) {
            setFeedback({
                type: 'error',
                text: error.response?.data?.message || 'Erro ao guardar assinatura.'
            });
        }
    };

    const handleApproveManualContract = async () => {
        if (!creditId) return;
        setReviewing(true);
        setFeedback(null);
        try {
            const res = await api.post(`/credits/${creditId}/approve-contract`);
            if (res.data.success) {
                setShowRejectBox(false);
                setRejectReason('');
                setFeedback({ type: 'success', text: 'Contrato assinado aprovado com sucesso!' });
                await fetchContract();
                if (onUpdate) onUpdate();
            }
        } catch (error) {
            setFeedback({
                type: 'error',
                text: error.response?.data?.message || 'Erro ao aprovar contrato.'
            });
        } finally {
            setReviewing(false);
        }
    };

    const handleRejectManualContract = async () => {
        if (!creditId) return;
        const cleanReason = rejectReason.trim();
        if (!cleanReason) {
            setFeedback({ type: 'error', text: 'Indique o motivo da rejeição para o cliente saber o que corrigir.' });
            return;
        }
        setReviewing(true);
        setFeedback(null);
        try {
            const res = await api.post(`/credits/${creditId}/reject-contract`, { reason: cleanReason });
            if (res.data.success) {
                setShowRejectBox(false);
                setRejectReason('');
                setFeedback({ type: 'success', text: 'Contrato rejeitado. O cliente foi notificado para reenviar.' });
                await fetchContract();
                if (onUpdate) onUpdate();
            }
        } catch (error) {
            setFeedback({
                type: 'error',
                text: error.response?.data?.message || 'Erro ao rejeitar contrato.'
            });
        } finally {
            setReviewing(false);
        }
    };

    const getStatusInfo = (status) => {
        switch (status) {
            case 'signed': return { label: 'Assinado & Aprovado', color: '#10b981', icon: <FiCheckCircle /> };
            case 'pending_review': return { label: 'Aguarda Aprovação', color: '#f59e0b', icon: <FiClock /> };
            case 'pending_signature': return { label: 'Aguardando Assinatura', color: '#3b82f6', icon: <FiClock /> };
            case 'rejected': return { label: 'Rejeitado', color: '#ef4444', icon: <FiXCircle /> };
            case 'canceled': return { label: 'Cancelado', color: '#ef4444', icon: <FiXCircle /> };
            default: return { label: 'Rascunho', color: '#f59e0b', icon: <FiFileText /> };
        }
    };

    if (loading) {
        return (
            <div className={embedded ? '' : 'card'} style={{ color: 'var(--blue-highlight, #38bdf8)', padding: '2rem', textAlign: 'center', fontWeight: 600 }}>
                Carregando contrato associado...
            </div>
        );
    }

    if (errorMessage) {
        return (
            <div className={embedded ? '' : 'card'} style={{ padding: '2rem', textAlign: 'center' }}>
                <FiAlertCircle style={{ fontSize: '2.5rem', color: '#ef4444', marginBottom: '0.75rem' }} />
                <h3 style={{ marginBottom: '0.5rem' }}>Erro ao carregar contrato</h3>
                <p style={{ color: 'var(--text-muted)', marginBottom: '1.25rem' }}>{errorMessage}</p>
                <button type="button" onClick={fetchContract} className="btn-secondary" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                    <FiRefreshCw size={15} /> Tentar Novamente
                </button>
            </div>
        );
    }

    if (!contract) {
        return (
            <div className={embedded ? '' : 'card'} style={{ textAlign: 'center', padding: '2.5rem' }}>
                <FiFileText style={{ fontSize: '3rem', color: 'var(--blue-highlight, #38bdf8)', marginBottom: '1rem' }} />
                <h3 style={{ marginBottom: '0.4rem' }}>Nenhum contrato gerado</h3>
                <p style={{ color: 'var(--text-muted)', marginBottom: '1.5rem', maxWidth: '460px', marginInline: 'auto' }}>
                    {loanNumber ? `Ainda não existe um contrato PDF associado ao processo #${loanNumber}.` : 'Ainda não existe um contrato PDF associado a este empréstimo.'} Pode gerá-lo manualmente agora para visualizar e descarregar.
                </p>
                {feedback && (
                    <div style={{
                        marginBottom: '1rem',
                        padding: '0.75rem 1rem',
                        borderRadius: '10px',
                        fontSize: '0.85rem',
                        fontWeight: 600,
                        background: feedback.type === 'error' ? 'rgba(239, 68, 68, 0.14)' : 'rgba(16, 185, 129, 0.14)',
                        color: feedback.type === 'error' ? '#f87171' : '#34d399',
                        border: `1px solid ${feedback.type === 'error' ? 'rgba(239, 68, 68, 0.3)' : 'rgba(16, 185, 129, 0.3)'}`
                    }}>
                        {feedback.text}
                    </div>
                )}
                <button
                    type="button"
                    onClick={handleGenerate}
                    disabled={generating}
                    className="btn-primary"
                    style={{ margin: '0 auto', display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}
                >
                    <FiFileText size={16} />
                    {generating ? 'Gerando contrato...' : 'Gerar Contrato Agora'}
                </button>
            </div>
        );
    }

    const statusInfo = getStatusInfo(contract.status);

    return (
        <div className={embedded ? '' : 'card'} style={{ padding: '0' }}>
            <div style={{ padding: '1.25rem 1.5rem', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'rgba(56, 189, 248, 0.14)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--blue-highlight, #38bdf8)' }}>
                        <FiFileText fontSize="1.2rem" />
                    </div>
                    <div>
                        <h3 style={{ fontSize: '1.05rem', fontWeight: 700, margin: 0 }}>Contrato Digital</h3>
                        <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: 0 }}>
                            {contract.contractNumber}{loanNumber ? ` • Processo #${loanNumber}` : ''}
                        </p>
                    </div>
                </div>
                <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    padding: '0.4rem 0.85rem',
                    borderRadius: '20px',
                    background: `${statusInfo.color}20`,
                    color: statusInfo.color,
                    fontSize: '0.82rem',
                    fontWeight: 700
                }}>
                    {statusInfo.icon} {statusInfo.label}
                </div>
            </div>

            <div style={{ padding: '1.25rem 1.5rem' }}>
                {feedback && (
                    <div style={{
                        marginBottom: '1rem',
                        padding: '0.75rem 1rem',
                        borderRadius: '10px',
                        fontSize: '0.85rem',
                        fontWeight: 600,
                        background: feedback.type === 'error' ? 'rgba(239, 68, 68, 0.14)' : 'rgba(16, 185, 129, 0.14)',
                        color: feedback.type === 'error' ? '#f87171' : '#34d399',
                        border: `1px solid ${feedback.type === 'error' ? 'rgba(239, 68, 68, 0.3)' : 'rgba(16, 185, 129, 0.3)'}`
                    }}>
                        {feedback.text}
                    </div>
                )}

                {contract.status === 'rejected' && contract.rejectionReason && (
                    <div style={{
                        marginBottom: '1rem',
                        padding: '0.85rem 1rem',
                        borderRadius: '10px',
                        fontSize: '0.85rem',
                        background: 'rgba(239, 68, 68, 0.12)',
                        color: '#fca5a5',
                        border: '1px solid rgba(239, 68, 68, 0.35)'
                    }}>
                        <strong>Motivo da rejeição:</strong> {contract.rejectionReason}
                    </div>
                )}

                {contract.signedFileUrl && (
                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.85rem' }}>
                        <button
                            type="button"
                            onClick={() => setActiveDocTab('signed')}
                            className={activeDocTab === 'signed' ? 'btn-primary' : 'btn-secondary'}
                            style={{ fontSize: '0.84rem', padding: '0.45rem 0.9rem' }}
                        >
                            Contrato Assinado pelo Cliente
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveDocTab('template')}
                            className={activeDocTab === 'template' ? 'btn-primary' : 'btn-secondary'}
                            style={{ fontSize: '0.84rem', padding: '0.45rem 0.9rem' }}
                        >
                            Contrato Gerado (PDF)
                        </button>
                    </div>
                )}

                <div style={{
                    width: '100%',
                    height: embedded ? '480px' : '500px',
                    background: 'var(--bg-main)',
                    borderRadius: '10px',
                    border: '1px solid var(--border-light)',
                    display: 'flex',
                    flexDirection: 'column',
                    overflow: 'hidden'
                }}>
                    {activeDocTab === 'signed' && contract.signedFileUrl ? (
                        signedLoading ? (
                            <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                                A carregar contrato assinado enviado pelo cliente...
                            </div>
                        ) : signedBlobUrl ? (
                            String(signedMimeType).startsWith('image/') ? (
                                <div style={{ width: '100%', height: '100%', overflow: 'auto', display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '1rem', background: '#0f172a' }}>
                                    <img
                                        src={signedBlobUrl}
                                        alt={contract.signedFileName || 'Contrato assinado'}
                                        style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', borderRadius: '8px' }}
                                    />
                                </div>
                            ) : (
                                <iframe
                                    key={`signed-${cacheKey}`}
                                    src={signedBlobUrl}
                                    style={{ width: '100%', height: '100%', border: 'none' }}
                                    title="Contrato Assinado Enviado"
                                />
                            )
                        ) : (
                            <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                                Não foi possível pré-visualizar o contrato enviado.
                            </div>
                        )
                    ) : pdfLoading ? (
                        <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                            A carregar documento PDF seguro...
                        </div>
                    ) : pdfBlobUrl ? (
                        <iframe
                            key={cacheKey}
                            src={pdfBlobUrl}
                            style={{ width: '100%', height: '100%', border: 'none' }}
                            title="Visualizador de Contrato PDF"
                        />
                    ) : (
                        <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                            Ficheiro PDF ainda não disponível. Clique em Atualizar PDF.
                        </div>
                    )}
                </div>

                {(contract.status === 'pending_review' || (contract.signedFileUrl && contract.status !== 'signed')) && (
                    <div style={{
                        marginTop: '1rem',
                        padding: '1rem 1.15rem',
                        borderRadius: '12px',
                        background: 'rgba(245, 158, 11, 0.08)',
                        border: '1px solid rgba(245, 158, 11, 0.3)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.75rem'
                    }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
                            <div>
                                <div style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--text-heading)' }}>
                                    Validação do Contrato Assinado Manualmente
                                </div>
                                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                    Ficheiro enviado: {contract.signedFileName || 'contrato'} {contract.uploadedAt ? `· ${new Date(contract.uploadedAt).toLocaleString('pt-MZ')}` : ''}
                                </div>
                            </div>
                            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                                <button
                                    type="button"
                                    onClick={handleApproveManualContract}
                                    disabled={reviewing}
                                    className="btn-primary"
                                    style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', background: '#10b981', border: 'none' }}
                                >
                                    <FiCheckCircle size={15} /> {reviewing ? 'A processar...' : 'Aprovar Contrato'}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setShowRejectBox((prev) => !prev)}
                                    disabled={reviewing}
                                    className="btn-secondary"
                                    style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', color: '#ef4444', borderColor: 'rgba(239, 68, 68, 0.4)' }}
                                >
                                    <FiXCircle size={15} /> Rejeitar Contrato
                                </button>
                            </div>
                        </div>

                        {showRejectBox && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.25rem' }}>
                                <textarea
                                    rows={2}
                                    value={rejectReason}
                                    onChange={(e) => setRejectReason(e.target.value)}
                                    placeholder="Indique o motivo da rejeição (ex.: assinatura ilegível, página incompleta)..."
                                    style={{
                                        width: '100%',
                                        padding: '0.6rem 0.75rem',
                                        borderRadius: '8px',
                                        border: '1px solid var(--border-color)',
                                        background: 'var(--bg-card)',
                                        color: 'var(--text-main)',
                                        fontSize: '0.85rem'
                                    }}
                                />
                                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                                    <button
                                        type="button"
                                        onClick={() => { setShowRejectBox(false); setRejectReason(''); }}
                                        className="btn-secondary"
                                        style={{ fontSize: '0.82rem', padding: '0.4rem 0.85rem' }}
                                    >
                                        Cancelar
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleRejectManualContract}
                                        disabled={reviewing}
                                        className="btn-primary"
                                        style={{ fontSize: '0.82rem', padding: '0.4rem 0.9rem', background: '#ef4444', border: 'none' }}
                                    >
                                        Confirmar Rejeição
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'flex-end', flexWrap: 'wrap', gap: '0.75rem', marginTop: '1.25rem' }}>
                    {activeDocTab === 'signed' && signedBlobUrl && (
                        <>
                            <a
                                href={signedBlobUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="btn-secondary"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', textDecoration: 'none' }}
                            >
                                <FiExternalLink size={15} /> Abrir Assinado
                            </a>
                            <a
                                href={signedBlobUrl}
                                download={contract.signedFileName || `${contract.contractNumber || 'contrato-assinado'}`}
                                className="btn-secondary"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', textDecoration: 'none' }}
                            >
                                <FiDownload size={15} /> Baixar Assinado
                            </a>
                        </>
                    )}

                    {activeDocTab === 'template' && pdfBlobUrl && (
                        <>
                            <a
                                href={pdfBlobUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="btn-secondary"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', textDecoration: 'none' }}
                            >
                                <FiExternalLink size={15} /> Abrir PDF
                            </a>
                            <a
                                href={pdfBlobUrl}
                                download={`${contract.contractNumber || 'contrato'}.pdf`}
                                className="btn-secondary"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', textDecoration: 'none' }}
                            >
                                <FiDownload size={15} /> Baixar PDF
                            </a>
                        </>
                    )}

                    {(contract.status === 'draft' || contract.status === 'pending_signature' || contract.status === 'rejected') && (
                        <button
                            type="button"
                            onClick={handleGenerate}
                            disabled={generating}
                            className="btn-secondary"
                            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}
                        >
                            <FiRefreshCw size={15} /> {generating ? 'Atualizando...' : 'Atualizar PDF'}
                        </button>
                    )}

                    {contract.status === 'draft' && (
                        <>
                            <button
                                type="button"
                                onClick={handleSendForSignature}
                                disabled={sending}
                                className="btn-primary"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}
                            >
                                <FiSend size={15} /> {sending ? 'Enviando...' : 'Pedir Assinatura Online'}
                            </button>
                            <button
                                type="button"
                                onClick={() => setIsSignModalOpen(true)}
                                className="btn-primary"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', background: '#10b981', border: 'none' }}
                            >
                                <FiPenTool size={15} /> Assinar no Ecrã
                            </button>
                        </>
                    )}

                    {contract.status === 'pending_signature' && (
                        <>
                            <button
                                type="button"
                                onClick={handleSendForSignature}
                                disabled={sending}
                                className="btn-primary"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}
                            >
                                <FiSend size={15} /> {sending ? 'Enviando...' : 'Reenviar Pedido'}
                            </button>
                            <button
                                type="button"
                                onClick={() => setIsSignModalOpen(true)}
                                className="btn-primary"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', background: '#10b981', border: 'none' }}
                            >
                                <FiPenTool size={15} /> Assinar no Ecrã
                            </button>
                        </>
                    )}
                </div>
            </div>

            <SignatureModal
                isOpen={isSignModalOpen}
                onClose={() => setIsSignModalOpen(false)}
                onSave={handleAgentSign}
                clientName={contract.client?.name || clientName || 'Cliente'}
            />

            {contract.status === 'signed' && (
                <div style={{ padding: '1.15rem 1.5rem', background: 'rgba(16, 185, 129, 0.08)', borderTop: '1px solid rgba(16, 185, 129, 0.18)', borderRadius: '0 0 12px 12px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', color: '#10b981' }}>
                        <FiCheckCircle fontSize="1.2rem" />
                        <div>
                            <p style={{ fontSize: '0.9rem', fontWeight: 600, margin: 0 }}>Contrato assinado digitalmente</p>
                            <p style={{ fontSize: '0.8rem', opacity: 0.85, margin: 0 }}>Assinado em {contract.signedAt ? new Date(contract.signedAt).toLocaleString('pt-MZ') : '---'}</p>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default ContractViewer;
