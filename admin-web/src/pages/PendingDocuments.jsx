import React, { useState, useEffect } from 'react';
import Layout from '../components/Layout';
import SecureDocumentPreview, { downloadSecureDocument } from '../components/SecureDocumentPreview';
import SmartRejectModal from '../components/SmartRejectModal';
import { FiFileText, FiCheck, FiX, FiDownload, FiClock, FiSearch, FiMessageSquare, FiZap, FiAlertTriangle, FiUser, FiShield, FiColumns } from 'react-icons/fi';
import api from '../api';

const PendingDocuments = () => {
    const [documents, setDocuments] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [actioning, setActioning] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');

    const [previewDoc, setPreviewDoc] = useState(null);
    const [compareMode, setCompareMode] = useState(true);
    const [ocrResults, setOcrResults] = useState({});
    const [ocrLoadingId, setOcrLoadingId] = useState(null);
    const [faceMatchResults, setFaceMatchResults] = useState({});
    const [faceMatchLoadingId, setFaceMatchLoadingId] = useState(null);
    const [rejectModalDoc, setRejectModalDoc] = useState(null);

    const isIdentityDocType = (docType) => ['bi', 'identity_card', 'identity_back', 'selfie'].includes(String(docType || '').toLowerCase());
    const isOcrEligible = (docType) => ['bi', 'identity_card', 'identity_back', 'nuit', 'passport', 'dire'].includes(String(docType || '').toLowerCase());

    const openPreviewModal = (doc, forceCompare = null) => {
        setPreviewDoc(doc);
        if (forceCompare !== null) {
            setCompareMode(Boolean(forceCompare));
        } else {
            setCompareMode(isIdentityDocType(doc?.type));
        }
    };

    const handleVerifyIdentityPair = async (clientId, status, reason = '') => {
        if (!clientId) return;
        setActioning(true);
        try {
            const res = await api.put(`/documents/verify-identity-pair/${clientId}`, {
                status,
                reason,
                requireBoth: status === 'approved'
            });
            alert(res.data?.message || 'Validação facial concluída.');
            setPreviewDoc(null);
            fetchPending();
        } catch (error) {
            alert('Erro ao validar BI + Selfie: ' + (error.response?.data?.message || error.message));
        } finally {
            setActioning(false);
        }
    };

    const handleRunOcr = async (docId) => {
        setOcrLoadingId(docId);
        try {
            const res = await api.post(`/ocr/document/${docId}`, {}, { timeout: 60000 });
            setOcrResults((prev) => ({ ...prev, [docId]: res.data?.data || null }));
        } catch (err) {
            setOcrResults((prev) => ({
                ...prev,
                [docId]: {
                    error: err.response?.data?.message || 'Erro ao executar leitura OCR neste documento.',
                },
            }));
        } finally {
            setOcrLoadingId(null);
        }
    };

    const handleRunFaceMatch = async (clientId) => {
        if (!clientId) return;
        setFaceMatchLoadingId(clientId);
        try {
            const res = await api.post(`/ocr/compare-faces/${clientId}`, {}, { timeout: 60000 });
            const fm = res.data?.data || null;
            if (fm) {
                setFaceMatchResults((prev) => ({ ...prev, [clientId]: fm }));
                setPreviewDoc((prev) =>
                    prev && prev.client?._id === clientId
                        ? {
                              ...prev,
                              client: {
                                  ...prev.client,
                                  identityVerification: {
                                      ...(prev.client?.identityVerification || {}),
                                      faceMatchScore: fm.score,
                                      faceMatchDistance: fm.distance,
                                      faceMatchStatus: fm.status,
                                      faceMatchMessage: fm.message,
                                      faceMatchCheckedAt: new Date().toISOString(),
                                  },
                              },
                          }
                        : prev
                );
            }
        } catch (err) {
            setFaceMatchResults((prev) => ({
                ...prev,
                [clientId]: {
                    status: 'error',
                    score: 0,
                    message: err.response?.data?.message || 'Erro ao executar comparação facial automática.',
                },
            }));
        } finally {
            setFaceMatchLoadingId(null);
        }
    };

    useEffect(() => {
        fetchPending();
        const handleRealtime = (e) => {
            if (e?.detail?.eventType === 'document_submitted') {
                fetchPending();
            }
        };
        window.addEventListener('nhiquela:realtime', handleRealtime);
        return () => window.removeEventListener('nhiquela:realtime', handleRealtime);
    }, []);

    const fetchPending = async () => {
        try {
            setError(null);
            setLoading(true);
            const response = await api.get('/documents/pending');
            setDocuments(response.data.data || []);
            setLoading(false);
        } catch (err) {
            console.error('Erro ao buscar documentos pendentes:', err);
            setError(err.response?.data?.message || err.message || 'Erro ao carregar documentos');
            setLoading(false);
        }
    };

    const handleVerify = async (id, status, extra = {}) => {
        if (actioning) return;
        setActioning(true);
        const payload = typeof extra === 'string' ? { reason: extra } : (extra || {});
        try {
            const targetDoc = documents.find(d => d._id === id) || previewDoc;
            const res = await api.put(`/documents/${id}/verify`, {
                status,
                reason: payload.reason || '',
                systemProblem: payload.systemProblem || '',
                notes: payload.notes || '',
                clientMessage: payload.clientMessage || '',
                expectedVersion: targetDoc?.version,
            });
            if (res.data?.success) {
                const isApproved = status === 'approved';
                setDocuments(prev => prev.filter(d => d._id !== id));
                if (previewDoc && previewDoc._id === id) {
                    setPreviewDoc(prev => ({
                        ...prev,
                        isVerified: isApproved,
                        reviewStatus: status,
                        rejectionReason: isApproved ? null : payload.reason,
                    }));
                }
                window.dispatchEvent(new Event('badges:refresh'));
            }
        } catch (error) {
            alert('Erro ao processar documento: ' + (error.response?.data?.message || error.message));
            fetchPending();
        } finally {
            setActioning(false);
        }
    };

    const filteredDocs = (documents || []).filter(doc => {
        const clientName = doc.client?.name || '';
        const typeStr = doc.type || '';
        const term = (searchTerm || '').toLowerCase();
        return clientName.toLowerCase().includes(term) || typeStr.toLowerCase().includes(term);
    });

    const docTypeLabels = {
        'bi': 'Bilhete de Identidade (Frente)',
        'identity_card': 'Bilhete de Identidade (Frente)',
        'identity_back': 'Bilhete de Identidade (Verso)',
        'nuit': 'NUIT',
        'residence_proof': 'Comprovativo de Residência',
        'proof_of_address': 'Comprovativo de Morada',
        'income_proof': 'Comprovativo de Rendimentos',
        'contract': 'Contrato Assinado',
        'selfie': 'Selfie de Verificação'
    };

    const handleSafeDownload = async (doc) => {
        try {
            await downloadSecureDocument(doc);
        } catch (err) {
            alert('Erro ao descarregar documento: ' + (err.response?.data?.message || err.message));
        }
    };

    return (
        <Layout>
            <div style={{ padding: '2.5rem', maxWidth: '1200px', margin: '0 auto' }}>
                <header style={{ marginBottom: '3.5rem', textAlign: 'center' }}>
                    <div style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        width: '64px',
                        height: '64px',
                        background: 'rgba(0, 255, 0, 0.1)',
                        borderRadius: '20px',
                        marginBottom: '1.5rem',
                        color: 'var(--accent)',
                        border: '1px solid rgba(0, 255, 0, 0.2)'
                    }}>
                        <FiFileText size={32} />
                    </div>
                    <h1 style={{ fontSize: '2.5rem', fontWeight: 900, marginBottom: '0.75rem', letterSpacing: '-1px' }}>
                        Validação de Documentos
                    </h1>
                    <p style={{ color: 'var(--text-muted)', fontSize: '1.1rem' }}>
                        Analise técnica e validação de conformidade da documentação dos clientes
                    </p>
                </header>

                <div className="glass" style={{ padding: '1.5rem', marginBottom: '3rem', borderRadius: '24px', border: '1px solid var(--border-light)' }}>
                    <div style={{ position: 'relative' }}>
                        <FiSearch size={20} style={{ position: 'absolute', left: '1.25rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--accent)', opacity: 0.7 }} />
                        <input
                            type="text"
                            placeholder="Buscar por nome do cliente, tipo de documento ou identificador..."
                            value={searchTerm}
                            onChange={e => setSearchTerm(e.target.value)}
                            style={{
                                width: '100%',
                                padding: '1.1rem 1.1rem 1.1rem 3.5rem',
                                borderRadius: '16px',
                                border: '1px solid var(--border-light)',
                                background: 'var(--bg-main)',
                                color: 'var(--text-main)',
                                fontSize: '1rem',
                                outline: 'none',
                                transition: 'all 0.3s'
                            }}
                            className="search-input-premium"
                        />
                    </div>
                </div>

                {loading ? (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '5rem' }}>
                        <div className="spinner" style={{ width: '40px', height: '40px', border: '3px solid var(--accent)', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 1s linear infinite', marginBottom: '1.5rem' }}></div>
                        <p style={{ color: 'var(--text-muted)', fontWeight: 600 }}>Sincronizando documentos...</p>
                    </div>
                ) : error ? (
                    <div className="glass fadeIn" style={{ textAlign: 'center', padding: '4rem 2rem', borderRadius: '32px', border: '1px solid rgba(239, 68, 68, 0.2)', background: 'rgba(239, 68, 68, 0.05)' }}>
                        <h3 style={{ fontSize: '1.5rem', fontWeight: 800, marginBottom: '0.75rem', color: 'var(--danger)' }}>Aviso</h3>
                        <p style={{ color: 'var(--text-muted)', maxWidth: '450px', margin: '0 auto 1.5rem', fontSize: '1rem' }}>
                            {error}
                        </p>
                        <button className="btn-primary" onClick={fetchPending} style={{ padding: '0.75rem 1.5rem', borderRadius: '12px' }}>
                            Tentar Novamente
                        </button>
                    </div>
                ) : filteredDocs.length === 0 ? (
                    <div className="glass fadeIn" style={{ textAlign: 'center', padding: '6rem 2rem', borderRadius: '32px', border: '1px solid var(--border-light)' }}>
                        <div style={{
                            width: '100px',
                            height: '100px',
                            background: 'rgba(0, 255, 0, 0.1)',
                            borderRadius: '50%',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            margin: '0 auto 2rem',
                            border: '1px solid rgba(0, 255, 0, 0.2)'
                        }}>
                            <FiCheck size={48} style={{ color: '#00ff00' }} />
                        </div>
                        <h3 style={{ fontSize: '1.75rem', fontWeight: 800, marginBottom: '1rem' }}>Tudo em ordem!</h3>
                        <p style={{ color: 'var(--text-muted)', maxWidth: '400px', margin: '0 auto', fontSize: '1.1rem', lineHeight: '1.6' }}>
                            Não há documentos pendentes de validação no momento. Todos os processos estão atualizados.
                        </p>
                    </div>
                ) : (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(380px, 1fr))', gap: '2rem' }}>
                        {filteredDocs.map(doc => (
                            <div key={doc._id} className="glass card-doc-premium fadeIn" style={{
                                padding: '2rem',
                                borderRadius: '28px',
                                border: '1px solid var(--border-light)',
                                display: 'flex',
                                flexDirection: 'column',
                                transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                                position: 'relative',
                                overflow: 'hidden'
                            }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '1.5rem', position: 'relative', zIndex: 1 }}>
                                    <div style={{
                                        width: '48px',
                                        height: '48px',
                                        background: 'rgba(0, 255, 0, 0.15)',
                                        borderRadius: '14px',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        color: 'var(--accent)',
                                        border: '1px solid rgba(0, 255, 0, 0.2)'
                                    }}>
                                        <FiFileText size={24} />
                                    </div>
                                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                                        <button
                                            onClick={() => openPreviewModal(doc)}
                                            style={{
                                                width: '40px',
                                                height: '40px',
                                                borderRadius: '12px',
                                                background: 'var(--bg-main)',
                                                border: '1px solid var(--border-light)',
                                                color: 'var(--text-muted)',
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                cursor: 'pointer',
                                                transition: 'all 0.2s'
                                            }}
                                            title="Pré-visualizar e Comparar"
                                            className="btn-download-premium"
                                        >
                                            <FiSearch size={18} />
                                        </button>
                                        <button
                                            onClick={() => handleSafeDownload(doc)}
                                            style={{
                                                width: '40px',
                                                height: '40px',
                                                borderRadius: '12px',
                                                background: 'var(--bg-main)',
                                                border: '1px solid var(--border-light)',
                                                color: 'var(--text-muted)',
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                cursor: 'pointer',
                                                transition: 'all 0.2s'
                                            }}
                                            title="Download"
                                            className="btn-download-premium"
                                        >
                                            <FiDownload size={18} />
                                        </button>
                                    </div>
                                </div>

                                <div style={{ position: 'relative', zIndex: 1 }}>
                                    <h3 style={{ fontSize: '1.25rem', fontWeight: 800, marginBottom: '0.5rem', letterSpacing: '-0.3px' }}>
                                        {docTypeLabels[doc.type] || doc.type}
                                    </h3>
                                    <p style={{ fontSize: '0.95rem', color: 'var(--text-muted)', marginBottom: '1.25rem' }}>
                                        Cliente: <strong style={{ color: 'var(--text-main)', fontWeight: 700 }}>{doc.client?.name}</strong>
                                    </p>

                                    <div style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '0.6rem',
                                        fontSize: '0.85rem',
                                        color: 'var(--text-muted)',
                                        background: 'var(--bg-main)',
                                        padding: '0.75rem 1rem',
                                        borderRadius: '12px',
                                        marginBottom: '2rem',
                                        width: 'fit-content'
                                    }}>
                                        <FiClock size={14} color="var(--accent)" />
                                        <span>Enviado em <strong style={{ color: 'var(--text-muted)' }}>{new Date(doc.createdAt).toLocaleDateString('pt-MZ')}</strong></span>
                                    </div>

                                    {/* Miniaturas de Comparação Visual: BI (Frente/Verso) ↔ Foto do Cliente (Selfie) */}
                                    {(isIdentityDocType(doc.type) || doc.identityComparison?.identityDoc || doc.identityComparison?.identityBackDoc || doc.identityComparison?.selfieDoc) && (
                                        <div
                                            onClick={() => openPreviewModal(doc, true)}
                                            title="Clique para ampliar e comparar BI (Frente e Verso) ↔ Foto do Cliente"
                                            style={{
                                                marginBottom: '1.25rem',
                                                padding: '0.75rem',
                                                borderRadius: '14px',
                                                background: 'var(--bg-main)',
                                                border: isIdentityDocType(doc.type)
                                                    ? '1px solid rgba(59, 130, 246, 0.35)'
                                                    : '1px solid var(--border-light)',
                                                cursor: 'pointer'
                                            }}
                                        >
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.74rem', fontWeight: 700, color: '#60a5fa', marginBottom: '0.55rem' }}>
                                                <FiShield size={13} /> Comparação Visual: BI (Frente/Verso) ↔ Selfie
                                            </div>
                                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.45rem' }}>
                                                <div style={{ borderRadius: '10px', overflow: 'hidden', border: '1px solid var(--border-light)', background: 'rgba(15,23,42,0.4)' }}>
                                                    <SecureDocumentPreview
                                                        doc={doc.identityComparison?.identityDoc}
                                                        style={{ width: '100%', height: '82px' }}
                                                        alt="BI Frente"
                                                        fallback={
                                                            <div style={{ height: '82px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', fontSize: '0.66rem', color: '#f59e0b', padding: '0.2rem', textAlign: 'center' }}>
                                                                <FiFileText size={16} />
                                                                <span style={{ marginTop: '0.15rem' }}>Frente em falta</span>
                                                            </div>
                                                        }
                                                    />
                                                    <div style={{ fontSize: '0.64rem', fontWeight: 700, textAlign: 'center', padding: '0.2rem', color: doc.identityComparison?.identityDoc?.isVerified ? '#10b981' : 'var(--text-muted)' }}>
                                                        BI Frente {doc.identityComparison?.identityDoc?.isVerified ? '✓' : doc.identityComparison?.identityDoc ? '•' : ''}
                                                    </div>
                                                </div>
                                                <div style={{ borderRadius: '10px', overflow: 'hidden', border: '1px solid var(--border-light)', background: 'rgba(15,23,42,0.4)' }}>
                                                    <SecureDocumentPreview
                                                        doc={doc.identityComparison?.identityBackDoc}
                                                        style={{ width: '100%', height: '82px' }}
                                                        alt="BI Verso"
                                                        fallback={
                                                            <div style={{ height: '82px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', fontSize: '0.66rem', color: '#f59e0b', padding: '0.2rem', textAlign: 'center' }}>
                                                                <FiFileText size={16} />
                                                                <span style={{ marginTop: '0.15rem' }}>Verso em falta</span>
                                                            </div>
                                                        }
                                                    />
                                                    <div style={{ fontSize: '0.64rem', fontWeight: 700, textAlign: 'center', padding: '0.2rem', color: doc.identityComparison?.identityBackDoc?.isVerified ? '#10b981' : 'var(--text-muted)' }}>
                                                        BI Verso {doc.identityComparison?.identityBackDoc?.isVerified ? '✓' : doc.identityComparison?.identityBackDoc ? '•' : ''}
                                                    </div>
                                                </div>
                                                <div style={{ borderRadius: '10px', overflow: 'hidden', border: '1px solid var(--border-light)', background: 'rgba(15,23,42,0.4)' }}>
                                                    <SecureDocumentPreview
                                                        doc={doc.identityComparison?.selfieDoc}
                                                        style={{ width: '100%', height: '82px' }}
                                                        alt="Foto do Cliente (Selfie)"
                                                        fallback={
                                                            <div style={{ height: '82px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', fontSize: '0.66rem', color: '#f59e0b', padding: '0.2rem', textAlign: 'center' }}>
                                                                <FiUser size={16} />
                                                                <span style={{ marginTop: '0.15rem' }}>Selfie em falta</span>
                                                            </div>
                                                        }
                                                    />
                                                    <div style={{ fontSize: '0.64rem', fontWeight: 700, textAlign: 'center', padding: '0.2rem', color: doc.identityComparison?.selfieDoc?.isVerified ? '#10b981' : 'var(--text-muted)' }}>
                                                        Selfie {doc.identityComparison?.selfieDoc?.isVerified ? '✓' : doc.identityComparison?.selfieDoc ? '•' : ''}
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    )}

                                    {isOcrEligible(doc.type) && (
                                        <div style={{ marginBottom: '1.25rem' }}>
                                            <button
                                                type="button"
                                                onClick={() => handleRunOcr(doc._id)}
                                                disabled={ocrLoadingId === doc._id}
                                                style={{
                                                    width: '100%',
                                                    padding: '0.65rem 0.9rem',
                                                    borderRadius: '12px',
                                                    border: '1px solid rgba(59, 130, 246, 0.35)',
                                                    background: 'rgba(59, 130, 246, 0.1)',
                                                    color: '#60a5fa',
                                                    fontWeight: 700,
                                                    fontSize: '0.8rem',
                                                    cursor: ocrLoadingId === doc._id ? 'not-allowed' : 'pointer',
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'center',
                                                    gap: '0.45rem'
                                                }}
                                            >
                                                <FiZap size={15} />
                                                {ocrLoadingId === doc._id ? 'A analisar com OCR...' : 'Extrair Dados (OCR)'}
                                            </button>

                                            {ocrResults[doc._id] && (
                                                <div
                                                    style={{
                                                        marginTop: '0.65rem',
                                                        padding: '0.75rem 0.9rem',
                                                        borderRadius: '12px',
                                                        fontSize: '0.78rem',
                                                        background: 'var(--bg-main)',
                                                        border: `1px solid ${
                                                            ocrResults[doc._id].error ||
                                                            ocrResults[doc._id].fields?.isExpired ||
                                                            ocrResults[doc._id].comparison?.mismatches?.length > 0
                                                                ? 'rgba(239, 68, 68, 0.45)'
                                                                : 'rgba(16, 185, 129, 0.4)'
                                                        }`
                                                    }}
                                                >
                                                    {ocrResults[doc._id].error ? (
                                                        <span style={{ color: '#ef4444' }}>{ocrResults[doc._id].error}</span>
                                                    ) : (
                                                        <>
                                                            <div style={{ fontWeight: 700, marginBottom: '0.35rem', color: 'var(--text-main)' }}>
                                                                OCR ({ocrResults[doc._id].engine}) • {ocrResults[doc._id].confidence}% confiança
                                                            </div>
                                                            {ocrResults[doc._id].fields?.documentNumber && (
                                                                <div>BI/Doc: <strong>{ocrResults[doc._id].fields.documentNumber}</strong></div>
                                                            )}
                                                            {ocrResults[doc._id].fields?.nuit && (
                                                                <div>NUIT: <strong>{ocrResults[doc._id].fields.nuit}</strong></div>
                                                            )}
                                                            {ocrResults[doc._id].fields?.fullName && (
                                                                <div>Nome: <strong>{ocrResults[doc._id].fields.fullName}</strong></div>
                                                            )}
                                                            {ocrResults[doc._id].fields?.expiryDate?.display && (
                                                                <div style={{ color: ocrResults[doc._id].fields?.isExpired ? '#ef4444' : 'inherit' }}>
                                                                    Validade: <strong>{ocrResults[doc._id].fields.expiryDate.display}</strong>
                                                                    {ocrResults[doc._id].fields?.isExpired ? ' (CADUCADO)' : ''}
                                                                </div>
                                                            )}
                                                            {ocrResults[doc._id].comparison?.matches?.map((m, idx) => (
                                                                <div key={`m-${idx}`} style={{ marginTop: '0.25rem', color: '#10b981', fontWeight: 600 }}>
                                                                    ✓ Confere: {m.label}
                                                                </div>
                                                            ))}
                                                            {ocrResults[doc._id].comparison?.mismatches?.map((m, idx) => (
                                                                <div key={`mm-${idx}`} style={{ marginTop: '0.25rem', color: '#ef4444', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                                                                    <FiAlertTriangle size={12} /> Divergência em {m.label}: lido "{m.extracted}" vs registado "{m.registered}"
                                                                </div>
                                                            ))}
                                                            {ocrResults[doc._id].warnings?.map((w, idx) => (
                                                                <div key={`w-${idx}`} style={{ marginTop: '0.25rem', color: '#f59e0b' }}>• {w}</div>
                                                            ))}
                                                        </>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    <div style={{ display: 'flex', gap: '1rem', marginTop: 'auto' }}>
                                        <button
                                            onClick={() => handleVerify(doc._id, 'approved')}
                                            disabled={actioning}
                                            className="btn-primary"
                                            style={{
                                                flex: 1,
                                                background: '#10b981',
                                                border: 'none',
                                                fontSize: '0.8rem',
                                                fontWeight: 700,
                                                padding: '0.9rem',
                                                borderRadius: '16px',
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                gap: '0.5rem',
                                                boxShadow: '0 10px 20px -10px rgba(16, 185, 129, 0.4)'
                                            }}
                                        >
                                            <FiCheck size={18} /> Aprovar
                                        </button>
                                        <button
                                            onClick={() => setRejectModalDoc(doc)}
                                            disabled={actioning}
                                            style={{
                                                flex: 1,
                                                background: 'rgba(239, 68, 68, 0.1)',
                                                border: '1px solid rgba(239, 68, 68, 0.2)',
                                                color: '#ef4444',
                                                fontSize: '0.8rem',
                                                fontWeight: 700,
                                                padding: '0.9rem',
                                                borderRadius: '16px',
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                gap: '0.5rem',
                                                cursor: 'pointer',
                                                transition: 'all 0.2s'
                                            }}
                                            className="btn-reject-premium"
                                        >
                                            <FiX size={18} /> Rejeitar
                                        </button>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {previewDoc && (
                <div
                    style={{
                        position: 'fixed',
                        top: 0,
                        left: 0,
                        right: 0,
                        bottom: 0,
                        background: 'rgba(0,0,0,0.85)',
                        backdropFilter: 'blur(10px)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        zIndex: 2000,
                        padding: '2rem'
                    }}
                    onClick={() => setPreviewDoc(null)}
                >
                    <div
                        style={{
                            maxWidth: compareMode ? '1180px' : '900px',
                            width: '100%',
                            maxHeight: '92vh',
                            background: 'var(--bg-card)',
                            borderRadius: '32px',
                            border: '1px solid var(--glass-border)',
                            overflow: 'hidden',
                            position: 'relative',
                            display: 'flex',
                            flexDirection: 'column'
                        }}
                        onClick={e => e.stopPropagation()}
                    >
                        <div style={{ padding: '1.5rem 2rem', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
                            <div>
                                <h3 style={{ fontWeight: 800, margin: 0 }}>Visualizar: {docTypeLabels[previewDoc.type] || previewDoc.type}</h3>
                                <p style={{ margin: '0.2rem 0 0', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                                    Cliente: <strong>{previewDoc.client?.name}</strong>
                                    {previewDoc.client?.identityDocument ? ` • BI: ${previewDoc.client.identityDocument}` : ''}
                                    {previewDoc.client?.phone ? ` • Tel: ${previewDoc.client.phone}` : ''}
                                </p>
                            </div>
                            <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap' }}>
                                <button
                                    type="button"
                                    onClick={() => setCompareMode(m => !m)}
                                    style={{ padding: '0.5rem 0.9rem', borderRadius: '10px', background: compareMode ? 'rgba(59,130,246,0.2)' : 'var(--bg-main)', color: compareMode ? '#60a5fa' : 'var(--text-main)', border: '1px solid rgba(59,130,246,0.35)', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem' }}
                                >
                                    <FiColumns size={15} /> {compareMode ? 'Ver Documento Único' : 'Comparar BI + Selfie'}
                                </button>
                                {compareMode && previewDoc.identityComparison?.identityDoc && previewDoc.identityComparison?.selfieDoc && (
                                    <button
                                        type="button"
                                        disabled={faceMatchLoadingId === previewDoc.client?._id}
                                        onClick={() => handleRunFaceMatch(previewDoc.client?._id)}
                                        style={{ padding: '0.5rem 0.9rem', borderRadius: '10px', background: '#7c3aed', color: '#fff', border: 'none', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem' }}
                                    >
                                        <FiUser size={15} /> {faceMatchLoadingId === previewDoc.client?._id ? 'A comparar rostos...' : 'Comparar Rostos (IA)'}
                                    </button>
                                )}
                                {compareMode &&
                                    previewDoc.identityComparison?.identityDoc &&
                                    previewDoc.identityComparison?.identityBackDoc &&
                                    previewDoc.identityComparison?.selfieDoc &&
                                    (!previewDoc.identityComparison.identityDoc.isVerified ||
                                        !previewDoc.identityComparison.identityBackDoc.isVerified ||
                                        !previewDoc.identityComparison.selfieDoc.isVerified) && (
                                        <>
                                            <button
                                                type="button"
                                                disabled={actioning}
                                                onClick={() => handleVerifyIdentityPair(previewDoc.client?._id, 'approved')}
                                                style={{ padding: '0.5rem 1rem', borderRadius: '10px', background: '#059669', color: '#fff', border: 'none', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem' }}
                                            >
                                                <FiShield size={15} /> Aprovar BI (F/V) + Selfie
                                            </button>
                                            <button
                                                type="button"
                                                disabled={actioning}
                                                onClick={() => {
                                                    const reason = window.prompt(
                                                        'Indique o motivo (ex.: Fotos diferentes):',
                                                        'Foto do cliente não corresponde à foto do documento (BI) — cliente não elegível para crédito.'
                                                    );
                                                    if (reason) handleVerifyIdentityPair(previewDoc.client?._id, 'rejected', reason);
                                                }}
                                                style={{ padding: '0.5rem 1rem', borderRadius: '10px', background: '#dc2626', color: '#fff', border: 'none', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem' }}
                                            >
                                                <FiX size={15} /> Fotos Diferentes (Não Elegível)
                                            </button>
                                        </>
                                    )}
                                {isOcrEligible(previewDoc.type) && (
                                    <button
                                        onClick={() => handleRunOcr(previewDoc._id)}
                                        disabled={ocrLoadingId === previewDoc._id}
                                        style={{ padding: '0.5rem 1rem', borderRadius: '10px', background: '#2563eb', color: '#fff', border: 'none', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem' }}
                                    >
                                        <FiZap size={15} /> {ocrLoadingId === previewDoc._id ? 'A ler...' : 'Extrair Dados (OCR)'}
                                    </button>
                                )}
                                {!previewDoc.isVerified ? (
                                    <>
                                        <button
                                            disabled={actioning}
                                            onClick={async () => {
                                                await handleVerify(previewDoc._id, 'approved');
                                                setPreviewDoc(null);
                                            }}
                                            style={{ padding: '0.5rem 1rem', borderRadius: '10px', background: '#10b981', color: '#fff', border: 'none', fontWeight: 700, cursor: actioning ? 'not-allowed' : 'pointer', opacity: actioning ? 0.65 : 1, display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem' }}
                                        >
                                            <FiCheck size={16} /> {actioning ? 'A aprovar...' : 'Aprovar Este'}
                                        </button>
                                        <button
                                            disabled={actioning}
                                            onClick={() => setRejectModalDoc(previewDoc)}
                                            style={{ padding: '0.5rem 1rem', borderRadius: '10px', background: 'rgba(239,68,68,0.2)', color: '#ef4444', border: '1px solid rgba(239,68,68,0.3)', fontWeight: 700, cursor: actioning ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem' }}
                                        >
                                            <FiX size={16} /> Rejeitar
                                        </button>
                                    </>
                                ) : (
                                    <span style={{ padding: '0.45rem 0.85rem', borderRadius: '10px', background: 'rgba(16,185,129,0.15)', color: '#10b981', fontWeight: 700, fontSize: '0.8rem' }}>
                                        Documento Aprovado
                                    </span>
                                )}
                                <button
                                    type="button"
                                    onClick={() => handleSafeDownload(previewDoc)}
                                    style={{ padding: '0.5rem 1rem', borderRadius: '10px', background: 'var(--accent)', color: '#000', fontWeight: 700, border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem' }}
                                >
                                    <FiDownload size={16} /> Descarregar
                                </button>
                                <button
                                    onClick={() => setPreviewDoc(null)}
                                    style={{ background: 'var(--bg-main)', border: 'none', color: 'var(--text-main)', width: '40px', height: '40px', borderRadius: '12px', cursor: 'pointer' }}
                                >
                                    <FiX size={24} />
                                </button>
                            </div>
                        </div>
                        {ocrResults[previewDoc._id] && !ocrResults[previewDoc._id].error && (
                            <div style={{ padding: '0.85rem 2rem', background: 'rgba(37, 99, 235, 0.08)', borderBottom: '1px solid var(--border-light)', fontSize: '0.84rem' }}>
                                <strong>OCR ({ocrResults[previewDoc._id].confidence}%):</strong>{' '}
                                {ocrResults[previewDoc._id].fields?.documentNumber ? `BI ${ocrResults[previewDoc._id].fields.documentNumber} • ` : ''}
                                {ocrResults[previewDoc._id].fields?.nuit ? `NUIT ${ocrResults[previewDoc._id].fields.nuit} • ` : ''}
                                {ocrResults[previewDoc._id].fields?.fullName ? `${ocrResults[previewDoc._id].fields.fullName} • ` : ''}
                                {ocrResults[previewDoc._id].comparison?.summary}
                            </div>
                        )}
                        <div style={{ flex: 1, overflow: 'auto', padding: compareMode ? '1.25rem' : 0, background: '#020617', minHeight: '480px' }}>
                            {compareMode ? (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', height: '100%' }}>
                                    {(() => {
                                        const cid = previewDoc.client?._id;
                                        const liveFm = cid ? faceMatchResults[cid] : null;
                                        const iv = previewDoc.client?.identityVerification || {};
                                        const fmStatus = liveFm?.status || iv.faceMatchStatus;
                                        const fmScore = liveFm?.score ?? iv.faceMatchScore;
                                        const fmMessage = liveFm?.message || iv.faceMatchMessage;
                                        if (!fmStatus || fmStatus === 'pending') return null;
                                        const isMatched = fmStatus === 'matched';
                                        const isReview = fmStatus === 'review';
                                        const color = isMatched ? '#10b981' : isReview ? '#f59e0b' : '#ef4444';
                                        const bg = isMatched ? 'rgba(16,185,129,0.12)' : isReview ? 'rgba(245,158,11,0.12)' : 'rgba(239,68,68,0.12)';
                                        return (
                                            <div style={{ padding: '0.75rem 1rem', borderRadius: '12px', background: bg, border: `1px solid ${color}55`, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem' }}>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', color }}>
                                                    <FiShield size={18} />
                                                    <div>
                                                        <strong style={{ fontSize: '0.88rem' }}>
                                                            Comparação Facial Automática: {fmScore != null ? `${fmScore}% de semelhança` : fmStatus}
                                                        </strong>
                                                        {fmMessage && <div style={{ fontSize: '0.78rem', color: 'var(--text-main)', marginTop: '0.15rem' }}>{fmMessage}</div>}
                                                    </div>
                                                </div>
                                                <span style={{ fontSize: '0.74rem', fontWeight: 800, padding: '0.25rem 0.65rem', borderRadius: '999px', background: color, color: '#fff' }}>
                                                    {isMatched ? 'COMPATÍVEL' : isReview ? 'REVISÃO MANUAL' : 'DIVERGENTE'}
                                                </span>
                                            </div>
                                        );
                                    })()}
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem', flex: 1 }}>
                                    {/* Painel 1: BI (Frente) */}
                                    <div style={{ background: 'var(--bg-card)', borderRadius: '18px', border: '1px solid var(--border-light)', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                                        <div style={{ padding: '0.75rem 1rem', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                            <strong style={{ fontSize: '0.88rem' }}>1. BI (Frente)</strong>
                                            <span style={{ fontSize: '0.74rem', fontWeight: 700, color: previewDoc.identityComparison?.identityDoc?.isVerified ? '#10b981' : '#f59e0b' }}>
                                                {previewDoc.identityComparison?.identityDoc
                                                    ? (previewDoc.identityComparison.identityDoc.isVerified ? 'Aprovado' : 'Pendente')
                                                    : 'Em falta'}
                                            </span>
                                        </div>
                                        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#000', minHeight: '320px', padding: '0.5rem' }}>
                                            <SecureDocumentPreview
                                                doc={previewDoc.identityComparison?.identityDoc}
                                                style={{ width: '100%', height: '100%', maxHeight: '55vh' }}
                                                imgStyle={{ objectFit: 'contain' }}
                                                alt="BI (Frente)"
                                                fallback={
                                                    <div style={{ color: '#f59e0b', textAlign: 'center', padding: '2rem' }}>
                                                        <FiFileText size={32} style={{ marginBottom: '0.5rem' }} />
                                                        <div style={{ fontWeight: 700 }}>Frente do BI em falta.</div>
                                                    </div>
                                                }
                                            />
                                        </div>
                                    </div>

                                    {/* Painel 2: BI (Verso) */}
                                    <div style={{ background: 'var(--bg-card)', borderRadius: '18px', border: '1px solid var(--border-light)', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                                        <div style={{ padding: '0.75rem 1rem', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                            <strong style={{ fontSize: '0.88rem' }}>2. BI (Verso)</strong>
                                            <span style={{ fontSize: '0.74rem', fontWeight: 700, color: previewDoc.identityComparison?.identityBackDoc?.isVerified ? '#10b981' : '#f59e0b' }}>
                                                {previewDoc.identityComparison?.identityBackDoc
                                                    ? (previewDoc.identityComparison.identityBackDoc.isVerified ? 'Aprovado' : 'Pendente')
                                                    : 'Em falta'}
                                            </span>
                                        </div>
                                        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#000', minHeight: '320px', padding: '0.5rem' }}>
                                            <SecureDocumentPreview
                                                doc={previewDoc.identityComparison?.identityBackDoc}
                                                style={{ width: '100%', height: '100%', maxHeight: '55vh' }}
                                                imgStyle={{ objectFit: 'contain' }}
                                                alt="BI (Verso)"
                                                fallback={
                                                    <div style={{ color: '#f59e0b', textAlign: 'center', padding: '2rem' }}>
                                                        <FiFileText size={32} style={{ marginBottom: '0.5rem' }} />
                                                        <div style={{ fontWeight: 700 }}>Verso do BI em falta.</div>
                                                    </div>
                                                }
                                            />
                                        </div>
                                    </div>

                                    {/* Painel 3: Foto Tirada pelo Cliente (Selfie) */}
                                    <div style={{ background: 'var(--bg-card)', borderRadius: '18px', border: '1px solid var(--border-light)', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                                        <div style={{ padding: '0.75rem 1rem', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                            <strong style={{ fontSize: '0.88rem' }}>3. Foto do Cliente (Selfie)</strong>
                                            <span style={{ fontSize: '0.74rem', fontWeight: 700, color: previewDoc.identityComparison?.selfieDoc?.isVerified ? '#10b981' : '#f59e0b' }}>
                                                {previewDoc.identityComparison?.selfieDoc
                                                    ? (previewDoc.identityComparison.selfieDoc.isVerified ? 'Aprovado' : 'Pendente')
                                                    : 'Em falta'}
                                            </span>
                                        </div>
                                        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#000', minHeight: '320px', padding: '0.5rem' }}>
                                            <SecureDocumentPreview
                                                doc={previewDoc.identityComparison?.selfieDoc}
                                                style={{ width: '100%', height: '100%', maxHeight: '55vh' }}
                                                imgStyle={{ objectFit: 'contain' }}
                                                alt="Foto do Cliente (Selfie)"
                                                fallback={
                                                    <div style={{ color: '#f59e0b', textAlign: 'center', padding: '2rem' }}>
                                                        <FiUser size={32} style={{ marginBottom: '0.5rem' }} />
                                                        <div style={{ fontWeight: 700 }}>Cliente ainda não tirou a Selfie.</div>
                                                    </div>
                                                }
                                            />
                                        </div>
                                    </div>
                                </div>
                                </div>
                            ) : (
                                <div style={{ width: '100%', height: '70vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                    <SecureDocumentPreview
                                        doc={previewDoc}
                                        style={{ width: '100%', height: '100%' }}
                                        imgStyle={{ objectFit: 'contain', maxHeight: '70vh' }}
                                        alt="Documento"
                                    />
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            <style>{`
                @keyframes spin { to { transform: rotate(360deg); } }
                @keyframes fadeIn {
                    from { opacity: 0; transform: translateY(20px); }
                    to { opacity: 1; transform: translateY(0); }
                }
                .fadeIn { animation: fadeIn 0.6s cubic-bezier(0.23, 1, 0.32, 1) forwards; }
                
                .search-input-premium:focus {
                    background: rgba(255,255,255,0.05) !important;
                    border-color: var(--accent) !important;
                    box-shadow: 0 0 0 3px rgba(0, 255, 0, 0.05);
                }

                .card-doc-premium:hover {
                    transform: translateY(-4px);
                    border-color: rgba(0, 255, 0, 0.2) !important;
                    background: rgba(255,255,255,0.05) !important;
                    box-shadow: 0 10px 25px -10px rgba(0,0,0,0.3) !important;
                }

                .btn-download-premium:hover {
                    background: var(--accent) !important;
                    color: black !important;
                    border-color: var(--accent) !important;
                    transform: scale(1.1);
                }

                .btn-reject-premium:hover {
                    background: rgba(239, 68, 68, 0.2) !important;
                    transform: translateY(-2px);
                }

                .btn-primary:hover:not(:disabled) {
                    transform: translateY(-1px);
                    box-shadow: 0 8px 15px -5px rgba(16, 185, 129, 0.3) !important;
                }
            `}</style>
            <SmartRejectModal
                isOpen={Boolean(rejectModalDoc)}
                docLabel={docTypeLabels[rejectModalDoc?.type] || rejectModalDoc?.type || 'Documento'}
                systemProblem={
                    ocrResults[rejectModalDoc?._id]?.comparison?.mismatches?.length > 0
                        ? ocrResults[rejectModalDoc._id].comparison.summary
                        : ''
                }
                submitting={actioning}
                onClose={() => setRejectModalDoc(null)}
                onConfirm={async (payload) => {
                    if (!rejectModalDoc?._id) return;
                    const docId = rejectModalDoc._id;
                    await handleVerify(docId, 'rejected', payload);
                    setRejectModalDoc(null);
                    if (previewDoc?._id === docId) setPreviewDoc(null);
                }}
            />
        </Layout>
    );
};

export default PendingDocuments;
