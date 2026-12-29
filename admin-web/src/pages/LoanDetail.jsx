import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Layout from '../components/Layout';
import api from '../api';
import {
    FiArrowLeft, FiCheckCircle, FiXCircle, FiDollarSign,
    FiCalendar, FiClock, FiFileText, FiInfo, FiShield,
    FiActivity, FiTarget, FiUser, FiAlertCircle, FiAlertTriangle,
    FiPrinter, FiUploadCloud, FiImage, FiLock, FiX,
    FiCheck, FiPhone, FiMapPin, FiCreditCard, FiTrendingUp,
    FiBriefcase, FiLayers, FiRefreshCw, FiPercent,
    FiEdit3, FiPaperclip, FiExternalLink, FiEye, FiDownload
} from 'react-icons/fi';
import ContractViewer from '../components/ContractViewer.jsx';
import ConfidenceIndicator from '../components/ConfidenceIndicator.jsx';
import Modal from '../components/Modal.jsx';
import SecureDocumentPreview from '../components/SecureDocumentPreview.jsx';

// Utilitários de formatação e localização Moçambique
const formatCurrency = (val) => {
    if (val === null || val === undefined || isNaN(val)) return '0,00 MT';
    return Number(val).toLocaleString('pt-MZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' MT';
};

const formatDate = (dateStr) => {
    if (!dateStr) return '---';
    try {
        const d = new Date(dateStr);
        if (isNaN(d.getTime())) return '---';
        const day = String(d.getDate()).padStart(2, '0');
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const year = d.getFullYear();
        return `${day}/${month}/${year}`;
    } catch {
        return '---';
    }
};

const formatDateTime = (dateStr) => {
    if (!dateStr) return '---';
    try {
        const d = new Date(dateStr);
        if (isNaN(d.getTime())) return '---';
        const day = String(d.getDate()).padStart(2, '0');
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const year = d.getFullYear();
        const hours = String(d.getHours()).padStart(2, '0');
        const minutes = String(d.getMinutes()).padStart(2, '0');
        return `${day}/${month}/${year} às ${hours}:${minutes}`;
    } catch {
        return '---';
    }
};

// Dicionários em Português
const STATUS_CONFIG = {
    pending: { label: 'Pendente', bg: '#fef3c7', text: '#b45309', border: '#fde68a' },
    submission: { label: 'Submissão', bg: '#fef3c7', text: '#b45309', border: '#fde68a' },
    submitted: { label: 'Submetido', bg: '#e0f2fe', text: '#0369a1', border: '#bae6fd' },
    under_review: { label: 'Em Análise', bg: '#e0f2fe', text: '#0369a1', border: '#bae6fd' },
    under_analysis: { label: 'Em Análise', bg: '#e0f2fe', text: '#0369a1', border: '#bae6fd' },
    waiting_documents: { label: 'Aguarda Documentos', bg: '#fff7ed', text: '#c2410c', border: '#fdba74' },
    awaiting_correction: { label: 'Aguarda Correcção', bg: '#fff7ed', text: '#c2410c', border: '#fdba74' },
    recommended: { label: 'Conforme / Recomendado', bg: '#ccfbf1', text: '#0f766e', border: '#5eead4' },
    approved: { label: 'Aprovado', bg: '#ecfdf5', text: '#047857', border: '#a7f3d0' },
    awaiting_disbursement: { label: 'Aguardando Desembolso', bg: '#fef3c7', text: '#b45309', border: '#fde68a' },
    disbursed: { label: 'Desembolsado', bg: '#ecfdf5', text: '#047857', border: '#a7f3d0' },
    active: { label: 'Activo', bg: '#ecfdf5', text: '#047857', border: '#a7f3d0' },
    completed: { label: 'Concluído', bg: '#f1f5f9', text: '#475569', border: '#cbd5e1' },
    paid: { label: 'Liquidado', bg: '#ecfdf5', text: '#047857', border: '#a7f3d0' },
    overdue: { label: 'Em Atraso', bg: '#fef2f2', text: '#b91c1c', border: '#fecaca' },
    rejected: { label: 'Rejeitado', bg: '#fef2f2', text: '#b91c1c', border: '#fecaca' },
    cancelled: { label: 'Cancelado', bg: '#f1f5f9', text: '#64748b', border: '#e2e8f0' }
};

const STAGE_LABELS = {
    simulation: 'Simulação de Crédito',
    submission: 'Submissão de Documentos',
    under_analysis: 'Análise de Risco',
    analysis: 'Análise de Risco',
    awaiting_correction: 'Aguarda Correcção',
    recommendation: 'Parecer Técnico',
    committee: 'Comitê de Decisão',
    approval: 'Aprovação de Crédito',
    awaiting_disbursement: 'Aguardando Desembolso',
    disbursed: 'Desembolsado & Em Carteira',
    active: 'Em Amortização',
    completed: 'Processo Concluído',
    rejected: 'Processo Rejeitado'
};

const RISK_CONFIG = {
    low: { label: 'Baixo', color: '#10b981', bg: '#ecfdf5', border: '#a7f3d0' },
    medium: { label: 'Moderado', color: '#f59e0b', bg: '#fffbeb', border: '#fde68a' },
    moderate: { label: 'Moderado', color: '#f59e0b', bg: '#fffbeb', border: '#fde68a' },
    high: { label: 'Elevado', color: '#f97316', bg: '#fff7ed', border: '#fed7aa' },
    critical: { label: 'Crítico', color: '#ef4444', bg: '#fef2f2', border: '#fecaca' }
};

const COLLATERAL_TYPE_LABELS = {
    vehicle: 'Veículo',
    real_estate: 'Imóvel',
    guarantor: 'Fiador',
    equipment: 'Equipamento',
    other: 'Outro Bem'
};

const PERIODICITY_LABELS = {
    monthly: 'Mensal',
    biweekly: 'Quinzenal',
    weekly: 'Semanal',
    daily: 'Diário'
};

const TIMELINE_ACTION_LABELS = {
    submitted: 'Solicitação Submetida',
    submission: 'Solicitação Submetida',
    created: 'Registo Criado',
    analysis_started: 'Análise Iniciada',
    analyzed: 'Análise Técnica Registada',
    under_analysis: 'Análise de Risco Iniciada',
    correction_requested: 'Correcção Solicitada',
    correction_applied: 'Correcção Registada',
    recommended: 'Recomendação Registada',
    recommended_approval: 'Declarado Conforme (Recomendado para Aprovação)',
    recommended_rejection: 'Parecer Não Conforme (Recomendado para Rejeição)',
    approved: 'Crédito Aprovado',
    rejected: 'Solicitação Rejeitada',
    awaiting_disbursement: 'Aguardando Desembolso',
    disbursement_requested: 'Desembolso Solicitado',
    disbursed: 'Crédito Desembolsado',
    disbursement_approved: 'Desembolso Autorizado',
    payment_received: 'Pagamento Recebido',
    completed: 'Processo Concluído',
    restructured: 'Crédito Reestruturado',
    liquidated: 'Liquidação Antecipada Efetuada'
};

const DISBURSEMENT_CHANNELS = [
    { value: 'mpesa', label: 'M-Pesa', badge: 'Carteira Móvel', color: '#e11d48' },
    { value: 'emola', label: 'e-Mola', badge: 'Carteira Móvel', color: '#ea580c' },
    { value: 'mkesh', label: 'mKesh', badge: 'Carteira Móvel', color: '#16a34a' },
    { value: 'visa', label: 'VISA', badge: 'Cartão / Banco', color: '#1d4ed8' },
    { value: 'bank_transfer', label: 'Transferência Bancária', badge: 'NIB / Conta', color: '#0284c7' },
    { value: 'cash', label: 'Dinheiro', badge: 'Numerário', color: '#475569' }
];

const DISBURSEMENT_CHANNEL_MAP = Object.fromEntries(
    DISBURSEMENT_CHANNELS.map((c) => [c.value, c.label])
);

const LoanDetail = () => {
    const { user, hasPermission } = useAuth();
    const { id } = useParams();
    const navigate = useNavigate();

    // Dados do empréstimo
    const [loan, setLoan] = useState(null);
    const [loanPermissions, setLoanPermissions] = useState(null);
    const [identityEligibility, setIdentityEligibility] = useState(null);
    const [identityActionLoading, setIdentityActionLoading] = useState(false);
    const [loading, setLoading] = useState(true);

    // Modais de ação em português
    const [feedbackModal, setFeedbackModal] = useState({ isOpen: false, title: '', message: '', type: 'success' });
    const [analyzeModalOpen, setAnalyzeModalOpen] = useState(false);
    const [analysisNotes, setAnalysisNotes] = useState('');
    const [recommendModalOpen, setRecommendModalOpen] = useState(false);
    const [recommendDecision, setRecommendDecision] = useState('approve');
    const [recommendComment, setRecommendComment] = useState('');
    const [approveModalOpen, setApproveModalOpen] = useState(false);
    const [rejectModalOpen, setRejectModalOpen] = useState(false);
    const [rejectionReason, setRejectionReason] = useState('');
    const [disburseModalOpen, setDisburseModalOpen] = useState(false);
    const [authorizeDisburseModalOpen, setAuthorizeDisburseModalOpen] = useState(false);
    const [disbursementMethod, setDisbursementMethod] = useState('mpesa');
    const [disbursementAccount, setDisbursementAccount] = useState('');
    const [useAutomatedMpesa, setUseAutomatedMpesa] = useState(false);
    const [disbursementReference, setDisbursementReference] = useState('');
    const [disbursementNotes, setDisbursementNotes] = useState('');
    const [disbursementProofFile, setDisbursementProofFile] = useState(null);
    const [proofViewerOpen, setProofViewerOpen] = useState(false);
    const [proofBlobUrl, setProofBlobUrl] = useState(null);
    const [proofMimeType, setProofMimeType] = useState('');
    const [proofLoading, setProofLoading] = useState(false);
    const [paymentModal, setPaymentModal] = useState({ isOpen: false, installment: null, amount: 0, method: 'mpesa', transactionRef: '', processing: false });
    const [previewPhotoUrl, setPreviewPhotoUrl] = useState(null);
    const [actionLoading, setActionLoading] = useState(false);
    const [uploadingCollateralId, setUploadingCollateralId] = useState(null);
    const [cashBalance, setCashBalance] = useState(null);
    const [loadingCashBalance, setLoadingCashBalance] = useState(false);

    // Modais e estados de Pedido e Registo de Correcção
    const [requestCorrectionModalOpen, setRequestCorrectionModalOpen] = useState(false);
    const [correctionReqReason, setCorrectionReqReason] = useState('');
    const [correctionReqDeadline, setCorrectionReqDeadline] = useState(() => {
        const d = new Date();
        d.setDate(d.getDate() + 3);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
    });
    const [applyCorrectionModalOpen, setApplyCorrectionModalOpen] = useState(false);
    const [correctionForm, setCorrectionForm] = useState({
        amount: '',
        interestRate: '',
        term: '',
        periodicity: 'monthly',
        firstDueDate: '',
        endDate: '',
        purpose: '',
        notes: '',
        collateral: [],
        reason: '',
        evidenceFile: null,
        clientConfirmed: false,
        clientConfirmationNote: ''
    });

    const collateralFileInputRefs = useRef({});

    const fetchCashBalance = useCallback(async () => {
        try {
            setLoadingCashBalance(true);
            const res = await api.get('/credits/cash-balance');
            if (res.data?.success && res.data.data?.balance !== undefined) {
                setCashBalance(Number(res.data.data.balance));
            } else {
                const fallback = await api.get('/cashflow/balance');
                if (fallback.data?.success && fallback.data.data?.balance !== undefined) {
                    setCashBalance(Number(fallback.data.data.balance));
                }
            }
        } catch (error) {
            console.warn('Erro ao consultar saldo de caixa via /credits/cash-balance, a tentar fallback:', error);
            try {
                const fallback = await api.get('/cashflow/balance');
                if (fallback.data?.success && fallback.data.data?.balance !== undefined) {
                    setCashBalance(Number(fallback.data.data.balance));
                }
            } catch (fbErr) {
                console.error('Fallback de saldo de caixa também falhou:', fbErr);
            }
        } finally {
            setLoadingCashBalance(false);
        }
    }, []);

    const fetchLoanDetails = useCallback(async (silent = false) => {
        if (!silent) setLoading(true);
        try {
            const res = await api.get(`/credits/${id}?_t=${Date.now()}`);
            if (res.data?.success) {
                setLoan(res.data.data.credit);
                if (res.data.data?.permissions) {
                    setLoanPermissions(res.data.data.permissions);
                }
                if (res.data.data?.identityEligibility) {
                    setIdentityEligibility(res.data.data.identityEligibility);
                }
            }
        } catch (error) {
            console.error("Erro ao carregar detalhes do crédito:", error);
        } finally {
            if (!silent) setLoading(false);
        }
    }, [id]);

    useEffect(() => {
        fetchLoanDetails();
        fetchCashBalance();
    }, [fetchLoanDetails, fetchCashBalance]);

    const handleIdentityPairDecision = async (status) => {
        const clientId = loan?.client?._id || loan?.client;
        if (!clientId) return;
        let reason = '';
        if (status === 'rejected') {
            reason = window.prompt(
                'Motivo da inelegibilidade (fotos diferentes):',
                'A foto do cliente (Selfie) não corresponde à foto do documento de identificação (BI). Cliente não elegível para crédito.'
            );
            if (!reason) return;
        }
        setIdentityActionLoading(true);
        try {
            const res = await api.put(`/documents/verify-identity-pair/${clientId}`, {
                status,
                reason,
                requireBoth: status === 'approved'
            });
            if (res.data?.success) {
                setFeedbackModal({
                    isOpen: true,
                    title: status === 'approved' ? 'Fotos Validadas (Elegível)' : 'Cliente Não Elegível',
                    message: res.data.message || 'Estado de validação facial actualizado.',
                    type: status === 'approved' ? 'success' : 'error'
                });
                await fetchLoanDetails(true);
            }
        } catch (err) {
            setFeedbackModal({
                isOpen: true,
                title: 'Erro na Validação Facial',
                message: err.response?.data?.message || 'Não foi possível actualizar a validação BI ↔ Selfie.',
                type: 'error'
            });
        } finally {
            setIdentityActionLoading(false);
        }
    };

    // Handlers de Ações com Validações
    const handleConfirmAnalyze = async () => {
        setActionLoading(true);
        try {
            const res = await api.put(`/credits/${id}/analyze`, { riskNotes: analysisNotes });
            if (res.data?.success) {
                setLoan(res.data.data.credit);
                if (res.data.data?.permissions) setLoanPermissions(res.data.data.permissions);
                setAnalyzeModalOpen(false);
                setAnalysisNotes('');
                setFeedbackModal({
                    isOpen: true,
                    title: 'Análise Iniciada com Sucesso',
                    message: 'O crédito foi colocado em análise técnica pela equipa de risco.',
                    type: 'success'
                });
            }
        } catch (error) {
            setFeedbackModal({
                isOpen: true,
                title: 'Erro ao Iniciar Análise',
                message: error.response?.data?.message || 'Não foi possível registar o início da análise.',
                type: 'error'
            });
        } finally {
            setActionLoading(false);
        }
    };

    const handleConfirmRecommend = async () => {
        setActionLoading(true);
        try {
            const res = await api.put(`/credits/${id}/recommend`, {
                recommendation: recommendDecision,
                comment: recommendComment.trim()
            });
            if (res.data?.success) {
                setLoan(res.data.data.credit);
                if (res.data.data?.permissions) setLoanPermissions(res.data.data.permissions);
                setRecommendModalOpen(false);
                setRecommendComment('');
                setRecommendDecision('approve');
                setFeedbackModal({
                    isOpen: true,
                    title: recommendDecision === 'reject' ? 'Parecer Não Conforme Registado' : 'Processo Declarado Conforme',
                    message: res.data.message || 'O parecer técnico de conformidade foi registado no processo.',
                    type: 'success'
                });
            }
        } catch (error) {
            setRecommendModalOpen(false);
            setFeedbackModal({
                isOpen: true,
                title: 'Erro ao Registar Parecer',
                message: error.response?.data?.message || 'Não foi possível registar o parecer de conformidade.',
                type: 'error'
            });
            fetchLoanDetails(true);
        } finally {
            setActionLoading(false);
        }
    };

    const handleConfirmApprove = async () => {
        setActionLoading(true);
        try {
            const res = await api.put(`/credits/${id}/approve`);
            if (res.data?.success) {
                setLoan(res.data.data.credit);
                if (res.data.data?.permissions) setLoanPermissions(res.data.data.permissions);
                setApproveModalOpen(false);
                setFeedbackModal({
                    isOpen: true,
                    title: 'Crédito Aprovado com Sucesso!',
                    message: 'A proposta foi aprovada e o plano de pagamentos foi gerado.',
                    type: 'success'
                });
            }
        } catch (error) {
            console.error("Erro ao aprovar crédito:", error);
            const errorMsg = error.response?.data?.message || 'Ocorreu um erro ao aprovar a solicitação.';
            setApproveModalOpen(false);
            setFeedbackModal({
                isOpen: true,
                title: 'Atenção na Aprovação',
                message: errorMsg,
                type: 'error'
            });
            fetchLoanDetails(true);
        } finally {
            setActionLoading(false);
        }
    };

    const handleConfirmReject = async () => {
        if (!rejectionReason.trim()) {
            alert("Por favor forneça uma justificação clara para a rejeição.");
            return;
        }

        setActionLoading(true);
        try {
            const res = await api.put(`/credits/${id}/reject`, { reason: rejectionReason.trim() });
            if (res.data?.success) {
                setLoan(res.data.data.credit);
                if (res.data.data?.permissions) setLoanPermissions(res.data.data.permissions);
                setRejectModalOpen(false);
                setRejectionReason('');
                setFeedbackModal({
                    isOpen: true,
                    title: 'Solicitação Rejeitada',
                    message: 'O processo de crédito foi formalmente rejeitado e o requerente notificado.',
                    type: 'success'
                });
            }
        } catch (error) {
            setFeedbackModal({
                isOpen: true,
                title: 'Erro na Rejeição',
                message: error.response?.data?.message || 'Não foi possível rejeitar o crédito.',
                type: 'error'
            });
            fetchLoanDetails(true);
        } finally {
            setActionLoading(false);
        }
    };

    const toInputDate = (val) => {
        if (!val) return '';
        const d = new Date(val);
        if (isNaN(d.getTime())) return '';
        return d.toISOString().slice(0, 10);
    };

    const getLocalTodayISO = () => {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };

    const openApplyCorrectionModal = () => {
        if (!loan) return;
        const firstInstDate = (loan.installments && loan.installments[0]?.dueDate) ? loan.installments[0].dueDate : '';
        setCorrectionForm({
            amount: loan.amount !== undefined && loan.amount !== null ? String(loan.amount) : '',
            interestRate: loan.interestRate !== undefined && loan.interestRate !== null ? String(loan.interestRate) : '',
            term: loan.term !== undefined && loan.term !== null ? String(loan.term) : '',
            periodicity: loan.periodicity || 'monthly',
            firstDueDate: toInputDate(loan.firstDueDate || firstInstDate),
            endDate: toInputDate(loan.endDate),
            purpose: loan.purpose || '',
            notes: loan.notes || '',
            collateral: Array.isArray(loan.collateral)
                ? loan.collateral.map((c) => ({
                    _id: c._id,
                    type: c.type || 'other',
                    description: c.description || '',
                    value: c.value !== undefined && c.value !== null ? String(c.value) : ''
                }))
                : [],
            reason: loan.status === 'awaiting_correction' && loan.correctionRequest?.reason
                ? `Correcção em resposta ao pedido: ${loan.correctionRequest.reason}`
                : '',
            evidenceFile: null,
            clientConfirmed: false,
            clientConfirmationNote: ''
        });
        setApplyCorrectionModalOpen(true);
    };

    const computeCorrectionDiff = (currentLoan, form) => {
        if (!currentLoan) return { changes: [], hasFinancialChanges: false };
        const changes = [];
        let hasFinancialChanges = false;

        if (form.amount !== '' && Number(form.amount) !== Number(currentLoan.amount)) {
            changes.push({
                label: 'Valor do Crédito',
                oldVal: formatCurrency(currentLoan.amount),
                newVal: formatCurrency(form.amount),
                isFinancial: true
            });
            hasFinancialChanges = true;
        }
        if (form.interestRate !== '' && Number(form.interestRate) !== Number(currentLoan.interestRate)) {
            changes.push({
                label: 'Taxa de Juros',
                oldVal: `${currentLoan.interestRate}%`,
                newVal: `${form.interestRate}%`,
                isFinancial: true
            });
            hasFinancialChanges = true;
        }
        if (form.term !== '' && parseInt(form.term, 10) !== Number(currentLoan.term)) {
            changes.push({
                label: 'Prazo Total',
                oldVal: `${currentLoan.term} períodos`,
                newVal: `${form.term} períodos`,
                isFinancial: true
            });
            hasFinancialChanges = true;
        }
        if (form.periodicity && form.periodicity !== (currentLoan.periodicity || 'monthly')) {
            changes.push({
                label: 'Periodicidade de Pagamento',
                oldVal: PERIODICITY_LABELS[currentLoan.periodicity] || currentLoan.periodicity,
                newVal: PERIODICITY_LABELS[form.periodicity] || form.periodicity,
                isFinancial: true
            });
            hasFinancialChanges = true;
        }

        const existingFirstDue = toInputDate(currentLoan.firstDueDate);
        if (form.firstDueDate && form.firstDueDate !== existingFirstDue) {
            changes.push({
                label: 'Data do Primeiro Vencimento',
                oldVal: currentLoan.firstDueDate ? formatDate(currentLoan.firstDueDate) : 'Não definida',
                newVal: formatDate(form.firstDueDate),
                isFinancial: true
            });
            hasFinancialChanges = true;
        }

        const existingEnd = toInputDate(currentLoan.endDate);
        if (form.endDate && form.endDate !== existingEnd) {
            changes.push({
                label: 'Data Prevista de Liquidação',
                oldVal: currentLoan.endDate ? formatDate(currentLoan.endDate) : 'Não definida',
                newVal: formatDate(form.endDate),
                isFinancial: true
            });
            hasFinancialChanges = true;
        }

        if (form.purpose.trim() && form.purpose.trim() !== (currentLoan.purpose || '').trim()) {
            changes.push({
                label: 'Finalidade do Crédito',
                oldVal: currentLoan.purpose || 'Não especificada',
                newVal: form.purpose.trim(),
                isFinancial: false
            });
        }

        if (form.notes.trim() !== (currentLoan.notes || '').trim()) {
            changes.push({
                label: 'Observações do Processo',
                oldVal: (currentLoan.notes || '').trim() || 'Sem observações',
                newVal: form.notes.trim() || 'Sem observações',
                isFinancial: false
            });
        }

        const origCollaterals = Array.isArray(currentLoan.collateral) ? currentLoan.collateral : [];
        (form.collateral || []).forEach((item, idx) => {
            const orig = origCollaterals[idx] || {};
            const prefix = `Garantia #${idx + 1}`;
            if ((item.type || 'other') !== (orig.type || 'other')) {
                changes.push({
                    label: `${prefix} (Tipo)`,
                    oldVal: COLLATERAL_TYPE_LABELS[orig.type] || orig.type || 'Não definido',
                    newVal: COLLATERAL_TYPE_LABELS[item.type] || item.type,
                    isFinancial: false
                });
            }
            if ((item.description || '').trim() !== (orig.description || '').trim()) {
                changes.push({
                    label: `${prefix} (Descrição)`,
                    oldVal: (orig.description || '').trim() || 'Sem descrição detalhada',
                    newVal: (item.description || '').trim() || 'Sem descrição detalhada',
                    isFinancial: false
                });
            }
            if (item.value !== '' && Number(item.value) !== Number(orig.value || 0)) {
                changes.push({
                    label: `${prefix} (Valor Estimado)`,
                    oldVal: formatCurrency(orig.value || 0),
                    newVal: formatCurrency(item.value),
                    isFinancial: false
                });
            }
        });

        return { changes, hasFinancialChanges };
    };

    const handleConfirmRequestCorrection = async () => {
        if (!correctionReqReason.trim() || !correctionReqDeadline) return;
        setActionLoading(true);
        try {
            const res = await api.put(`/credits/${id}/request-correction`, {
                reason: correctionReqReason.trim(),
                deadline: correctionReqDeadline
            });
            if (res.data?.success) {
                setLoan(res.data.data.credit);
                if (res.data.data?.permissions) setLoanPermissions(res.data.data.permissions);
                setRequestCorrectionModalOpen(false);
                setCorrectionReqReason('');
                setFeedbackModal({
                    isOpen: true,
                    title: 'Pedido de Correcção Registado',
                    message: 'O processo passou para o estado "Aguarda Correcção" e foi registado no Histórico do Processo.',
                    type: 'success'
                });
            }
        } catch (error) {
            setFeedbackModal({
                isOpen: true,
                title: 'Erro ao Solicitar Correcção',
                message: error.response?.data?.message || 'Não foi possível registar o pedido de correcção.',
                type: 'error'
            });
            fetchLoanDetails(true);
        } finally {
            setActionLoading(false);
        }
    };

    const handleConfirmApplyCorrection = async (e) => {
        if (e) e.preventDefault();
        setActionLoading(true);
        try {
            const formData = new FormData();
            formData.append('reason', correctionForm.reason.trim());
            formData.append('clientConfirmed', String(Boolean(correctionForm.clientConfirmed)));
            if (correctionForm.clientConfirmationNote.trim()) {
                formData.append('clientConfirmationNote', correctionForm.clientConfirmationNote.trim());
            }
            if (correctionForm.amount !== '') formData.append('amount', correctionForm.amount);
            if (correctionForm.interestRate !== '') formData.append('interestRate', correctionForm.interestRate);
            if (correctionForm.term !== '') formData.append('term', correctionForm.term);
            if (correctionForm.periodicity) formData.append('periodicity', correctionForm.periodicity);
            if (correctionForm.firstDueDate) formData.append('firstDueDate', correctionForm.firstDueDate);
            if (correctionForm.endDate) formData.append('endDate', correctionForm.endDate);
            if (correctionForm.purpose.trim()) formData.append('purpose', correctionForm.purpose.trim());
            formData.append('notes', correctionForm.notes.trim());

            if (Array.isArray(correctionForm.collateral) && correctionForm.collateral.length > 0) {
                formData.append(
                    'collateral',
                    JSON.stringify(
                        correctionForm.collateral.map((c) => ({
                            _id: c._id,
                            type: c.type,
                            description: c.description,
                            value: c.value !== '' ? Number(c.value) : 0
                        }))
                    )
                );
            }

            if (correctionForm.evidenceFile) {
                formData.append('evidence', correctionForm.evidenceFile);
            }

            const res = await api.put(`/credits/${id}/apply-correction`, formData, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });
            if (res.data?.success) {
                setLoan(res.data.data.credit);
                if (res.data.data?.permissions) setLoanPermissions(res.data.data.permissions);
                setApplyCorrectionModalOpen(false);
                setFeedbackModal({
                    isOpen: true,
                    title: 'Correcção Registada com Sucesso',
                    message: 'As alterações e a respetiva auditoria foram gravadas no Histórico do Processo.',
                    type: 'success'
                });
            }
        } catch (error) {
            setFeedbackModal({
                isOpen: true,
                title: 'Erro ao Registar Correcção',
                message: error.response?.data?.message || 'Não foi possível aplicar a correcção ao processo.',
                type: 'error'
            });
            fetchLoanDetails(true);
        } finally {
            setActionLoading(false);
        }
    };

    const openDisburseModal = () => {
        fetchCashBalance();
        setDisbursementMethod(loan?.disbursementMethod || 'mpesa');
        setDisbursementAccount(loan?.disbursementAccount || loan?.bankDetails?.accountNumber || loan?.client?.phone || '');
        setDisbursementReference(loan?.disbursementProof?.reference || '');
        setDisbursementNotes(loan?.disbursementProof?.notes || '');
        setDisbursementProofFile(null);
        setDisburseModalOpen(true);
    };

    const openAuthorizeDisburseModal = () => {
        fetchCashBalance();
        const prefMethod = loan?.disbursementMethod || 'mpesa';
        setDisbursementMethod(prefMethod);
        setDisbursementAccount(loan?.disbursementAccount || loan?.bankDetails?.accountNumber || loan?.client?.phone || '');
        setUseAutomatedMpesa(prefMethod === 'mpesa' && Boolean(loanPermissions?.mpesaB2cConfigured));
        setDisbursementReference(loan?.disbursementProof?.reference || '');
        setDisbursementNotes(loan?.disbursementProof?.notes || '');
        setDisbursementProofFile(null);
        setAuthorizeDisburseModalOpen(true);
    };

    const handleOpenDisbursementProof = async () => {
        setProofViewerOpen(true);
        setProofLoading(true);
        if (proofBlobUrl) {
            URL.revokeObjectURL(proofBlobUrl);
            setProofBlobUrl(null);
        }
        try {
            const res = await api.get(`/credits/${id}/disbursement-proof`, { responseType: 'blob' });
            const mime = res.headers?.['content-type'] || res.data?.type || loan?.disbursementProof?.mimeType || 'application/octet-stream';
            const url = URL.createObjectURL(res.data);
            setProofMimeType(mime);
            setProofBlobUrl(url);
        } catch (error) {
            setProofViewerOpen(false);
            setFeedbackModal({
                isOpen: true,
                title: 'Erro ao Carregar Comprovativo',
                message: error.response?.data?.message || 'Não foi possível abrir o comprovativo de desembolso.',
                type: 'error'
            });
        } finally {
            setProofLoading(false);
        }
    };

    const handleCloseDisbursementProof = () => {
        if (proofBlobUrl) {
            URL.revokeObjectURL(proofBlobUrl);
        }
        setProofBlobUrl(null);
        setProofMimeType('');
        setProofViewerOpen(false);
    };

    const handleConfirmDisburse = async () => {
        setActionLoading(true);
        try {
            const formData = new FormData();
            formData.append('disbursementMethod', disbursementMethod || 'mpesa');
            if (disbursementAccount.trim()) formData.append('disbursementAccount', disbursementAccount.trim());
            if (disbursementReference.trim()) formData.append('disbursementReference', disbursementReference.trim());
            if (disbursementNotes.trim()) formData.append('disbursementNotes', disbursementNotes.trim());
            if (disbursementProofFile) formData.append('proof', disbursementProofFile);

            const res = await api.put(`/credits/${id}/disburse`, formData);
            if (res.data?.success) {
                setLoan(res.data.data.credit);
                if (res.data.data?.permissions) setLoanPermissions(res.data.data.permissions);
                setDisburseModalOpen(false);
                setDisbursementProofFile(null);
                setFeedbackModal({
                    isOpen: true,
                    title: 'Pedido de Desembolso Registado',
                    message: res.data.message || 'O pedido de desembolso aguarda autorização para conclusão.',
                    type: 'success'
                });
            }
        } catch (error) {
            setFeedbackModal({
                isOpen: true,
                title: 'Erro no Desembolso',
                message: error.response?.data?.message || 'Falha ao processar o desembolso.',
                type: 'error'
            });
        } finally {
            setActionLoading(false);
        }
    };

    const handleApproveDisbursement = async () => {
        setActionLoading(true);
        try {
            const formData = new FormData();
            const chosenMethod = disbursementMethod || loan?.disbursementMethod || 'mpesa';
            formData.append('disbursementMethod', chosenMethod);
            formData.append('useAutomatedMpesa', chosenMethod === 'mpesa' && useAutomatedMpesa ? 'true' : 'false');
            if (disbursementAccount.trim()) formData.append('disbursementAccount', disbursementAccount.trim());
            if (disbursementReference.trim()) formData.append('disbursementReference', disbursementReference.trim());
            if (disbursementNotes.trim()) formData.append('disbursementNotes', disbursementNotes.trim());
            if (disbursementProofFile) formData.append('proof', disbursementProofFile);

            const res = await api.put(`/credits/${id}/approve-disbursement`, formData);
            if (res.data?.success) {
                setLoan(res.data.data.credit);
                if (res.data.data?.permissions) setLoanPermissions(res.data.data.permissions);
                setAuthorizeDisburseModalOpen(false);
                setDisbursementProofFile(null);
                setFeedbackModal({
                    isOpen: true,
                    title: 'Desembolso Autorizado!',
                    message: res.data.message || 'O desembolso foi concluído com sucesso e o comprovativo ficou registado no histórico.',
                    type: 'success'
                });
            }
        } catch (error) {
            setFeedbackModal({
                isOpen: true,
                title: 'Erro na Autorização',
                message: error.response?.data?.message || 'Acesso negado ou erro ao autorizar o desembolso.',
                type: 'error'
            });
        } finally {
            setActionLoading(false);
        }
    };

    const handleUploadCollateralPhoto = async (e, collateralId) => {
        const file = e.target.files[0];
        if (!file) return;

        const formData = new FormData();
        formData.append('photo', file);

        setUploadingCollateralId(collateralId);
        try {
            const res = await api.post(`/credits/${id}/collateral/${collateralId}/photo`, formData, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });
            if (res.data?.success) {
                setFeedbackModal({
                    isOpen: true,
                    title: 'Fotografia Anexada',
                    message: 'A fotografia da garantia foi carregada com sucesso.',
                    type: 'success'
                });
                fetchLoanDetails(true);
            }
        } catch (error) {
            console.error("Erro ao carregar fotografia:", error);
            setFeedbackModal({
                isOpen: true,
                title: 'Erro no Carregamento',
                message: error.response?.data?.message || 'Falha ao carregar a imagem da garantia.',
                type: 'error'
            });
        } finally {
            setUploadingCollateralId(null);
        }
    };

    const handleProcessPayment = async (e) => {
        e.preventDefault();
        setPaymentModal(prev => ({ ...prev, processing: true }));

        try {
            const res = await api.post('/payments', {
                creditId: id,
                installmentId: paymentModal.installment?._id,
                amount: parseFloat(paymentModal.amount),
                paymentMethod: paymentModal.method,
                transactionId: paymentModal.transactionRef || `ADM-${Date.now()}`
            });

            if (res.data?.success) {
                setPaymentModal({ isOpen: false, installment: null, amount: 0, method: 'mpesa', transactionRef: '', processing: false });
                setFeedbackModal({
                    isOpen: true,
                    title: 'Pagamento Registado com Sucesso',
                    message: 'O pagamento foi processado, a prestação amortizada e o saldo atualizado.',
                    type: 'success'
                });
                fetchLoanDetails(true);
            }
        } catch (error) {
            console.error("Erro ao processar pagamento:", error);
            setFeedbackModal({
                isOpen: true,
                title: 'Erro ao Processar Pagamento',
                message: error.response?.data?.message || 'Não foi possível registar o pagamento.',
                type: 'error'
            });
        } finally {
            setPaymentModal(prev => ({ ...prev, processing: false }));
        }
    };

    if (loading) {
        return (
            <Layout>
                <div className="ld-loading-container">
                    <FiRefreshCw className="ld-spin" size={28} color="#0284c7" />
                    <span>A carregar detalhes do empréstimo...</span>
                </div>
            </Layout>
        );
    }

    if (!loan) {
        return (
            <Layout>
                <div className="ld-not-found-card">
                    <FiAlertCircle size={42} color="#ef4444" />
                    <h2>Empréstimo Não Encontrado</h2>
                    <p>O identificador fornecido não corresponde a nenhum registo ativo no sistema.</p>
                    <button onClick={() => navigate('/loans')} className="ld-btn-back">
                        <FiArrowLeft /> Voltar à Lista de Empréstimos
                    </button>
                </div>
            </Layout>
        );
    }

    // Informações derivadas e formatadas
    const protocolCode = loan.loanNumber || `LOAN-${(loan._id || '').slice(-8).toUpperCase()}`;
    const statusInfo = STATUS_CONFIG[loan.status] || { label: loan.status, bg: '#f1f5f9', text: '#475569', border: '#cbd5e1' };
    const stageLabel = STAGE_LABELS[loan.currentStage] || loan.currentStage || 'Em Avaliação';
    const riskInfo = RISK_CONFIG[loan.riskCategory] || RISK_CONFIG.medium;
    const periodicityText = PERIODICITY_LABELS[loan.periodicity] || 'Mensal';

    const hasPopulatedInstallments = loan.installments && loan.installments.length > 0 && typeof loan.installments[0] === 'object';
    const finalDueDate = loan.endDate 
        ? formatDate(loan.endDate) 
        : (hasPopulatedInstallments ? formatDate(loan.installments[loan.installments.length - 1].dueDate) : '---');

    const firstDueDate = loan.firstDueDate
        ? formatDate(loan.firstDueDate)
        : (hasPopulatedInstallments ? formatDate(loan.installments[0].dueDate) : '---');
    const regularInstallmentAmount = hasPopulatedInstallments ? (loan.installments[0].totalAmount || loan.installments[0].amount) : 0;

    const canRequestOrApplyCorrection =
        hasPermission('creditos.analyze') ||
        hasPermission('creditos.approve') ||
        ['owner', 'manager', 'admin', 'super_admin', 'supervisor', 'analyst', 'approver'].includes(user?.role);

    const isPreApprovalStatus = ['pending', 'submitted', 'under_analysis', 'under_review', 'waiting_documents', 'recommended'].includes(loan.status);

    const getIdStr = (val) => {
        if (!val) return '';
        if (typeof val === 'object' && val._id) return String(val._id);
        return String(val);
    };
    const currentUserId = getIdStr(user);
    const isMakerFallback = Boolean(
        currentUserId && (
            getIdStr(loan.createdBy) === currentUserId ||
            getIdStr(loan.agent) === currentUserId ||
            getIdStr(loan.makerChecker?.analyzedBy) === currentUserId ||
            getIdStr(loan.analyzedBy) === currentUserId
        )
    );
    const isApprovalSegregated = loanPermissions
        ? Boolean(loanPermissions.approvalBlockedBySegregation)
        : (isMakerFallback && !['super_admin', 'owner'].includes(user?.role));

    const isDisbursementSegregated = loanPermissions
        ? Boolean(loanPermissions.disbursementBlockedBySegregation)
        : (Boolean(currentUserId && getIdStr(loan.makerChecker?.requestedBy) === currentUserId) && !['super_admin', 'owner'].includes(user?.role));

    const canDeclareConforme =
        isPreApprovalStatus &&
        loan.status !== 'recommended' &&
        (loanPermissions ? Boolean(loanPermissions.canRecommend) : hasPermission('creditos.recommend'));

    const isIdentityBlocked = Boolean(identityEligibility && !identityEligibility.eligible);
    const isIdentityMismatch = identityEligibility?.status === 'mismatch';

    const isCorrectionDeadlineOverdue =
        loan.status === 'awaiting_correction' &&
        loan.correctionRequest?.deadline &&
        new Date(loan.correctionRequest.deadline).setHours(23, 59, 59, 999) < Date.now();

    const { changes: correctionChanges, hasFinancialChanges: hasFinancialCorrectionChanges } = applyCorrectionModalOpen
        ? computeCorrectionDiff(loan, correctionForm)
        : { changes: [], hasFinancialChanges: false };

    return (
        <Layout>
            <div className="ld-page">
                {/* Cabeçalho da Página (Secção 4) */}
                <header className="ld-header">
                    <div className="ld-header-top">
                        <button onClick={() => navigate('/loans')} className="ld-btn-back-link">
                            <FiArrowLeft size={16} /> Voltar aos Empréstimos
                        </button>
                        <div className="ld-header-tags">
                            <span className="ld-tag-periodicity">
                                Tipo de Pagamento: {periodicityText}
                            </span>
                        </div>
                    </div>

                    <div className="ld-header-main">
                        <div>
                            <h1 className="ld-main-title">Detalhes do Empréstimo</h1>
                            <div className="ld-protocol-badge">
                                Protocolo #{protocolCode}
                            </div>
                        </div>

                        {/* Botões de Acção com Hierarquia e Permissões (Secção 5 & Ponto 6) */}
                        <div className="ld-action-buttons">
                            {/* Iniciar Análise */}
                            {hasPermission('creditos.analyze') && (loan.status === 'pending' || loan.status === 'submitted') && (
                                <button
                                    onClick={() => setAnalyzeModalOpen(true)}
                                    className="ld-btn-action ld-btn-analyze"
                                >
                                    <FiActivity size={16} /> Iniciar Análise
                                </button>
                            )}

                            {/* Solicitar Correcção (antes da aprovação) */}
                            {isPreApprovalStatus && canRequestOrApplyCorrection && (
                                <button
                                    onClick={() => setRequestCorrectionModalOpen(true)}
                                    className="ld-btn-action ld-btn-correction"
                                >
                                    <FiEdit3 size={16} /> Solicitar Correcção
                                </button>
                            )}

                            {/* Registar Correcção (quando já aguarda correcção) */}
                            {loan.status === 'awaiting_correction' && canRequestOrApplyCorrection && (
                                <button
                                    onClick={openApplyCorrectionModal}
                                    className="ld-btn-action ld-btn-correction-primary"
                                >
                                    <FiEdit3 size={16} /> Registar Correcção
                                </button>
                            )}

                            {/* Declarar Conforme / Recomendar */}
                            {canDeclareConforme && (
                                <button
                                    onClick={() => {
                                        setRecommendDecision('approve');
                                        setRecommendComment('');
                                        setRecommendModalOpen(true);
                                    }}
                                    className="ld-btn-action ld-btn-recommend"
                                    title="Emitir parecer técnico de conformidade e recomendar para aprovação"
                                >
                                    <FiShield size={16} /> Declarar Conforme
                                </button>
                            )}

                            {/* Aprovar Crédito & Rejeitar Solicitação */}
                            {(isPreApprovalStatus || loan.status === 'awaiting_correction') && (
                                <>
                                    {isPreApprovalStatus && hasPermission('creditos.approve') && (
                                        isIdentityBlocked ? (
                                            <button
                                                className="ld-btn-action ld-btn-disabled"
                                                disabled
                                                style={isIdentityMismatch ? { background: 'rgba(239,68,68,0.16)', color: '#dc2626', border: '1px solid rgba(239,68,68,0.45)', cursor: 'not-allowed' } : undefined}
                                                title={identityEligibility?.reason || 'Valide a foto do BI com a selfie do cliente antes de aprovar.'}
                                            >
                                                <FiLock size={16} /> {isIdentityMismatch ? 'Não Elegível (BI ≠ Selfie)' : 'Validar BI + Selfie Primeiro'}
                                            </button>
                                        ) : isApprovalSegregated ? (
                                            <button
                                                className="ld-btn-action ld-btn-disabled"
                                                disabled
                                                title={loanPermissions?.approvalSegregationReason || "Segregação de Funções: Não é permitido aprovar um crédito criado ou analisado por si próprio. Use 'Declarar Conforme' para encaminhar a outro aprovador."}
                                            >
                                                <FiLock size={16} /> Segregado (Maker)
                                            </button>
                                        ) : (
                                            <button
                                                onClick={() => {
                                                    fetchCashBalance();
                                                    setApproveModalOpen(true);
                                                }}
                                                className="ld-btn-action ld-btn-approve"
                                            >
                                                <FiCheckCircle size={16} /> Aprovar Crédito
                                            </button>
                                        )
                                    )}

                                    {hasPermission('creditos.reject') && (
                                        <button
                                            onClick={() => setRejectModalOpen(true)}
                                            className="ld-btn-action ld-btn-reject"
                                        >
                                            <FiXCircle size={16} /> Rejeitar Solicitação
                                        </button>
                                    )}
                                </>
                            )}

                            {/* Desembolso */}
                            {hasPermission('creditos.disburse') && loan.status === 'approved' && loan.currentStage !== 'awaiting_disbursement' && (
                                isIdentityBlocked ? (
                                    <button
                                        className="ld-btn-action ld-btn-disabled"
                                        disabled
                                        style={isIdentityMismatch ? { background: 'rgba(239,68,68,0.16)', color: '#dc2626', border: '1px solid rgba(239,68,68,0.45)', cursor: 'not-allowed' } : undefined}
                                        title={identityEligibility?.reason}
                                    >
                                        <FiLock size={16} /> {isIdentityMismatch ? 'Desembolso Bloqueado (BI ≠ Selfie)' : 'Validar BI + Selfie'}
                                    </button>
                                ) : (
                                    <button
                                        onClick={openDisburseModal}
                                        className="ld-btn-action ld-btn-disburse"
                                    >
                                        <FiDollarSign size={16} /> Efectuar Desembolso
                                    </button>
                                )
                            )}

                            {/* Autorização do Desembolso (Checker) */}
                            {loan.currentStage === 'awaiting_disbursement' && (
                                isIdentityBlocked ? (
                                    <button
                                        className="ld-btn-action ld-btn-disabled"
                                        disabled
                                        style={isIdentityMismatch ? { background: 'rgba(239,68,68,0.16)', color: '#dc2626', border: '1px solid rgba(239,68,68,0.45)', cursor: 'not-allowed' } : undefined}
                                        title={identityEligibility?.reason}
                                    >
                                        <FiLock size={16} /> {isIdentityMismatch ? 'Não Elegível (BI ≠ Selfie)' : 'Validar BI + Selfie'}
                                    </button>
                                ) : isDisbursementSegregated ? (
                                    <button className="ld-btn-action ld-btn-disabled" disabled>
                                        <FiClock size={16} /> Aguardando Autorização de Colega
                                    </button>
                                ) : (
                                    <button onClick={openAuthorizeDisburseModal} className="ld-btn-action ld-btn-approve">
                                        <FiCheckCircle size={16} /> Autorizar Desembolso (Checker)
                                    </button>
                                )
                            )}

                            {/* Ver Contrato */}
                            <button
                                type="button"
                                onClick={() => {
                                    const el = document.getElementById('loan-contract-section');
                                    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                                }}
                                className="ld-btn-action"
                                style={
                                    loan.contractStatus === 'pending_review'
                                        ? {
                                            background: 'rgba(245, 158, 11, 0.16)',
                                            border: '1px solid rgba(245, 158, 11, 0.45)',
                                            color: '#f59e0b'
                                        }
                                        : loan.contractStatus === 'rejected'
                                            ? {
                                                background: 'rgba(239, 68, 68, 0.14)',
                                                border: '1px solid rgba(239, 68, 68, 0.4)',
                                                color: '#ef4444'
                                            }
                                            : {
                                                background: 'rgba(56, 189, 248, 0.14)',
                                                border: '1px solid rgba(56, 189, 248, 0.35)',
                                                color: '#38bdf8'
                                            }
                                }
                                title="Visualizar Contrato Associado"
                            >
                                <FiFileText size={16} />{' '}
                                {loan.contractStatus === 'pending_review'
                                    ? 'Ver Contrato (Aprovar)'
                                    : loan.contractStatus === 'rejected'
                                        ? 'Ver Contrato (Rejeitado)'
                                        : 'Ver Contrato'}
                            </button>

                            {/* Imprimir */}
                            <button onClick={() => window.print()} className="ld-btn-icon" title="Imprimir Relatório">
                                <FiPrinter size={18} />
                            </button>
                        </div>
                    </div>
                </header>

                {/* Painel de Validação Facial e Elegibilidade (BI ↔ Foto do Cliente) */}
                {identityEligibility && (
                    <div
                        style={{
                            marginBottom: '1.5rem',
                            padding: '1.25rem',
                            borderRadius: '18px',
                            background: identityEligibility.status === 'matched'
                                ? 'rgba(16, 185, 129, 0.08)'
                                : identityEligibility.status === 'mismatch'
                                    ? 'rgba(239, 68, 68, 0.08)'
                                    : 'rgba(245, 158, 11, 0.08)',
                            border: `1.5px solid ${
                                identityEligibility.status === 'matched'
                                    ? 'rgba(16, 185, 129, 0.4)'
                                    : identityEligibility.status === 'mismatch'
                                        ? 'rgba(239, 68, 68, 0.45)'
                                        : 'rgba(245, 158, 11, 0.4)'
                            }`
                        }}
                    >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.85rem', marginBottom: '1rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                                <FiShield
                                    size={22}
                                    color={
                                        identityEligibility.status === 'matched'
                                            ? '#059669'
                                            : identityEligibility.status === 'mismatch'
                                                ? '#dc2626'
                                                : '#d97706'
                                    }
                                />
                                <div>
                                    <div style={{
                                        fontWeight: 800,
                                        fontSize: '0.98rem',
                                        color: identityEligibility.status === 'matched'
                                            ? '#047857'
                                            : identityEligibility.status === 'mismatch'
                                                ? '#b91c1c'
                                                : '#b45309'
                                    }}>
                                        {identityEligibility.status === 'matched'
                                            ? 'Elegível • Fotos Conferem (BI ↔ Foto do Cliente)'
                                            : identityEligibility.status === 'mismatch'
                                                ? 'NÃO ELEGÍVEL • Fotos Diferentes — Autorização de Crédito Bloqueada'
                                                : 'Autorização Bloqueada • Valide a Foto do BI com a Foto do Cliente'}
                                    </div>
                                    <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                                        {identityEligibility.reason || 'A fotografia do documento de identificação e a selfie do cliente foram validadas e coincidem.'}
                                    </div>
                                </div>
                            </div>

                            {hasPermission('creditos.approve') && (
                                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                                    {identityEligibility.identityDoc && identityEligibility.identityBackDoc && identityEligibility.selfieDoc && identityEligibility.status !== 'matched' && (
                                        <button
                                            type="button"
                                            disabled={identityActionLoading}
                                            onClick={() => handleIdentityPairDecision('approved')}
                                            style={{
                                                padding: '0.5rem 0.95rem',
                                                borderRadius: '10px',
                                                border: 'none',
                                                background: '#059669',
                                                color: '#fff',
                                                fontWeight: 700,
                                                fontSize: '0.8rem',
                                                cursor: 'pointer',
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                gap: '0.35rem'
                                            }}
                                        >
                                            <FiCheck size={15} /> Confirmar Fotos (Elegível)
                                        </button>
                                    )}
                                    {(identityEligibility.identityDoc || identityEligibility.identityBackDoc || identityEligibility.selfieDoc) && identityEligibility.status !== 'mismatch' && (
                                        <button
                                            type="button"
                                            disabled={identityActionLoading}
                                            onClick={() => handleIdentityPairDecision('rejected')}
                                            style={{
                                                padding: '0.5rem 0.95rem',
                                                borderRadius: '10px',
                                                border: 'none',
                                                background: '#dc2626',
                                                color: '#fff',
                                                fontWeight: 700,
                                                fontSize: '0.8rem',
                                                cursor: 'pointer',
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                gap: '0.35rem'
                                            }}
                                        >
                                            <FiXCircle size={15} /> Fotos Diferentes (Não Elegível)
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.9rem' }}>
                            <div style={{ borderRadius: '12px', overflow: 'hidden', border: '1px solid var(--border-light)', background: '#0f172a' }}>
                                <SecureDocumentPreview
                                    doc={identityEligibility.identityDoc}
                                    style={{ width: '100%', height: '160px' }}
                                    imgStyle={{ objectFit: 'contain', background: '#000' }}
                                    alt="BI (Frente)"
                                    fallback={
                                        <div style={{ height: '160px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#f59e0b', fontSize: '0.8rem', gap: '0.35rem' }}>
                                            <FiFileText size={24} />
                                            <span>BI (Frente) em falta</span>
                                        </div>
                                    }
                                />
                                <div style={{ padding: '0.5rem 0.75rem', background: 'var(--bg-card)', display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem' }}>
                                    <strong>1. BI (Frente)</strong>
                                    <span style={{ color: identityEligibility.identityDoc?.isVerified ? '#10b981' : identityEligibility.identityDoc?.rejectionReason ? '#ef4444' : '#f59e0b', fontWeight: 700 }}>
                                        {identityEligibility.identityDoc
                                            ? (identityEligibility.identityDoc.isVerified ? 'Aprovado' : identityEligibility.identityDoc.rejectionReason ? 'Divergente' : 'Pendente')
                                            : 'Em falta'}
                                    </span>
                                </div>
                            </div>

                            <div style={{ borderRadius: '12px', overflow: 'hidden', border: '1px solid var(--border-light)', background: '#0f172a' }}>
                                <SecureDocumentPreview
                                    doc={identityEligibility.identityBackDoc}
                                    style={{ width: '100%', height: '160px' }}
                                    imgStyle={{ objectFit: 'contain', background: '#000' }}
                                    alt="BI (Verso)"
                                    fallback={
                                        <div style={{ height: '160px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#f59e0b', fontSize: '0.8rem', gap: '0.35rem' }}>
                                            <FiFileText size={24} />
                                            <span>BI (Verso) em falta</span>
                                        </div>
                                    }
                                />
                                <div style={{ padding: '0.5rem 0.75rem', background: 'var(--bg-card)', display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem' }}>
                                    <strong>2. BI (Verso)</strong>
                                    <span style={{ color: identityEligibility.identityBackDoc?.isVerified ? '#10b981' : identityEligibility.identityBackDoc?.rejectionReason ? '#ef4444' : '#f59e0b', fontWeight: 700 }}>
                                        {identityEligibility.identityBackDoc
                                            ? (identityEligibility.identityBackDoc.isVerified ? 'Aprovado' : identityEligibility.identityBackDoc.rejectionReason ? 'Divergente' : 'Pendente')
                                            : 'Em falta'}
                                    </span>
                                </div>
                            </div>

                            <div style={{ borderRadius: '12px', overflow: 'hidden', border: '1px solid var(--border-light)', background: '#0f172a' }}>
                                <SecureDocumentPreview
                                    doc={identityEligibility.selfieDoc}
                                    style={{ width: '100%', height: '160px' }}
                                    imgStyle={{ objectFit: 'contain', background: '#000' }}
                                    alt="Foto Tirada pelo Cliente (Selfie)"
                                    fallback={
                                        <div style={{ height: '160px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#f59e0b', fontSize: '0.8rem', gap: '0.35rem' }}>
                                            <FiUser size={24} />
                                            <span>Selfie em falta</span>
                                        </div>
                                    }
                                />
                                <div style={{ padding: '0.5rem 0.75rem', background: 'var(--bg-card)', display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem' }}>
                                    <strong>3. Foto do Cliente (Selfie)</strong>
                                    <span style={{ color: identityEligibility.selfieDoc?.isVerified ? '#10b981' : identityEligibility.selfieDoc?.rejectionReason ? '#ef4444' : '#f59e0b', fontWeight: 700 }}>
                                        {identityEligibility.selfieDoc
                                            ? (identityEligibility.selfieDoc.isVerified ? 'Aprovado' : identityEligibility.selfieDoc.rejectionReason ? 'Divergente' : 'Pendente')
                                            : 'Em falta'}
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* Banner de Alerta quando o processo aguarda correcção */}
                {loan.status === 'awaiting_correction' && (
                    <div className={`ld-correction-banner ${isCorrectionDeadlineOverdue ? 'overdue' : ''}`}>
                        <div className="ld-correction-banner-main">
                            <div className="ld-correction-banner-icon">
                                <FiAlertTriangle size={22} />
                            </div>
                            <div className="ld-correction-banner-content">
                                <div className="ld-correction-banner-title-row">
                                    <strong>Processo em Estado: Aguarda Correcção</strong>
                                    {loan.correctionRequest?.deadline && (
                                        <span className={`ld-correction-deadline-pill ${isCorrectionDeadlineOverdue ? 'expired' : ''}`}>
                                            <FiClock size={12} /> Prazo limite: {formatDate(loan.correctionRequest.deadline)}
                                            {isCorrectionDeadlineOverdue ? ' (Expirado)' : ''}
                                        </span>
                                    )}
                                </div>
                                <p className="ld-correction-banner-reason">
                                    <strong>Motivo:</strong> {loan.correctionRequest?.reason || 'Não especificado.'}
                                </p>
                                <div className="ld-correction-banner-meta">
                                    {loan.correctionRequest?.requestedBy?.name && (
                                        <span>Solicitado por: <strong>{loan.correctionRequest.requestedBy.name}</strong></span>
                                    )}
                                    {loan.correctionRequest?.requestedAt && (
                                        <span>em {formatDateTime(loan.correctionRequest.requestedAt)}</span>
                                    )}
                                </div>
                            </div>
                        </div>
                        {canRequestOrApplyCorrection && (
                            <button
                                onClick={openApplyCorrectionModal}
                                className="ld-btn-action ld-btn-correction-primary"
                            >
                                <FiEdit3 size={16} /> Registar Correcção Agora
                            </button>
                        )}
                    </div>
                )}

                {/* Banner de Registo de Desembolso & Comprovativo */}
                {(loan.disbursementProof?.fileUrl || loan.disbursementProof?.reference || loan.disbursedAt) && (
                    <div className="ld-disbursement-proof-banner">
                        <div className="ld-correction-banner-main">
                            <div className="ld-disbursement-proof-icon">
                                <FiCheckCircle size={22} />
                            </div>
                            <div className="ld-correction-banner-content">
                                <div className="ld-correction-banner-title-row">
                                    <strong>
                                        Desembolso via {DISBURSEMENT_CHANNEL_MAP[loan.disbursementMethod] || (loan.disbursementMethod || 'Transferência').toUpperCase()}
                                    </strong>
                                    {loan.disbursementProof?.reference && (
                                        <span className="ld-disbursement-ref-pill">
                                            Ref: {loan.disbursementProof.reference}
                                        </span>
                                    )}
                                </div>
                                <div className="ld-correction-banner-meta" style={{ marginTop: '0.35rem' }}>
                                    <span>Valor: <strong>{formatCurrency(loan.approvedAmount || loan.amount)}</strong></span>
                                    {loan.disbursedAt && <span> • Concluído em {formatDateTime(loan.disbursedAt)}</span>}
                                    {loan.disbursementProof?.uploadedBy?.name && (
                                        <span> • Comprovativo por <strong>{loan.disbursementProof.uploadedBy.name}</strong></span>
                                    )}
                                </div>
                                {loan.disbursementProof?.notes && (
                                    <p className="ld-correction-banner-reason" style={{ marginTop: '0.3rem' }}>
                                        {loan.disbursementProof.notes}
                                    </p>
                                )}
                            </div>
                        </div>
                        {loan.disbursementProof?.fileUrl && (
                            <button
                                type="button"
                                onClick={handleOpenDisbursementProof}
                                className="ld-btn-action ld-btn-approve"
                            >
                                <FiEye size={16} /> Ver Comprovativo
                            </button>
                        )}
                    </div>
                )}

                {/* Perfil do Cliente e Condições do Crédito (Posicionados Acima do Valor do Crédito) */}
                <div className="ld-top-cards-grid">
                    {/* Perfil do Requerente / Cliente (Secção 11) */}
                    <div className="ld-card ld-top-client-card">
                        <div className="ld-card-header" style={{ marginBottom: '1.25rem' }}>
                            <div className="ld-card-title-group">
                                <div className="ld-card-icon-box">
                                    <FiUser size={18} color="#0284c7" />
                                </div>
                                <div>
                                    <h3 className="ld-card-title">Perfil do Cliente</h3>
                                    <p className="ld-card-subtitle">Informações cadastrais do requerente</p>
                                </div>
                            </div>
                            <Link
                                to={`/clients/${loan.client?._id}`}
                                className="ld-link-client-profile"
                            >
                                <FiUser size={13} /> Consultar Perfil do Cliente
                            </Link>
                        </div>

                        <div className="ld-client-profile-box">
                            <div className="ld-client-avatar">
                                {loan.client?.name ? loan.client.name.charAt(0).toUpperCase() : 'C'}
                            </div>
                            <div className="ld-client-meta">
                                <h4 className="ld-client-name">{loan.client?.name || 'Cliente'}</h4>
                                <span style={{ fontSize: '0.82rem', color: '#64748b' }}>
                                    Cliente Registado • {loan.client?.phone || 'Sem telefone'}
                                </span>
                            </div>
                        </div>

                        <div className="ld-client-info-list">
                            <div className="ld-client-info-item">
                                <span className="ld-info-label">Número de Identificação (BI / Passaporte)</span>
                                <span className="ld-info-value">{loan.client?.identityDocument || loan.client?.documentNumber || 'Não especificado'}</span>
                            </div>

                            <div className="ld-client-info-item">
                                <span className="ld-info-label">Contacto Principal</span>
                                <span className="ld-info-value" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                                    <FiPhone size={13} color="#0284c7" /> {loan.client?.phone || '840 000 000'}
                                </span>
                            </div>

                            <div className="ld-client-info-item">
                                <span className="ld-info-label">Localização</span>
                                <span className="ld-info-value" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                                    <FiMapPin size={13} color="#0284c7" /> {loan.client?.address?.city || loan.client?.city || 'Maputo, Moçambique'}
                                </span>
                            </div>
                        </div>
                    </div>

                    {/* Condições do Crédito (Secção 12) */}
                    <div className="ld-card ld-top-conditions-card">
                        <div className="ld-card-header" style={{ marginBottom: '1.25rem' }}>
                            <div className="ld-card-title-group">
                                <div className="ld-card-icon-box">
                                    <FiTarget size={18} color="#0284c7" />
                                </div>
                                <div>
                                    <h3 className="ld-card-title">Condições do Crédito</h3>
                                    <p className="ld-card-subtitle">Termos e parâmetros contratados</p>
                                </div>
                            </div>
                        </div>

                        <div className="ld-conditions-grid">
                            <div className="ld-condition-item">
                                <div className="ld-cond-icon"><FiPercent size={16} /></div>
                                <div>
                                    <span className="ld-cond-label">Taxa de Juros</span>
                                    <span className="ld-cond-value">
                                        {loan.interestRate}% por período ({periodicityText})
                                    </span>
                                </div>
                            </div>

                            <div className="ld-condition-item">
                                <div className="ld-cond-icon"><FiCalendar size={16} /></div>
                                <div>
                                    <span className="ld-cond-label">Prazo Total</span>
                                    <span className="ld-cond-value">
                                        {loan.term} {loan.periodicity === 'monthly' ? (loan.term === 1 ? 'mês' : 'meses') : 'períodos'}
                                    </span>
                                </div>
                            </div>

                            <div className="ld-condition-item">
                                <div className="ld-cond-icon"><FiClock size={16} /></div>
                                <div>
                                    <span className="ld-cond-label">Data da Solicitação</span>
                                    <span className="ld-cond-value">
                                        {formatDate(loan.requestedAt || loan.createdAt)}
                                    </span>
                                </div>
                            </div>

                            <div className="ld-condition-item">
                                <div className="ld-cond-icon"><FiCreditCard size={16} /></div>
                                <div>
                                    <span className="ld-cond-label">Periodicidade de Pagamento</span>
                                    <span className="ld-cond-value">
                                        {periodicityText}
                                    </span>
                                </div>
                            </div>

                            <div className="ld-condition-item">
                                <div className="ld-cond-icon"><FiCalendar size={16} /></div>
                                <div>
                                    <span className="ld-cond-label">Número de Prestações</span>
                                    <span className="ld-cond-value">
                                        {loan.installments?.length || loan.term} parcelas
                                    </span>
                                </div>
                            </div>

                            {regularInstallmentAmount > 0 && (
                                <div className="ld-condition-item">
                                    <div className="ld-cond-icon"><FiDollarSign size={16} /></div>
                                    <div>
                                        <span className="ld-cond-label">Valor de cada Prestação</span>
                                        <span className="ld-cond-value" style={{ color: '#0284c7', fontWeight: 800 }}>
                                            {formatCurrency(regularInstallmentAmount)}
                                        </span>
                                    </div>
                                </div>
                            )}

                            <div className="ld-condition-item">
                                <div className="ld-cond-icon"><FiCalendar size={16} /></div>
                                <div>
                                    <span className="ld-cond-label">Data do Primeiro Vencimento</span>
                                    <span className="ld-cond-value">
                                        {firstDueDate}
                                    </span>
                                </div>
                            </div>

                            <div className="ld-condition-item">
                                <div className="ld-cond-icon"><FiCheckCircle size={16} /></div>
                                <div>
                                    <span className="ld-cond-label">Data Prevista de Liquidação</span>
                                    <span className="ld-cond-value">
                                        {finalDueDate}
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Resumo Financeiro — 4 Cartões Principais (Secção 6 & 7) */}
                <div className="ld-summary-cards-grid">
                    {/* Valor do Crédito */}
                    <div className="ld-summary-card">
                        <div className="ld-summary-card-header">
                            <span className="ld-card-label">Valor do Crédito</span>
                            <div className="ld-card-icon-wrapper" style={{ background: '#e0f2fe', color: '#0284c7' }}>
                                <FiDollarSign size={18} />
                            </div>
                        </div>
                        <div className="ld-summary-amount">
                            {formatCurrency(loan.amount)}
                        </div>
                        {loan.approvedAmount > 0 && loan.approvedAmount !== loan.amount ? (
                            <span className="ld-summary-subtext-positive">
                                Aprovado: {formatCurrency(loan.approvedAmount)}
                            </span>
                        ) : (
                            <span className="ld-summary-subtext">Capital solicitado</span>
                        )}
                    </div>

                    {/* Total a Pagar */}
                    <div className="ld-summary-card">
                        <div className="ld-summary-card-header">
                            <span className="ld-card-label">Total a Pagar</span>
                            <div className="ld-card-icon-wrapper" style={{ background: '#fef3c7', color: '#d97706' }}>
                                <FiTrendingUp size={18} />
                            </div>
                        </div>
                        <div className="ld-summary-amount" style={{ color: '#d97706' }}>
                            {formatCurrency(loan.totalPayable || (loan.amount * (1 + (loan.interestRate || 10) / 100)))}
                        </div>
                        <span className="ld-summary-subtext">Inclui juros</span>
                    </div>

                    {/* Data Prevista de Liquidação */}
                    <div className="ld-summary-card">
                        <div className="ld-summary-card-header">
                            <span className="ld-card-label">Data Prevista de Liquidação</span>
                            <div className="ld-card-icon-wrapper" style={{ background: '#e0f2fe', color: '#0284c7' }}>
                                <FiCalendar size={18} />
                            </div>
                        </div>
                        <div className="ld-summary-amount">
                            {finalDueDate}
                        </div>
                        <span className="ld-summary-subtext">Previsão de Liquidação</span>
                    </div>

                    {/* Estado do Processo (Secção 7) */}
                    <div className="ld-summary-card">
                        <div className="ld-summary-card-header">
                            <span className="ld-card-label">Estado do Processo</span>
                            <div className="ld-card-icon-wrapper" style={{ background: '#ecfdf5', color: '#10b981' }}>
                                <FiCheck size={18} />
                            </div>
                        </div>
                        <div style={{ marginTop: '0.4rem', marginBottom: '0.5rem' }}>
                            <span
                                className="ld-status-pill"
                                style={{
                                    backgroundColor: statusInfo.bg,
                                    color: statusInfo.text,
                                    borderColor: statusInfo.border
                                }}
                            >
                                {statusInfo.label}
                            </span>
                        </div>
                        <span className="ld-summary-subtext">
                            Fase: <strong>{stageLabel}</strong>
                        </span>
                    </div>
                </div>

                {/* Conteúdo Principal em Duas Colunas (Desktop) */}
                <div className="ld-main-layout-grid">
                    {/* Coluna Esquerda: Plano de Amortização, Finalidade, Risco, Garantias */}
                    <div className="ld-col-left">

                        {/* Plano de Amortização / Prestações */}
                        {hasPopulatedInstallments && (
                            <div className="ld-card">
                                <div className="ld-card-header">
                                    <div className="ld-card-title-group">
                                        <div className="ld-card-icon-box">
                                            <FiCalendar size={18} color="#0284c7" />
                                        </div>
                                        <div>
                                            <h3 className="ld-card-title">Plano de Amortização</h3>
                                            <p className="ld-card-subtitle">Cronograma detalhado de liquidação das prestações</p>
                                        </div>
                                    </div>
                                    <div className="ld-amortization-totals">
                                        <div className="ld-total-pill">
                                            <span className="ld-total-label">Total Capital</span>
                                            <span className="ld-total-val" style={{ color: '#10b981' }}>
                                                {formatCurrency(loan.installments.reduce((sum, i) => sum + (i?.principal || 0), 0))}
                                            </span>
                                        </div>
                                        <div className="ld-total-pill">
                                            <span className="ld-total-label">Total Juros</span>
                                            <span className="ld-total-val" style={{ color: '#d97706' }}>
                                                {formatCurrency(loan.installments.reduce((sum, i) => sum + (i?.interest || 0), 0))}
                                            </span>
                                        </div>
                                    </div>
                                </div>

                                <div className="ld-table-responsive">
                                    <table className="ld-table">
                                        <thead>
                                            <tr>
                                                <th>N.º</th>
                                                <th>Vencimento</th>
                                                <th style={{ textAlign: 'right' }}>Prestação</th>
                                                <th style={{ textAlign: 'right' }}>Capital</th>
                                                <th style={{ textAlign: 'right' }}>Juros</th>
                                                <th style={{ textAlign: 'right' }}>Multa</th>
                                                <th style={{ textAlign: 'right' }}>Saldo Devedor</th>
                                                <th style={{ textAlign: 'center' }}>Estado</th>
                                                <th style={{ textAlign: 'right' }}>Acções</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {(() => {
                                                let runningBalance = loan.approvedAmount || loan.amount;
                                                return loan.installments.map((inst) => {
                                                    if (!inst || typeof inst === 'string') return null;

                                                    runningBalance -= (inst.principal || 0);
                                                    const displayBalance = Math.max(0, runningBalance);
                                                    const isOverdue = new Date(inst.dueDate) < new Date() && inst.status !== 'paid';

                                                    const installmentStatusLabel = inst.status === 'paid'
                                                        ? 'Pago'
                                                        : (inst.status === 'partially_paid' ? 'Parcial' : (isOverdue ? 'Em Atraso' : 'Pendente'));

                                                    const installmentStatusStyle = inst.status === 'paid'
                                                        ? { bg: '#ecfdf5', text: '#047857', border: '#a7f3d0' }
                                                        : (inst.status === 'partially_paid'
                                                            ? { bg: '#e0f2fe', text: '#0369a1', border: '#bae6fd' }
                                                            : (isOverdue
                                                                ? { bg: '#fef2f2', text: '#b91c1c', border: '#fecaca' }
                                                                : { bg: '#fffbeb', text: '#b45309', border: '#fde68a' }));

                                                    return (
                                                        <tr key={inst._id} className={isOverdue ? 'row-overdue' : ''}>
                                                            <td style={{ fontWeight: 800, color: '#0284c7' }}>
                                                                #{inst.installmentNumber}
                                                            </td>
                                                            <td>
                                                                <span style={{ fontWeight: 600 }}>{formatDate(inst.dueDate)}</span>
                                                                {isOverdue && (
                                                                    <span className="ld-badge-mini-danger">Vencida</span>
                                                                )}
                                                            </td>
                                                            <td style={{ textAlign: 'right', fontWeight: 800, color: '#0f172a' }}>
                                                                {formatCurrency(inst.totalAmount || inst.amount)}
                                                                {inst.paidAmount > 0 && inst.paidAmount < (inst.totalAmount || inst.amount) && (
                                                                    <span className="ld-paid-mini">
                                                                        Amortizado: {formatCurrency(inst.paidAmount)}
                                                                    </span>
                                                                )}
                                                            </td>
                                                            <td style={{ textAlign: 'right', color: '#059669', fontWeight: 600 }}>
                                                                {formatCurrency(inst.principal)}
                                                            </td>
                                                            <td style={{ textAlign: 'right', color: '#d97706', fontWeight: 600 }}>
                                                                {formatCurrency(inst.interest)}
                                                            </td>
                                                            <td style={{ textAlign: 'right', color: inst.lateFee > 0 ? '#dc2626' : '#94a3b8' }}>
                                                                {formatCurrency(inst.lateFee || 0)}
                                                            </td>
                                                            <td style={{ textAlign: 'right', fontWeight: 600, color: '#64748b' }}>
                                                                {formatCurrency(displayBalance)}
                                                            </td>
                                                            <td style={{ textAlign: 'center' }}>
                                                                <span
                                                                    className="ld-pill-sm"
                                                                    style={{
                                                                        backgroundColor: installmentStatusStyle.bg,
                                                                        color: installmentStatusStyle.text,
                                                                        borderColor: installmentStatusStyle.border
                                                                    }}
                                                                >
                                                                    {installmentStatusLabel}
                                                                </span>
                                                            </td>
                                                            <td style={{ textAlign: 'right' }}>
                                                                {inst.status !== 'paid' && (loan.status === 'active' || loan.status === 'disbursed' || loan.status === 'overdue') ? (
                                                                    <button
                                                                        onClick={() => setPaymentModal({
                                                                            isOpen: true,
                                                                            installment: inst,
                                                                            amount: (inst.totalAmount || inst.amount) - (inst.paidAmount || 0),
                                                                            method: 'mpesa',
                                                                            transactionRef: '',
                                                                            processing: false
                                                                        })}
                                                                        className="ld-btn-pay"
                                                                    >
                                                                        <FiDollarSign size={13} /> Registar Pagamento
                                                                    </button>
                                                                ) : (
                                                                    <span style={{ color: '#94a3b8', fontSize: '0.8rem' }}>---</span>
                                                                )}
                                                            </td>
                                                        </tr>
                                                    );
                                                });
                                            })()}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        )}

                        {/* Finalidade do Crédito (Secção 8) */}
                        <div className="ld-card">
                            <div className="ld-card-header">
                                <div className="ld-card-title-group">
                                    <div className="ld-card-icon-box">
                                        <FiBriefcase size={18} color="#0284c7" />
                                    </div>
                                    <div>
                                        <h3 className="ld-card-title">Finalidade do Crédito</h3>
                                        <p className="ld-card-subtitle">Motivação declarada para a solicitação de fundos</p>
                                    </div>
                                </div>
                            </div>

                            <div className="ld-purpose-content">
                                <p className="ld-purpose-text">
                                    {loan.purpose || 'Negócio / Investimento'}
                                </p>

                                {loan.notes && (
                                    <div className="ld-notes-box">
                                        <FiInfo size={16} color="#0284c7" style={{ flexShrink: 0, marginTop: '2px' }} />
                                        <div>
                                            <strong>Observações Registadas:</strong>
                                            <p style={{ margin: '0.25rem 0 0 0', color: '#475569' }}>{loan.notes}</p>
                                        </div>
                                    </div>
                                )}

                                {loan.status === 'rejected' && loan.rejectionReason && (
                                    <div className="ld-rejection-box">
                                        <FiXCircle size={18} color="#dc2626" style={{ flexShrink: 0, marginTop: '2px' }} />
                                        <div>
                                            <strong>Justificação da Rejeição:</strong>
                                            <p style={{ margin: '0.25rem 0 0 0', color: '#991b1b' }}>{loan.rejectionReason}</p>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Garantias Físicas e Materiais (Secção 10) */}
                        <div className="ld-card">
                            <div className="ld-card-header">
                                <div className="ld-card-title-group">
                                    <div className="ld-card-icon-box">
                                        <FiLayers size={18} color="#0284c7" />
                                    </div>
                                    <div>
                                        <h3 className="ld-card-title">Garantias e Bens Associados</h3>
                                        <p className="ld-card-subtitle">Activos vinculados para assegurar a operação de microcrédito</p>
                                    </div>
                                </div>
                            </div>

                            {(!loan.collateral || loan.collateral.length === 0) ? (
                                <div className="ld-empty-collateral-box">
                                    <FiShield size={36} color="#94a3b8" />
                                    <p className="ld-empty-title">Nenhuma garantia associada a este empréstimo.</p>
                                    <p className="ld-empty-subtitle">Esta proposta foi submetida com base na solvabilidade pessoal do requerente.</p>
                                </div>
                            ) : (
                                <div className="ld-collateral-grid">
                                    {loan.collateral.map((item, idx) => (
                                        <div key={item._id || idx} className="ld-collateral-card">
                                            <div className="ld-collateral-card-top">
                                                <div>
                                                    <span className="ld-collateral-type">
                                                        Tipo: {COLLATERAL_TYPE_LABELS[item.type] || item.type || 'Bem Material'}
                                                    </span>
                                                    <h4 className="ld-collateral-desc">{item.description || 'Sem descrição detalhada'}</h4>
                                                </div>
                                                <div style={{ textAlign: 'right' }}>
                                                    <span className="ld-collateral-val">{formatCurrency(item.value)}</span>
                                                    <span className="ld-collateral-val-label">Valor Estimado</span>
                                                </div>
                                            </div>

                                            {/* Galeria de Fotos */}
                                            <div className="ld-collateral-photos-section">
                                                {item.photos && item.photos.length > 0 ? (
                                                    <div className="ld-collateral-gallery">
                                                        {item.photos.map((url, pIdx) => {
                                                            const fullUrl = url.startsWith('http') ? url : `${api.defaults.baseURL.replace('/api', '')}${url}`;
                                                            return (
                                                                <div
                                                                    key={pIdx}
                                                                    className="ld-photo-thumb"
                                                                    onClick={() => setPreviewPhotoUrl(fullUrl)}
                                                                    title="Clique para ampliar"
                                                                >
                                                                    <img src={fullUrl} alt={`Garantia ${pIdx + 1}`} />
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                ) : (
                                                    <div className="ld-no-photos-box">
                                                        <FiImage size={20} color="#94a3b8" />
                                                        <span>Ainda não foram adicionadas fotografias.</span>
                                                    </div>
                                                )}

                                                <button
                                                    type="button"
                                                    onClick={() => collateralFileInputRefs.current[item._id]?.click()}
                                                    disabled={uploadingCollateralId === item._id}
                                                    className="ld-btn-upload-collateral"
                                                >
                                                    <FiUploadCloud size={16} />
                                                    <span>{uploadingCollateralId === item._id ? 'A carregar foto...' : 'Adicionar Fotografia'}</span>
                                                </button>
                                                <input
                                                    type="file"
                                                    accept="image/*"
                                                    ref={(el) => collateralFileInputRefs.current[item._id] = el}
                                                    style={{ display: 'none' }}
                                                    onChange={(e) => handleUploadCollateralPhoto(e, item._id)}
                                                />
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Coluna Direita (Sidebar): Análise de Risco, Histórico do Processo, Contrato */}
                    <div className="ld-col-right">

                        {/* Análise de Risco (Secção 9) */}
                        <div className="ld-card">
                            <div className="ld-card-header">
                                <div className="ld-card-title-group">
                                    <div className="ld-card-icon-box">
                                        <FiShield size={18} color="#0284c7" />
                                    </div>
                                    <div>
                                        <h3 className="ld-card-title">Análise de Risco</h3>
                                        <p className="ld-card-subtitle">Avaliação de risco e solvabilidade</p>
                                    </div>
                                </div>
                                <span
                                    className="ld-pill-sm"
                                    style={{
                                        backgroundColor: riskInfo.bg,
                                        color: riskInfo.color,
                                        borderColor: riskInfo.border,
                                        fontWeight: 800
                                    }}
                                >
                                    Risco: {riskInfo.label}
                                </span>
                            </div>

                            <div className="ld-risk-indicators-grid">
                                <div>
                                    <span className="ld-indicator-label">Nível de Confiança</span>
                                    <div style={{ marginTop: '0.5rem' }}>
                                        <ConfidenceIndicator
                                            level={loan.confidenceAnalysis?.level || 3}
                                            label={loan.confidenceAnalysis?.label || 'Moderado'}
                                            percentage={loan.confidenceAnalysis?.percentage || 60}
                                        />
                                    </div>
                                    <div className="ld-performance-score-card">
                                        <span className="ld-score-title">Pontuação de Desempenho</span>
                                        <div className="ld-score-number">
                                            {loan.paymentPerformanceScore || 100}
                                            <span className="ld-score-max"> / 100</span>
                                        </div>
                                        <span className="ld-score-desc">Cumprimento de prazos</span>
                                    </div>
                                </div>

                                <div className="ld-risk-metrics-col">
                                    <div className="ld-risk-metric-box" style={{ borderLeftColor: '#f59e0b' }}>
                                        <span className="ld-metric-title">Atrasos Registados</span>
                                        <span className="ld-metric-val">{loan.timesLate || 0} vezes</span>
                                    </div>

                                    <div className="ld-risk-metric-box" style={{ borderLeftColor: '#0284c7' }}>
                                        <span className="ld-metric-title">Dias em Atraso</span>
                                        <span className="ld-metric-val">{loan.overdueDays || 0} dias</span>
                                    </div>

                                    {loan.defaultFlag && (
                                        <div className="ld-alert-danger-box">
                                            <FiAlertTriangle size={18} color="#dc2626" />
                                            <div>
                                                <strong>Alerta de Incumprimento</strong>
                                                <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.8rem' }}>Restrições financeiras identificadas.</p>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* Linha do Tempo / Histórico do Processo (Secção 13) */}
                        <div className="ld-card">
                            <div className="ld-card-header" style={{ marginBottom: '1.25rem' }}>
                                <div className="ld-card-title-group">
                                    <div className="ld-card-icon-box">
                                        <FiActivity size={18} color="#0284c7" />
                                    </div>
                                    <h3 className="ld-card-title">Histórico do Processo</h3>
                                </div>
                            </div>

                            <div className="ld-timeline-vertical">
                                {loan.workflowHistory && loan.workflowHistory.length > 0 ? (
                                    loan.workflowHistory.slice().reverse().map((step, idx) => {
                                        const eventTitle = TIMELINE_ACTION_LABELS[step.action] || TIMELINE_ACTION_LABELS[step.stage] || step.action || 'Atualização';
                                        const stepComment = step.comment || step.notes;
                                        const evidenceFullUrl = step.evidenceUrl
                                            ? (step.evidenceUrl.startsWith('http') ? step.evidenceUrl : `${api.defaults.baseURL.replace('/api', '')}${step.evidenceUrl}`)
                                            : null;

                                        return (
                                            <div key={idx} className="ld-timeline-item">
                                                <div className="ld-timeline-marker">
                                                    <div className={`ld-timeline-dot ${step.action === 'correction_requested' ? 'warning' : step.action === 'correction_applied' ? 'success' : ''}`}></div>
                                                    {idx !== loan.workflowHistory.length - 1 && <div className="ld-timeline-line"></div>}
                                                </div>
                                                <div className="ld-timeline-content">
                                                    <div className="ld-timeline-title">{eventTitle}</div>
                                                    <div className="ld-timeline-date">{formatDateTime(step.timestamp)}</div>
                                                    {step.performedBy?.name && (
                                                        <div className="ld-timeline-author">Por: {step.performedBy.name}</div>
                                                    )}
                                                    {stepComment && (
                                                        <div className="ld-timeline-notes">{stepComment}</div>
                                                    )}
                                                    {step.deadline && (
                                                        <div className="ld-timeline-deadline">
                                                            <FiClock size={12} /> Prazo limite: {formatDate(step.deadline)}
                                                        </div>
                                                    )}
                                                    {step.changes && step.changes.length > 0 && (
                                                        <div className="ld-timeline-changes">
                                                            {step.changes.map((c, cIdx) => (
                                                                <div key={cIdx} className="ld-timeline-change-row">
                                                                    <strong>{c.fieldLabel || c.field}:</strong>{' '}
                                                                    <span className="ld-val-old">{String(c.oldValue ?? '---')}</span>{' '}
                                                                    <span className="ld-val-arrow">→</span>{' '}
                                                                    <span className="ld-val-new">{String(c.newValue ?? '---')}</span>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    )}
                                                    {evidenceFullUrl && (
                                                        step.evidenceUrl?.startsWith('/uploads/disbursements/') ? (
                                                            <button
                                                                type="button"
                                                                onClick={handleOpenDisbursementProof}
                                                                className="ld-timeline-evidence-link"
                                                                style={{ cursor: 'pointer' }}
                                                            >
                                                                <FiPaperclip size={12} />
                                                                <span>{step.evidenceName || 'Ver comprovativo de desembolso'}</span>
                                                                <FiEye size={11} />
                                                            </button>
                                                        ) : (
                                                            <a
                                                                href={evidenceFullUrl}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                className="ld-timeline-evidence-link"
                                                            >
                                                                <FiPaperclip size={12} />
                                                                <span>{step.evidenceName || 'Ver documento justificativo'}</span>
                                                                <FiExternalLink size={11} />
                                                            </a>
                                                        )
                                                    )}
                                                    {step.financialConditionsChanged && step.clientConfirmed && (
                                                        <div className="ld-timeline-client-confirm">
                                                            <FiCheckCircle size={12} />
                                                            <span>
                                                                Confirmação do cliente registada
                                                                {step.clientConfirmationNote ? ` (${step.clientConfirmationNote})` : ''}
                                                            </span>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })
                                ) : (
                                    <div className="ld-timeline-item">
                                        <div className="ld-timeline-marker">
                                            <div className="ld-timeline-dot"></div>
                                        </div>
                                        <div className="ld-timeline-content">
                                            <div className="ld-timeline-title">Solicitação Submetida</div>
                                            <div className="ld-timeline-date">{formatDateTime(loan.requestedAt || loan.createdAt)}</div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Visualizador de Contrato */}
                        <div id="loan-contract-section" style={{ marginTop: '0.5rem' }}>
                            <ContractViewer
                                creditId={loan._id}
                                loanNumber={loan.loanNumber}
                                clientName={loan.client?.name}
                                onUpdate={() => fetchLoanDetails(true)}
                            />
                        </div>
                    </div>
                </div>

                {/* Modais de Ação em Português */}

                {/* Modal Solicitar Correcção */}
                {requestCorrectionModalOpen && (
                    <div className="ld-modal-overlay">
                        <div className="ld-modal-box">
                            <div className="ld-modal-header">
                                <h3 className="ld-modal-title" style={{ color: '#c2410c', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                    <FiEdit3 size={18} /> Solicitar Correcção
                                </h3>
                                <button onClick={() => setRequestCorrectionModalOpen(false)} className="ld-modal-close"><FiX size={20} /></button>
                            </div>
                            <p className="ld-modal-text">
                                Indique o que precisa de ser corrigido neste processo e o prazo limite. O estado passará para <strong>Aguarda Correcção</strong> sem rejeitar o pedido.
                            </p>
                            <div className="ld-form-group">
                                <label className="ld-form-label">
                                    Motivo do Pedido de Correcção <span style={{ color: '#ef4444' }}>*</span>
                                </label>
                                <textarea
                                    rows="3"
                                    value={correctionReqReason}
                                    onChange={(e) => setCorrectionReqReason(e.target.value)}
                                    placeholder="Ex.: Falta descrição e fotografias do veículo dado em garantia e definição da data do primeiro vencimento."
                                    className="ld-form-textarea"
                                    required
                                />
                            </div>
                            <div className="ld-form-group">
                                <label className="ld-form-label">
                                    Prazo Limite para Correcção <span style={{ color: '#ef4444' }}>*</span>
                                </label>
                                <input
                                    type="date"
                                    min={getLocalTodayISO()}
                                    value={correctionReqDeadline}
                                    onChange={(e) => setCorrectionReqDeadline(e.target.value)}
                                    className="ld-form-input"
                                    required
                                />
                            </div>
                            <div className="ld-modal-actions">
                                <button onClick={() => setRequestCorrectionModalOpen(false)} className="ld-btn-cancel">
                                    Cancelar
                                </button>
                                <button
                                    onClick={handleConfirmRequestCorrection}
                                    disabled={actionLoading || !correctionReqReason.trim() || !correctionReqDeadline}
                                    className="ld-btn-confirm-amber"
                                >
                                    {actionLoading ? 'A registar...' : 'Confirmar Pedido de Correcção'}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Modal Registar Correcção do Processo */}
                {applyCorrectionModalOpen && (
                    <div className="ld-modal-overlay">
                        <div className="ld-modal-box ld-modal-box-lg">
                            <div className="ld-modal-header">
                                <h3 className="ld-modal-title" style={{ color: '#0369a1', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                    <FiEdit3 size={18} /> Registar Correcção do Processo
                                </h3>
                                <button onClick={() => setApplyCorrectionModalOpen(false)} className="ld-modal-close"><FiX size={20} /></button>
                            </div>
                            <form onSubmit={handleConfirmApplyCorrection}>
                                {/* Secção 1: Condições Financeiras */}
                                <div className="ld-correction-section">
                                    <h4 className="ld-correction-section-title">1. Condições Financeiras</h4>
                                    <div className="ld-correction-grid">
                                        <div className="ld-form-group" style={{ marginBottom: 0 }}>
                                            <label className="ld-form-label">Valor do Crédito (MT)</label>
                                            <input
                                                type="number"
                                                min="100"
                                                step="0.01"
                                                value={correctionForm.amount}
                                                onChange={(e) => setCorrectionForm({ ...correctionForm, amount: e.target.value })}
                                                className="ld-form-input"
                                            />
                                        </div>
                                        <div className="ld-form-group" style={{ marginBottom: 0 }}>
                                            <label className="ld-form-label">Taxa de Juros (%)</label>
                                            <input
                                                type="number"
                                                min="0"
                                                step="0.01"
                                                value={correctionForm.interestRate}
                                                onChange={(e) => setCorrectionForm({ ...correctionForm, interestRate: e.target.value })}
                                                className="ld-form-input"
                                            />
                                        </div>
                                        <div className="ld-form-group" style={{ marginBottom: 0 }}>
                                            <label className="ld-form-label">Prazo (n.º de períodos)</label>
                                            <input
                                                type="number"
                                                min="1"
                                                max="365"
                                                value={correctionForm.term}
                                                onChange={(e) => setCorrectionForm({ ...correctionForm, term: e.target.value })}
                                                className="ld-form-input"
                                            />
                                        </div>
                                        <div className="ld-form-group" style={{ marginBottom: 0 }}>
                                            <label className="ld-form-label">Periodicidade de Pagamento</label>
                                            <select
                                                value={correctionForm.periodicity}
                                                onChange={(e) => setCorrectionForm({ ...correctionForm, periodicity: e.target.value })}
                                                className="ld-form-select"
                                            >
                                                <option value="monthly">Mensal</option>
                                                <option value="biweekly">Quinzenal</option>
                                                <option value="weekly">Semanal</option>
                                                <option value="daily">Diário</option>
                                            </select>
                                        </div>
                                        <div className="ld-form-group" style={{ marginBottom: 0 }}>
                                            <label className="ld-form-label">Data do Primeiro Vencimento</label>
                                            <input
                                                type="date"
                                                value={correctionForm.firstDueDate}
                                                onChange={(e) => setCorrectionForm({ ...correctionForm, firstDueDate: e.target.value })}
                                                className="ld-form-input"
                                            />
                                        </div>
                                        <div className="ld-form-group" style={{ marginBottom: 0 }}>
                                            <label className="ld-form-label">Data Prevista de Liquidação</label>
                                            <input
                                                type="date"
                                                value={correctionForm.endDate}
                                                onChange={(e) => setCorrectionForm({ ...correctionForm, endDate: e.target.value })}
                                                className="ld-form-input"
                                            />
                                        </div>
                                    </div>
                                </div>

                                {/* Secção 2: Finalidade e Garantias */}
                                <div className="ld-correction-section">
                                    <h4 className="ld-correction-section-title">2. Finalidade e Garantias</h4>
                                    <div className="ld-correction-grid" style={{ marginBottom: correctionForm.collateral?.length > 0 ? '0.85rem' : 0 }}>
                                        <div className="ld-form-group" style={{ marginBottom: 0 }}>
                                            <label className="ld-form-label">Finalidade do Crédito</label>
                                            <input
                                                type="text"
                                                value={correctionForm.purpose}
                                                onChange={(e) => setCorrectionForm({ ...correctionForm, purpose: e.target.value })}
                                                className="ld-form-input"
                                            />
                                        </div>
                                        <div className="ld-form-group" style={{ marginBottom: 0 }}>
                                            <label className="ld-form-label">Observações do Processo</label>
                                            <input
                                                type="text"
                                                value={correctionForm.notes}
                                                onChange={(e) => setCorrectionForm({ ...correctionForm, notes: e.target.value })}
                                                placeholder="Notas adicionais (opcional)"
                                                className="ld-form-input"
                                            />
                                        </div>
                                    </div>

                                    {correctionForm.collateral && correctionForm.collateral.length > 0 && (
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                                            {correctionForm.collateral.map((col, idx) => (
                                                <div key={idx} className="ld-correction-collateral-box">
                                                    <div style={{ fontSize: '0.75rem', fontWeight: 800, color: '#0284c7', marginBottom: '0.5rem', textTransform: 'uppercase' }}>
                                                        Garantia #{idx + 1}
                                                    </div>
                                                    <div className="ld-correction-grid">
                                                        <div className="ld-form-group" style={{ marginBottom: 0 }}>
                                                            <label className="ld-form-label">Tipo</label>
                                                            <select
                                                                value={col.type}
                                                                onChange={(e) => {
                                                                    const updated = [...correctionForm.collateral];
                                                                    updated[idx] = { ...updated[idx], type: e.target.value };
                                                                    setCorrectionForm({ ...correctionForm, collateral: updated });
                                                                }}
                                                                className="ld-form-select"
                                                            >
                                                                <option value="vehicle">Veículo</option>
                                                                <option value="real_estate">Imóvel</option>
                                                                <option value="guarantor">Fiador</option>
                                                                <option value="equipment">Equipamento</option>
                                                                <option value="other">Outro Bem</option>
                                                            </select>
                                                        </div>
                                                        <div className="ld-form-group" style={{ marginBottom: 0 }}>
                                                            <label className="ld-form-label">Valor Estimado (MT)</label>
                                                            <input
                                                                type="number"
                                                                min="0"
                                                                step="0.01"
                                                                value={col.value}
                                                                onChange={(e) => {
                                                                    const updated = [...correctionForm.collateral];
                                                                    updated[idx] = { ...updated[idx], value: e.target.value };
                                                                    setCorrectionForm({ ...correctionForm, collateral: updated });
                                                                }}
                                                                className="ld-form-input"
                                                            />
                                                        </div>
                                                        <div className="ld-form-group" style={{ marginBottom: 0, gridColumn: '1 / -1' }}>
                                                            <label className="ld-form-label">Descrição Detalhada</label>
                                                            <input
                                                                type="text"
                                                                value={col.description}
                                                                onChange={(e) => {
                                                                    const updated = [...correctionForm.collateral];
                                                                    updated[idx] = { ...updated[idx], description: e.target.value };
                                                                    setCorrectionForm({ ...correctionForm, collateral: updated });
                                                                }}
                                                                placeholder="Ex.: Marca, modelo, matrícula, ano, número de chassi / livrete"
                                                                className="ld-form-input"
                                                            />
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>

                                {/* Secção 3: Resumo Automático das Alterações Detectadas */}
                                <div className="ld-correction-section">
                                    <h4 className="ld-correction-section-title">3. Resumo Automático das Alterações Detectadas</h4>
                                    {correctionChanges.length > 0 ? (
                                        <div className="ld-diff-list">
                                            {correctionChanges.map((ch, i) => (
                                                <div key={i} className="ld-diff-row">
                                                    <strong>{ch.label}:</strong>{' '}
                                                    <span className="ld-val-old">{ch.oldVal}</span>{' '}
                                                    <span className="ld-val-arrow">→</span>{' '}
                                                    <span className="ld-val-new">{ch.newVal}</span>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <div className="ld-diff-empty">
                                            Ainda não foram alterados campos acima (pode anexar um documento justificativo ou editar os campos necessários).
                                        </div>
                                    )}
                                </div>

                                {/* Secção 4: Registo e Auditoria da Correcção */}
                                <div className="ld-correction-section" style={{ marginBottom: 0 }}>
                                    <h4 className="ld-correction-section-title">4. Registo e Auditoria da Correcção</h4>
                                    <div className="ld-form-group">
                                        <label className="ld-form-label">
                                            Motivo da Correcção <span style={{ color: '#ef4444' }}>*</span>
                                        </label>
                                        <textarea
                                            rows="2"
                                            value={correctionForm.reason}
                                            onChange={(e) => setCorrectionForm({ ...correctionForm, reason: e.target.value })}
                                            placeholder="Explique claramente a razão da alteração efectuada..."
                                            className="ld-form-textarea"
                                            required
                                        />
                                    </div>

                                    <div className="ld-form-group">
                                        <label className="ld-form-label">Documento ou Evidência Justificativa (PDF ou Imagem)</label>
                                        <div className="ld-file-input-row">
                                            <input
                                                type="file"
                                                accept=".pdf,image/*"
                                                onChange={(e) => setCorrectionForm({ ...correctionForm, evidenceFile: e.target.files?.[0] || null })}
                                                className="ld-form-input"
                                                style={{ padding: '0.5rem 0.75rem' }}
                                            />
                                            {correctionForm.evidenceFile && (
                                                <button
                                                    type="button"
                                                    onClick={() => setCorrectionForm({ ...correctionForm, evidenceFile: null })}
                                                    className="ld-btn-cancel"
                                                    style={{ padding: '0.5rem 0.75rem' }}
                                                >
                                                    Limpar
                                                </button>
                                            )}
                                        </div>
                                        {correctionForm.evidenceFile && (
                                            <span style={{ fontSize: '0.78rem', color: '#0369a1', fontWeight: 600 }}>
                                                <FiPaperclip size={12} /> Ficheiro selecionado: {correctionForm.evidenceFile.name}
                                            </span>
                                        )}
                                    </div>

                                    {hasFinancialCorrectionChanges && (
                                        <div className="ld-client-confirm-box">
                                            <label className="ld-client-confirm-checkbox-label">
                                                <input
                                                    type="checkbox"
                                                    checked={correctionForm.clientConfirmed}
                                                    onChange={(e) => setCorrectionForm({ ...correctionForm, clientConfirmed: e.target.checked })}
                                                />
                                                <span>
                                                    <strong>Confirmação obrigatória do cliente:</strong> Confirmo que o cliente foi informado e aceitou as novas condições financeiras.
                                                </span>
                                            </label>
                                            <input
                                                type="text"
                                                value={correctionForm.clientConfirmationNote}
                                                onChange={(e) => setCorrectionForm({ ...correctionForm, clientConfirmationNote: e.target.value })}
                                                placeholder="Meio de confirmação (ex.: presencial, chamada telefónica, WhatsApp)"
                                                className="ld-form-input"
                                                style={{ marginTop: '0.6rem' }}
                                            />
                                        </div>
                                    )}
                                </div>

                                <div className="ld-modal-actions">
                                    <button type="button" onClick={() => setApplyCorrectionModalOpen(false)} className="ld-btn-cancel">
                                        Cancelar
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={
                                            actionLoading ||
                                            !correctionForm.reason.trim() ||
                                            (correctionChanges.length === 0 && !correctionForm.evidenceFile) ||
                                            (hasFinancialCorrectionChanges && !correctionForm.clientConfirmed)
                                        }
                                        className="ld-btn-confirm-purple"
                                    >
                                        {actionLoading ? 'A registar...' : 'Registar Correcção'}
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )}

                {/* Modal Iniciar Análise */}
                {analyzeModalOpen && (
                    <div className="ld-modal-overlay">
                        <div className="ld-modal-box">
                            <div className="ld-modal-header">
                                <h3 className="ld-modal-title">Iniciar Análise de Risco</h3>
                                <button onClick={() => setAnalyzeModalOpen(false)} className="ld-modal-close"><FiX size={20} /></button>
                            </div>
                            <p className="ld-modal-text">
                                Deseja registar o início formal da análise deste crédito? Pode opcionalmente incluir observações técnicas iniciais.
                            </p>
                            <div className="ld-form-group">
                                <label className="ld-form-label">Parecer Técnico / Observações (Opcional)</label>
                                <textarea
                                    rows="3"
                                    value={analysisNotes}
                                    onChange={(e) => setAnalysisNotes(e.target.value)}
                                    placeholder="Ex.: Documentação em conformidade. A verificar histórico de reembolsos..."
                                    className="ld-form-textarea"
                                />
                            </div>
                            <div className="ld-modal-actions">
                                <button onClick={() => setAnalyzeModalOpen(false)} className="ld-btn-cancel">
                                    Cancelar
                                </button>
                                <button
                                    onClick={handleConfirmAnalyze}
                                    disabled={actionLoading}
                                    className="ld-btn-confirm-purple"
                                >
                                    {actionLoading ? 'A processar...' : 'Confirmar Início da Análise'}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Modal Parecer de Conformidade / Recomendação */}
                {recommendModalOpen && (
                    <div className="ld-modal-overlay">
                        <div className="ld-modal-box">
                            <div className="ld-modal-header">
                                <h3 className="ld-modal-title" style={{ color: '#0f766e', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                    <FiShield size={18} /> Parecer de Conformidade
                                </h3>
                                <button onClick={() => setRecommendModalOpen(false)} className="ld-modal-close"><FiX size={20} /></button>
                            </div>
                            <p className="ld-modal-text">
                                Indique o parecer técnico sobre a conformidade documental e financeira deste processo antes da decisão final.
                            </p>

                            <div className="ld-recommend-choice-grid">
                                <button
                                    type="button"
                                    onClick={() => setRecommendDecision('approve')}
                                    className={`ld-recommend-choice ${recommendDecision === 'approve' ? 'active-approve' : ''}`}
                                >
                                    <FiCheckCircle size={18} />
                                    <div>
                                        <strong>Conforme</strong>
                                        <span>Recomendar Aprovação</span>
                                    </div>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setRecommendDecision('reject')}
                                    className={`ld-recommend-choice ${recommendDecision === 'reject' ? 'active-reject' : ''}`}
                                >
                                    <FiXCircle size={18} />
                                    <div>
                                        <strong>Não Conforme</strong>
                                        <span>Recomendar Rejeição</span>
                                    </div>
                                </button>
                            </div>

                            <div className="ld-form-group" style={{ marginTop: '1rem' }}>
                                <label className="ld-form-label">Parecer Técnico / Observações (Opcional)</label>
                                <textarea
                                    rows="3"
                                    value={recommendComment}
                                    onChange={(e) => setRecommendComment(e.target.value)}
                                    placeholder="Ex.: Documentação verificada, capacidade de pagamento dentro do limite prudencial."
                                    className="ld-form-textarea"
                                />
                            </div>
                            <div className="ld-modal-actions">
                                <button onClick={() => setRecommendModalOpen(false)} className="ld-btn-cancel">
                                    Cancelar
                                </button>
                                <button
                                    onClick={handleConfirmRecommend}
                                    disabled={actionLoading}
                                    className={recommendDecision === 'reject' ? 'ld-btn-confirm-red' : 'ld-btn-confirm-teal'}
                                >
                                    {actionLoading ? 'A registar...' : (recommendDecision === 'reject' ? 'Registar Não Conforme' : 'Confirmar Conformidade')}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Modal Aprovação de Crédito */}
                {approveModalOpen && (
                    <div className="ld-modal-overlay">
                        <div className="ld-modal-box">
                            <div className="ld-modal-header">
                                <h3 className="ld-modal-title" style={{ color: '#047857' }}>Aprovar Crédito</h3>
                                <button onClick={() => setApproveModalOpen(false)} className="ld-modal-close"><FiX size={20} /></button>
                            </div>
                            <div className="ld-approve-summary-box">
                                <p><strong>Requerente:</strong> {loan.client?.name}</p>
                                <p><strong>Valor do Crédito:</strong> {formatCurrency(loan.amount)}</p>
                                <p><strong>Prazo:</strong> {loan.term} {loan.periodicity === 'monthly' ? (loan.term === 1 ? 'mês' : 'meses') : 'períodos'}</p>
                                <p><strong>Total a Reembolsar:</strong> {formatCurrency(loan.totalPayable)}</p>
                            </div>

                            {(loanPermissions?.approvalOverrideReason === 'owner_override' || loanPermissions?.approvalOverrideReason === 'single_approver_override') && (
                                <div className="ld-audit-override-note">
                                    <FiInfo size={16} style={{ flexShrink: 0, marginTop: '0.1rem' }} />
                                    <span>
                                        {loanPermissions.approvalOverrideReason === 'owner_override'
                                            ? 'Aprovação directa pelo Proprietário: esta operação ficará registada na trilha de auditoria do processo.'
                                            : 'Modo Operador Único: não existe outro aprovador activo na instituição; a aprovação directa ficará registada na auditoria.'}
                                    </span>
                                </div>
                            )}

                            {/* Saldo Disponível em Caixa */}
                            <div className={`ld-cash-balance-box ${cashBalance !== null && cashBalance < (loan.approvedAmount || loan.amount) ? 'insufficient' : 'sufficient'}`}>
                                <div className="ld-cash-balance-header">
                                    <div className="ld-cash-balance-icon">
                                        <FiDollarSign size={18} />
                                    </div>
                                    <div className="ld-cash-balance-info">
                                        <span className="ld-cash-balance-label">Saldo Disponível em Caixa</span>
                                        <div className="ld-cash-balance-amount">
                                            {loadingCashBalance ? (
                                                <span className="ld-cash-loading">A consultar caixa...</span>
                                            ) : (
                                                formatCurrency(cashBalance !== null ? cashBalance : 0)
                                            )}
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={fetchCashBalance}
                                        className="ld-cash-refresh-btn"
                                        title="Atualizar saldo do caixa"
                                    >
                                        <FiRefreshCw size={13} className={loadingCashBalance ? 'spin' : ''} />
                                    </button>
                                </div>
                                {!loadingCashBalance && cashBalance !== null && (
                                    <div className="ld-cash-balance-status">
                                        {cashBalance >= (loan.approvedAmount || loan.amount) ? (
                                            <span className="ld-cash-tag-ok">
                                                <FiCheckCircle size={13} /> Fundos suficientes em caixa para esta operação
                                            </span>
                                        ) : (
                                            <span className="ld-cash-tag-warn">
                                                <FiAlertTriangle size={13} /> Saldo em caixa insuficiente para cobrir o crédito ({formatCurrency(cashBalance)} vs {formatCurrency(loan.amount)})
                                            </span>
                                        )}
                                    </div>
                                )}
                            </div>

                            <p className="ld-modal-text" style={{ marginTop: '1rem' }}>
                                Confirma a aprovação deste crédito? O sistema irá gerar as parcelas de amortização e preparar o processo para desembolso.
                            </p>
                            <div className="ld-modal-actions">
                                <button onClick={() => setApproveModalOpen(false)} className="ld-btn-cancel">
                                    Cancelar
                                </button>
                                <button
                                    onClick={handleConfirmApprove}
                                    disabled={actionLoading || (cashBalance !== null && cashBalance < (loan.approvedAmount || loan.amount))}
                                    className="ld-btn-confirm-green"
                                    title={cashBalance !== null && cashBalance < (loan.approvedAmount || loan.amount) ? 'Saldo em caixa insuficiente' : 'Confirmar Aprovação'}
                                >
                                    {actionLoading ? 'A aprovar...' : 'Confirmar Aprovação'}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Modal Rejeição de Solicitação (Justificação Obrigatória - Requisito 5) */}
                {rejectModalOpen && (
                    <div className="ld-modal-overlay">
                        <div className="ld-modal-box">
                            <div className="ld-modal-header">
                                <h3 className="ld-modal-title" style={{ color: '#b91c1c' }}>Rejeitar Solicitação de Crédito</h3>
                                <button onClick={() => setRejectModalOpen(false)} className="ld-modal-close"><FiX size={20} /></button>
                            </div>
                            <p className="ld-modal-text">
                                A rejeição deste processo é definitiva. Conforme os requisitos institucionais, é obrigatório indicar a justificação técnica da recusa.
                            </p>
                            <div className="ld-form-group">
                                <label className="ld-form-label">
                                    Motivo da Rejeição <span style={{ color: '#ef4444' }}>*</span>
                                </label>
                                <textarea
                                    rows="3"
                                    value={rejectionReason}
                                    onChange={(e) => setRejectionReason(e.target.value)}
                                    placeholder="Indique claramente o motivo (ex.: Capacidade de endividamento excedida, histórico negativo...)"
                                    className="ld-form-textarea"
                                    required
                                />
                            </div>
                            <div className="ld-modal-actions">
                                <button onClick={() => setRejectModalOpen(false)} className="ld-btn-cancel">
                                    Cancelar
                                </button>
                                <button
                                    onClick={handleConfirmReject}
                                    disabled={actionLoading || !rejectionReason.trim()}
                                    className="ld-btn-confirm-red"
                                >
                                    {actionLoading ? 'A rejeitar...' : 'Confirmar Rejeição'}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Modal Desembolso (Maker - Passo a Passo) */}
                {disburseModalOpen && (
                    <div className="ld-modal-overlay">
                        <div className="ld-modal-box ld-modal-box-lg">
                            <div className="ld-modal-header">
                                <h3 className="ld-modal-title">Efectuar Desembolso de Fundos</h3>
                                <button onClick={() => setDisburseModalOpen(false)} className="ld-modal-close"><FiX size={20} /></button>
                            </div>

                            {/* Passo 1 */}
                            <div className="ld-disburse-step">
                                <div className="ld-disburse-step-header">
                                    <span className="ld-step-num">1</span>
                                    <div>
                                        <strong>Enviar Valor Solicitado ao Cliente</strong>
                                        <p>Transfira manualmente o montante aprovado para a conta/carteira do cliente.</p>
                                    </div>
                                </div>
                                <div className="ld-approve-summary-box" style={{ marginBottom: '0.75rem' }}>
                                    <p><strong>Beneficiário:</strong> {loan.client?.name} ({loan.client?.phone || 'Sem contacto'})</p>
                                    <p><strong>Valor a Transferir:</strong> {formatCurrency(loan.approvedAmount || loan.amount)}</p>
                                </div>
                                <div className={`ld-cash-balance-box ${cashBalance !== null && cashBalance < (loan.approvedAmount || loan.amount) ? 'insufficient' : 'sufficient'}`}>
                                    <div className="ld-cash-balance-header">
                                        <div className="ld-cash-balance-icon"><FiDollarSign size={18} /></div>
                                        <div className="ld-cash-balance-info">
                                            <span className="ld-cash-balance-label">Saldo Disponível em Caixa</span>
                                            <div className="ld-cash-balance-amount">
                                                {loadingCashBalance ? (
                                                    <span className="ld-cash-loading">A consultar caixa...</span>
                                                ) : (
                                                    formatCurrency(cashBalance !== null ? cashBalance : 0)
                                                )}
                                            </div>
                                        </div>
                                        <button type="button" onClick={fetchCashBalance} className="ld-cash-refresh-btn" title="Atualizar saldo do caixa">
                                            <FiRefreshCw size={13} className={loadingCashBalance ? 'spin' : ''} />
                                        </button>
                                    </div>
                                </div>
                            </div>

                            {/* Passo 2 */}
                            <div className="ld-disburse-step">
                                <div className="ld-disburse-step-header">
                                    <span className="ld-step-num">2</span>
                                    <div>
                                        <strong>Tipo de Transferência (Reflecte nas Estatísticas KPI)</strong>
                                        <p>Seleccione o canal utilizado pelo cliente para esta transferência.</p>
                                    </div>
                                </div>
                                <div className="ld-channel-grid">
                                    {DISBURSEMENT_CHANNELS.map((ch) => (
                                        <button
                                            key={ch.value}
                                            type="button"
                                            onClick={() => setDisbursementMethod(ch.value)}
                                            className={`ld-channel-card ${disbursementMethod === ch.value ? 'active' : ''}`}
                                        >
                                            <span className="ld-channel-dot" style={{ background: ch.color }}></span>
                                            <div>
                                                <strong>{ch.label}</strong>
                                                <span>{ch.badge}</span>
                                            </div>
                                        </button>
                                    ))}
                                </div>

                                {disbursementMethod === 'mpesa' && (
                                    <div style={{
                                        marginTop: '0.85rem',
                                        padding: '0.9rem 1rem',
                                        borderRadius: '12px',
                                        background: 'rgba(239, 68, 68, 0.08)',
                                        border: '1px solid rgba(239, 68, 68, 0.28)'
                                    }}>
                                        <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', cursor: 'pointer', fontWeight: 700, fontSize: '0.88rem', color: 'var(--text-heading)' }}>
                                            <input
                                                type="checkbox"
                                                checked={useAutomatedMpesa}
                                                onChange={(e) => setUseAutomatedMpesa(e.target.checked)}
                                            />
                                            <span>Enviar valor directamente para a carteira M-Pesa do cliente (B2C Automático)</span>
                                        </label>

                                        <div className="ld-form-group" style={{ marginTop: '0.75rem', marginBottom: 0 }}>
                                            <label className="ld-form-label">Número M-Pesa de Destino (84 / 85)</label>
                                            <input
                                                type="text"
                                                value={disbursementAccount}
                                                onChange={(e) => setDisbursementAccount(e.target.value)}
                                                placeholder="Ex.: 840000000 ou 258840000000"
                                                className="ld-form-input"
                                            />
                                        </div>

                                        {!loanPermissions?.mpesaB2cConfigured && (
                                            <p style={{ margin: '0.55rem 0 0', fontSize: '0.78rem', color: '#f59e0b' }}>
                                                Aviso: Em produção, configure <code>MPESA_API_HOST</code>, <code>MPESA_API_KEY</code>, <code>MPESA_PUBLIC_KEY</code>, <code>MPESA_ORIGIN</code> e <code>MPESA_SERVICE_PROVIDER_CODE</code> no <code>.env</code> do backend para transferência B2C real. Em desenvolvimento local, o envio será simulado.
                                            </p>
                                        )}
                                    </div>
                                )}
                                <div className="ld-form-group" style={{ marginTop: '0.75rem', marginBottom: 0 }}>
                                    <label className="ld-form-label">Referência da Transferência (Opcional)</label>
                                    <input
                                        type="text"
                                        value={disbursementReference}
                                        onChange={(e) => setDisbursementReference(e.target.value)}
                                        placeholder="Ex.: MP261206.1426.A001 ou NIB/VISA Ref"
                                        className="ld-form-input"
                                    />
                                </div>
                            </div>

                            {/* Passo 3 */}
                            <div className="ld-disburse-step">
                                <div className="ld-disburse-step-header">
                                    <span className="ld-step-num">3</span>
                                    <div>
                                        <strong>Upload do Comprovativo para Histórico</strong>
                                        <p>Anexe o recibo ou talão da transferência (PDF, JPG, PNG ou WEBP).</p>
                                    </div>
                                </div>
                                <label className="ld-proof-upload-box">
                                    <FiUploadCloud size={20} color="#0284c7" />
                                    <span>
                                        {disbursementProofFile
                                            ? `Selecionado: ${disbursementProofFile.name}`
                                            : 'Clique para carregar o comprovativo (opcional nesta fase)'}
                                    </span>
                                    <input
                                        type="file"
                                        accept=".pdf,.jpg,.jpeg,.png,.webp"
                                        style={{ display: 'none' }}
                                        onChange={(e) => setDisbursementProofFile(e.target.files?.[0] || null)}
                                    />
                                </label>
                                <div className="ld-form-group" style={{ marginTop: '0.75rem', marginBottom: 0 }}>
                                    <label className="ld-form-label">Observações do Desembolso (Opcional)</label>
                                    <textarea
                                        rows="2"
                                        value={disbursementNotes}
                                        onChange={(e) => setDisbursementNotes(e.target.value)}
                                        placeholder="Notas adicionais sobre a transferência..."
                                        className="ld-form-textarea"
                                    />
                                </div>
                            </div>

                            <div className="ld-modal-actions">
                                <button onClick={() => setDisburseModalOpen(false)} className="ld-btn-cancel">
                                    Cancelar
                                </button>
                                <button
                                    onClick={handleConfirmDisburse}
                                    disabled={actionLoading || (cashBalance !== null && cashBalance < (loan.approvedAmount || loan.amount))}
                                    className="ld-btn-confirm-purple"
                                >
                                    {actionLoading ? 'A submeter...' : 'Confirmar Pedido de Desembolso'}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Modal Autorizar e Concluir Desembolso (Checker - Passo a Passo) */}
                {authorizeDisburseModalOpen && (
                    <div className="ld-modal-overlay">
                        <div className="ld-modal-box ld-modal-box-lg">
                            <div className="ld-modal-header">
                                <h3 className="ld-modal-title" style={{ color: '#047857' }}>Autorizar e Concluir Desembolso</h3>
                                <button onClick={() => setAuthorizeDisburseModalOpen(false)} className="ld-modal-close"><FiX size={20} /></button>
                            </div>

                            {/* Passo 1 */}
                            <div className="ld-disburse-step">
                                <div className="ld-disburse-step-header">
                                    <span className="ld-step-num">1</span>
                                    <div>
                                        <strong>Confirmar Valor Enviado ao Cliente</strong>
                                        <p>Valide que a transferência do valor aprovado foi efectuada ao beneficiário.</p>
                                    </div>
                                </div>
                                <div className="ld-approve-summary-box" style={{ marginBottom: '0.75rem' }}>
                                    <p><strong>Beneficiário:</strong> {loan.client?.name} ({loan.client?.phone || 'Sem contacto'})</p>
                                    <p><strong>Valor Enviado:</strong> {formatCurrency(loan.approvedAmount || loan.amount)}</p>
                                    <p>
                                        <strong>Preferência do Cliente:</strong>{' '}
                                        {DISBURSEMENT_CHANNEL_MAP[loan.disbursementMethod]?.label || loan.disbursementMethod || 'Não definida'}{' '}
                                        · <strong>Carteira / Conta:</strong>{' '}
                                        {loan.disbursementAccount || loan.bankDetails?.accountNumber || loan.client?.phone || '---'}
                                    </p>
                                </div>
                                <div className={`ld-cash-balance-box ${cashBalance !== null && cashBalance < (loan.approvedAmount || loan.amount) ? 'insufficient' : 'sufficient'}`}>
                                    <div className="ld-cash-balance-header">
                                        <div className="ld-cash-balance-icon"><FiDollarSign size={18} /></div>
                                        <div className="ld-cash-balance-info">
                                            <span className="ld-cash-balance-label">Saldo Disponível em Caixa</span>
                                            <div className="ld-cash-balance-amount">
                                                {loadingCashBalance ? (
                                                    <span className="ld-cash-loading">A consultar caixa...</span>
                                                ) : (
                                                    formatCurrency(cashBalance !== null ? cashBalance : 0)
                                                )}
                                            </div>
                                        </div>
                                        <button type="button" onClick={fetchCashBalance} className="ld-cash-refresh-btn" title="Atualizar saldo do caixa">
                                            <FiRefreshCw size={13} className={loadingCashBalance ? 'spin' : ''} />
                                        </button>
                                    </div>
                                </div>
                            </div>

                            {/* Passo 2 */}
                            <div className="ld-disburse-step">
                                <div className="ld-disburse-step-header">
                                    <span className="ld-step-num">2</span>
                                    <div>
                                        <strong>Tipo de Transferência (Estatísticas KPI)</strong>
                                        <p>Confirme ou ajuste o canal utilizado (VISA, e-Mola, M-Pesa, mKesh, etc.).</p>
                                    </div>
                                </div>
                                <div className="ld-channel-grid">
                                    {DISBURSEMENT_CHANNELS.map((ch) => (
                                        <button
                                            key={ch.value}
                                            type="button"
                                            onClick={() => setDisbursementMethod(ch.value)}
                                            className={`ld-channel-card ${disbursementMethod === ch.value ? 'active' : ''}`}
                                        >
                                            <span className="ld-channel-dot" style={{ background: ch.color }}></span>
                                            <div>
                                                <strong>{ch.label}</strong>
                                                <span>{ch.badge}</span>
                                            </div>
                                        </button>
                                    ))}
                                </div>

                                {disbursementMethod === 'mpesa' && (
                                    <div style={{
                                        marginTop: '0.85rem',
                                        padding: '0.9rem 1rem',
                                        borderRadius: '12px',
                                        background: 'rgba(239, 68, 68, 0.08)',
                                        border: '1px solid rgba(239, 68, 68, 0.28)'
                                    }}>
                                        <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', cursor: 'pointer', fontWeight: 700, fontSize: '0.88rem', color: 'var(--text-heading)' }}>
                                            <input
                                                type="checkbox"
                                                checked={useAutomatedMpesa}
                                                onChange={(e) => setUseAutomatedMpesa(e.target.checked)}
                                            />
                                            <span>Enviar valor directamente para a carteira M-Pesa do cliente (B2C Automático)</span>
                                        </label>

                                        <div className="ld-form-group" style={{ marginTop: '0.75rem', marginBottom: 0 }}>
                                            <label className="ld-form-label">Número M-Pesa de Destino (84 / 85)</label>
                                            <input
                                                type="text"
                                                value={disbursementAccount}
                                                onChange={(e) => setDisbursementAccount(e.target.value)}
                                                placeholder="Ex.: 840000000 ou 258840000000"
                                                className="ld-form-input"
                                            />
                                        </div>

                                        {!loanPermissions?.mpesaB2cConfigured && (
                                            <p style={{ margin: '0.55rem 0 0', fontSize: '0.78rem', color: '#f59e0b' }}>
                                                Aviso: Em produção, configure <code>MPESA_API_HOST</code>, <code>MPESA_API_KEY</code>, <code>MPESA_PUBLIC_KEY</code>, <code>MPESA_ORIGIN</code> e <code>MPESA_SERVICE_PROVIDER_CODE</code> no <code>.env</code> do backend para transferência B2C real. Em desenvolvimento local, o envio será simulado.
                                            </p>
                                        )}
                                    </div>
                                )}
                                <div className="ld-form-group" style={{ marginTop: '0.75rem', marginBottom: 0 }}>
                                    <label className="ld-form-label">Referência da Transação (Opcional)</label>
                                    <input
                                        type="text"
                                        value={disbursementReference}
                                        onChange={(e) => setDisbursementReference(e.target.value)}
                                        placeholder="Ex.: Código da transação ou comprovativo bancário"
                                        className="ld-form-input"
                                    />
                                </div>
                            </div>

                            {/* Passo 3 */}
                            <div className="ld-disburse-step">
                                <div className="ld-disburse-step-header">
                                    <span className="ld-step-num">3</span>
                                    <div>
                                        <strong>Comprovativo da Transferência <span style={{ color: '#ef4444' }}>*</span></strong>
                                        <p>O ficheiro ficará arquivado permanentemente no Histórico do Processo.</p>
                                    </div>
                                </div>
                                {loan.disbursementProof?.fileUrl && !disbursementProofFile && (
                                    <div className="ld-existing-proof-pill">
                                        <span>Anexado anteriormente: <strong>{loan.disbursementProof.fileName || 'Comprovativo'}</strong></span>
                                        <button type="button" onClick={handleOpenDisbursementProof} className="ld-inline-preview-btn">
                                            <FiEye size={13} /> Ver
                                        </button>
                                    </div>
                                )}
                                <label className="ld-proof-upload-box">
                                    <FiUploadCloud size={20} color="#047857" />
                                    <span>
                                        {disbursementProofFile
                                            ? `Novo ficheiro: ${disbursementProofFile.name}`
                                            : (loan.disbursementProof?.fileUrl
                                                ? 'Substituir comprovativo (opcional)'
                                                : 'Clique para fazer upload do comprovativo (PDF ou Imagem) *')}
                                    </span>
                                    <input
                                        type="file"
                                        accept=".pdf,.jpg,.jpeg,.png,.webp"
                                        style={{ display: 'none' }}
                                        onChange={(e) => setDisbursementProofFile(e.target.files?.[0] || null)}
                                    />
                                </label>
                                <div className="ld-form-group" style={{ marginTop: '0.75rem', marginBottom: 0 }}>
                                    <label className="ld-form-label">Observações (Opcional)</label>
                                    <textarea
                                        rows="2"
                                        value={disbursementNotes}
                                        onChange={(e) => setDisbursementNotes(e.target.value)}
                                        placeholder="Ex.: Transferido e confirmado pelo cliente."
                                        className="ld-form-textarea"
                                    />
                                </div>
                            </div>

                            <div className="ld-modal-actions">
                                <button onClick={() => setAuthorizeDisburseModalOpen(false)} className="ld-btn-cancel">
                                    Cancelar
                                </button>
                                <button
                                    onClick={handleApproveDisbursement}
                                    disabled={
                                        actionLoading ||
                                        (cashBalance !== null && cashBalance < (loan.approvedAmount || loan.amount)) ||
                                        (!disbursementProofFile && !loan.disbursementProof?.fileUrl)
                                    }
                                    className="ld-btn-confirm-green"
                                    title={(!disbursementProofFile && !loan.disbursementProof?.fileUrl) ? 'Faça o upload do comprovativo no Passo 3 antes de concluir' : 'Autorizar e Registar Desembolso'}
                                >
                                    {actionLoading ? 'A concluir...' : 'Autorizar e Registar Desembolso'}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Modal Visualizador Autenticado de Comprovativo de Desembolso */}
                {proofViewerOpen && (
                    <div className="ld-modal-overlay">
                        <div className="ld-modal-box ld-modal-box-lg">
                            <div className="ld-modal-header">
                                <h3 className="ld-modal-title" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                    <FiFileText size={18} color="#0284c7" /> Comprovativo de Desembolso
                                </h3>
                                <button onClick={handleCloseDisbursementProof} className="ld-modal-close"><FiX size={20} /></button>
                            </div>
                            {proofLoading ? (
                                <div style={{ padding: '3rem', textAlign: 'center', color: '#64748b' }}>
                                    <FiRefreshCw className="ld-spin" size={24} /> A carregar comprovativo...
                                </div>
                            ) : proofBlobUrl ? (
                                <div>
                                    {proofMimeType.includes('pdf') ? (
                                        <iframe
                                            src={proofBlobUrl}
                                            title="Comprovativo de Desembolso"
                                            style={{ width: '100%', height: '62vh', border: '1px solid #e2e8f0', borderRadius: '10px' }}
                                        />
                                    ) : (
                                        <div style={{ textAlign: 'center', background: '#f8fafc', padding: '1rem', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
                                            <img
                                                src={proofBlobUrl}
                                                alt="Comprovativo de Desembolso"
                                                style={{ maxWidth: '100%', maxHeight: '62vh', objectFit: 'contain', borderRadius: '8px' }}
                                            />
                                        </div>
                                    )}
                                    <div className="ld-modal-actions" style={{ marginTop: '1rem' }}>
                                        <a
                                            href={proofBlobUrl}
                                            download={loan.disbursementProof?.fileName || `comprovativo-${protocolCode}`}
                                            className="ld-btn-action ld-btn-disburse"
                                            style={{ textDecoration: 'none' }}
                                        >
                                            <FiDownload size={16} /> Baixar Ficheiro
                                        </a>
                                        <button onClick={handleCloseDisbursementProof} className="ld-btn-cancel">
                                            Fechar
                                        </button>
                                    </div>
                                </div>
                            ) : null}
                        </div>
                    </div>
                )}

                {/* Modal Registo de Pagamento de Parcela */}
                {paymentModal.isOpen && (
                    <div className="ld-modal-overlay">
                        <div className="ld-modal-box">
                            <div className="ld-modal-header">
                                <h3 className="ld-modal-title">Registar Pagamento de Parcela</h3>
                                <button onClick={() => setPaymentModal({ ...paymentModal, isOpen: false })} className="ld-modal-close"><FiX size={20} /></button>
                            </div>
                            <p className="ld-modal-text">
                                Liquidar a parcela <strong>#{paymentModal.installment?.installmentNumber}</strong> do crédito <strong>{protocolCode}</strong>.
                            </p>
                            <form onSubmit={handleProcessPayment}>
                                <div className="ld-form-group">
                                    <label className="ld-form-label">Montante a Liquidar (MT) *</label>
                                    <input
                                        type="number"
                                        step="0.01"
                                        min="1"
                                        value={paymentModal.amount}
                                        onChange={(e) => setPaymentModal({ ...paymentModal, amount: e.target.value })}
                                        className="ld-form-input"
                                        required
                                    />
                                </div>
                                <div className="ld-form-group">
                                    <label className="ld-form-label">Método de Pagamento *</label>
                                    <select
                                        value={paymentModal.method}
                                        onChange={(e) => setPaymentModal({ ...paymentModal, method: e.target.value })}
                                        className="ld-form-select"
                                    >
                                        <option value="mpesa">M-Pesa</option>
                                        <option value="emola">e-Mola</option>
                                        <option value="bank_transfer">Transferência Bancária</option>
                                        <option value="cash">Dinheiro (Numerário)</option>
                                    </select>
                                </div>
                                <div className="ld-form-group">
                                    <label className="ld-form-label">Referência da Transação / Recibo (Opcional)</label>
                                    <input
                                        type="text"
                                        placeholder="Ex.: MP261122.1402.G001"
                                        value={paymentModal.transactionRef}
                                        onChange={(e) => setPaymentModal({ ...paymentModal, transactionRef: e.target.value })}
                                        className="ld-form-input"
                                    />
                                </div>
                                <div className="ld-modal-actions">
                                    <button
                                        type="button"
                                        onClick={() => setPaymentModal({ ...paymentModal, isOpen: false })}
                                        className="ld-btn-cancel"
                                    >
                                        Cancelar
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={paymentModal.processing}
                                        className="ld-btn-confirm-green"
                                    >
                                        {paymentModal.processing ? 'A registar...' : 'Confirmar Pagamento'}
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )}

                {/* Modal Visualização Ampliada de Foto de Garantia */}
                {previewPhotoUrl && (
                    <div className="ld-modal-overlay" onClick={() => setPreviewPhotoUrl(null)}>
                        <div className="ld-photo-lightbox" onClick={(e) => e.stopPropagation()}>
                            <div className="ld-lightbox-header">
                                <span>Fotografia do Bem em Garantia</span>
                                <button onClick={() => setPreviewPhotoUrl(null)} className="ld-lightbox-close"><FiX size={20} /></button>
                            </div>
                            <div className="ld-lightbox-body">
                                <img src={previewPhotoUrl} alt="Garantia Ampliada" />
                            </div>
                        </div>
                    </div>
                )}

                {/* Modal Feedback Genérico */}
                <Modal
                    isOpen={feedbackModal.isOpen}
                    onClose={() => setFeedbackModal({ ...feedbackModal, isOpen: false })}
                    title={feedbackModal.title}
                    message={feedbackModal.message}
                    type={feedbackModal.type}
                />
            </div>

            {/* Estilos Scoped Fintech Mozambican Microcredit */}
            <style>{`
                .ld-page {
                    width: 100%;
                    max-width: 1200px;
                    margin: 0 auto;
                    padding: 1.5rem 1rem 4rem 1rem;
                    color: #0f172a;
                    font-family: inherit;
                    box-sizing: border-box;
                    overflow-x: hidden;
                }

                .ld-loading-container, .ld-not-found-card {
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    justify-content: center;
                    gap: 1rem;
                    min-height: 50vh;
                    text-align: center;
                    padding: 2rem;
                }
                .ld-spin {
                    animation: spin 1s linear infinite;
                }
                @keyframes spin {
                    from { transform: rotate(0deg); }
                    to { transform: rotate(360deg); }
                }

                /* Header */
                .ld-header {
                    margin-bottom: 2rem;
                }
                .ld-header-top {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    flex-wrap: wrap;
                    gap: 0.75rem;
                    margin-bottom: 0.75rem;
                }
                .ld-btn-back-link {
                    background: none;
                    border: none;
                    color: #64748b;
                    display: inline-flex;
                    align-items: center;
                    gap: 0.4rem;
                    font-size: 0.88rem;
                    font-weight: 600;
                    cursor: pointer;
                    padding: 0;
                    transition: color 0.2s;
                }
                .ld-btn-back-link:hover {
                    color: #0284c7;
                }
                .ld-header-tags {
                    display: flex;
                    align-items: center;
                    gap: 0.6rem;
                }
                .ld-tag-periodicity {
                    padding: 0.25rem 0.65rem;
                    background: rgba(2, 132, 199, 0.12);
                    color: #0284c7;
                    border: 1px solid rgba(2, 132, 199, 0.25);
                    border-radius: 8px;
                    font-size: 0.75rem;
                    font-weight: 700;
                    letter-spacing: 0.02em;
                }
                .ld-tag-id {
                    font-size: 0.8rem;
                    color: #94a3b8;
                    font-weight: 500;
                }

                .ld-header-main {
                    display: flex;
                    align-items: flex-start;
                    justify-content: space-between;
                    flex-wrap: wrap;
                    gap: 1.25rem;
                }
                .ld-main-title {
                    font-size: 1.85rem;
                    font-weight: 800;
                    letter-spacing: -0.02em;
                    margin: 0;
                    color: var(--text-heading, #ffffff);
                }
                .ld-protocol-badge {
                    display: inline-block;
                    margin-top: 0.35rem;
                    font-size: 1.05rem;
                    font-weight: 700;
                    color: var(--primary, #38bdf8);
                }

                /* Action buttons */
                .ld-action-buttons {
                    display: flex;
                    align-items: center;
                    gap: 0.65rem;
                    flex-wrap: wrap;
                }
                .ld-btn-action {
                    display: inline-flex;
                    align-items: center;
                    gap: 0.45rem;
                    padding: 0.65rem 1.15rem;
                    border-radius: 12px;
                    font-size: 0.88rem;
                    font-weight: 700;
                    cursor: pointer;
                    transition: all 0.2s ease;
                    border: none;
                }
                .ld-btn-analyze {
                    background: #e0f2fe;
                    color: #0369a1;
                    border: 1px solid #bae6fd;
                }
                .ld-btn-analyze:hover {
                    background: #bae6fd;
                }
                .ld-btn-approve {
                    background: #10b981;
                    color: #ffffff;
                    box-shadow: 0 4px 12px rgba(16, 185, 129, 0.25);
                }
                .ld-btn-approve:hover {
                    background: #059669;
                }
                .ld-btn-reject {
                    background: #fff;
                    color: #dc2626;
                    border: 1.5px solid #fca5a5;
                }
                .ld-btn-reject:hover {
                    background: #fef2f2;
                }
                .ld-btn-disburse {
                    background: #0284c7;
                    color: #ffffff;
                    box-shadow: 0 4px 12px rgba(2, 132, 199, 0.25);
                }
                .ld-btn-disburse:hover {
                    background: #0369a1;
                }
                .ld-btn-disabled {
                    background: #f1f5f9;
                    color: #94a3b8;
                    cursor: not-allowed;
                }
                .ld-btn-icon {
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    padding: 0.65rem;
                    border-radius: 12px;
                    background: #ffffff;
                    border: 1px solid #e2e8f0;
                    color: #475569;
                    cursor: pointer;
                    transition: all 0.2s;
                }
                .ld-btn-icon:hover {
                    background: #f8fafc;
                    color: #0f172a;
                }

                /* Cards Superiores: Perfil e Condições (Acima do Valor do Crédito) */
                .ld-top-cards-grid {
                    display: grid;
                    grid-template-columns: 1fr 1.35fr;
                    gap: 1.5rem;
                    margin-bottom: 1.75rem;
                }
                .ld-top-client-card, .ld-top-conditions-card {
                    margin-bottom: 0;
                    min-width: 0;
                    max-width: 100%;
                }
                .ld-conditions-grid {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 1.15rem;
                }

                /* Resumo financeiro - 4 cards */
                .ld-summary-cards-grid {
                    display: grid;
                    grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
                    gap: 1.25rem;
                    margin-bottom: 2rem;
                }
                .ld-summary-card {
                    background: #ffffff;
                    border: 1px solid #eef2f6;
                    border-radius: 16px;
                    padding: 1.35rem;
                    box-shadow: 0 4px 20px -2px rgba(0, 0, 0, 0.04);
                    display: flex;
                    flex-direction: column;
                    min-width: 0;
                    max-width: 100%;
                }
                .ld-summary-card-header {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    margin-bottom: 0.65rem;
                }
                .ld-card-label {
                    font-size: 0.78rem;
                    font-weight: 700;
                    color: #64748b;
                    text-transform: uppercase;
                    letter-spacing: 0.03em;
                }
                .ld-card-icon-wrapper {
                    width: 32px;
                    height: 32px;
                    border-radius: 10px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                }
                .ld-summary-amount {
                    font-size: clamp(1.2rem, 2vw, 1.55rem);
                    font-weight: 800;
                    color: #0f172a;
                    letter-spacing: -0.02em;
                    line-height: 1.2;
                    word-break: break-word;
                }
                .ld-summary-subtext {
                    font-size: 0.78rem;
                    color: #94a3b8;
                    margin-top: 0.4rem;
                }
                .ld-summary-subtext-positive {
                    font-size: 0.78rem;
                    color: #059669;
                    font-weight: 600;
                    margin-top: 0.4rem;
                }
                .ld-status-pill {
                    display: inline-block;
                    padding: 0.3rem 0.75rem;
                    border-radius: 999px;
                    font-size: 0.8rem;
                    font-weight: 700;
                    border: 1px solid;
                }

                /* Layout Principal em 2 Colunas */
                .ld-main-layout-grid {
                    display: grid;
                    grid-template-columns: minmax(0, 1.8fr) minmax(0, 1.2fr);
                    gap: 1.75rem;
                }
                .ld-col-left, .ld-col-right {
                    display: flex;
                    flex-direction: column;
                    gap: 1.75rem;
                    min-width: 0;
                    max-width: 100%;
                }

                /* Cards gerais */
                .ld-card {
                    background: #ffffff;
                    border: 1px solid #eef2f6;
                    border-radius: 18px;
                    padding: 1.5rem;
                    box-shadow: 0 4px 20px -2px rgba(0, 0, 0, 0.04);
                    min-width: 0;
                    max-width: 100%;
                }
                .ld-card-header {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    flex-wrap: wrap;
                    gap: 0.85rem;
                    margin-bottom: 1.35rem;
                }
                .ld-card-title-group {
                    display: flex;
                    align-items: center;
                    gap: 0.75rem;
                }
                .ld-card-icon-box {
                    width: 38px;
                    height: 38px;
                    border-radius: 12px;
                    background: #e0f2fe;
                    color: #0284c7;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                }
                .ld-card-title {
                    font-size: 1.12rem;
                    font-weight: 800;
                    color: #0f172a;
                    margin: 0;
                }
                .ld-card-subtitle {
                    font-size: 0.8rem;
                    color: #64748b;
                    margin: 0.15rem 0 0 0;
                }

                /* Plano de Amortização */
                .ld-amortization-totals {
                    display: flex;
                    align-items: center;
                    gap: 0.85rem;
                }
                .ld-total-pill {
                    text-align: right;
                }
                .ld-total-label {
                    display: block;
                    font-size: 0.7rem;
                    color: #94a3b8;
                    text-transform: uppercase;
                    font-weight: 700;
                }
                .ld-total-val {
                    font-size: 0.95rem;
                    font-weight: 800;
                }

                /* Tabela */
                .ld-table-responsive {
                    overflow-x: auto;
                    border: 1px solid #f1f5f9;
                    border-radius: 14px;
                }
                .ld-table {
                    width: 100%;
                    border-collapse: collapse;
                    font-size: 0.85rem;
                    text-align: left;
                }
                .ld-table th {
                    background: #f8fafc;
                    color: #64748b;
                    font-weight: 700;
                    padding: 0.8rem 0.9rem;
                    border-bottom: 2px solid #e2e8f0;
                    text-transform: uppercase;
                    font-size: 0.72rem;
                    letter-spacing: 0.03em;
                    white-space: nowrap;
                }
                .ld-table td {
                    padding: 0.85rem 0.9rem;
                    border-bottom: 1px solid #f1f5f9;
                    white-space: nowrap;
                    vertical-align: middle;
                }
                .ld-table tr.row-overdue {
                    background: #fef2f2;
                }
                .ld-badge-mini-danger {
                    display: block;
                    font-size: 0.65rem;
                    color: #dc2626;
                    font-weight: 800;
                }
                .ld-paid-mini {
                    display: block;
                    font-size: 0.7rem;
                    color: #d97706;
                    font-weight: 600;
                }
                .ld-pill-sm {
                    display: inline-block;
                    padding: 0.25rem 0.65rem;
                    border-radius: 999px;
                    font-size: 0.75rem;
                    font-weight: 700;
                    border: 1px solid;
                }
                .ld-btn-pay {
                    display: inline-flex;
                    align-items: center;
                    gap: 0.35rem;
                    padding: 0.35rem 0.75rem;
                    background: #0284c7;
                    color: #ffffff;
                    border: none;
                    border-radius: 8px;
                    font-size: 0.75rem;
                    font-weight: 700;
                    cursor: pointer;
                    transition: background 0.2s;
                }
                .ld-btn-pay:hover {
                    background: #0369a1;
                }

                /* Finalidade */
                .ld-purpose-content {
                    display: flex;
                    flex-direction: column;
                    gap: 1rem;
                }
                .ld-purpose-text {
                    font-size: 1.05rem;
                    font-weight: 600;
                    color: #1e293b;
                    margin: 0;
                    line-height: 1.5;
                }
                .ld-notes-box {
                    display: flex;
                    gap: 0.65rem;
                    padding: 0.9rem 1.1rem;
                    background: #f8fafc;
                    border-left: 3px solid #0284c7;
                    border-radius: 10px;
                    font-size: 0.88rem;
                }
                .ld-rejection-box {
                    display: flex;
                    gap: 0.65rem;
                    padding: 0.9rem 1.1rem;
                    background: #fef2f2;
                    border: 1px solid #fecaca;
                    border-radius: 10px;
                    font-size: 0.88rem;
                    color: #b91c1c;
                }

                /* Risco */
                .ld-risk-indicators-grid {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 2rem;
                }
                .ld-indicator-label {
                    font-size: 0.78rem;
                    font-weight: 700;
                    color: #64748b;
                    text-transform: uppercase;
                }
                .ld-performance-score-card {
                    margin-top: 1.25rem;
                    padding: 1rem 1.25rem;
                    background: #f8fafc;
                    border-radius: 14px;
                    border: 1px solid #eef2f6;
                }
                .ld-score-title {
                    display: block;
                    font-size: 0.75rem;
                    color: #64748b;
                    font-weight: 600;
                    text-transform: uppercase;
                }
                .ld-score-number {
                    font-size: 1.6rem;
                    font-weight: 900;
                    color: #0f172a;
                    margin: 0.2rem 0;
                }
                .ld-score-max {
                    font-size: 0.9rem;
                    color: #94a3b8;
                    font-weight: 500;
                }
                .ld-score-desc {
                    font-size: 0.75rem;
                    color: #94a3b8;
                }
                .ld-risk-metrics-col {
                    display: flex;
                    flex-direction: column;
                    gap: 1rem;
                }
                .ld-risk-metric-box {
                    padding: 0.9rem 1.1rem;
                    background: #f8fafc;
                    border-radius: 12px;
                    border-left: 4px solid #f59e0b;
                    border: 1px solid #eef2f6;
                    border-left-width: 4px;
                }
                .ld-metric-title {
                    display: block;
                    font-size: 0.72rem;
                    color: #64748b;
                    font-weight: 700;
                    text-transform: uppercase;
                }
                .ld-metric-val {
                    display: block;
                    font-size: 1.2rem;
                    font-weight: 800;
                    color: #0f172a;
                    margin-top: 0.2rem;
                }
                .ld-alert-danger-box {
                    display: flex;
                    align-items: center;
                    gap: 0.75rem;
                    padding: 0.85rem 1rem;
                    background: #fef2f2;
                    border: 1px solid #fecaca;
                    border-radius: 12px;
                    color: #b91c1c;
                }

                /* Garantias */
                .ld-empty-collateral-box {
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    text-align: center;
                    padding: 2.5rem 1.5rem;
                    border: 1.5px dashed #cbd5e1;
                    border-radius: 14px;
                    background: #f8fafc;
                }
                .ld-empty-title {
                    font-size: 0.95rem;
                    font-weight: 700;
                    color: #334155;
                    margin: 0.6rem 0 0.2rem 0;
                }
                .ld-empty-subtitle {
                    font-size: 0.82rem;
                    color: #64748b;
                    margin: 0;
                }
                .ld-collateral-grid {
                    display: grid;
                    grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
                    gap: 1.25rem;
                }
                .ld-collateral-card {
                    background: #f8fafc;
                    border: 1px solid #e2e8f0;
                    border-radius: 14px;
                    overflow: hidden;
                    display: flex;
                    flex-direction: column;
                }
                .ld-collateral-card-top {
                    padding: 1.15rem;
                    border-bottom: 1px solid #e2e8f0;
                    display: flex;
                    justify-content: space-between;
                    align-items: flex-start;
                    gap: 0.75rem;
                }
                .ld-collateral-type {
                    font-size: 0.72rem;
                    color: #0284c7;
                    font-weight: 800;
                    text-transform: uppercase;
                }
                .ld-collateral-desc {
                    font-size: 0.95rem;
                    font-weight: 700;
                    color: #0f172a;
                    margin: 0.25rem 0 0 0;
                }
                .ld-collateral-val {
                    display: block;
                    font-size: 1.05rem;
                    font-weight: 800;
                    color: #059669;
                }
                .ld-collateral-val-label {
                    font-size: 0.7rem;
                    color: #94a3b8;
                }
                .ld-collateral-photos-section {
                    padding: 1.15rem;
                    background: #ffffff;
                    flex: 1;
                    display: flex;
                    flex-direction: column;
                    justify-content: space-between;
                    gap: 0.85rem;
                }
                .ld-collateral-gallery {
                    display: flex;
                    gap: 0.6rem;
                    flex-wrap: wrap;
                }
                .ld-photo-thumb {
                    width: 72px;
                    height: 72px;
                    border-radius: 10px;
                    overflow: hidden;
                    border: 1px solid #cbd5e1;
                    cursor: pointer;
                    transition: transform 0.2s;
                }
                .ld-photo-thumb:hover {
                    transform: scale(1.04);
                }
                .ld-photo-thumb img {
                    width: 100%;
                    height: 100%;
                    object-fit: cover;
                }
                .ld-no-photos-box {
                    display: flex;
                    align-items: center;
                    gap: 0.5rem;
                    padding: 0.75rem;
                    background: #f8fafc;
                    border-radius: 8px;
                    border: 1px dashed #e2e8f0;
                    color: #64748b;
                    font-size: 0.78rem;
                }
                .ld-btn-upload-collateral {
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    gap: 0.45rem;
                    padding: 0.6rem;
                    border-radius: 10px;
                    background: #e0f2fe;
                    border: 1px solid #bae6fd;
                    color: #0284c7;
                    font-size: 0.8rem;
                    font-weight: 700;
                    cursor: pointer;
                    transition: all 0.2s;
                }
                .ld-btn-upload-collateral:hover {
                    background: #bae6fd;
                }

                /* Sidebar: Perfil */
                .ld-client-profile-box {
                    display: flex;
                    align-items: center;
                    gap: 1rem;
                    padding: 1rem;
                    background: #f8fafc;
                    border-radius: 14px;
                    margin-bottom: 1.25rem;
                }
                .ld-client-avatar {
                    width: 48px;
                    height: 48px;
                    border-radius: 12px;
                    background: #e0f2fe;
                    color: #0284c7;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-weight: 900;
                    font-size: 1.3rem;
                }
                .ld-client-name {
                    font-size: 1.05rem;
                    font-weight: 800;
                    color: #0f172a;
                    margin: 0 0 0.2rem 0;
                }
                .ld-link-client-profile {
                    color: #0284c7;
                    font-size: 0.8rem;
                    font-weight: 700;
                    text-decoration: none;
                    display: inline-flex;
                    align-items: center;
                    gap: 0.35rem;
                }
                .ld-link-client-profile:hover {
                    text-decoration: underline;
                }
                .ld-client-info-list {
                    display: flex;
                    flex-direction: column;
                    gap: 1rem;
                }
                .ld-client-info-item {
                    display: flex;
                    flex-direction: column;
                    gap: 0.25rem;
                }
                .ld-info-label {
                    font-size: 0.72rem;
                    color: #94a3b8;
                    font-weight: 700;
                    text-transform: uppercase;
                }
                .ld-info-value {
                    font-size: 0.92rem;
                    font-weight: 700;
                    color: #1e293b;
                }

                /* Condições */
                .ld-conditions-list {
                    display: flex;
                    flex-direction: column;
                    gap: 1.15rem;
                }
                .ld-condition-item {
                    display: flex;
                    align-items: center;
                    gap: 0.85rem;
                }
                .ld-cond-icon {
                    width: 34px;
                    height: 34px;
                    border-radius: 10px;
                    background: #e0f2fe;
                    color: #0284c7;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    flex-shrink: 0;
                }
                .ld-cond-label {
                    display: block;
                    font-size: 0.72rem;
                    color: #94a3b8;
                    font-weight: 700;
                    text-transform: uppercase;
                }
                .ld-cond-value {
                    display: block;
                    font-size: 0.92rem;
                    font-weight: 700;
                    color: #0f172a;
                }

                /* Linha do Tempo Vertical */
                .ld-timeline-vertical {
                    display: flex;
                    flex-direction: column;
                    gap: 0;
                }
                .ld-timeline-item {
                    display: flex;
                    gap: 1rem;
                    position: relative;
                }
                .ld-timeline-marker {
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    width: 16px;
                }
                .ld-timeline-dot {
                    width: 10px;
                    height: 10px;
                    border-radius: 50%;
                    background: #0284c7;
                    box-shadow: 0 0 0 3px #e0f2fe;
                    margin-top: 5px;
                }
                .ld-timeline-line {
                    width: 2px;
                    flex: 1;
                    background: #e2e8f0;
                    margin: 6px 0;
                }
                .ld-timeline-content {
                    padding-bottom: 1.25rem;
                    flex: 1;
                }
                .ld-timeline-title {
                    font-size: 0.85rem;
                    font-weight: 700;
                    color: #0f172a;
                }
                .ld-timeline-date {
                    font-size: 0.72rem;
                    color: #94a3b8;
                    margin-top: 0.15rem;
                }
                .ld-timeline-author {
                    font-size: 0.72rem;
                    color: #0284c7;
                    font-weight: 600;
                    margin-top: 0.15rem;
                }
                .ld-timeline-notes {
                    margin-top: 0.35rem;
                    padding: 0.4rem 0.65rem;
                    background: #f8fafc;
                    border-radius: 6px;
                    font-size: 0.78rem;
                    color: #475569;
                }

                /* Modais */
                .ld-modal-overlay {
                    position: fixed;
                    inset: 0;
                    background: rgba(15, 23, 42, 0.65);
                    backdrop-filter: blur(4px);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    z-index: 10000;
                    padding: 1rem;
                }
                .ld-modal-box {
                    background: #ffffff;
                    border-radius: 18px;
                    width: 100%;
                    max-width: 480px;
                    padding: 1.75rem;
                    box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.2);
                    animation: modalSlide 0.25s cubic-bezier(0.16, 1, 0.3, 1);
                }
                @keyframes modalSlide {
                    from { transform: translateY(15px); opacity: 0; }
                    to { transform: translateY(0); opacity: 1; }
                }
                .ld-modal-header {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    margin-bottom: 1rem;
                }
                .ld-modal-title {
                    font-size: 1.2rem;
                    font-weight: 800;
                    color: #0f172a;
                    margin: 0;
                }
                .ld-modal-close {
                    background: none;
                    border: none;
                    color: #94a3b8;
                    cursor: pointer;
                    padding: 0.25rem;
                }
                .ld-modal-text {
                    font-size: 0.92rem;
                    color: #475569;
                    line-height: 1.5;
                    margin-bottom: 1.25rem;
                }
                .ld-approve-summary-box {
                    background: #f8fafc;
                    border: 1px solid #e2e8f0;
                    border-radius: 12px;
                    padding: 0.85rem 1rem;
                    font-size: 0.88rem;
                    display: flex;
                    flex-direction: column;
                    gap: 0.35rem;
                }
                .ld-cash-balance-box {
                    margin-top: 1rem;
                    padding: 0.95rem 1.15rem;
                    border-radius: 14px;
                    border: 1.5px solid #e2e8f0;
                    background: #f8fafc;
                    transition: all 0.2s;
                }
                .ld-cash-balance-box.sufficient {
                    background: #f0fdf4;
                    border-color: #bbf7d0;
                }
                .ld-cash-balance-box.insufficient {
                    background: #fef2f2;
                    border-color: #fecaca;
                }
                .ld-cash-balance-header {
                    display: flex;
                    align-items: center;
                    gap: 0.85rem;
                }
                .ld-cash-balance-icon {
                    width: 38px;
                    height: 38px;
                    border-radius: 10px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    background: #e0f2fe;
                    color: #0284c7;
                    flex-shrink: 0;
                }
                .ld-cash-balance-box.sufficient .ld-cash-balance-icon {
                    background: #dcfce7;
                    color: #15803d;
                }
                .ld-cash-balance-box.insufficient .ld-cash-balance-icon {
                    background: #fee2e2;
                    color: #b91c1c;
                }
                .ld-cash-balance-info {
                    flex: 1;
                }
                .ld-cash-balance-label {
                    display: block;
                    font-size: 0.72rem;
                    font-weight: 700;
                    text-transform: uppercase;
                    letter-spacing: 0.03em;
                    color: #64748b;
                }
                .ld-cash-balance-amount {
                    font-size: 1.25rem;
                    font-weight: 800;
                    color: #0f172a;
                    line-height: 1.2;
                    margin-top: 0.15rem;
                }
                .ld-cash-loading {
                    font-size: 0.85rem;
                    color: #94a3b8;
                    font-weight: 500;
                }
                .ld-cash-refresh-btn {
                    background: none;
                    border: 1px solid #cbd5e1;
                    color: #64748b;
                    padding: 0.35rem;
                    border-radius: 8px;
                    cursor: pointer;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    transition: all 0.2s;
                }
                .ld-cash-refresh-btn:hover {
                    background: #ffffff;
                    color: #0284c7;
                    border-color: #0284c7;
                }
                .ld-cash-balance-status {
                    margin-top: 0.65rem;
                    padding-top: 0.55rem;
                    border-top: 1px solid rgba(0,0,0,0.06);
                }
                .ld-cash-tag-ok {
                    display: inline-flex;
                    align-items: center;
                    gap: 0.35rem;
                    font-size: 0.78rem;
                    font-weight: 700;
                    color: #15803d;
                }
                .ld-cash-tag-warn {
                    display: inline-flex;
                    align-items: center;
                    gap: 0.35rem;
                    font-size: 0.78rem;
                    font-weight: 700;
                    color: #b91c1c;
                }
                .ld-form-group {
                    display: flex;
                    flex-direction: column;
                    gap: 0.4rem;
                    margin-bottom: 1.25rem;
                }
                .ld-form-label {
                    font-size: 0.8rem;
                    font-weight: 700;
                    color: #334155;
                }
                .ld-form-input, .ld-form-select, .ld-form-textarea {
                    width: 100%;
                    padding: 0.75rem 0.9rem;
                    border: 1px solid #cbd5e1;
                    border-radius: 10px;
                    font-size: 0.92rem;
                    color: #0f172a;
                    background: #ffffff;
                    outline: none;
                    font-family: inherit;
                }
                .ld-form-input:focus, .ld-form-select:focus, .ld-form-textarea:focus {
                    border-color: #0284c7;
                    box-shadow: 0 0 0 3px rgba(2, 132, 199, 0.15);
                }
                .ld-modal-actions {
                    display: flex;
                    align-items: center;
                    justify-content: flex-end;
                    gap: 0.75rem;
                    margin-top: 1.5rem;
                }
                .ld-btn-cancel {
                    padding: 0.65rem 1.15rem;
                    background: #f1f5f9;
                    border: none;
                    border-radius: 10px;
                    font-size: 0.88rem;
                    font-weight: 700;
                    color: #475569;
                    cursor: pointer;
                }
                .ld-btn-confirm-purple {
                    padding: 0.65rem 1.25rem;
                    background: #0284c7;
                    border: none;
                    border-radius: 10px;
                    font-size: 0.88rem;
                    font-weight: 700;
                    color: #ffffff;
                    cursor: pointer;
                    transition: background 0.2s;
                }
                .ld-btn-confirm-purple:hover {
                    background: #0369a1;
                }
                .ld-btn-confirm-green {
                    padding: 0.65rem 1.25rem;
                    background: #10b981;
                    border: none;
                    border-radius: 10px;
                    font-size: 0.88rem;
                    font-weight: 700;
                    color: #ffffff;
                    cursor: pointer;
                }
                .ld-btn-confirm-red {
                    padding: 0.65rem 1.25rem;
                    background: #dc2626;
                    border: none;
                    border-radius: 10px;
                    font-size: 0.88rem;
                    font-weight: 700;
                    color: #ffffff;
                    cursor: pointer;
                }

                /* Lightbox Foto */
                .ld-photo-lightbox {
                    background: #ffffff;
                    border-radius: 16px;
                    max-width: 600px;
                    width: 100%;
                    overflow: hidden;
                    box-shadow: 0 25px 50px -12px rgba(0,0,0,0.25);
                }
                .ld-lightbox-header {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    padding: 1rem 1.25rem;
                    border-bottom: 1px solid #e2e8f0;
                    font-weight: 700;
                    font-size: 0.95rem;
                }
                .ld-lightbox-close {
                    background: none;
                    border: none;
                    cursor: pointer;
                    color: #64748b;
                }
                .ld-lightbox-body {
                    padding: 1rem;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    max-height: 70vh;
                    overflow: auto;
                }
                .ld-lightbox-body img {
                    max-width: 100%;
                    max-height: 65vh;
                    border-radius: 8px;
                    object-fit: contain;
                }

                /* Fluxo de Correcção & Auditoria no Histórico */
                .ld-btn-correction {
                    background: #fff7ed;
                    color: #c2410c;
                    border: 1px solid #fdba74;
                }
                .ld-btn-correction:hover {
                    background: #ffedd5;
                }
                .ld-btn-correction-primary {
                    background: #ea580c;
                    color: #ffffff;
                    box-shadow: 0 4px 12px rgba(234, 88, 12, 0.25);
                }
                .ld-btn-correction-primary:hover {
                    background: #c2410c;
                }
                .ld-btn-recommend {
                    background: #ccfbf1;
                    color: #0f766e;
                    border: 1px solid #5eead4;
                }
                .ld-btn-recommend:hover {
                    background: #99f6e4;
                }
                .ld-btn-confirm-teal {
                    padding: 0.65rem 1.25rem;
                    background: #0d9488;
                    border: none;
                    border-radius: 10px;
                    font-size: 0.88rem;
                    font-weight: 700;
                    color: #ffffff;
                    cursor: pointer;
                    transition: background 0.2s;
                }
                .ld-btn-confirm-teal:hover:not(:disabled) {
                    background: #0f766e;
                }
                .ld-btn-confirm-teal:disabled {
                    opacity: 0.55;
                    cursor: not-allowed;
                }
                .ld-recommend-choice-grid {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 0.75rem;
                    margin-top: 0.75rem;
                }
                .ld-recommend-choice {
                    display: flex;
                    align-items: center;
                    gap: 0.65rem;
                    padding: 0.8rem 0.9rem;
                    border-radius: 12px;
                    border: 1.5px solid #e2e8f0;
                    background: #f8fafc;
                    color: #334155;
                    text-align: left;
                    cursor: pointer;
                    transition: all 0.2s ease;
                }
                .ld-recommend-choice div {
                    display: flex;
                    flex-direction: column;
                }
                .ld-recommend-choice strong {
                    font-size: 0.88rem;
                    line-height: 1.2;
                }
                .ld-recommend-choice span {
                    font-size: 0.75rem;
                    opacity: 0.8;
                }
                .ld-recommend-choice.active-approve {
                    background: #ecfdf5;
                    border-color: #10b981;
                    color: #065f46;
                }
                .ld-recommend-choice.active-reject {
                    background: #fef2f2;
                    border-color: #ef4444;
                    color: #991b1b;
                }
                .ld-audit-override-note {
                    display: flex;
                    align-items: flex-start;
                    gap: 0.55rem;
                    padding: 0.75rem 0.9rem;
                    margin-bottom: 1rem;
                    border-radius: 10px;
                    background: #f0fdfa;
                    border: 1px solid #99f6e4;
                    color: #115e59;
                    font-size: 0.8rem;
                    line-height: 1.4;
                }
                .ld-disbursement-proof-banner {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    flex-wrap: wrap;
                    gap: 1rem;
                    padding: 1.05rem 1.35rem;
                    margin-bottom: 1.5rem;
                    border-radius: 16px;
                    background: #ecfdf5;
                    border: 1.5px solid #6ee7b7;
                    color: #065f46;
                }
                .ld-disbursement-proof-icon {
                    width: 40px;
                    height: 40px;
                    border-radius: 12px;
                    background: #d1fae5;
                    color: #047857;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    flex-shrink: 0;
                }
                .ld-disbursement-ref-pill {
                    display: inline-flex;
                    align-items: center;
                    padding: 0.2rem 0.6rem;
                    border-radius: 999px;
                    background: #d1fae5;
                    border: 1px solid #34d399;
                    color: #065f46;
                    font-size: 0.75rem;
                    font-weight: 700;
                }
                .ld-disburse-step {
                    padding: 1rem;
                    background: #f8fafc;
                    border: 1px solid #e2e8f0;
                    border-radius: 14px;
                    margin-bottom: 1rem;
                }
                .ld-disburse-step-header {
                    display: flex;
                    align-items: flex-start;
                    gap: 0.75rem;
                    margin-bottom: 0.85rem;
                }
                .ld-disburse-step-header strong {
                    display: block;
                    font-size: 0.92rem;
                    color: #0f172a;
                }
                .ld-disburse-step-header p {
                    margin: 0.15rem 0 0 0;
                    font-size: 0.78rem;
                    color: #64748b;
                }
                .ld-step-num {
                    width: 26px;
                    height: 26px;
                    border-radius: 999px;
                    background: #0284c7;
                    color: #ffffff;
                    font-size: 0.8rem;
                    font-weight: 800;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    flex-shrink: 0;
                    margin-top: 0.1rem;
                }
                .ld-channel-grid {
                    display: grid;
                    grid-template-columns: repeat(3, 1fr);
                    gap: 0.6rem;
                }
                .ld-channel-card {
                    display: flex;
                    align-items: center;
                    gap: 0.55rem;
                    padding: 0.65rem 0.75rem;
                    border-radius: 10px;
                    border: 1.5px solid #e2e8f0;
                    background: #ffffff;
                    color: #334155;
                    text-align: left;
                    cursor: pointer;
                    transition: all 0.15s ease;
                }
                .ld-channel-card:hover {
                    border-color: #94a3b8;
                }
                .ld-channel-card.active {
                    border-color: #0284c7;
                    background: #eff6ff;
                    color: #0c4a6e;
                    box-shadow: 0 0 0 2px rgba(2, 132, 199, 0.15);
                }
                .ld-channel-card div {
                    display: flex;
                    flex-direction: column;
                }
                .ld-channel-card strong {
                    font-size: 0.83rem;
                    line-height: 1.2;
                }
                .ld-channel-card span {
                    font-size: 0.7rem;
                    color: #64748b;
                }
                .ld-channel-dot {
                    width: 10px;
                    height: 10px;
                    border-radius: 999px;
                    flex-shrink: 0;
                }
                .ld-proof-upload-box {
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    gap: 0.6rem;
                    padding: 0.9rem 1rem;
                    border-radius: 12px;
                    border: 1.5px dashed #93c5fd;
                    background: #ffffff;
                    color: #0369a1;
                    font-size: 0.83rem;
                    font-weight: 600;
                    cursor: pointer;
                    transition: all 0.15s ease;
                }
                .ld-proof-upload-box:hover {
                    background: #f0f9ff;
                    border-color: #0284c7;
                }
                .ld-existing-proof-pill {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 0.75rem;
                    padding: 0.6rem 0.85rem;
                    margin-bottom: 0.65rem;
                    border-radius: 10px;
                    background: #ecfdf5;
                    border: 1px solid #a7f3d0;
                    color: #065f46;
                    font-size: 0.8rem;
                }
                .ld-inline-preview-btn {
                    display: inline-flex;
                    align-items: center;
                    gap: 0.3rem;
                    padding: 0.3rem 0.65rem;
                    border-radius: 8px;
                    border: 1px solid #34d399;
                    background: #ffffff;
                    color: #047857;
                    font-size: 0.76rem;
                    font-weight: 700;
                    cursor: pointer;
                }
                .ld-btn-confirm-amber {
                    padding: 0.65rem 1.25rem;
                    background: #ea580c;
                    border: none;
                    border-radius: 10px;
                    font-size: 0.88rem;
                    font-weight: 700;
                    color: #ffffff;
                    cursor: pointer;
                    transition: background 0.2s;
                }
                .ld-btn-confirm-amber:hover:not(:disabled) {
                    background: #c2410c;
                }
                .ld-btn-confirm-amber:disabled,
                .ld-btn-confirm-purple:disabled,
                .ld-btn-confirm-green:disabled,
                .ld-btn-confirm-red:disabled {
                    opacity: 0.55;
                    cursor: not-allowed;
                }

                .ld-correction-banner {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    flex-wrap: wrap;
                    gap: 1rem;
                    padding: 1.15rem 1.4rem;
                    margin-bottom: 1.5rem;
                    border-radius: 16px;
                    background: #fff7ed;
                    border: 1.5px solid #fdba74;
                    color: #7c2d12;
                }
                .ld-correction-banner.overdue {
                    background: #fef2f2;
                    border-color: #fca5a5;
                    color: #7f1d1d;
                }
                .ld-correction-banner-main {
                    display: flex;
                    align-items: flex-start;
                    gap: 0.9rem;
                    flex: 1;
                    min-width: 260px;
                }
                .ld-correction-banner-icon {
                    width: 40px;
                    height: 40px;
                    border-radius: 12px;
                    background: #ffedd5;
                    color: #c2410c;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    flex-shrink: 0;
                }
                .ld-correction-banner.overdue .ld-correction-banner-icon {
                    background: #fee2e2;
                    color: #dc2626;
                }
                .ld-correction-banner-title-row {
                    display: flex;
                    align-items: center;
                    flex-wrap: wrap;
                    gap: 0.65rem;
                    font-size: 0.98rem;
                }
                .ld-correction-deadline-pill {
                    display: inline-flex;
                    align-items: center;
                    gap: 0.35rem;
                    padding: 0.2rem 0.6rem;
                    border-radius: 999px;
                    background: #ffedd5;
                    border: 1px solid #fb923c;
                    color: #9a3412;
                    font-size: 0.75rem;
                    font-weight: 700;
                }
                .ld-correction-deadline-pill.expired {
                    background: #fee2e2;
                    border-color: #f87171;
                    color: #b91c1c;
                }
                .ld-correction-banner-reason {
                    margin: 0.4rem 0 0.25rem 0;
                    font-size: 0.88rem;
                    line-height: 1.45;
                }
                .ld-correction-banner-meta {
                    display: flex;
                    flex-wrap: wrap;
                    gap: 0.5rem;
                    font-size: 0.78rem;
                    opacity: 0.85;
                }

                .ld-modal-box-lg {
                    max-width: 720px;
                    max-height: 90vh;
                    overflow-y: auto;
                }
                .ld-correction-section {
                    padding: 1rem;
                    background: #f8fafc;
                    border: 1px solid #e2e8f0;
                    border-radius: 14px;
                    margin-bottom: 1rem;
                }
                .ld-correction-section-title {
                    font-size: 0.85rem;
                    font-weight: 800;
                    color: #0f172a;
                    text-transform: uppercase;
                    letter-spacing: 0.03em;
                    margin: 0 0 0.85rem 0;
                }
                .ld-correction-grid {
                    display: grid;
                    grid-template-columns: repeat(2, 1fr);
                    gap: 0.85rem;
                }
                .ld-correction-collateral-box {
                    padding: 0.85rem;
                    background: #ffffff;
                    border: 1px solid #e2e8f0;
                    border-radius: 10px;
                }
                .ld-diff-list {
                    display: flex;
                    flex-direction: column;
                    gap: 0.45rem;
                }
                .ld-diff-row {
                    padding: 0.5rem 0.75rem;
                    background: #ffffff;
                    border: 1px solid #cbd5e1;
                    border-radius: 8px;
                    font-size: 0.83rem;
                    color: #0f172a;
                }
                .ld-diff-empty {
                    font-size: 0.82rem;
                    color: #64748b;
                    font-style: italic;
                }
                .ld-val-old {
                    color: #b91c1c;
                    text-decoration: line-through;
                }
                .ld-val-arrow {
                    color: #64748b;
                    font-weight: 700;
                }
                .ld-val-new {
                    color: #047857;
                    font-weight: 700;
                }
                .ld-file-input-row {
                    display: flex;
                    gap: 0.5rem;
                    align-items: center;
                }
                .ld-client-confirm-box {
                    margin-top: 0.5rem;
                    padding: 0.85rem 1rem;
                    background: #eff6ff;
                    border: 1.5px solid #93c5fd;
                    border-radius: 12px;
                }
                .ld-client-confirm-checkbox-label {
                    display: flex;
                    align-items: flex-start;
                    gap: 0.6rem;
                    font-size: 0.84rem;
                    color: #1e3a8a;
                    cursor: pointer;
                    line-height: 1.4;
                }
                .ld-client-confirm-checkbox-label input {
                    margin-top: 0.2rem;
                    width: 16px;
                    height: 16px;
                    accent-color: #0284c7;
                    flex-shrink: 0;
                }

                .ld-timeline-dot.warning {
                    background: #ea580c;
                    box-shadow: 0 0 0 3px #ffedd5;
                }
                .ld-timeline-dot.success {
                    background: #10b981;
                    box-shadow: 0 0 0 3px #d1fae5;
                }
                .ld-timeline-deadline {
                    display: inline-flex;
                    align-items: center;
                    gap: 0.35rem;
                    margin-top: 0.35rem;
                    padding: 0.2rem 0.55rem;
                    background: #fff7ed;
                    border: 1px solid #fdba74;
                    border-radius: 6px;
                    font-size: 0.74rem;
                    font-weight: 700;
                    color: #c2410c;
                }
                .ld-timeline-changes {
                    margin-top: 0.45rem;
                    padding: 0.55rem 0.75rem;
                    background: #f8fafc;
                    border: 1px solid #e2e8f0;
                    border-radius: 8px;
                    display: flex;
                    flex-direction: column;
                    gap: 0.3rem;
                }
                .ld-timeline-change-row {
                    font-size: 0.76rem;
                    color: #334155;
                    line-height: 1.4;
                }
                .ld-timeline-evidence-link {
                    display: inline-flex;
                    align-items: center;
                    gap: 0.35rem;
                    margin-top: 0.45rem;
                    padding: 0.3rem 0.65rem;
                    background: #e0f2fe;
                    border: 1px solid #bae6fd;
                    border-radius: 8px;
                    color: #0369a1;
                    font-size: 0.75rem;
                    font-weight: 700;
                    text-decoration: none;
                }
                .ld-timeline-evidence-link:hover {
                    background: #bae6fd;
                }
                .ld-timeline-client-confirm {
                    display: inline-flex;
                    align-items: center;
                    gap: 0.35rem;
                    margin-top: 0.45rem;
                    margin-left: 0.4rem;
                    padding: 0.25rem 0.6rem;
                    background: #ecfdf5;
                    border: 1px solid #a7f3d0;
                    border-radius: 8px;
                    color: #047857;
                    font-size: 0.74rem;
                    font-weight: 700;
                }

                .ld-correction-banner-content {
                    flex: 1;
                    min-width: 0;
                }

                /* Responsividade (Tablet, Laptop & Mobile - Secção 14) */
                @media (max-width: 1180px) {
                    .ld-top-cards-grid {
                        grid-template-columns: 1fr;
                    }
                    .ld-main-layout-grid {
                        grid-template-columns: 1fr;
                    }
                }

                @media (max-width: 1024px) {
                    .ld-summary-cards-grid {
                        grid-template-columns: repeat(2, 1fr);
                    }
                }

                @media (max-width: 640px) {
                    .ld-page {
                        padding: 1rem 0.65rem 3rem;
                    }
                    .ld-card {
                        padding: 1.1rem;
                    }
                    .ld-conditions-grid,
                    .ld-correction-grid,
                    .ld-recommend-choice-grid {
                        grid-template-columns: 1fr;
                    }
                    .ld-channel-grid {
                        grid-template-columns: repeat(2, 1fr);
                    }
                    .ld-summary-cards-grid {
                        grid-template-columns: 1fr;
                    }
                    .ld-risk-indicators-grid {
                        grid-template-columns: 1fr;
                        gap: 1.25rem;
                    }
                    .ld-action-buttons {
                        width: 100%;
                    }
                    .ld-btn-action {
                        flex: 1 1 auto;
                        justify-content: center;
                    }
                    .ld-main-title {
                        font-size: 1.45rem;
                    }
                    .ld-correction-banner-main {
                        min-width: 0;
                    }
                    .ld-modal-overlay {
                        padding: 0.75rem;
                    }
                    .ld-modal-box,
                    .ld-modal-box-lg {
                        padding: 1.15rem;
                        max-height: 92vh;
                        overflow-y: auto;
                    }
                    .ld-modal-actions {
                        flex-wrap: wrap;
                    }
                    .ld-modal-actions > button,
                    .ld-modal-actions > a {
                        flex: 1 1 auto;
                        justify-content: center;
                        text-align: center;
                    }
                    .ld-amortization-totals {
                        width: 100%;
                        justify-content: space-between;
                        flex-wrap: wrap;
                    }
                }

                @media (max-width: 420px) {
                    .ld-channel-grid {
                        grid-template-columns: 1fr;
                    }
                    .ld-btn-action {
                        width: 100%;
                        justify-content: center;
                    }
                }
            `}</style>
        </Layout>
    );
};

export default LoanDetail;
