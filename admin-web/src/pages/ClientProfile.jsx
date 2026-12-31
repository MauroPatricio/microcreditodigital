import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import Layout from '../components/Layout';
import api from '../api';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import {
    FiArrowLeft, FiUser, FiPhone, FiMail, FiMapPin,
    FiCalendar, FiTrendingUp, FiShield, FiFileText,
    FiCheck, FiCheckCircle, FiXCircle, FiPlus, FiDownload, FiActivity,
    FiUserCheck, FiBriefcase, FiDollarSign,
    FiEdit3, FiFile, FiFolder, FiLayers, FiAlertCircle, FiEye, FiX,
    FiUploadCloud, FiTrash2, FiUsers
} from 'react-icons/fi';
import ConfidenceIndicator from '../components/ConfidenceIndicator';
import ContractViewer from '../components/ContractViewer';
import SecureDocumentPreview from '../components/SecureDocumentPreview';
import SmartRejectModal from '../components/SmartRejectModal';

const ClientProfile = () => {
    const { t } = useTranslation();
    const { id } = useParams();
    const navigate = useNavigate();
    const [client, setClient] = useState(null);
    const [credits, setCredits] = useState([]);
    const [simulations, setSimulations] = useState([]);
    const [loading, setLoading] = useState(true);
    const [uploading, setUploading] = useState(false);
    const [previewDoc, setPreviewDoc] = useState(null);
    const [previewBlobUrl, setPreviewBlobUrl] = useState('');
    const [previewLoading, setPreviewLoading] = useState(false);
    const [contractModalCredit, setContractModalCredit] = useState(null);
    const [verifyingDocId, setVerifyingDocId] = useState(null);
    const [globalAnalysis, setGlobalAnalysis] = useState(null);
    const [globalApproving, setGlobalApproving] = useState(false);
    const [rejectModalDoc, setRejectModalDoc] = useState(null);

    useEffect(() => {
        let activeUrl = '';
        let cancelled = false;

        const loadPreviewBlob = async () => {
            if (!previewDoc?._id) {
                setPreviewBlobUrl('');
                return;
            }
            setPreviewLoading(true);
            try {
                const res = await api.get(`/documents/${previewDoc._id}/view`, { responseType: 'blob' });
                if (!cancelled && res.data) {
                    activeUrl = URL.createObjectURL(res.data);
                    setPreviewBlobUrl(activeUrl);
                }
            } catch (error) {
                console.error('Erro ao pré-visualizar documento:', error);
                if (!cancelled) setPreviewBlobUrl('');
            } finally {
                if (!cancelled) setPreviewLoading(false);
            }
        };

        loadPreviewBlob();

        return () => {
            cancelled = true;
            if (activeUrl) {
                URL.revokeObjectURL(activeUrl);
            }
        };
    }, [previewDoc?._id]);

    const handleDownloadDocument = async (doc) => {
        if (!doc?._id) return;
        try {
            const res = await api.get(`/documents/${doc._id}/download`, { responseType: 'blob' });
            const url = URL.createObjectURL(res.data);
            const link = document.createElement('a');
            link.href = url;
            link.setAttribute('download', doc.originalName || `${doc.type || 'documento'}`);
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
        } catch (error) {
            console.error('Erro ao descarregar documento:', error);
            alert(error.response?.data?.message || 'Não foi possível descarregar o documento.');
        }
    };
    const [showUploadModal, setShowUploadModal] = useState(false);
    const [selectedFile, setSelectedFile] = useState(null);
    const [docType, setDocType] = useState('identity_card');
    const [isDraggingFile, setIsDraggingFile] = useState(false);
    const [generatingReport, setGeneratingReport] = useState(false);
    const [showEditModal, setShowEditModal] = useState(false);
    const [editTab, setEditTab] = useState('personal');
    const [loadingEdit, setLoadingEdit] = useState(false);
    const [savingEdit, setSavingEdit] = useState(false);
    const [verifyingClient, setVerifyingClient] = useState(false);
    const [editData, setEditData] = useState({});
    const clientRef = useRef(null);
    const docFileInputRef = useRef(null);

    const buildEditDataFromClient = (c) => {
        if (!c) return {};
        return {
            name: c.name || '',
            email: c.email || '',
            phone: c.phone || '',
            identityDocument: c.identityDocument || '',
            nuit: c.nuit || '',
            dateOfBirth: c.dateOfBirth ? new Date(c.dateOfBirth).toISOString().split('T')[0] : '',
            address: {
                street: c.address?.street || '',
                city: c.address?.city || '',
                province: c.address?.province || 'Maputo',
                country: c.address?.country || 'Moçambique'
            },
            demographics: {
                gender: c.demographics?.gender || '',
                maritalStatus: c.demographics?.maritalStatus || '',
                dependents: c.demographics?.dependents ?? '',
                educationLevel: c.demographics?.educationLevel || '',
                residenceType: c.demographics?.residenceType || '',
                yearsInResidence: c.demographics?.yearsInResidence ?? ''
            },
            professionalInfo: {
                employmentStatus: c.professionalInfo?.employmentStatus || '',
                employerName: c.professionalInfo?.employerName || '',
                sector: c.professionalInfo?.sector || '',
                department: c.professionalInfo?.department || '',
                contractType: c.professionalInfo?.contractType || '',
                position: c.professionalInfo?.position || '',
                monthlyIncome: c.professionalInfo?.monthlyIncome ?? '',
                monthlyExpenses: c.professionalInfo?.monthlyExpenses ?? '',
                incomeSource: c.professionalInfo?.incomeSource || '',
                employmentDuration: c.professionalInfo?.employmentDuration || '',
                workAddress: c.professionalInfo?.workAddress || ''
            },
            businessInfo: {
                name: c.businessInfo?.name || '',
                type: c.businessInfo?.type || '',
                location: c.businessInfo?.location || '',
                yearsInOperation: c.businessInfo?.yearsInOperation ?? '',
                monthlyRevenue: c.businessInfo?.monthlyRevenue ?? '',
                monthlyExpenses: c.businessInfo?.monthlyExpenses ?? '',
                estimatedNetIncome: c.businessInfo?.estimatedNetIncome ?? ''
            },
            references: Array.isArray(c.references)
                ? c.references.map(r => ({
                    _id: r._id,
                    name: r.name || '',
                    relationship: r.relationship || '',
                    phone: r.phone || '',
                    altPhone: r.altPhone || '',
                    address: r.address || '',
                    profession: r.profession || ''
                }))
                : [],
            guarantor: {
                name: c.guarantor?.name || '',
                relationship: c.guarantor?.relationship || '',
                phone: c.guarantor?.phone || '',
                nuit: c.guarantor?.nuit || '',
                documentType: c.guarantor?.documentType || '',
                documentNumber: c.guarantor?.documentNumber || '',
                address: c.guarantor?.address || '',
                profession: c.guarantor?.profession || '',
                monthlyIncome: c.guarantor?.monthlyIncome ?? ''
            },
            collateralType: c.collateralType || '',
            paymentNotificationEmail: c.paymentNotificationEmail || '',
            receivePaymentEmails: c.receivePaymentEmails !== false
        };
    };

    const handleOpenEditModal = async () => {
        if (!client) return;
        setEditData(buildEditDataFromClient(client));
        setEditTab('personal');
        setShowEditModal(true);
        setLoadingEdit(true);
        try {
            const res = await api.get(`/clients/${client._id}?_t=${Date.now()}`);
            const freshClient = res.data?.data?.client;
            if (freshClient) {
                setClient(freshClient);
                setEditData(buildEditDataFromClient(freshClient));
            }
        } catch (err) {
            console.warn('Erro ao actualizar dados completos do cliente:', err);
        } finally {
            setLoadingEdit(false);
        }
    };

    const handleEditSubmit = async (e) => {
        e.preventDefault();
        setSavingEdit(true);
        try {
            const res = await api.put(`/clients/${client._id}`, editData);
            const updatedClient = res.data?.data?.client || res.data?.data;
            if (updatedClient) {
                setClient(prev => ({
                    ...updatedClient,
                    documents: Array.isArray(updatedClient.documents) && (updatedClient.documents.length === 0 || typeof updatedClient.documents[0] === 'object')
                        ? updatedClient.documents
                        : (prev?.documents || [])
                }));
            }
            setShowEditModal(false);
            alert('Dados do cliente actualizados com sucesso!');
        } catch (error) {
            console.error('Erro ao actualizar cliente:', error);
            alert(error.response?.data?.message || 'Erro ao actualizar dados do cliente.');
        } finally {
            setSavingEdit(false);
        }
    };

    const handleGenerateReport = async () => {
        if (!clientRef.current) return;
        setGeneratingReport(true);
        try {
            const canvas = await html2canvas(clientRef.current, {
                backgroundColor: '#0f172a',
                scale: 2
            });

            const imgData = canvas.toDataURL('image/png');
            const pdf = new jsPDF('p', 'mm', 'a4');
            const pdfWidth = pdf.internal.pageSize.getWidth();
            const pdfHeight = (canvas.height * pdfWidth) / canvas.width;

            pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
            const dateStr = new Date().toLocaleDateString('pt-MZ').replace(/\//g, '-');
            pdf.save(`relatorio-cliente-${client.name.replace(/\s+/g, '-')}-${dateStr}.pdf`);
        } catch (error) {
            console.error('Erro ao exportar PDF:', error);
            alert('Erro ao gerar relatório PDF.');
        } finally {
            setGeneratingReport(false);
        }
    };

    const getDocIcon = (type) => {
        const iconStyle = { color: 'var(--accent)', filter: 'drop-shadow(0 0 3px rgba(0, 255, 0, 0.2))' };
        switch (type) {
            case 'identity_card': return <FiShield size={22} style={iconStyle} />;
            case 'proof_of_address': return <FiMapPin size={22} style={iconStyle} />;
            case 'income_proof': return <FiDollarSign size={22} style={iconStyle} />;
            case 'contract': return <FiEdit3 size={22} style={iconStyle} />;
            default: return <FiFile size={22} style={iconStyle} />;
        }
    };

    const fetchClientData = async () => {
        if (!id || id === 'undefined') {
            setLoading(false);
            return;
        }
        try {
            const res = await api.get(`/clients/${id}`);
            if (res.data.success) {
                setClient(res.data.data.client);
                setCredits(res.data.data.credits);
            }

            // Buscar simulações
            const simRes = await api.get(`/simulations?clientId=${id}`);
            if (simRes.data.success) {
                setSimulations(simRes.data.data);
            }
        } catch (error) {
            console.error("Error fetching client details", error);
        } finally {
            setLoading(false);
        }
    };

    const fetchGlobalAnalysis = async () => {
        try {
            const res = await api.get(`/documents/client/${id}/global-analysis`);
            if (res.data?.success) {
                setGlobalAnalysis(res.data.data);
            }
        } catch {
            // ignore if unavailable
        }
    };

    useEffect(() => {
        fetchClientData();
        fetchGlobalAnalysis();
    }, [id]);

    const handleToggleVerify = async (status = true) => {
        setVerifyingClient(true);
        try {
            const res = await api.put(`/clients/${id}/verify`, { isVerified: status });
            if (res.data.success) {
                setClient(prev => ({ ...prev, isVerified: status }));
            }
        } catch (error) {
            console.error("Error toggling client verification", error);
            alert('Erro ao atualizar verificação do cliente: ' + (error.response?.data?.message || error.message));
        } finally {
            setVerifyingClient(false);
        }
    };

    const handleVerify = (status = true) => handleToggleVerify(status);

    const handleVerifyDocument = async (docId, decision, extra = {}) => {
        if (!docId || verifyingDocId === docId) return;
        const normalizedStatus =
            decision === true ? 'approved' : decision === false ? 'rejected' : decision;
        const isApproved = normalizedStatus === 'approved';
        setVerifyingDocId(docId);
        try {
            const targetDoc = (client?.documents || []).find(d => d._id === docId) || previewDoc;
            const res = await api.put(`/documents/${docId}/verify`, {
                status: normalizedStatus,
                reason: extra.reason || '',
                systemProblem: extra.systemProblem || '',
                notes: extra.notes || '',
                clientMessage: extra.clientMessage || '',
                expectedVersion: targetDoc?.version,
            });
            if (res.data?.success) {
                const updatedDoc = res.data.data || {};
                setClient(prev => ({
                    ...prev,
                    documents: (prev.documents || []).map(d =>
                        d._id === docId
                            ? {
                                  ...d,
                                  ...updatedDoc,
                                  isVerified: isApproved,
                                  reviewStatus: normalizedStatus,
                                  rejectionReason: isApproved ? null : (extra.reason || updatedDoc.rejectionReason),
                              }
                            : d
                    ),
                }));
                if (previewDoc && previewDoc._id === docId) {
                    setPreviewDoc(prev => ({
                        ...prev,
                        ...updatedDoc,
                        isVerified: isApproved,
                        reviewStatus: normalizedStatus,
                        rejectionReason: isApproved ? null : (extra.reason || updatedDoc.rejectionReason),
                    }));
                }
                if (res.data.globalAnalysis) {
                    setGlobalAnalysis(res.data.globalAnalysis);
                } else {
                    fetchGlobalAnalysis();
                }
                window.dispatchEvent(new Event('badges:refresh'));
            }
        } catch (error) {
            console.error("Error verifying document", error);
            alert('Erro ao atualizar documento: ' + (error.response?.data?.message || error.message));
            fetchClientData();
            fetchGlobalAnalysis();
        } finally {
            setVerifyingDocId(null);
        }
    };

    const handleGlobalApprove = async () => {
        if (globalApproving) return;
        const hasIssues =
            globalAnalysis &&
            (globalAnalysis.missing?.length > 0 ||
                globalAnalysis.rejected?.length > 0 ||
                globalAnalysis.pending?.length > 0 ||
                globalAnalysis.consistency?.consistent === false);

        let justification = '';
        let manualOverride = false;
        if (hasIssues) {
            const promptVal = window.prompt(
                'Existem pendências ou inconsistências. Para aprovação manual fundamentada, informe a justificação (mínimo 8 caracteres):'
            );
            if (!promptVal || promptVal.trim().length < 8) return;
            justification = promptVal.trim();
            manualOverride = true;
        }

        setGlobalApproving(true);
        try {
            const res = await api.post(`/documents/client/${id}/global-approve`, {
                manualOverride,
                justification,
            });
            if (res.data?.success) {
                setGlobalAnalysis(res.data.data);
                setClient(prev => ({ ...prev, isVerified: true, onboardingStatus: 'verified' }));
                window.dispatchEvent(new Event('badges:refresh'));
                alert(res.data.message || 'Documentação aprovada globalmente!');
            }
        } catch (error) {
            alert('Erro na aprovação global: ' + (error.response?.data?.message || error.message));
        } finally {
            setGlobalApproving(false);
        }
    };

    const clientDocsList = Array.isArray(client?.documents) ? client.documents : [];
    const latestIdentityDoc = [...clientDocsList]
        .reverse()
        .find(d => d && (d.type === 'identity_card' || d.type === 'bi'));
    const latestIdentityBackDoc = [...clientDocsList]
        .reverse()
        .find(d => d && d.type === 'identity_back');
    const latestSelfieDoc = [...clientDocsList]
        .reverse()
        .find(d => d && d.type === 'selfie');

    const [faceMatchLoading, setFaceMatchLoading] = useState(false);

    const handleRunFaceMatch = async () => {
        setFaceMatchLoading(true);
        try {
            const res = await api.post(`/ocr/compare-faces/${id}`, {}, { timeout: 60000 });
            const fm = res.data?.data;
            if (fm) {
                setClient(prev => ({
                    ...prev,
                    identityVerification: {
                        ...(prev?.identityVerification || {}),
                        faceMatchScore: fm.score,
                        faceMatchDistance: fm.distance,
                        faceMatchStatus: fm.status,
                        faceMatchMessage: fm.message,
                        faceMatchCheckedAt: new Date().toISOString()
                    }
                }));
            }
        } catch (error) {
            alert('Erro ao comparar rostos: ' + (error.response?.data?.message || error.message));
        } finally {
            setFaceMatchLoading(false);
        }
    };

    const handleVerifyIdentityPair = async (status = 'approved', reason = '') => {
        try {
            const res = await api.put(`/documents/verify-identity-pair/${id}`, {
                status,
                reason,
                requireBoth: status === 'approved'
            });
            if (res.data?.success) {
                const { identityDoc, identityBackDoc, selfieDoc, accountVerified, identityVerification } = res.data.data || {};
                const updatedMap = new Map();
                if (identityDoc?._id) updatedMap.set(identityDoc._id, identityDoc);
                if (identityBackDoc?._id) updatedMap.set(identityBackDoc._id, identityBackDoc);
                if (selfieDoc?._id) updatedMap.set(selfieDoc._id, selfieDoc);
                setClient(prev => ({
                    ...prev,
                    isVerified: accountVerified !== undefined ? accountVerified : prev.isVerified,
                    identityVerification: identityVerification || prev.identityVerification,
                    documents: (prev.documents || []).map(d => updatedMap.has(d._id) ? { ...d, ...updatedMap.get(d._id) } : d)
                }));
                if (previewDoc && updatedMap.has(previewDoc._id)) {
                    setPreviewDoc(prev => ({ ...prev, ...updatedMap.get(prev._id) }));
                }
                alert(res.data.message || 'Validação concluída!');
            }
        } catch (error) {
            alert('Erro ao validar BI (Frente/Verso) + Selfie: ' + (error.response?.data?.message || error.message));
        }
    };

    const handleFileChange = (e) => {
        if (e.target.files && e.target.files[0]) {
            setSelectedFile(e.target.files[0]);
        }
        e.target.value = '';
    };

    const handleUpload = async () => {
        if (!selectedFile) return;

        setUploading(true);
        const formData = new FormData();
        formData.append('document', selectedFile);
        formData.append('type', docType);

        try {
            const res = await api.post(`/clients/${id}/documents`, formData, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });

            if (res.data.success) {
                // Atualizar estado local com o novo documento
                setClient({
                    ...client,
                    documents: [...(client.documents || []), res.data.data.document]
                });
                setShowUploadModal(false);
                setSelectedFile(null);
            }
        } catch (error) {
            console.error("Error uploading document:", error);
            alert(t('client_profile.upload_error') + ": " + (error.response?.data?.message || error.message));
        } finally {
            setUploading(false);
        }
    };

    if (loading) return <Layout><div style={{ color: 'var(--accent)' }}>{t('common.loading')}</div></Layout>;
    if (!client) return <Layout><div>{t('client_profile.no_client')}</div></Layout>;

    const editInputStyle = {
        width: '100%',
        padding: '0.72rem 0.85rem',
        borderRadius: '10px',
        background: 'var(--bg-main)',
        border: '1px solid var(--border-light)',
        color: 'var(--text-main)',
        fontSize: '0.9rem',
        outline: 'none'
    };

    const editLabelStyle = {
        display: 'block',
        marginBottom: '0.4rem',
        fontSize: '0.78rem',
        fontWeight: 700,
        color: 'var(--text-muted)',
        textTransform: 'uppercase',
        letterSpacing: '0.02em'
    };

    const editTabs = [
        { id: 'personal', label: 'Pessoal & Morada', icon: <FiUser size={14} /> },
        { id: 'professional', label: 'Profissional', icon: <FiBriefcase size={14} /> },
        { id: 'business', label: 'Negócio', icon: <FiTrendingUp size={14} /> },
        { id: 'references', label: 'Referências', icon: <FiUsers size={14} /> },
        { id: 'guarantor', label: 'Fiador & Alertas', icon: <FiShield size={14} /> }
    ];

    return (
        <Layout>
            {/* Modal Completo de Edição de Dados do Cliente */}
            {
                showEditModal && (
                    <div style={{
                        position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
                        background: 'rgba(2, 6, 23, 0.82)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, backdropFilter: 'blur(6px)',
                        padding: '1rem'
                    }}>
                        <div className="glass" style={{
                            width: '100%', maxWidth: '780px', padding: '1.75rem', borderRadius: '20px',
                            background: 'var(--bg-card)', border: '1px solid var(--border-light)',
                            maxHeight: '92vh', overflowY: 'auto', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.55)'
                        }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', gap: '1rem' }}>
                                <div>
                                    <h3 style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--text-heading)', margin: 0 }}>
                                        Editar Dados Completos do Cliente
                                    </h3>
                                    <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: '0.25rem 0 0 0' }}>
                                        {loadingEdit ? 'A sincronizar todos os campos do servidor...' : 'Navegue pelas abas para consultar ou actualizar qualquer informação associada ao cliente.'}
                                    </p>
                                </div>
                                <button type="button" onClick={() => setShowEditModal(false)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
                                    <FiXCircle size={24} />
                                </button>
                            </div>

                            {/* Barra de Abas */}
                            <div style={{
                                display: 'flex',
                                gap: '0.45rem',
                                flexWrap: 'wrap',
                                borderBottom: '1px solid var(--border-light)',
                                paddingBottom: '0.85rem',
                                marginBottom: '1.25rem'
                            }}>
                                {editTabs.map(tab => {
                                    const active = editTab === tab.id;
                                    return (
                                        <button
                                            key={tab.id}
                                            type="button"
                                            onClick={() => setEditTab(tab.id)}
                                            style={{
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                gap: '0.4rem',
                                                padding: '0.5rem 0.9rem',
                                                borderRadius: '10px',
                                                border: active ? '1.5px solid var(--blue-highlight)' : '1px solid var(--border-light)',
                                                background: active ? 'rgba(56, 189, 248, 0.14)' : 'var(--bg-main)',
                                                color: active ? 'var(--blue-highlight)' : 'var(--text-muted)',
                                                fontSize: '0.8rem',
                                                fontWeight: 700,
                                                cursor: 'pointer'
                                            }}
                                        >
                                            {tab.icon}
                                            {tab.label}
                                        </button>
                                    );
                                })}
                            </div>

                            <form onSubmit={handleEditSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                                {/* ABA 1: PESSOAL, MORADA & DEMOGRAFIA */}
                                {editTab === 'personal' && (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.9rem' }}>
                                            <div>
                                                <label style={editLabelStyle}>Nome Completo *</label>
                                                <input type="text" value={editData.name || ''} onChange={(e) => setEditData({ ...editData, name: e.target.value })} style={editInputStyle} required />
                                            </div>
                                            <div>
                                                <label style={editLabelStyle}>Telefone *</label>
                                                <input type="text" value={editData.phone || ''} onChange={(e) => setEditData({ ...editData, phone: e.target.value })} style={editInputStyle} required />
                                            </div>
                                            <div>
                                                <label style={editLabelStyle}>Email</label>
                                                <input type="email" value={editData.email || ''} onChange={(e) => setEditData({ ...editData, email: e.target.value })} style={editInputStyle} />
                                            </div>
                                            <div>
                                                <label style={editLabelStyle}>Nº BI *</label>
                                                <input type="text" value={editData.identityDocument || ''} onChange={(e) => setEditData({ ...editData, identityDocument: e.target.value })} style={editInputStyle} required />
                                            </div>
                                            <div>
                                                <label style={editLabelStyle}>NUIT</label>
                                                <input type="text" value={editData.nuit || ''} onChange={(e) => setEditData({ ...editData, nuit: e.target.value })} style={editInputStyle} />
                                            </div>
                                            <div>
                                                <label style={editLabelStyle}>Data de Nascimento</label>
                                                <input type="date" value={editData.dateOfBirth || ''} onChange={(e) => setEditData({ ...editData, dateOfBirth: e.target.value })} style={editInputStyle} />
                                            </div>
                                            <div>
                                                <label style={editLabelStyle}>Província</label>
                                                <select value={editData.address?.province || 'Maputo'} onChange={(e) => setEditData({ ...editData, address: { ...editData.address, province: e.target.value } })} style={editInputStyle}>
                                                    <option value="Maputo Cidade">Maputo Cidade</option>
                                                    <option value="Maputo">Maputo</option>
                                                    <option value="Gaza">Gaza</option>
                                                    <option value="Inhambane">Inhambane</option>
                                                    <option value="Sofala">Sofala</option>
                                                    <option value="Manica">Manica</option>
                                                    <option value="Tete">Tete</option>
                                                    <option value="Zambézia">Zambézia</option>
                                                    <option value="Nampula">Nampula</option>
                                                    <option value="Cabo Delgado">Cabo Delgado</option>
                                                    <option value="Niassa">Niassa</option>
                                                </select>
                                            </div>
                                            <div>
                                                <label style={editLabelStyle}>Cidade / Distrito</label>
                                                <input type="text" value={editData.address?.city || ''} onChange={(e) => setEditData({ ...editData, address: { ...editData.address, city: e.target.value } })} style={editInputStyle} />
                                            </div>
                                            <div>
                                                <label style={editLabelStyle}>Morada / Rua / Bairro</label>
                                                <input type="text" value={editData.address?.street || ''} onChange={(e) => setEditData({ ...editData, address: { ...editData.address, street: e.target.value } })} style={editInputStyle} />
                                            </div>
                                            <div>
                                                <label style={editLabelStyle}>País</label>
                                                <input type="text" value={editData.address?.country || 'Moçambique'} onChange={(e) => setEditData({ ...editData, address: { ...editData.address, country: e.target.value } })} style={editInputStyle} />
                                            </div>
                                        </div>

                                        <div style={{ borderTop: '1px solid var(--border-light)', paddingTop: '1rem' }}>
                                            <h4 style={{ fontSize: '0.85rem', fontWeight: 800, color: 'var(--blue-highlight)', marginBottom: '0.85rem', textTransform: 'uppercase' }}>
                                                Dados Demográficos & Residência
                                            </h4>
                                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.9rem' }}>
                                                <div>
                                                    <label style={editLabelStyle}>Género</label>
                                                    <select value={editData.demographics?.gender || ''} onChange={(e) => setEditData({ ...editData, demographics: { ...editData.demographics, gender: e.target.value } })} style={editInputStyle}>
                                                        <option value="">Não definido</option>
                                                        <option value="male">Masculino</option>
                                                        <option value="female">Feminino</option>
                                                        <option value="other">Outro</option>
                                                    </select>
                                                </div>
                                                <div>
                                                    <label style={editLabelStyle}>Estado Civil</label>
                                                    <select value={editData.demographics?.maritalStatus || ''} onChange={(e) => setEditData({ ...editData, demographics: { ...editData.demographics, maritalStatus: e.target.value } })} style={editInputStyle}>
                                                        <option value="">Não definido</option>
                                                        <option value="single">Solteiro(a)</option>
                                                        <option value="married">Casado(a)</option>
                                                        <option value="divorced">Divorciado(a)</option>
                                                        <option value="widowed">Viúvo(a)</option>
                                                    </select>
                                                </div>
                                                <div>
                                                    <label style={editLabelStyle}>Dependentes</label>
                                                    <input type="number" min="0" value={editData.demographics?.dependents ?? ''} onChange={(e) => setEditData({ ...editData, demographics: { ...editData.demographics, dependents: e.target.value } })} style={editInputStyle} />
                                                </div>
                                                <div>
                                                    <label style={editLabelStyle}>Escolaridade</label>
                                                    <select value={editData.demographics?.educationLevel || ''} onChange={(e) => setEditData({ ...editData, demographics: { ...editData.demographics, educationLevel: e.target.value } })} style={editInputStyle}>
                                                        <option value="">Não definido</option>
                                                        <option value="none">Sem escolaridade</option>
                                                        <option value="primary">Ensino Primário</option>
                                                        <option value="secondary">Ensino Secundário</option>
                                                        <option value="university">Ensino Superior</option>
                                                        <option value="post_grad">Pós-graduação</option>
                                                    </select>
                                                </div>
                                                <div>
                                                    <label style={editLabelStyle}>Tipo de Residência</label>
                                                    <select value={editData.demographics?.residenceType || ''} onChange={(e) => setEditData({ ...editData, demographics: { ...editData.demographics, residenceType: e.target.value } })} style={editInputStyle}>
                                                        <option value="">Não definido</option>
                                                        <option value="owned">Própria</option>
                                                        <option value="rented">Arrendada</option>
                                                        <option value="family">Familiar</option>
                                                        <option value="other">Outro</option>
                                                    </select>
                                                </div>
                                                <div>
                                                    <label style={editLabelStyle}>Anos na Residência</label>
                                                    <input type="number" min="0" value={editData.demographics?.yearsInResidence ?? ''} onChange={(e) => setEditData({ ...editData, demographics: { ...editData.demographics, yearsInResidence: e.target.value } })} style={editInputStyle} />
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {/* ABA 2: PROFISSIONAL */}
                                {editTab === 'professional' && (
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.9rem' }}>
                                        <div>
                                            <label style={editLabelStyle}>Status de Emprego</label>
                                            <select value={editData.professionalInfo?.employmentStatus || ''} onChange={(e) => setEditData({ ...editData, professionalInfo: { ...editData.professionalInfo, employmentStatus: e.target.value } })} style={editInputStyle}>
                                                <option value="">Não definido</option>
                                                <option value="employed">Empregado</option>
                                                <option value="self_employed">Conta Própria</option>
                                                <option value="civil_servant">Funcionário Público</option>
                                                <option value="entrepreneur">Empreendedor</option>
                                                <option value="merchant">Comerciante</option>
                                                <option value="farmer">Agricultor</option>
                                                <option value="service_provider">Prestador de Serviços</option>
                                                <option value="retired">Reformado</option>
                                                <option value="student">Estudante</option>
                                                <option value="unemployed">Desempregado</option>
                                                <option value="other">Outro</option>
                                            </select>
                                        </div>
                                        <div>
                                            <label style={editLabelStyle}>Sector</label>
                                            <select value={editData.professionalInfo?.sector || ''} onChange={(e) => setEditData({ ...editData, professionalInfo: { ...editData.professionalInfo, sector: e.target.value } })} style={editInputStyle}>
                                                <option value="">Não definido</option>
                                                <option value="public">Público</option>
                                                <option value="private">Privado</option>
                                            </select>
                                        </div>
                                        <div>
                                            <label style={editLabelStyle}>Empregador / Empresa</label>
                                            <input type="text" value={editData.professionalInfo?.employerName || ''} onChange={(e) => setEditData({ ...editData, professionalInfo: { ...editData.professionalInfo, employerName: e.target.value } })} style={editInputStyle} />
                                        </div>
                                        <div>
                                            <label style={editLabelStyle}>Cargo / Função</label>
                                            <input type="text" value={editData.professionalInfo?.position || ''} onChange={(e) => setEditData({ ...editData, professionalInfo: { ...editData.professionalInfo, position: e.target.value } })} style={editInputStyle} />
                                        </div>
                                        <div>
                                            <label style={editLabelStyle}>Departamento</label>
                                            <input type="text" value={editData.professionalInfo?.department || ''} onChange={(e) => setEditData({ ...editData, professionalInfo: { ...editData.professionalInfo, department: e.target.value } })} style={editInputStyle} />
                                        </div>
                                        <div>
                                            <label style={editLabelStyle}>Tipo de Contrato</label>
                                            <input type="text" value={editData.professionalInfo?.contractType || ''} onChange={(e) => setEditData({ ...editData, professionalInfo: { ...editData.professionalInfo, contractType: e.target.value } })} placeholder="Ex: Efetivo, Termo Certo" style={editInputStyle} />
                                        </div>
                                        <div>
                                            <label style={editLabelStyle}>Tempo de Serviço</label>
                                            <input type="text" value={editData.professionalInfo?.employmentDuration || ''} onChange={(e) => setEditData({ ...editData, professionalInfo: { ...editData.professionalInfo, employmentDuration: e.target.value } })} placeholder="Ex: 3 anos" style={editInputStyle} />
                                        </div>
                                        <div>
                                            <label style={editLabelStyle}>Renda Mensal (MT)</label>
                                            <input type="number" min="0" step="0.01" value={editData.professionalInfo?.monthlyIncome ?? ''} onChange={(e) => setEditData({ ...editData, professionalInfo: { ...editData.professionalInfo, monthlyIncome: e.target.value } })} style={editInputStyle} />
                                        </div>
                                        <div>
                                            <label style={editLabelStyle}>Despesas Mensais (MT)</label>
                                            <input type="number" min="0" step="0.01" value={editData.professionalInfo?.monthlyExpenses ?? ''} onChange={(e) => setEditData({ ...editData, professionalInfo: { ...editData.professionalInfo, monthlyExpenses: e.target.value } })} style={editInputStyle} />
                                        </div>
                                        <div>
                                            <label style={editLabelStyle}>Outras Fontes de Rendimento</label>
                                            <input type="text" value={editData.professionalInfo?.incomeSource || ''} onChange={(e) => setEditData({ ...editData, professionalInfo: { ...editData.professionalInfo, incomeSource: e.target.value } })} style={editInputStyle} />
                                        </div>
                                        <div style={{ gridColumn: '1 / -1' }}>
                                            <label style={editLabelStyle}>Endereço do Local de Trabalho</label>
                                            <input type="text" value={editData.professionalInfo?.workAddress || ''} onChange={(e) => setEditData({ ...editData, professionalInfo: { ...editData.professionalInfo, workAddress: e.target.value } })} style={editInputStyle} />
                                        </div>
                                    </div>
                                )}

                                {/* ABA 3: NEGÓCIO */}
                                {editTab === 'business' && (
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.9rem' }}>
                                        <div>
                                            <label style={editLabelStyle}>Nome do Negócio</label>
                                            <input type="text" value={editData.businessInfo?.name || ''} onChange={(e) => setEditData({ ...editData, businessInfo: { ...editData.businessInfo, name: e.target.value } })} style={editInputStyle} />
                                        </div>
                                        <div>
                                            <label style={editLabelStyle}>Tipo de Actividade</label>
                                            <input type="text" value={editData.businessInfo?.type || ''} onChange={(e) => setEditData({ ...editData, businessInfo: { ...editData.businessInfo, type: e.target.value } })} placeholder="Ex: Comércio, Agricultura" style={editInputStyle} />
                                        </div>
                                        <div>
                                            <label style={editLabelStyle}>Localização do Negócio</label>
                                            <input type="text" value={editData.businessInfo?.location || ''} onChange={(e) => setEditData({ ...editData, businessInfo: { ...editData.businessInfo, location: e.target.value } })} style={editInputStyle} />
                                        </div>
                                        <div>
                                            <label style={editLabelStyle}>Anos em Operação</label>
                                            <input type="number" min="0" value={editData.businessInfo?.yearsInOperation ?? ''} onChange={(e) => setEditData({ ...editData, businessInfo: { ...editData.businessInfo, yearsInOperation: e.target.value } })} style={editInputStyle} />
                                        </div>
                                        <div>
                                            <label style={editLabelStyle}>Facturação Mensal Média (MT)</label>
                                            <input type="number" min="0" step="0.01" value={editData.businessInfo?.monthlyRevenue ?? ''} onChange={(e) => setEditData({ ...editData, businessInfo: { ...editData.businessInfo, monthlyRevenue: e.target.value } })} style={editInputStyle} />
                                        </div>
                                        <div>
                                            <label style={editLabelStyle}>Despesas Mensais do Negócio (MT)</label>
                                            <input type="number" min="0" step="0.01" value={editData.businessInfo?.monthlyExpenses ?? ''} onChange={(e) => setEditData({ ...editData, businessInfo: { ...editData.businessInfo, monthlyExpenses: e.target.value } })} style={editInputStyle} />
                                        </div>
                                        <div>
                                            <label style={editLabelStyle}>Rendimento Líquido Estimado (MT)</label>
                                            <input type="number" min="0" step="0.01" value={editData.businessInfo?.estimatedNetIncome ?? ''} onChange={(e) => setEditData({ ...editData, businessInfo: { ...editData.businessInfo, estimatedNetIncome: e.target.value } })} style={editInputStyle} />
                                        </div>
                                    </div>
                                )}

                                {/* ABA 4: REFERÊNCIAS */}
                                {editTab === 'references' && (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                                            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                                                Contactos pessoais e familiares associados ao cliente.
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => setEditData({
                                                    ...editData,
                                                    references: [...(editData.references || []), { name: '', relationship: '', phone: '', altPhone: '', address: '', profession: '' }]
                                                })}
                                                style={{
                                                    display: 'inline-flex', alignItems: 'center', gap: '0.35rem',
                                                    padding: '0.45rem 0.85rem', borderRadius: '8px',
                                                    background: 'rgba(56, 189, 248, 0.14)', border: '1px solid rgba(56, 189, 248, 0.35)',
                                                    color: 'var(--blue-highlight)', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer'
                                                }}
                                            >
                                                <FiPlus size={14} /> Adicionar Referência
                                            </button>
                                        </div>

                                        {(!editData.references || editData.references.length === 0) ? (
                                            <div style={{ padding: '1.5rem', textAlign: 'center', borderRadius: '12px', background: 'var(--bg-main)', border: '1px dashed var(--border-light)', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                                                Nenhuma referência registada. Clique em "Adicionar Referência" para incluir.
                                            </div>
                                        ) : (
                                            editData.references.map((refItem, idx) => (
                                                <div key={idx} style={{ padding: '1rem', borderRadius: '12px', background: 'var(--bg-main)', border: '1px solid var(--border-light)' }}>
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                                                        <strong style={{ fontSize: '0.82rem', color: 'var(--blue-highlight)', textTransform: 'uppercase' }}>
                                                            Referência #{idx + 1}
                                                        </strong>
                                                        <button
                                                            type="button"
                                                            onClick={() => setEditData({
                                                                ...editData,
                                                                references: editData.references.filter((_, rIdx) => rIdx !== idx)
                                                            })}
                                                            title="Remover referência"
                                                            style={{ background: 'none', border: 'none', color: '#f87171', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.78rem', fontWeight: 700 }}
                                                        >
                                                            <FiTrash2 size={14} /> Remover
                                                        </button>
                                                    </div>
                                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' }}>
                                                        <div>
                                                            <label style={editLabelStyle}>Nome Completo</label>
                                                            <input type="text" value={refItem.name || ''} onChange={(e) => {
                                                                const updated = [...editData.references];
                                                                updated[idx] = { ...updated[idx], name: e.target.value };
                                                                setEditData({ ...editData, references: updated });
                                                            }} style={editInputStyle} />
                                                        </div>
                                                        <div>
                                                            <label style={editLabelStyle}>Relação</label>
                                                            <input type="text" value={refItem.relationship || ''} onChange={(e) => {
                                                                const updated = [...editData.references];
                                                                updated[idx] = { ...updated[idx], relationship: e.target.value };
                                                                setEditData({ ...editData, references: updated });
                                                            }} placeholder="Ex: Irmão, Colega" style={editInputStyle} />
                                                        </div>
                                                        <div>
                                                            <label style={editLabelStyle}>Telefone Principal</label>
                                                            <input type="text" value={refItem.phone || ''} onChange={(e) => {
                                                                const updated = [...editData.references];
                                                                updated[idx] = { ...updated[idx], phone: e.target.value };
                                                                setEditData({ ...editData, references: updated });
                                                            }} style={editInputStyle} />
                                                        </div>
                                                        <div>
                                                            <label style={editLabelStyle}>Telefone Alternativo</label>
                                                            <input type="text" value={refItem.altPhone || ''} onChange={(e) => {
                                                                const updated = [...editData.references];
                                                                updated[idx] = { ...updated[idx], altPhone: e.target.value };
                                                                setEditData({ ...editData, references: updated });
                                                            }} style={editInputStyle} />
                                                        </div>
                                                        <div>
                                                            <label style={editLabelStyle}>Profissão</label>
                                                            <input type="text" value={refItem.profession || ''} onChange={(e) => {
                                                                const updated = [...editData.references];
                                                                updated[idx] = { ...updated[idx], profession: e.target.value };
                                                                setEditData({ ...editData, references: updated });
                                                            }} style={editInputStyle} />
                                                        </div>
                                                        <div>
                                                            <label style={editLabelStyle}>Endereço</label>
                                                            <input type="text" value={refItem.address || ''} onChange={(e) => {
                                                                const updated = [...editData.references];
                                                                updated[idx] = { ...updated[idx], address: e.target.value };
                                                                setEditData({ ...editData, references: updated });
                                                            }} style={editInputStyle} />
                                                        </div>
                                                    </div>
                                                </div>
                                            ))
                                        )}
                                    </div>
                                )}

                                {/* ABA 5: FIADOR & NOTIFICAÇÕES */}
                                {editTab === 'guarantor' && (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.9rem' }}>
                                            <div>
                                                <label style={editLabelStyle}>Nome do Fiador</label>
                                                <input type="text" value={editData.guarantor?.name || ''} onChange={(e) => setEditData({ ...editData, guarantor: { ...editData.guarantor, name: e.target.value } })} style={editInputStyle} />
                                            </div>
                                            <div>
                                                <label style={editLabelStyle}>Relação com o Cliente</label>
                                                <input type="text" value={editData.guarantor?.relationship || ''} onChange={(e) => setEditData({ ...editData, guarantor: { ...editData.guarantor, relationship: e.target.value } })} style={editInputStyle} />
                                            </div>
                                            <div>
                                                <label style={editLabelStyle}>Telefone do Fiador</label>
                                                <input type="text" value={editData.guarantor?.phone || ''} onChange={(e) => setEditData({ ...editData, guarantor: { ...editData.guarantor, phone: e.target.value } })} style={editInputStyle} />
                                            </div>
                                            <div>
                                                <label style={editLabelStyle}>NUIT do Fiador</label>
                                                <input type="text" value={editData.guarantor?.nuit || ''} onChange={(e) => setEditData({ ...editData, guarantor: { ...editData.guarantor, nuit: e.target.value } })} style={editInputStyle} />
                                            </div>
                                            <div>
                                                <label style={editLabelStyle}>Tipo de Documento</label>
                                                <input type="text" value={editData.guarantor?.documentType || ''} onChange={(e) => setEditData({ ...editData, guarantor: { ...editData.guarantor, documentType: e.target.value } })} placeholder="Ex: BI, Passaporte" style={editInputStyle} />
                                            </div>
                                            <div>
                                                <label style={editLabelStyle}>N.º do Documento do Fiador</label>
                                                <input type="text" value={editData.guarantor?.documentNumber || ''} onChange={(e) => setEditData({ ...editData, guarantor: { ...editData.guarantor, documentNumber: e.target.value } })} style={editInputStyle} />
                                            </div>
                                            <div>
                                                <label style={editLabelStyle}>Profissão do Fiador</label>
                                                <input type="text" value={editData.guarantor?.profession || ''} onChange={(e) => setEditData({ ...editData, guarantor: { ...editData.guarantor, profession: e.target.value } })} style={editInputStyle} />
                                            </div>
                                            <div>
                                                <label style={editLabelStyle}>Renda Mensal do Fiador (MT)</label>
                                                <input type="number" min="0" step="0.01" value={editData.guarantor?.monthlyIncome ?? ''} onChange={(e) => setEditData({ ...editData, guarantor: { ...editData.guarantor, monthlyIncome: e.target.value } })} style={editInputStyle} />
                                            </div>
                                            <div style={{ gridColumn: '1 / -1' }}>
                                                <label style={editLabelStyle}>Endereço do Fiador</label>
                                                <input type="text" value={editData.guarantor?.address || ''} onChange={(e) => setEditData({ ...editData, guarantor: { ...editData.guarantor, address: e.target.value } })} style={editInputStyle} />
                                            </div>
                                        </div>

                                        <div style={{ borderTop: '1px solid var(--border-light)', paddingTop: '1rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.9rem' }}>
                                            <div>
                                                <label style={editLabelStyle}>Tipo de Garantia Preferencial</label>
                                                <input type="text" value={editData.collateralType || ''} onChange={(e) => setEditData({ ...editData, collateralType: e.target.value })} placeholder="Ex: Veículo, Imóvel, Fiador" style={editInputStyle} />
                                            </div>
                                            <div>
                                                <label style={editLabelStyle}>Email para Notificações de Pagamento</label>
                                                <input type="email" value={editData.paymentNotificationEmail || ''} onChange={(e) => setEditData({ ...editData, paymentNotificationEmail: e.target.value })} style={editInputStyle} />
                                            </div>
                                            <div style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                                                <input
                                                    type="checkbox"
                                                    id="edit-receive-payment-emails"
                                                    checked={editData.receivePaymentEmails !== false}
                                                    onChange={(e) => setEditData({ ...editData, receivePaymentEmails: e.target.checked })}
                                                    style={{ width: '16px', height: '16px', accentColor: '#0284c7', cursor: 'pointer' }}
                                                />
                                                <label htmlFor="edit-receive-payment-emails" style={{ fontSize: '0.85rem', color: 'var(--text-main)', cursor: 'pointer' }}>
                                                    Receber notificações de pagamentos por email
                                                </label>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                <div style={{ display: 'flex', gap: '1rem', marginTop: '0.5rem', borderTop: '1px solid var(--border-light)', paddingTop: '1rem' }}>
                                    <button
                                        type="button"
                                        onClick={() => setShowEditModal(false)}
                                        className="btn-secondary"
                                        style={{ flex: 1, padding: '0.9rem', borderRadius: '12px', fontWeight: 800, border: '1px solid var(--border-light)', background: 'var(--bg-main)', color: 'var(--text-main)', cursor: 'pointer' }}
                                    >
                                        Cancelar
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={savingEdit}
                                        className="btn-primary"
                                        style={{ flex: 1, padding: '0.9rem', borderRadius: '12px', fontWeight: 800, border: 'none', background: '#0284c7', color: '#ffffff', display: 'flex', justifyContent: 'center', alignItems: 'center', cursor: savingEdit ? 'not-allowed' : 'pointer' }}
                                    >
                                        {savingEdit ? 'A Salvar...' : 'Salvar Alterações'}
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )
            }

            <div style={{ marginBottom: '2rem' }}>
                <button
                    onClick={() => navigate('/clients')}
                    style={{
                        background: 'none', border: 'none', color: 'var(--text-muted)',
                        display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem',
                        fontSize: '0.9rem', fontWeight: 600
                    }}
                >
                    <FiArrowLeft /> {t('common.back')}
                </button>
                <div ref={clientRef} style={{ padding: '0.25rem' }}>
                    <div className="client-profile-header">
                        <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem', flexWrap: 'wrap' }}>
                            <div style={{
                                width: '70px', height: '70px', borderRadius: '20px', background: 'var(--primary-light)',
                                display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.8rem', fontWeight: 800, color: 'var(--accent)', flexShrink: 0
                            }}>{client.name?.charAt(0)}</div>
                            <div style={{ minWidth: 0 }}>
                                <h1 style={{ fontSize: '1.8rem', fontWeight: 800, marginBottom: '0.25rem', wordBreak: 'break-word' }}>{client.name}</h1>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginTop: '0.35rem' }}>
                                    {client.isVerified ? (
                                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                                            <span style={{
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                gap: '0.4rem',
                                                padding: '0.4rem 0.9rem',
                                                borderRadius: '8px',
                                                fontSize: '0.85rem',
                                                fontWeight: 700,
                                                background: 'rgba(16, 185, 129, 0.15)',
                                                color: '#10b981',
                                                border: '1px solid rgba(16, 185, 129, 0.35)',
                                                boxShadow: '0 2px 8px rgba(16, 185, 129, 0.15)'
                                            }}>
                                                <FiCheckCircle size={15} /> {t('client_profile.verified') || 'Cliente Verificado'}
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => handleToggleVerify(false)}
                                                disabled={verifyingClient}
                                                style={{
                                                    background: 'transparent',
                                                    border: '1px solid rgba(255, 255, 255, 0.15)',
                                                    color: 'var(--text-muted)',
                                                    borderRadius: '6px',
                                                    padding: '0.3rem 0.6rem',
                                                    fontSize: '0.75rem',
                                                    fontWeight: 600,
                                                    cursor: verifyingClient ? 'not-allowed' : 'pointer',
                                                    transition: 'all 0.15s ease'
                                                }}
                                                title="Reverter para não verificado"
                                            >
                                                Desfazer
                                            </button>
                                        </div>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={() => handleToggleVerify(true)}
                                            disabled={verifyingClient}
                                            style={{
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                gap: '0.45rem',
                                                background: 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)',
                                                color: '#ffffff',
                                                border: '1px solid rgba(56, 189, 248, 0.5)',
                                                padding: '0.45rem 1rem',
                                                borderRadius: '8px',
                                                fontSize: '0.82rem',
                                                fontWeight: 800,
                                                letterSpacing: '0.3px',
                                                cursor: verifyingClient ? 'not-allowed' : 'pointer',
                                                boxShadow: '0 4px 14px rgba(2, 132, 199, 0.4)',
                                                transition: 'all 0.2s ease'
                                            }}
                                            title="Clique para tornar este cliente verificado e ativo"
                                        >
                                            <FiCheckCircle size={15} />
                                            <span>{verifyingClient ? 'A VERIFICAR...' : (t('client_profile.verify_now') || 'VERIFICAR AGORA')}</span>
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>
                        <div className="client-profile-header-actions" style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                            <Link to={`/clients/${id}/request-credit`} style={{ textDecoration: 'none' }}>
                                <button className="btn-primary" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', justifyContent: 'center' }}>
                                    <FiPlus /> {t('client_profile.new_loan')}
                                </button>
                            </Link>
                            <button 
                                onClick={handleGenerateReport}
                                disabled={generatingReport}
                                style={{
                                padding: '0.75rem 1.25rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.1)',
                                background: 'var(--bg-main)', color: 'var(--text-main)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: generatingReport ? 'not-allowed' : 'pointer', justifyContent: 'center'
                            }}>
                                {generatingReport ? <FiActivity className="spin" /> : <FiDownload />} {t('client_profile.generate_report')}
                            </button>
                        </div>
                    </div>

                    <div className="client-profile-grid" style={{ display: 'grid', gridTemplateColumns: 'minmax(300px, 1fr) 2fr', gap: '1.5rem' }}>
                {/* Lado Esquerdo - Info Pessoal */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
                    <div className="card">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                <FiUser style={{ color: 'var(--blue-highlight)' }} /> {t('client_profile.personal_info')}
                            </h3>
                            <button 
                                type="button"
                                onClick={handleOpenEditModal}
                                style={{
                                    background: 'rgba(56, 189, 248, 0.12)', color: 'var(--blue-highlight)', border: '1px solid rgba(56, 189, 248, 0.3)', padding: '0.4rem 0.75rem',
                                    borderRadius: '8px', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.4rem'
                                }}
                            >
                                <FiEdit3 /> Editar
                            </button>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                <FiPhone style={{ color: 'var(--text-muted)' }} />
                                <div>
                                    <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('client_profile.phone')}</p>
                                    <p style={{ fontWeight: 600 }}>{client.phone || '---'}</p>
                                </div>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                <FiMail style={{ color: 'var(--text-muted)' }} />
                                <div>
                                    <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('client_profile.email')}</p>
                                    <p style={{ fontWeight: 600 }}>{client.email || 'Não informado'}</p>
                                </div>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                <FiShield style={{ color: 'var(--text-muted)' }} />
                                <div>
                                    <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('client_profile.identity')}</p>
                                    <p style={{ fontWeight: 600 }}>
                                        {client.identityDocument || '---'}
                                        {client.nuit ? ` | NUIT: ${client.nuit}` : ''}
                                    </p>
                                </div>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                <FiCalendar style={{ color: 'var(--text-muted)' }} />
                                <div>
                                    <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('client_profile.birth_date')}</p>
                                    <p style={{ fontWeight: 600 }}>{client.dateOfBirth ? new Date(client.dateOfBirth).toLocaleDateString('pt-MZ') : '---'}</p>
                                </div>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                <FiMapPin style={{ color: 'var(--text-muted)' }} />
                                <div>
                                    <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('client_profile.address')}</p>
                                    <p style={{ fontWeight: 600 }}>
                                        {[client.address?.street, client.address?.city, client.address?.province].filter(Boolean).join(', ') || 'Não informado'}
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="card" style={{ background: 'linear-gradient(180deg, var(--bg-card) 0%, rgba(59, 130, 246, 0.05) 100%)' }}>
                        <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <FiTrendingUp style={{ color: 'var(--accent)' }} /> {t('client_profile.risk_profile')}
                        </h3>
                        <div style={{ padding: '1rem 0' }}>
                            <ConfidenceIndicator
                                level={client.confidenceAnalysis?.level || 3}
                                label={client.confidenceAnalysis?.label}
                                percentage={client.confidenceAnalysis?.percentage || 50}
                            />
                            <p style={{ marginTop: '1.25rem', fontSize: '0.8rem', color: 'var(--text-muted)', lineHeight: '1.5' }}>
                                {t('client_profile.score_range')}
                            </p>
                        </div>
                    </div>
                </div>

                {/* Lado Direito - Finanças e Documentos */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
                    {/* Documentação do Cliente (Prioridade no topo) */}
                    <div className="card">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '0.75rem' }}>
                            <h3 style={{ fontSize: '1.2rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                <FiFolder style={{ color: 'var(--blue-highlight)', opacity: 0.9 }} /> {t('client_profile.documentation')}
                            </h3>
                            <div style={{ display: 'flex', gap: '0.5rem' }}>
                                <button
                                    type="button"
                                    title={t('client_profile.upload_manual') || 'Enviar Documento'}
                                    onClick={() => {
                                        setSelectedFile(null);
                                        setIsDraggingFile(false);
                                        setShowUploadModal(true);
                                    }}
                                    disabled={uploading}
                                    style={{
                                        width: '42px',
                                        height: '42px',
                                        borderRadius: '12px',
                                        background: 'linear-gradient(135deg, #0284c7 0%, #38bdf8 100%)',
                                        color: '#ffffff',
                                        border: 'none',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        boxShadow: '0 4px 15px rgba(56, 189, 248, 0.35)',
                                        cursor: 'pointer',
                                        transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)'
                                    }}
                                    onMouseOver={(e) => {
                                        e.currentTarget.style.transform = 'translateY(-2px) scale(1.05)';
                                        e.currentTarget.style.boxShadow = '0 8px 25px rgba(56, 189, 248, 0.5)';
                                    }}
                                    onMouseOut={(e) => {
                                        e.currentTarget.style.transform = 'translateY(0) scale(1)';
                                        e.currentTarget.style.boxShadow = '0 4px 15px rgba(56, 189, 248, 0.35)';
                                    }}
                                >
                                    <FiPlus size={22} strokeWidth={3} />
                                </button>
                            </div>
                        </div>

                        {/* Indicador: Estado Geral da Documentação (Análise Global) */}
                        {globalAnalysis && (
                            <div style={{
                                marginBottom: '1.25rem',
                                padding: '1rem 1.15rem',
                                borderRadius: '14px',
                                background: 'var(--bg-main)',
                                border: '1px solid var(--border-light)'
                            }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.6rem' }}>
                                    <div>
                                        <div style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                                            Estado Geral da Documentação
                                        </div>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginTop: '0.2rem', flexWrap: 'wrap' }}>
                                            <span style={{
                                                fontSize: '0.88rem',
                                                fontWeight: 800,
                                                padding: '0.25rem 0.7rem',
                                                borderRadius: '999px',
                                                background:
                                                    globalAnalysis.overallState === 'Documentação aprovada' ? 'rgba(16,185,129,0.16)' :
                                                    globalAnalysis.overallState === 'Pronta para aprovação final' ? 'rgba(37,99,235,0.16)' :
                                                    globalAnalysis.overallState === 'Necessita de correcção' ? 'rgba(239,68,68,0.16)' :
                                                    'rgba(245,158,11,0.16)',
                                                color:
                                                    globalAnalysis.overallState === 'Documentação aprovada' ? '#059669' :
                                                    globalAnalysis.overallState === 'Pronta para aprovação final' ? '#2563eb' :
                                                    globalAnalysis.overallState === 'Necessita de correcção' ? '#dc2626' :
                                                    '#d97706',
                                            }}>
                                                {globalAnalysis.overallState}
                                            </span>
                                            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                                Aprovados: <strong>{globalAnalysis.summary?.approvedCount || 0}/{globalAnalysis.summary?.totalRequired || 6}</strong> • Pendentes: <strong>{globalAnalysis.summary?.pendingCount || 0}</strong> • Rejeitados: <strong>{globalAnalysis.summary?.rejectedCount || 0}</strong>
                                            </span>
                                        </div>
                                    </div>
                                    {globalAnalysis.overallState !== 'Documentação aprovada' && (
                                        <button
                                            type="button"
                                            disabled={globalApproving}
                                            onClick={handleGlobalApprove}
                                            style={{
                                                padding: '0.5rem 1rem',
                                                borderRadius: '10px',
                                                border: 'none',
                                                background: globalAnalysis.overallState === 'Pronta para aprovação final' ? '#059669' : '#2563eb',
                                                color: '#fff',
                                                fontWeight: 700,
                                                fontSize: '0.8rem',
                                                cursor: globalApproving ? 'not-allowed' : 'pointer',
                                                opacity: globalApproving ? 0.65 : 1,
                                            }}
                                        >
                                            {globalApproving ? 'A aprovar...' : 'Aprovação Global Final'}
                                        </button>
                                    )}
                                </div>
                                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                    {globalAnalysis.recommendation}
                                </div>
                                {globalAnalysis.consistency?.inconsistencies?.length > 0 && (
                                    <div style={{ marginTop: '0.55rem', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                                        {globalAnalysis.consistency.inconsistencies.map((inc, idx) => (
                                            <div key={idx} style={{ fontSize: '0.78rem', color: '#dc2626', fontWeight: 600 }}>
                                                • {inc.message}
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Painel de Validação Visual: BI (Frente e Verso) ↔ Foto Tirada pelo Cliente (Selfie) */}
                        {(latestIdentityDoc || latestIdentityBackDoc || latestSelfieDoc) && (
                            <div style={{
                                marginBottom: '1.25rem',
                                padding: '1rem',
                                borderRadius: '14px',
                                background: 'var(--bg-main)',
                                border: '1px solid rgba(59, 130, 246, 0.3)'
                            }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.85rem' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                        <FiShield color="#38bdf8" size={18} />
                                        <div>
                                            <div style={{ fontWeight: 800, fontSize: '0.92rem' }}>Validação Facial: BI (Frente/Verso) ↔ sua foto</div>
                                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                                Compare frente e verso do BI com a foto tirada pelo cliente antes de aprovar.
                                            </div>
                                        </div>
                                    </div>
                                    {latestIdentityDoc && latestIdentityBackDoc && latestSelfieDoc && (!latestIdentityDoc.isVerified || !latestIdentityBackDoc.isVerified || !latestSelfieDoc.isVerified) && (
                                        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                                            <button
                                                type="button"
                                                onClick={() => handleVerifyIdentityPair('approved')}
                                                style={{
                                                    padding: '0.45rem 0.9rem',
                                                    borderRadius: '10px',
                                                    border: 'none',
                                                    background: '#059669',
                                                    color: '#fff',
                                                    fontWeight: 700,
                                                    fontSize: '0.78rem',
                                                    cursor: 'pointer',
                                                    display: 'inline-flex',
                                                    alignItems: 'center',
                                                    gap: '0.35rem'
                                                }}
                                            >
                                                <FiCheck size={14} /> Validar BI (F/V) + Selfie
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    const reason = window.prompt(
                                                        'Motivo (ex.: fotos diferentes):',
                                                        'Foto do cliente não corresponde à foto do documento (BI) — cliente não elegível para crédito.'
                                                    );
                                                    if (reason) handleVerifyIdentityPair('rejected', reason);
                                                }}
                                                style={{
                                                    padding: '0.45rem 0.9rem',
                                                    borderRadius: '10px',
                                                    border: 'none',
                                                    background: '#dc2626',
                                                    color: '#fff',
                                                    fontWeight: 700,
                                                    fontSize: '0.78rem',
                                                    cursor: 'pointer',
                                                    display: 'inline-flex',
                                                    alignItems: 'center',
                                                    gap: '0.35rem'
                                                }}
                                            >
                                                <FiX size={14} /> Fotos Diferentes (Não Elegível)
                                            </button>
                                        </div>
                                    )}
                                </div>
                                {client?.identityVerification?.status === 'mismatch' && (
                                    <div style={{
                                        marginBottom: '0.85rem',
                                        padding: '0.65rem 0.85rem',
                                        borderRadius: '10px',
                                        background: 'rgba(239,68,68,0.14)',
                                        border: '1px solid rgba(239,68,68,0.45)',
                                        color: '#ef4444',
                                        fontSize: '0.8rem',
                                        fontWeight: 700
                                    }}>
                                        NÃO ELEGÍVEL PARA CRÉDITO — Fotos divergentes: {client.identityVerification.mismatchReason || 'A foto do BI e a foto tirada pelo cliente (Selfie) não coincidem.'}
                                    </div>
                                )}
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.9rem' }}>
                                    <div
                                        onClick={() => latestIdentityDoc && setPreviewDoc(latestIdentityDoc)}
                                        style={{
                                            borderRadius: '12px',
                                            overflow: 'hidden',
                                            border: `1px solid ${latestIdentityDoc?.isVerified ? 'rgba(16,185,129,0.45)' : 'var(--border-light)'}`,
                                            background: 'rgba(0,0,0,0.35)',
                                            cursor: latestIdentityDoc ? 'pointer' : 'default'
                                        }}
                                    >
                                        <SecureDocumentPreview
                                            doc={latestIdentityDoc}
                                            style={{ width: '100%', height: '150px' }}
                                            imgStyle={{ objectFit: 'contain', background: '#000' }}
                                            alt="BI (Frente)"
                                            fallback={
                                                <div style={{ height: '150px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#f59e0b', fontSize: '0.8rem', gap: '0.35rem' }}>
                                                    <FiFileText size={24} />
                                                    <span>BI (Frente) em falta</span>
                                                </div>
                                            }
                                        />
                                        <div style={{ padding: '0.5rem 0.75rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-card)' }}>
                                            <span style={{ fontSize: '0.78rem', fontWeight: 700 }}>1. BI (Frente)</span>
                                            <span style={{ fontSize: '0.72rem', fontWeight: 700, color: latestIdentityDoc?.isVerified ? '#10b981' : '#f59e0b' }}>
                                                {latestIdentityDoc ? (latestIdentityDoc.isVerified ? 'Aprovado' : 'Pendente') : 'Em falta'}
                                            </span>
                                        </div>
                                    </div>

                                    <div
                                        onClick={() => latestIdentityBackDoc && setPreviewDoc(latestIdentityBackDoc)}
                                        style={{
                                            borderRadius: '12px',
                                            overflow: 'hidden',
                                            border: `1px solid ${latestIdentityBackDoc?.isVerified ? 'rgba(16,185,129,0.45)' : 'var(--border-light)'}`,
                                            background: 'rgba(0,0,0,0.35)',
                                            cursor: latestIdentityBackDoc ? 'pointer' : 'default'
                                        }}
                                    >
                                        <SecureDocumentPreview
                                            doc={latestIdentityBackDoc}
                                            style={{ width: '100%', height: '150px' }}
                                            imgStyle={{ objectFit: 'contain', background: '#000' }}
                                            alt="BI (Verso)"
                                            fallback={
                                                <div style={{ height: '150px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#f59e0b', fontSize: '0.8rem', gap: '0.35rem' }}>
                                                    <FiFileText size={24} />
                                                    <span>BI (Verso) em falta</span>
                                                </div>
                                            }
                                        />
                                        <div style={{ padding: '0.5rem 0.75rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-card)' }}>
                                            <span style={{ fontSize: '0.78rem', fontWeight: 700 }}>2. BI (Verso)</span>
                                            <span style={{ fontSize: '0.72rem', fontWeight: 700, color: latestIdentityBackDoc?.isVerified ? '#10b981' : '#f59e0b' }}>
                                                {latestIdentityBackDoc ? (latestIdentityBackDoc.isVerified ? 'Aprovado' : 'Pendente') : 'Em falta'}
                                            </span>
                                        </div>
                                    </div>

                                    <div
                                        onClick={() => latestSelfieDoc && setPreviewDoc(latestSelfieDoc)}
                                        style={{
                                            borderRadius: '12px',
                                            overflow: 'hidden',
                                            border: `1px solid ${latestSelfieDoc?.isVerified ? 'rgba(16,185,129,0.45)' : 'var(--border-light)'}`,
                                            background: 'rgba(0,0,0,0.35)',
                                            cursor: latestSelfieDoc ? 'pointer' : 'default'
                                        }}
                                    >
                                        <SecureDocumentPreview
                                            doc={latestSelfieDoc}
                                            style={{ width: '100%', height: '150px' }}
                                            imgStyle={{ objectFit: 'contain', background: '#000' }}
                                            alt="Foto do Cliente (Selfie)"
                                            fallback={
                                                <div style={{ height: '150px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#f59e0b', fontSize: '0.8rem', gap: '0.35rem' }}>
                                                    <FiUser size={24} />
                                                    <span>Selfie em falta</span>
                                                </div>
                                            }
                                        />
                                        <div style={{ padding: '0.5rem 0.75rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-card)' }}>
                                            <span style={{ fontSize: '0.78rem', fontWeight: 700 }}>3. Foto do Cliente</span>
                                            <span style={{ fontSize: '0.72rem', fontWeight: 700, color: latestSelfieDoc?.isVerified ? '#10b981' : '#f59e0b' }}>
                                                {latestSelfieDoc ? (latestSelfieDoc.isVerified ? 'Aprovado' : 'Pendente') : 'Em falta'}
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}

                        {client.documents?.length > 0 ? (
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem' }}>
                                {client.documents.map(doc => (
                                    <div key={doc._id} 
                                        onClick={() => setPreviewDoc(doc)}
                                        title="Clique para pré-visualizar o documento"
                                        style={{
                                            padding: '1rem', borderRadius: '12px', background: 'var(--bg-main)', border: '1px solid rgba(255,255,255,0.05)',
                                            display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer',
                                            transition: 'all 0.2s ease'
                                        }}
                                        onMouseOver={(e) => e.currentTarget.style.borderColor = 'rgba(0, 255, 0, 0.3)'}
                                        onMouseOut={(e) => e.currentTarget.style.borderColor = 'rgba(255,255,255,0.05)'}
                                    >
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                                            <div style={{
                                                width: '52px', height: '52px', borderRadius: '14px',
                                                background: 'var(--bg-main)',
                                                border: '1px solid rgba(255, 255, 255, 0.08)',
                                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                boxShadow: 'inset 0 0 12px rgba(255, 255, 255, 0.02)'
                                            }}>
                                                {getDocIcon(doc.type)}
                                            </div>
                                            <div>
                                                <p style={{ fontSize: '0.95rem', fontWeight: 800, color: 'var(--text-main)' }}>{t(`client_profile.doc_types.${doc.type}`)}</p>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginTop: '0.2rem' }}>
                                                    {doc.isVerified ? (
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', color: 'var(--success)', fontSize: '0.75rem', fontWeight: 700 }}>
                                                            <FiCheckCircle size={14} /> <span>{t('client_profile.doc_status.verified')}</span>
                                                        </div>
                                                    ) : (
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', color: 'var(--warning)', fontSize: '0.75rem', fontWeight: 700 }}>
                                                            <FiAlertCircle size={14} /> <span>{t('client_profile.doc_status.pending')}</span>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }} onClick={e => e.stopPropagation()}>
                                            <button
                                                onClick={() => setPreviewDoc(doc)}
                                                title="Pré-visualizar Documento"
                                                style={{
                                                    width: '36px', height: '36px', borderRadius: '10px',
                                                    background: 'rgba(56, 189, 248, 0.14)', color: 'var(--blue-highlight)',
                                                    border: '1px solid rgba(56, 189, 248, 0.25)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                    cursor: 'pointer'
                                                }}
                                            >
                                                <FiEye size={18} />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleDownloadDocument(doc)}
                                                title="Descarregar Documento"
                                                className="btn-icon"
                                                style={{
                                                    width: '36px', height: '36px', borderRadius: '10px',
                                                    background: 'var(--bg-main)', color: 'var(--text-main)',
                                                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                    cursor: 'pointer'
                                                }}
                                            >
                                                <FiDownload size={18} />
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                                <FiFileText style={{ fontSize: '2.5rem', marginBottom: '1rem', opacity: 0.3 }} />
                                <p>{t('client_profile.no_documents')}</p>
                            </div>
                        )}
                    </div>

                    {/* Simulações Recentes (No meio) */}
                    <div className="card">
                        <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <FiActivity style={{ color: 'var(--accent)' }} /> Simulações Realizadas
                        </h3>
                        {simulations.length > 0 ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                                {simulations.map(sim => (
                                    <div key={sim._id} style={{
                                        padding: '1rem', borderRadius: '12px', background: 'var(--bg-main)', border: '1px solid rgba(255,255,255,0.05)',
                                        display: 'flex', justifyContent: 'space-between', alignItems: 'center'
                                    }}>
                                        <div>
                                            <p style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--accent)' }}>{sim.simulationNumber}</p>
                                            <p style={{ fontWeight: 700, fontSize: '1rem' }}>{sim.amount.toLocaleString()} MT</p>
                                            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{sim.term} {sim.periodicity} | {new Date(sim.createdAt).toLocaleDateString('pt-MZ')}</p>
                                        </div>
                                        <button
                                            onClick={() => window.open(`${api.defaults.baseURL}/simulations/${sim._id}/pdf`, '_blank')}
                                            className="btn-icon"
                                            style={{
                                                width: '36px', height: '36px', borderRadius: '10px',
                                                background: 'rgba(255, 255, 255, 0.05)', color: 'var(--text-main)',
                                                display: 'flex', alignItems: 'center', justifyContent: 'center'
                                            }}
                                        >
                                            <FiDownload size={18} />
                                        </button>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                                <p style={{ fontSize: '0.85rem' }}>Nenhuma simulação registrada para este cliente.</p>
                            </div>
                        )}
                    </div>

                    {/* Histórico de Empréstimos (Na posição inferior) */}
                    <div className="card">
                        <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <FiBriefcase style={{ color: 'var(--blue-highlight)' }} /> {t('client_profile.loan_history')}
                        </h3>
                        {credits.length > 0 ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                                {credits.map(credit => (
                                    <div key={credit._id} style={{
                                        padding: '1rem', borderRadius: '12px', background: 'var(--bg-main)', border: '1px solid rgba(255,255,255,0.05)',
                                        display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem'
                                    }}>
                                        <div>
                                            <p style={{ fontWeight: 700, fontSize: '1rem' }}>{credit.amount.toLocaleString()} MT</p>
                                            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                                {credit.term} {credit.term === 1 ? 'mês' : 'meses'} | {credit.purpose}
                                            </p>
                                        </div>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                                            <div style={{ textAlign: 'right' }}>
                                                <span style={{
                                                    display: 'block', fontSize: '0.75rem', fontWeight: 700,
                                                    color: credit.contractStatus === 'signed' ? 'var(--success)' : 'var(--warning)',
                                                    textTransform: 'uppercase', marginBottom: '0.25rem'
                                                }}>{t('client_profile.contract')}: {(() => {
                                                    const key = `client_profile.contract_status.${credit.contractStatus}`;
                                                    const translated = t(key);
                                                    // Se a chave não existir, i18next devolve a própria chave — mostrar legível
                                                    if (translated === key || translated.includes('.')) {
                                                        return credit.contractStatus
                                                            ?.split('_')
                                                            .map(w => w.charAt(0).toUpperCase() + w.slice(1))
                                                            .join(' ') || '—';
                                                    }
                                                    return translated;
                                                })()}</span>
                                                <button
                                                    onClick={async () => {
                                                        try {
                                                            const res = await api.post(`/credits/${credit._id}/generate-contract`, { templateName: 'standard_loan' });
                                                            if (res.data.success) {
                                                                alert(t('client_profile.contract_success'));
                                                                window.location.reload();
                                                            }
                                                        } catch (err) {
                                                            alert(t('common.error') + ': ' + (err.response?.data?.message || err.message));
                                                        }
                                                    }}
                                                    style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--blue-highlight)', background: 'none', border: 'none', padding: 0, textDecoration: 'underline', cursor: 'pointer' }}
                                                >
                                                    {credit.contractStatus === 'draft' ? t('client_profile.generate_and_send') : t('client_profile.resend')}
                                                </button>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => setContractModalCredit(credit)}
                                                title="Visualizar Contrato Associado"
                                                style={{
                                                    display: 'inline-flex',
                                                    alignItems: 'center',
                                                    gap: '6px',
                                                    padding: '0.5rem 0.9rem',
                                                    borderRadius: '10px',
                                                    background: 'rgba(16, 185, 129, 0.14)',
                                                    border: '1px solid rgba(16, 185, 129, 0.35)',
                                                    color: '#34d399',
                                                    fontSize: '0.8rem',
                                                    fontWeight: 700,
                                                    cursor: 'pointer',
                                                    whiteSpace: 'nowrap'
                                                }}
                                            >
                                                <FiFileText size={14} />
                                                Ver Contrato
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => navigate(`/credits/${credit._id}`)}
                                                title="Visualizar Detalhes do Empréstimo"
                                                style={{
                                                    display: 'inline-flex',
                                                    alignItems: 'center',
                                                    gap: '6px',
                                                    padding: '0.5rem 0.9rem',
                                                    borderRadius: '10px',
                                                    background: 'rgba(56, 189, 248, 0.14)',
                                                    border: '1px solid rgba(56, 189, 248, 0.35)',
                                                    color: 'var(--blue-highlight)',
                                                    fontSize: '0.8rem',
                                                    fontWeight: 700,
                                                    cursor: 'pointer',
                                                    whiteSpace: 'nowrap'
                                                }}
                                            >
                                                <FiEye size={14} />
                                                Ver Detalhes
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                                <FiLayers style={{ fontSize: '2.5rem', marginBottom: '1rem', opacity: 0.3 }} />
                                <p>{t('client_profile.no_loans')}</p>
                            </div>
                        )}
                    </div>
                </div>
            </div>
            </div>
            </div>

            {/* Modal Enviar Documento (Tipo de Documento + Drag and Drop) */}
            {
                showUploadModal && (
                    <div
                        style={{
                            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
                            background: 'rgba(2, 6, 23, 0.82)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                            zIndex: 1000, backdropFilter: 'blur(8px)', padding: '1rem'
                        }}
                        onClick={() => !uploading && setShowUploadModal(false)}
                    >
                        <div
                            className="card glass"
                            style={{
                                width: '100%', maxWidth: '480px', padding: '1.75rem', borderRadius: '20px',
                                background: 'var(--bg-card)', border: '1px solid var(--border-light)',
                                boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.55)'
                            }}
                            onClick={(e) => e.stopPropagation()}
                        >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.35rem' }}>
                                <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800, color: 'var(--text-heading)' }}>
                                    {t('client_profile.upload_title') || 'Enviar Documento'}
                                </h3>
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (uploading) return;
                                        setShowUploadModal(false);
                                        setSelectedFile(null);
                                        setIsDraggingFile(false);
                                    }}
                                    style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
                                >
                                    <FiX size={22} />
                                </button>
                            </div>

                            {/* 1.º Campo: Tipo de Documento */}
                            <div className="form-group" style={{ marginBottom: '1.25rem' }}>
                                <label style={editLabelStyle}>
                                    {t('client_profile.doc_type') || 'Tipo de Documento'}
                                </label>
                                <select
                                    value={docType}
                                    onChange={(e) => setDocType(e.target.value)}
                                    style={editInputStyle}
                                >
                                    {Object.keys(t('client_profile.doc_types', { returnObjects: true })).map(key => (
                                        <option key={key} value={key}>{t(`client_profile.doc_types.${key}`)}</option>
                                    ))}
                                </select>
                            </div>

                            {/* 2.º Campo: Zona Drag and Drop / Upload */}
                            <div style={{ marginBottom: '1.5rem' }}>
                                <label style={editLabelStyle}>Ficheiro do Documento</label>
                                <input
                                    ref={docFileInputRef}
                                    type="file"
                                    accept=".pdf,.jpg,.jpeg,.png,.webp"
                                    style={{ display: 'none' }}
                                    onChange={handleFileChange}
                                />
                                <div
                                    onDragOver={(e) => {
                                        e.preventDefault();
                                        setIsDraggingFile(true);
                                    }}
                                    onDragLeave={(e) => {
                                        e.preventDefault();
                                        setIsDraggingFile(false);
                                    }}
                                    onDrop={(e) => {
                                        e.preventDefault();
                                        setIsDraggingFile(false);
                                        const droppedFile = e.dataTransfer?.files?.[0];
                                        if (droppedFile) {
                                            const validExt = /\.(pdf|jpe?g|png|webp)$/i.test(droppedFile.name);
                                            if (!validExt) {
                                                alert('Formato inválido. Selecione um ficheiro PDF, JPG, PNG ou WEBP.');
                                                return;
                                            }
                                            setSelectedFile(droppedFile);
                                        }
                                    }}
                                    onClick={() => !selectedFile && docFileInputRef.current?.click()}
                                    style={{
                                        border: `2px dashed ${isDraggingFile ? 'var(--blue-highlight)' : (selectedFile ? '#10b981' : 'var(--border-light)')}`,
                                        background: isDraggingFile
                                            ? 'rgba(56, 189, 248, 0.1)'
                                            : (selectedFile ? 'rgba(16, 185, 129, 0.08)' : 'var(--bg-main)'),
                                        borderRadius: '14px',
                                        padding: '1.75rem 1.25rem',
                                        textAlign: 'center',
                                        cursor: selectedFile ? 'default' : 'pointer',
                                        transition: 'all 0.2s ease'
                                    }}
                                >
                                    {!selectedFile ? (
                                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.6rem' }}>
                                            <div style={{
                                                width: '56px', height: '56px', borderRadius: '14px',
                                                background: 'rgba(56, 189, 248, 0.14)',
                                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                color: 'var(--blue-highlight)'
                                            }}>
                                                <FiUploadCloud size={34} />
                                            </div>
                                            <p style={{ margin: 0, fontWeight: 700, fontSize: '0.92rem', color: 'var(--text-heading)' }}>
                                                Arraste e solte o ficheiro aqui ou clique para carregar
                                            </p>
                                            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                                Formatos aceites: PDF, JPG, PNG, WEBP
                                            </span>
                                        </div>
                                    ) : (
                                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.6rem' }}>
                                            <FiCheckCircle size={30} color="#10b981" />
                                            <div style={{ fontWeight: 800, fontSize: '0.92rem', color: 'var(--text-heading)', wordBreak: 'break-all' }}>
                                                {selectedFile.name}
                                            </div>
                                            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                                {selectedFile.size < 1024 * 1024
                                                    ? `${(selectedFile.size / 1024).toFixed(1)} KB`
                                                    : `${(selectedFile.size / (1024 * 1024)).toFixed(2)} MB`}
                                            </div>
                                            <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.35rem' }}>
                                                <button
                                                    type="button"
                                                    onClick={() => docFileInputRef.current?.click()}
                                                    style={{
                                                        background: 'rgba(56, 189, 248, 0.14)',
                                                        border: '1px solid rgba(56, 189, 248, 0.35)',
                                                        color: 'var(--blue-highlight)',
                                                        borderRadius: '8px',
                                                        padding: '0.35rem 0.75rem',
                                                        fontSize: '0.78rem',
                                                        fontWeight: 700,
                                                        cursor: 'pointer'
                                                    }}
                                                >
                                                    Trocar ficheiro
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setSelectedFile(null)}
                                                    style={{
                                                        background: 'rgba(239, 68, 68, 0.12)',
                                                        border: '1px solid rgba(239, 68, 68, 0.3)',
                                                        color: '#f87171',
                                                        borderRadius: '8px',
                                                        padding: '0.35rem 0.75rem',
                                                        fontSize: '0.78rem',
                                                        fontWeight: 700,
                                                        cursor: 'pointer'
                                                    }}
                                                >
                                                    Remover
                                                </button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>

                            <div style={{ display: 'flex', gap: '0.85rem' }}>
                                <button
                                    type="button"
                                    className="btn-secondary"
                                    style={{
                                        flex: 1, padding: '0.8rem', borderRadius: '12px',
                                        background: 'var(--bg-main)', border: '1px solid var(--border-light)',
                                        color: 'var(--text-main)', fontWeight: 700, cursor: uploading ? 'not-allowed' : 'pointer'
                                    }}
                                    onClick={() => {
                                        setShowUploadModal(false);
                                        setSelectedFile(null);
                                        setIsDraggingFile(false);
                                    }}
                                    disabled={uploading}
                                >
                                    {t('common.cancel') || 'Cancelar'}
                                </button>
                                <button
                                    type="button"
                                    className="btn-primary"
                                    style={{
                                        flex: 1, padding: '0.8rem', borderRadius: '12px',
                                        background: '#0284c7', border: 'none', color: '#ffffff',
                                        fontWeight: 800,
                                        opacity: (uploading || !selectedFile) ? 0.55 : 1,
                                        cursor: (uploading || !selectedFile) ? 'not-allowed' : 'pointer'
                                    }}
                                    onClick={handleUpload}
                                    disabled={uploading || !selectedFile}
                                >
                                    {uploading ? (t('client_profile.uploading') || 'A enviar...') : (t('common.confirm') || 'Confirmar')}
                                </button>
                            </div>
                        </div>
                    </div>
                )
            }
            {/* Modal de Pré-visualização de Documento */}
            {previewDoc && (
                <div
                    className="doc-preview-overlay"
                    onClick={() => setPreviewDoc(null)}
                >
                    <div
                        className="doc-preview-card"
                        onClick={e => e.stopPropagation()}
                    >
                        <div className="doc-preview-header">
                            <div className="doc-preview-header-top">
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0, flex: 1 }}>
                                    <FiFileText style={{ color: 'var(--accent)', flexShrink: 0 }} size={20} />
                                    <h3 className="doc-preview-title" title={`Visualizar: ${t(`client_profile.doc_types.${previewDoc.type}`)} (${client?.name})`}>
                                        Visualizar: {t(`client_profile.doc_types.${previewDoc.type}`)} {client?.name ? `(${client.name})` : ''}
                                    </h3>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setPreviewDoc(null)}
                                    className="doc-preview-close-btn"
                                    title="Fechar"
                                >
                                    <FiX size={20} />
                                </button>
                            </div>

                            <div className="doc-preview-actions">
                                {['identity_card', 'identity_back', 'bi', 'selfie'].includes(previewDoc.type) && latestIdentityDoc && latestSelfieDoc && (
                                    <button
                                        type="button"
                                        disabled={faceMatchLoading}
                                        onClick={handleRunFaceMatch}
                                        className="btn-action"
                                        style={{ background: '#7c3aed', color: '#fff' }}
                                    >
                                        <FiUser size={15} /> {faceMatchLoading ? 'A comparar rostos...' : 'Comparar Rostos (IA)'}
                                    </button>
                                )}
                                {!previewDoc.isVerified ? (
                                    <>
                                        <button
                                            type="button"
                                            disabled={verifyingDocId === previewDoc._id}
                                            onClick={() => handleVerifyDocument(previewDoc._id, 'approved')}
                                            className="btn-action"
                                            style={{
                                                background: '#10b981',
                                                color: '#fff',
                                                opacity: verifyingDocId === previewDoc._id ? 0.65 : 1,
                                                cursor: verifyingDocId === previewDoc._id ? 'not-allowed' : 'pointer',
                                            }}
                                        >
                                            <FiCheck size={15} /> {verifyingDocId === previewDoc._id ? 'A aprovar...' : 'Aprovar'}
                                        </button>
                                        <button
                                            type="button"
                                            disabled={verifyingDocId === previewDoc._id}
                                            onClick={() => setRejectModalDoc(previewDoc)}
                                            className="btn-action"
                                            style={{ background: 'rgba(239,68,68,0.2)', color: '#ef4444', border: '1px solid rgba(239,68,68,0.3)' }}
                                        >
                                            <FiX size={15} /> Rejeitar
                                        </button>
                                    </>
                                ) : (
                                    <div style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '0.35rem',
                                        padding: '0.4rem 0.75rem',
                                        borderRadius: '8px',
                                        background: 'rgba(16, 185, 129, 0.15)',
                                        color: '#10b981',
                                        fontWeight: 700,
                                        fontSize: '0.8rem',
                                        border: '1px solid rgba(16, 185, 129, 0.3)'
                                    }}>
                                        <FiCheckCircle size={15} /> Documento Aprovado
                                    </div>
                                )}
                                <button
                                    type="button"
                                    onClick={() => handleDownloadDocument(previewDoc)}
                                    className="btn-action"
                                    style={{
                                        background: 'var(--accent)',
                                        color: '#000',
                                        fontWeight: 700,
                                        border: 'none',
                                        cursor: 'pointer'
                                    }}
                                >
                                    <FiDownload size={15} /> Descarregar
                                </button>
                            </div>
                        </div>

                        <div className="doc-preview-body">
                            {['identity_card', 'identity_back', 'bi', 'selfie'].includes(previewDoc.type) && (latestIdentityDoc || latestIdentityBackDoc || latestSelfieDoc) ? (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', width: '100%', padding: '1rem' }}>
                                    {client?.identityVerification?.faceMatchStatus && client.identityVerification.faceMatchStatus !== 'pending' && (
                                        <div style={{
                                            padding: '0.7rem 1rem',
                                            borderRadius: '10px',
                                            background: client.identityVerification.faceMatchStatus === 'matched' ? 'rgba(16,185,129,0.15)' : client.identityVerification.faceMatchStatus === 'review' ? 'rgba(245,158,11,0.15)' : 'rgba(239,68,68,0.15)',
                                            border: `1px solid ${client.identityVerification.faceMatchStatus === 'matched' ? '#10b981' : client.identityVerification.faceMatchStatus === 'review' ? '#f59e0b' : '#ef4444'}`,
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'space-between',
                                            flexWrap: 'wrap',
                                            gap: '0.5rem',
                                            color: '#f8fafc'
                                        }}>
                                            <div style={{ fontSize: '0.84rem' }}>
                                                <strong>Comparação Facial (IA): {client.identityVerification.faceMatchScore ?? 0}%</strong>
                                                {client.identityVerification.faceMatchMessage ? ` — ${client.identityVerification.faceMatchMessage}` : ''}
                                            </div>
                                        </div>
                                    )}
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem', width: '100%' }}>
                                    <div style={{ background: '#0f172a', borderRadius: '14px', border: '1px solid rgba(255,255,255,0.1)', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                                        <div style={{ padding: '0.6rem 0.9rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                                            <strong style={{ fontSize: '0.84rem', color: '#f8fafc' }}>1. BI (Frente)</strong>
                                            <span style={{ fontSize: '0.72rem', fontWeight: 700, color: latestIdentityDoc?.isVerified ? '#10b981' : '#f59e0b' }}>
                                                {latestIdentityDoc ? (latestIdentityDoc.isVerified ? 'Aprovado' : 'Pendente') : 'Em falta'}
                                            </span>
                                        </div>
                                        <div style={{ flex: 1, minHeight: '280px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#000' }}>
                                            <SecureDocumentPreview
                                                doc={latestIdentityDoc}
                                                style={{ width: '100%', height: '100%', maxHeight: '52vh' }}
                                                imgStyle={{ objectFit: 'contain' }}
                                                alt="BI (Frente)"
                                                fallback={<p style={{ color: '#f59e0b', padding: '1.5rem', textAlign: 'center' }}>BI (Frente) em falta</p>}
                                            />
                                        </div>
                                    </div>
                                    <div style={{ background: '#0f172a', borderRadius: '14px', border: '1px solid rgba(255,255,255,0.1)', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                                        <div style={{ padding: '0.6rem 0.9rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                                            <strong style={{ fontSize: '0.84rem', color: '#f8fafc' }}>2. BI (Verso)</strong>
                                            <span style={{ fontSize: '0.72rem', fontWeight: 700, color: latestIdentityBackDoc?.isVerified ? '#10b981' : '#f59e0b' }}>
                                                {latestIdentityBackDoc ? (latestIdentityBackDoc.isVerified ? 'Aprovado' : 'Pendente') : 'Em falta'}
                                            </span>
                                        </div>
                                        <div style={{ flex: 1, minHeight: '280px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#000' }}>
                                            <SecureDocumentPreview
                                                doc={latestIdentityBackDoc}
                                                style={{ width: '100%', height: '100%', maxHeight: '52vh' }}
                                                imgStyle={{ objectFit: 'contain' }}
                                                alt="BI (Verso)"
                                                fallback={<p style={{ color: '#f59e0b', padding: '1.5rem', textAlign: 'center' }}>BI (Verso) em falta</p>}
                                            />
                                        </div>
                                    </div>
                                    <div style={{ background: '#0f172a', borderRadius: '14px', border: '1px solid rgba(255,255,255,0.1)', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                                        <div style={{ padding: '0.6rem 0.9rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                                            <strong style={{ fontSize: '0.84rem', color: '#f8fafc' }}>3. Foto do Cliente (Selfie)</strong>
                                            <span style={{ fontSize: '0.72rem', fontWeight: 700, color: latestSelfieDoc?.isVerified ? '#10b981' : '#f59e0b' }}>
                                                {latestSelfieDoc ? (latestSelfieDoc.isVerified ? 'Aprovado' : 'Pendente') : 'Em falta'}
                                            </span>
                                        </div>
                                        <div style={{ flex: 1, minHeight: '280px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#000' }}>
                                            <SecureDocumentPreview
                                                doc={latestSelfieDoc}
                                                style={{ width: '100%', height: '100%', maxHeight: '52vh' }}
                                                imgStyle={{ objectFit: 'contain' }}
                                                alt="Foto do Cliente (Selfie)"
                                                fallback={<p style={{ color: '#f59e0b', padding: '1.5rem', textAlign: 'center' }}>Foto do cliente (Selfie) em falta</p>}
                                            />
                                        </div>
                                    </div>
                                </div>
                                </div>
                            ) : previewLoading ? (
                                <p style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>A carregar documento seguro...</p>
                            ) : !previewBlobUrl ? (
                                <p style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>Não foi possível carregar o ficheiro.</p>
                            ) : previewDoc.fileType?.includes('image') || previewDoc.originalName?.match(/\.(jpg|jpeg|png|gif|webp)$/i) || (previewDoc.path && previewDoc.path.match(/\.(jpg|jpeg|png|gif|webp)$/i)) ? (
                                <img
                                    src={previewBlobUrl}
                                    alt="Pré-visualização do Documento"
                                    className="doc-preview-image"
                                />
                            ) : (
                                <iframe
                                    src={previewBlobUrl}
                                    className="doc-preview-frame"
                                    title="Document Preview"
                                />
                            )}
                        </div>
                    </div>
                </div>
            )}
            {/* Modal Visualizar Contrato Associado */}
            {contractModalCredit && (
                <div className="modal-overlay" style={{ padding: '1.5rem' }}>
                    <div className="card" style={{
                        width: '100%',
                        maxWidth: '860px',
                        maxHeight: '92vh',
                        padding: 0,
                        overflow: 'hidden',
                        display: 'flex',
                        flexDirection: 'column',
                        background: 'var(--bg-card-solid, var(--bg-card))',
                        border: '1px solid var(--border-light)'
                    }}>
                        <div style={{
                            padding: '1.25rem 1.5rem',
                            borderBottom: '1px solid var(--border-light)',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center'
                        }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                                <FiFileText size={20} color="var(--blue-highlight, #38bdf8)" />
                                <div>
                                    <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800 }}>
                                        Contrato do Empréstimo #{contractModalCredit.loanNumber || contractModalCredit._id?.substring(contractModalCredit._id.length - 8).toUpperCase()}
                                    </h3>
                                    <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                        Cliente: {client?.name || 'Cliente'}
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setContractModalCredit(null)}
                                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '0.25rem' }}
                                title="Fechar"
                            >
                                <FiX size={20} />
                            </button>
                        </div>
                        <div style={{ overflowY: 'auto', flex: 1 }}>
                            <ContractViewer
                                creditId={contractModalCredit._id}
                                loanNumber={contractModalCredit.loanNumber}
                                clientName={client?.name}
                                onUpdate={fetchClientData}
                                embedded
                            />
                        </div>
                    </div>
                </div>
            )}
            <SmartRejectModal
                isOpen={Boolean(rejectModalDoc)}
                docLabel={rejectModalDoc?.type || 'Documento'}
                systemProblem={
                    globalAnalysis?.consistency?.inconsistencies?.map(i => i.message).join(' ') || ''
                }
                submitting={Boolean(verifyingDocId)}
                onClose={() => setRejectModalDoc(null)}
                onConfirm={async (payload) => {
                    if (!rejectModalDoc?._id) return;
                    await handleVerifyDocument(rejectModalDoc._id, 'rejected', payload);
                    setRejectModalDoc(null);
                }}
            />
        </Layout >
    );
};

export default ClientProfile;
