import React, { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import Layout from '../components/Layout';
import api from '../api';
import {
    FiUser, FiBriefcase, FiMapPin, FiUsers,
    FiPieChart, FiCheckCircle, FiChevronRight,
    FiChevronLeft, FiShield, FiActivity,
    FiPhone, FiDollarSign, FiFileText, FiEdit2,
    FiUploadCloud, FiTrash2, FiAlertTriangle, FiTrendingUp, FiZap
} from 'react-icons/fi';
import Modal from '../components/Modal';

const steps = [
    { id: 1, title: 'Pessoal', icon: <FiUser /> },
    { id: 2, title: 'Profissional', icon: <FiBriefcase /> },
    { id: 3, title: 'Negócio', icon: <FiMapPin /> },
    { id: 4, title: 'Referências', icon: <FiUsers /> },
    { id: 5, title: 'Financeiro', icon: <FiPieChart /> },
    { id: 6, title: 'Revisão', icon: <FiShield /> }
];

const INITIAL_FORM_DATA = {
    name: '',
    email: '',
    phone: '',
    identityDocument: '',
    nuit: '',
    dateOfBirth: '',
    address: {
        street: '',
        city: '',
        province: 'Maputo'
    },
    professionalInfo: {
        employmentStatus: 'employed',
        employerName: '',
        monthlyIncome: 0,
        position: ''
    },
    businessInfo: {
        name: '',
        type: '',
        yearsInOperation: 0,
        monthlyRevenue: 0
    },
    references: [
        { name: '', relationship: '', phone: '' },
        { name: '', relationship: '', phone: '' }
    ],
    password: 'ChangeMe123!'
};

const formatDateDisplay = (dateString) => {
    if (!dateString) return 'DD/MM/AAAA';
    const date = new Date(dateString);
    return date.toLocaleDateString('pt-MZ');
};

const ClientOnboarding = () => {
    const navigate = useNavigate();
    const [currentStep, setCurrentStep] = useState(1);
    const [loading, setLoading] = useState(false);
    const [modal, setModal] = useState({ isOpen: false, title: '', message: '', type: 'error' });
    const [incomeFile, setIncomeFile] = useState(null);
    const [confirmedResult, setConfirmedResult] = useState(null);
    const [isDraggingFile, setIsDraggingFile] = useState(false);
    const fileInputRef = useRef(null);
    const ocrFileInputRef = useRef(null);
    const [ocrLoading, setOcrLoading] = useState(false);
    const [ocrFeedback, setOcrFeedback] = useState(null);
    const [formData, setFormData] = useState(INITIAL_FORM_DATA);

    const handleOcrIdentityUpload = async (file) => {
        if (!file) return;
        setOcrLoading(true);
        setOcrFeedback(null);
        try {
            const fd = new FormData();
            fd.append('file', file);
            fd.append('documentType', 'auto');
            const res = await api.post('/ocr/extract', fd, { timeout: 60000 });
            const data = res.data || {};
            const f = data.fields || {};

            setFormData((prev) => ({
                ...prev,
                name: f.fullName || prev.name,
                identityDocument: f.documentNumber || prev.identityDocument,
                nuit: f.nuit || prev.nuit,
                dateOfBirth: f.birthDate?.iso || prev.dateOfBirth,
                address: {
                    ...prev.address,
                    province: f.province || prev.address.province,
                    city: f.issueLocation || prev.address.city,
                },
            }));

            setOcrFeedback({
                success: Boolean(data.success),
                engine: data.engine,
                confidence: data.confidence || 0,
                fields: f,
                warnings: Array.isArray(data.warnings) ? data.warnings : [],
            });
        } catch (err) {
            setOcrFeedback({
                success: false,
                engine: 'error',
                confidence: 0,
                fields: {},
                warnings: [
                    err.response?.data?.message || 'Não foi possível ler automaticamente o documento. Preencha os campos manualmente.',
                ],
            });
        } finally {
            setOcrLoading(false);
            if (ocrFileInputRef.current) ocrFileInputRef.current.value = '';
        }
    };

    const handleChange = (e, section = null, index = null) => {
        const { name, value } = e.target;

        if (section) {
            if (index !== null) {
                const newSection = [...formData[section]];
                newSection[index][name] = value;
                setFormData({ ...formData, [section]: newSection });
            } else {
                setFormData({
                    ...formData,
                    [section]: { ...formData[section], [name]: value }
                });
            }
        } else {
            setFormData({ ...formData, [name]: value });
        }
    };

    const validateAndSelectIncomeFile = (file) => {
        if (!file) return;
        const allowedMimes = [
            'application/pdf',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'application/vnd.ms-excel',
            'text/csv',
            'application/csv',
            'image/jpeg',
            'image/jpg',
            'image/png'
        ];
        const ext = (file.name || '').split('.').pop().toLowerCase();
        const allowedExts = ['pdf', 'xlsx', 'xls', 'csv', 'jpg', 'jpeg', 'png'];
        if (!allowedMimes.includes(String(file.type || '').toLowerCase()) && !allowedExts.includes(ext)) {
            setModal({
                isOpen: true,
                title: 'Formato Não Suportado',
                message: 'Envie o extrato bancário ou declaração em formato PDF, Excel, CSV, JPG ou PNG.',
                type: 'error'
            });
            return;
        }
        if (file.size > 10 * 1024 * 1024) {
            setModal({
                isOpen: true,
                title: 'Ficheiro Muito Grande',
                message: 'O tamanho máximo permitido para o extrato é de 10 MB.',
                type: 'error'
            });
            return;
        }
        setIncomeFile(file);
    };

    const handleRemoveIncomeFile = () => {
        setIncomeFile(null);
        if (fileInputRef.current) {
            fileInputRef.current.value = '';
        }
    };

    const handleResetOnboarding = () => {
        setConfirmedResult(null);
        setIncomeFile(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
        setFormData({
            ...INITIAL_FORM_DATA,
            address: { ...INITIAL_FORM_DATA.address },
            professionalInfo: { ...INITIAL_FORM_DATA.professionalInfo },
            businessInfo: { ...INITIAL_FORM_DATA.businessInfo },
            references: INITIAL_FORM_DATA.references.map((r) => ({ ...r }))
        });
        setCurrentStep(1);
    };

    const validateStep = (step) => {
        switch (step) {
            case 1:
                if (!formData.name.trim()) return 'Nome Completo é obrigatório.';
                if (!formData.phone.trim()) return 'Telefone é obrigatório.';
                if (!formData.identityDocument.trim()) return 'Nº BI é obrigatório.';
                if (!formData.dateOfBirth) return 'Data de Nascimento é obrigatória.';
                return null;
            case 2:
                if (!formData.professionalInfo.employmentStatus) return 'Status de Emprego é obrigatório.';
                if (formData.professionalInfo.monthlyIncome < 0) return 'Renda Mensal não pode ser negativa.';
                return null;
            case 3:
                // Negócio é opcional ("Se aplicável")
                return null;
            case 4:
                // Pelo menos 1 referência com nome e telefone
                const hasValidRef = formData.references.some(r => r.name.trim() && r.phone.trim());
                if (!hasValidRef) return 'Forneça pelo menos 1 referência pessoal com Nome e Contacto.';
                return null;
            case 5:
                if (!formData.address.province) return 'Província é obrigatória.';
                if (!formData.address.city.trim()) return 'Cidade/Distrito é obrigatório.';
                if (!formData.address.street.trim()) return 'Morada Detalhada é obrigatória.';
                return null;
            default:
                return null;
        }
    };

    const handleNext = () => {
        const error = validateStep(currentStep);
        if (error) {
            setModal({
                isOpen: true,
                title: 'Campos Obrigatórios',
                message: error,
                type: 'error'
            });
            return;
        }
        if (currentStep < 6) setCurrentStep(currentStep + 1);
    };

    const handlePrev = () => {
        if (currentStep > 1) setCurrentStep(currentStep - 1);
    };

    const handleSubmit = async () => {
        for (let s = 1; s <= 5; s++) {
            const error = validateStep(s);
            if (error) {
                const stepTitle = steps.find(st => st.id === s)?.title || `Passo ${s}`;
                setCurrentStep(s);
                setModal({
                    isOpen: true,
                    title: `Campos Obrigatórios (${stepTitle})`,
                    message: error,
                    type: 'error'
                });
                return;
            }
        }

        setLoading(true);
        try {
            const res = await api.post('/clients', formData);
            if (res.data.success) {
                const createdClient = res.data.data.client;
                const newClientId = createdClient._id;
                let riskEvaluation = null;
                let statementAnalysis = null;

                if (incomeFile) {
                    try {
                        const docFormData = new FormData();
                        docFormData.append('type', 'bank_statement');
                        docFormData.append('document', incomeFile);
                        const docRes = await api.post(`/clients/${newClientId}/documents`, docFormData);
                        riskEvaluation = docRes.data?.data?.riskEvaluation || null;
                        statementAnalysis = docRes.data?.data?.statementAnalysis || riskEvaluation?.statementAnalysis || null;
                    } catch (docErr) {
                        console.warn('Cliente registado, mas houve falha ao analisar/anexar extrato:', docErr);
                    }
                }

                if (!riskEvaluation) {
                    try {
                        const simFormData = new FormData();
                        simFormData.append('profile', JSON.stringify(formData));
                        if (incomeFile) simFormData.append('incomeStatement', incomeFile);
                        const simRes = await api.post('/confidence/simulate-onboarding', simFormData);
                        riskEvaluation = simRes.data?.data || null;
                        statementAnalysis = statementAnalysis || riskEvaluation?.statementAnalysis || null;
                    } catch (simErr) {
                        console.warn('Não foi possível obter resumo de confiabilidade pós-registo:', simErr);
                    }
                }

                setConfirmedResult({
                    clientId: newClientId,
                    clientName: createdClient.name || formData.name,
                    riskEvaluation,
                    statementAnalysis,
                    fileName: incomeFile?.name || null
                });
            }
        } catch (error) {
            console.error("Erro ao cadastrar cliente:", error);
            setModal({
                isOpen: true,
                title: 'Ops! Algo deu errado',
                message: error.response?.data?.message || "Ocorreu um erro ao realizar o cadastro. Verifique os dados e tente novamente.",
                type: 'error'
            });
        } finally {
            setLoading(false);
        }
    };

    const renderStep = () => {
        switch (currentStep) {
            case 1:
                return (
                    <div className="step-content fadeIn">
                        <h3 className="step-title">Dados Pessoais</h3>

                        {/* Leitura Automática BI / NUIT via OCR Gratuito */}
                        <div
                            style={{
                                marginBottom: '1.5rem',
                                padding: '1rem 1.25rem',
                                borderRadius: '14px',
                                border: '1px dashed rgba(37, 99, 235, 0.45)',
                                background: 'rgba(37, 99, 235, 0.06)',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '0.65rem'
                            }}
                        >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                                    <FiZap color="#2563eb" size={18} />
                                    <div>
                                        <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>Preenchimento Automático via BI / NUIT (OCR grátis)</div>
                                        <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                            Envie a foto do BI, Passaporte, DIRE ou cartão de NUIT para preencher os campos automaticamente.
                                        </div>
                                    </div>
                                </div>
                                <div>
                                    <input
                                        ref={ocrFileInputRef}
                                        type="file"
                                        accept="image/jpeg,image/png,image/webp,application/pdf"
                                        style={{ display: 'none' }}
                                        onChange={(e) => handleOcrIdentityUpload(e.target.files?.[0])}
                                    />
                                    <button
                                        type="button"
                                        onClick={() => ocrFileInputRef.current?.click()}
                                        disabled={ocrLoading}
                                        style={{
                                            padding: '0.55rem 1rem',
                                            borderRadius: '10px',
                                            border: '1px solid #2563eb',
                                            background: '#2563eb',
                                            color: '#fff',
                                            fontWeight: 700,
                                            fontSize: '0.82rem',
                                            cursor: ocrLoading ? 'not-allowed' : 'pointer',
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: '0.45rem'
                                        }}
                                    >
                                        <FiUploadCloud size={15} />
                                        {ocrLoading ? 'A ler documento...' : 'Ler BI / NUIT (OCR)'}
                                    </button>
                                </div>
                            </div>
                            {ocrFeedback && (
                                <div
                                    style={{
                                        padding: '0.65rem 0.9rem',
                                        borderRadius: '10px',
                                        fontSize: '0.8rem',
                                        background: ocrFeedback.fields?.isExpired
                                            ? 'rgba(239, 68, 68, 0.12)'
                                            : ocrFeedback.success
                                            ? 'rgba(16, 185, 129, 0.12)'
                                            : 'rgba(245, 158, 11, 0.12)',
                                        border: `1px solid ${
                                            ocrFeedback.fields?.isExpired
                                                ? 'rgba(239, 68, 68, 0.35)'
                                                : ocrFeedback.success
                                                ? 'rgba(16, 185, 129, 0.35)'
                                                : 'rgba(245, 158, 11, 0.35)'
                                        }`
                                    }}
                                >
                                    <div style={{ fontWeight: 700 }}>
                                        {ocrFeedback.engine === 'tesseract_native'
                                            ? 'Motor: Tesseract VPS'
                                            : ocrFeedback.engine === 'tesseract_js'
                                            ? 'Motor: Tesseract (JS)'
                                            : ocrFeedback.engine === 'pdf_text'
                                            ? 'Motor: Texto nativo PDF'
                                            : 'Resultado OCR'}
                                        {ocrFeedback.confidence > 0 ? ` • ${ocrFeedback.confidence}% confiança` : ''}
                                    </div>
                                    {(ocrFeedback.fields?.documentNumber || ocrFeedback.fields?.nuit || ocrFeedback.fields?.fullName) && (
                                        <div style={{ marginTop: '0.2rem' }}>
                                            {ocrFeedback.fields?.documentNumber ? `BI: ${ocrFeedback.fields.documentNumber} ` : ''}
                                            {ocrFeedback.fields?.nuit ? `• NUIT: ${ocrFeedback.fields.nuit} ` : ''}
                                            {ocrFeedback.fields?.fullName ? `• Nome: ${ocrFeedback.fields.fullName}` : ''}
                                        </div>
                                    )}
                                    {ocrFeedback.warnings?.map((w, idx) => (
                                        <div key={idx} style={{ marginTop: '0.2rem', color: ocrFeedback.fields?.isExpired ? '#dc2626' : '#b45309' }}>
                                            • {w}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        <div className="grid-2">
                            <div className="form-group">
                                <label>Nome Completo</label>
                                <input type="text" name="name" value={formData.name} onChange={handleChange} placeholder="Ex: João Silva" required />
                            </div>
                            <div className="form-group">
                                <label>Email (Opcional)</label>
                                <input type="email" name="email" value={formData.email} onChange={handleChange} placeholder="exemplo@email.com" />
                            </div>
                            <div className="form-group">
                                <label>Telefone</label>
                                <input type="text" name="phone" value={formData.phone} onChange={handleChange} placeholder="84XXXXXXX" required />
                            </div>
                            <div className="form-group">
                                <label>Nº BI</label>
                                <input type="text" name="identityDocument" value={formData.identityDocument} onChange={handleChange} placeholder="12XXXXXXXXXX" required />
                            </div>
                            <div className="form-group">
                                <label>Nº NUIT</label>
                                <input type="text" name="nuit" value={formData.nuit} onChange={handleChange} placeholder="1XXXXXXXX" />
                            </div>
                            <div className="form-group">
                                <label>Data de Aniversário</label>
                                <div className="date-input-wrapper" data-date={formatDateDisplay(formData.dateOfBirth)}>
                                    <input
                                        type="date"
                                        name="dateOfBirth"
                                        className="premium-date-input"
                                        value={formData.dateOfBirth}
                                        onChange={handleChange}
                                        required
                                    />
                                </div>
                            </div>
                        </div>
                    </div>
                );
            case 2:
                return (
                    <div className="step-content fadeIn">
                        <h3 className="step-title">Informação Profissional</h3>
                        <div className="grid-2">
                            <div className="form-group">
                                <label>Status de Emprego</label>
                                <select name="employmentStatus" value={formData.professionalInfo.employmentStatus} onChange={(e) => handleChange(e, 'professionalInfo')}>
                                    <option value="employed">Empregado</option>
                                    <option value="self_employed">Conta Própria / Empreendedor</option>
                                    <option value="unemployed">Desempregado</option>
                                    <option value="retired">Reformado</option>
                                    <option value="civil_servant">Funcionário Público</option>
                                </select>
                            </div>
                            <div className="form-group">
                                <label>Nome do Empregador / Empresa</label>
                                <input type="text" name="employerName" value={formData.professionalInfo.employerName} onChange={(e) => handleChange(e, 'professionalInfo')} />
                            </div>
                            <div className="form-group">
                                <label>Cargo / Função</label>
                                <input type="text" name="position" value={formData.professionalInfo.position} onChange={(e) => handleChange(e, 'professionalInfo')} />
                            </div>
                            <div className="form-group">
                                <label>Renda Mensal (MT)</label>
                                <input type="number" name="monthlyIncome" value={formData.professionalInfo.monthlyIncome} onChange={(e) => handleChange(e, 'professionalInfo')} />
                            </div>
                        </div>
                    </div>
                );
            case 3:
                return (
                    <div className="step-content fadeIn">
                        <h3 className="step-title">Detalhes do Negócio (Se aplicável)</h3>
                        <div className="grid-2">
                            <div className="form-group">
                                <label>Nome do Negócio</label>
                                <input type="text" name="name" value={formData.businessInfo.name} onChange={(e) => handleChange(e, 'businessInfo')} />
                            </div>
                            <div className="form-group">
                                <label>Tipo de Negócio</label>
                                <input type="text" name="type" value={formData.businessInfo.type} onChange={(e) => handleChange(e, 'businessInfo')} placeholder="Ex: Comércio, Agro" />
                            </div>
                            <div className="form-group">
                                <label>Anos de Trabalho</label>
                                <input type="number" name="yearsInOperation" value={formData.businessInfo.yearsInOperation} onChange={(e) => handleChange(e, 'businessInfo')} />
                            </div>
                            <div className="form-group">
                                <label>Faturamento Mensal Médio (MT)</label>
                                <input type="number" name="monthlyRevenue" value={formData.businessInfo.monthlyRevenue} onChange={(e) => handleChange(e, 'businessInfo')} />
                            </div>
                        </div>
                    </div>
                );
            case 4:
                return (
                    <div className="step-content fadeIn">
                        <h3 className="step-title">Referências Pessoais</h3>
                        {formData.references.map((ref, idx) => (
                            <div key={idx} style={{ marginBottom: '2rem', padding: '1.5rem', borderRadius: '12px', background: 'var(--bg-main)', border: '1px solid var(--border-light)' }}>
                                <h4 style={{ marginBottom: '1rem', color: 'var(--accent)', fontSize: '0.9rem', fontWeight: 700 }}>Referência #{idx + 1}</h4>
                                <div className="grid-2">
                                    <div className="form-group">
                                        <label>Nome Completo</label>
                                        <input type="text" name="name" value={ref.name} onChange={(e) => handleChange(e, 'references', idx)} />
                                    </div>
                                    <div className="form-group">
                                        <label>Relação</label>
                                        <input type="text" name="relationship" value={ref.relationship} onChange={(e) => handleChange(e, 'references', idx)} placeholder="Ex: Primo, Amigo" />
                                    </div>
                                    <div className="form-group">
                                        <label>Contactos</label>
                                        <input type="text" name="phone" value={ref.phone} onChange={(e) => handleChange(e, 'references', idx)} />
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                );
            case 5: {
                return (
                    <div className="step-content fadeIn">
                        <h3 className="step-title">Informações Financeiras & Morada</h3>
                        <div className="grid-2">
                            <div className="form-group">
                                <label>Província</label>
                                <select name="province" value={formData.address.province} onChange={(e) => handleChange(e, 'address')}>
                                    <option value="Maputo">Maputo</option>
                                    <option value="Gaza">Gaza</option>
                                    <option value="Inhambane">Inhambane</option>
                                    <option value="Sofala">Sofala</option>
                                    <option value="Tete">Tete</option>
                                    <option value="Manica">Manica</option>
                                    <option value="Zambézia">Zambézia</option>
                                    <option value="Nampula">Nampula</option>
                                    <option value="Cabo Delgado">Cabo Delgado</option>
                                    <option value="Niassa">Niassa</option>
                                </select>
                            </div>
                            <div className="form-group">
                                <label>Cidade / Distrito</label>
                                <input type="text" name="city" value={formData.address.city} onChange={(e) => handleChange(e, 'address')} />
                            </div>
                            <div className="form-group" style={{ gridColumn: 'span 2' }}>
                                <label>Morada Detalhada</label>
                                <input type="text" name="street" value={formData.address.street} onChange={(e) => handleChange(e, 'address')} placeholder="Bairro, quarteirão, casa nº" />
                            </div>
                        </div>

                        {/* Upload do Extrato Bancário / Mapa de Movimentos */}
                        <div className="income-upload-card">
                            <div className="income-upload-header">
                                <div>
                                    <h4 className="income-upload-title">Extrato Bancário / Mapa de Movimentos</h4>
                                    <p className="income-upload-subtitle">
                                        Carregue o extrato dos últimos meses ou declaração salarial. A análise dos movimentos e o parecer de confiabilidade serão exibidos na confirmação do cadastro.
                                    </p>
                                </div>
                                <span className="income-badge">Análise na Confirmação</span>
                            </div>

                            <input
                                ref={fileInputRef}
                                type="file"
                                accept=".pdf,.xlsx,.xls,.csv,.jpg,.jpeg,.png,application/pdf,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,image/jpeg,image/png"
                                style={{ display: 'none' }}
                                onChange={(e) => validateAndSelectIncomeFile(e.target.files?.[0])}
                            />

                            {!incomeFile ? (
                                <div
                                    role="button"
                                    tabIndex={0}
                                    className={`income-dropzone ${isDraggingFile ? 'is-dragging' : ''}`}
                                    onClick={() => fileInputRef.current?.click()}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                            e.preventDefault();
                                            fileInputRef.current?.click();
                                        }
                                    }}
                                    onDragOver={(e) => {
                                        e.preventDefault();
                                        setIsDraggingFile(true);
                                    }}
                                    onDragLeave={() => setIsDraggingFile(false)}
                                    onDrop={(e) => {
                                        e.preventDefault();
                                        setIsDraggingFile(false);
                                        const dropped = e.dataTransfer?.files?.[0];
                                        if (dropped) validateAndSelectIncomeFile(dropped);
                                    }}
                                >
                                    <div className="income-dropzone-icon">
                                        <FiUploadCloud size={26} />
                                    </div>
                                    <div className="income-dropzone-text">
                                        <strong>Clique ou arraste o Extrato Bancário aqui</strong>
                                        <span>PDF, Excel (.xlsx/.xls), CSV ou Imagem • Máximo 10 MB</span>
                                    </div>
                                </div>
                            ) : (
                                <>
                                    <div className="income-file-chip">
                                        <div className="income-file-info">
                                            <span className="income-file-ext">
                                                {(incomeFile.name || '').split('.').pop().toUpperCase()}
                                            </span>
                                            <div style={{ minWidth: 0 }}>
                                                <div className="income-file-name">{incomeFile.name}</div>
                                                <div className="income-file-meta">
                                                    {Math.max(1, Math.round(incomeFile.size / 1024))} KB • Pronto para verificação de movimentos
                                                </div>
                                            </div>
                                        </div>
                                        <div className="income-file-actions">
                                            <button
                                                type="button"
                                                className="review-edit-btn"
                                                onClick={() => fileInputRef.current?.click()}
                                            >
                                                Trocar
                                            </button>
                                            <button
                                                type="button"
                                                className="income-remove-btn"
                                                onClick={handleRemoveIncomeFile}
                                                title="Remover documento"
                                            >
                                                <FiTrash2 size={14} />
                                            </button>
                                        </div>
                                    </div>
                                    <div className="income-pending-note">
                                        <FiShield size={15} />
                                        <span>Extrato anexado com sucesso. A análise de movimentos e o parecer de confiabilidade do cliente serão apresentados após confirmar o cadastro.</span>
                                    </div>
                                </>
                            )}
                        </div>
                    </div>
                );
            }
            case 6: {
                const employmentLabels = {
                    employed: 'Empregado',
                    self_employed: 'Conta Própria / Empreendedor',
                    unemployed: 'Desempregado',
                    retired: 'Reformado',
                    civil_servant: 'Funcionário Público',
                    student: 'Estudante'
                };
                const employmentStatusLabel =
                    employmentLabels[formData.professionalInfo.employmentStatus] ||
                    formData.professionalInfo.employmentStatus ||
                    'Não informado';
                const monthlyIncomeFormatted = Number(formData.professionalInfo.monthlyIncome || 0).toLocaleString('pt-MZ');
                const trimmedName = (formData.name || '').trim();
                const initials = trimmedName
                    ? trimmedName
                        .split(/\s+/)
                        .slice(0, 2)
                        .map((part) => part[0]?.toUpperCase() || '')
                        .join('')
                    : 'CL';
                const validReferencesCount = (formData.references || []).filter(
                    (r) => r.name?.trim() && r.phone?.trim()
                ).length;
                const locationParts = [formData.address.city?.trim(), formData.address.province?.trim()].filter(Boolean);
                const locationSummary = locationParts.length > 0 ? locationParts.join(', ') : 'Morada não informada';

                return (
                    <div className="step-content fadeIn">
                        <div className="review-hero">
                            <div className="review-hero-badge">
                                <FiCheckCircle size={28} />
                            </div>
                            <h3 className="step-title" style={{ marginBottom: '0.45rem' }}>Tudo Pronto!</h3>
                            <p className="review-hero-subtitle">
                                Revise os dados abaixo e clique em finalizar para criar o perfil do cliente e iniciar o processo de validação de documentos.
                            </p>
                        </div>

                        <div className="review-card">
                            <div className="review-card-header">
                                <div className="review-identity">
                                    <div className="review-avatar">{initials}</div>
                                    <div>
                                        <div className="review-client-name">
                                            {trimmedName || 'Nome não informado'}
                                        </div>
                                        <span className="review-status-pill">
                                            <FiCheckCircle size={12} /> Pronto para Registo
                                        </span>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    className="review-edit-btn"
                                    onClick={() => setCurrentStep(1)}
                                >
                                    <FiEdit2 size={13} /> Editar dados
                                </button>
                            </div>

                            <div className="review-grid">
                                <div className="review-item">
                                    <div className="review-item-icon is-blue">
                                        <FiUser size={16} />
                                    </div>
                                    <div className="review-item-body">
                                        <span className="review-item-label">Nome Completo</span>
                                        <div className="review-item-value">
                                            {trimmedName || 'Não informado'}
                                        </div>
                                    </div>
                                </div>

                                <div className="review-item">
                                    <div className="review-item-icon is-cyan">
                                        <FiPhone size={16} />
                                    </div>
                                    <div className="review-item-body">
                                        <span className="review-item-label">Telefone</span>
                                        <div className="review-item-value">
                                            {formData.phone?.trim() || 'Não informado'}
                                        </div>
                                        {formData.email?.trim() ? (
                                            <div className="review-item-sub">{formData.email.trim()}</div>
                                        ) : null}
                                    </div>
                                </div>

                                <div className="review-item">
                                    <div className="review-item-icon is-emerald">
                                        <FiDollarSign size={16} />
                                    </div>
                                    <div className="review-item-body">
                                        <span className="review-item-label">Renda Declarada</span>
                                        <div className="review-item-value is-highlight">
                                            {monthlyIncomeFormatted} MT
                                        </div>
                                        <div className="review-item-sub">Rendimento mensal declarado</div>
                                    </div>
                                </div>

                                <div className="review-item">
                                    <div className="review-item-icon is-indigo">
                                        <FiBriefcase size={16} />
                                    </div>
                                    <div className="review-item-body">
                                        <span className="review-item-label">Status de Emprego</span>
                                        <div>
                                            <span className="review-employment-pill">{employmentStatusLabel}</span>
                                        </div>
                                        {(formData.professionalInfo.employerName?.trim() || formData.professionalInfo.position?.trim()) ? (
                                            <div className="review-item-sub">
                                                {[formData.professionalInfo.position?.trim(), formData.professionalInfo.employerName?.trim()].filter(Boolean).join(' • ')}
                                            </div>
                                        ) : null}
                                    </div>
                                </div>

                                <div className="review-item">
                                    <div className="review-item-icon is-amber">
                                        <FiFileText size={16} />
                                    </div>
                                    <div className="review-item-body">
                                        <span className="review-item-label">Identificação (BI / NUIT)</span>
                                        <div className="review-item-value">
                                            {formData.identityDocument?.trim() ? `BI: ${formData.identityDocument.trim()}` : 'BI não informado'}
                                        </div>
                                        {formData.nuit?.trim() ? (
                                            <div className="review-item-sub">NUIT: {formData.nuit.trim()}</div>
                                        ) : null}
                                    </div>
                                </div>

                                <div className="review-item">
                                    <div className="review-item-icon is-slate">
                                        <FiMapPin size={16} />
                                    </div>
                                    <div className="review-item-body">
                                        <span className="review-item-label">Morada & Referências</span>
                                        <div className="review-item-value">{locationSummary}</div>
                                        <div className="review-item-sub">
                                            {validReferencesCount} {validReferencesCount === 1 ? 'referência pessoal' : 'referências pessoais'}
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {formData.businessInfo.name?.trim() ? (
                                <div className="review-business-bar">
                                    <FiBriefcase size={15} />
                                    <span>
                                        <strong>Negócio:</strong> {formData.businessInfo.name.trim()}
                                        {formData.businessInfo.type?.trim() ? ` (${formData.businessInfo.type.trim()})` : ''}
                                    </span>
                                </div>
                            ) : null}

                            {incomeFile ? (
                                <div className="review-business-bar" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                                        <FiFileText size={15} color="var(--primary)" />
                                        <strong>Extrato Bancário anexado:</strong> {incomeFile.name}
                                    </span>
                                    <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                        Análise de movimentos e risco exibida após confirmar
                                    </span>
                                </div>
                            ) : null}
                        </div>

                        <div className="review-consent">
                            <input type="checkbox" checked readOnly />
                            <FiShield size={16} className="review-consent-icon" />
                            <span>Declaro que os dados fornecidos são verdadeiros e autorizo a consulta de crédito.</span>
                        </div>
                    </div>
                );
            }
            default:
                return null;
        }
    };

    const renderConfirmedScreen = () => {
        if (!confirmedResult) return null;
        const ev = confirmedResult.riskEvaluation;
        const stmt = confirmedResult.statementAnalysis || ev?.statementAnalysis;
        const level = ev?.confidenceLevel ?? 3;
        const toneClass = level >= 4 ? 'is-low' : (level <= 2 ? 'is-high' : 'is-medium');
        const percent = ev?.percentage ?? 50;
        const score = ev?.score ?? 500;
        const formatMt = (val) => `${Number(val || 0).toLocaleString('pt-MZ')} MT`;

        return (
            <div className="card glass fadeIn" style={{ padding: '2.5rem' }}>
                <div className="review-hero" style={{ marginBottom: '1.5rem' }}>
                    <div className="review-hero-badge">
                        <FiCheckCircle size={28} />
                    </div>
                    <h2 className="step-title" style={{ marginBottom: '0.35rem' }}>Cadastro Confirmado!</h2>
                    <p className="review-hero-subtitle">
                        O cliente <strong>{confirmedResult.clientName}</strong> foi registado com sucesso. Abaixo está o resultado da análise de movimentos e confiabilidade.
                    </p>
                </div>

                {/* Veredicto Principal: Cliente Confiável vs Não Confiável */}
                <div className={`confirm-verdict-banner ${toneClass}`}>
                    <div className="confirm-verdict-left">
                        <div className={`risk-sim-icon ${toneClass}`}>
                            {level >= 4 ? <FiCheckCircle size={22} /> : (level <= 2 ? <FiAlertTriangle size={22} /> : <FiActivity size={22} />)}
                        </div>
                        <div>
                            <div className="confirm-verdict-kicker">Parecer de Confiabilidade</div>
                            <h3 className="confirm-verdict-title">
                                {ev?.verdictLabel || (level >= 4 ? 'Cliente Confiável' : 'Confiabilidade Moderada — Requer Análise')}
                            </h3>
                            <span className="risk-sim-tier">
                                {ev?.riskTier || 'Risco Moderado'} • Classificação: {ev?.label || 'Moderado'} (Nível {level}/5)
                            </span>
                        </div>
                    </div>
                    <div className="confirm-verdict-score">
                        <span className={`risk-score-percent ${toneClass}`}>{percent}%</span>
                        <span className="risk-score-pts">Score {score}/1000</span>
                    </div>
                </div>

                <div className="risk-bar-track" style={{ marginBottom: '1.25rem' }}>
                    <div
                        className={`risk-bar-fill ${toneClass}`}
                        style={{ width: `${Math.min(100, Math.max(4, percent))}%` }}
                    />
                </div>

                {stmt ? (
                    stmt.analyzed ? (
                        <div className="risk-sim-panel" style={{ marginTop: 0, marginBottom: '1.25rem' }}>
                            <div className="risk-sim-top" style={{ marginBottom: '0.85rem' }}>
                                <h4 className="risk-sim-title">
                                    Análise do Extrato e Movimentos ({stmt.transactionCount} movimentos • {stmt.monthsAnalyzed} mês(es))
                                </h4>
                                {confirmedResult.fileName ? (
                                    <span className="income-badge">{confirmedResult.fileName}</span>
                                ) : null}
                            </div>

                            <div className="risk-kpis" style={{ marginTop: 0 }}>
                                <div className="risk-kpi-box">
                                    <span className="risk-kpi-label">Total Entradas</span>
                                    <strong className="risk-kpi-val is-accent">{formatMt(stmt.totalInflows)}</strong>
                                </div>
                                <div className="risk-kpi-box">
                                    <span className="risk-kpi-label">Total Saídas</span>
                                    <strong className="risk-kpi-val">{formatMt(stmt.totalOutflows)}</strong>
                                </div>
                                <div className="risk-kpi-box">
                                    <span className="risk-kpi-label">Fluxo Líquido</span>
                                    <strong className="risk-kpi-val">{formatMt(stmt.netCashFlow)}</strong>
                                </div>
                                <div className="risk-kpi-box">
                                    <span className="risk-kpi-label">Renda Média / Mês</span>
                                    <strong className="risk-kpi-val">{formatMt(stmt.averageMonthlyIncome)}</strong>
                                </div>
                                <div className="risk-kpi-box">
                                    <span className="risk-kpi-label">Taxa Esforço (Regra 30%)</span>
                                    <strong className="risk-kpi-val">{stmt.debtToIncomeRatio}%</strong>
                                </div>
                                <div className="risk-kpi-box">
                                    <span className="risk-kpi-label">Limite Recomendado</span>
                                    <strong className="risk-kpi-val is-accent">{formatMt(stmt.maxRecommendedLoanAmount)}</strong>
                                </div>
                            </div>

                            {stmt.recommendationMessage ? (
                                <div className="risk-rec-banner">
                                    <FiTrendingUp size={15} />
                                    <span>{stmt.recommendationMessage}</span>
                                </div>
                            ) : null}
                        </div>
                    ) : (
                        <div className="income-pending-note" style={{ marginBottom: '1.25rem' }}>
                            <FiAlertTriangle size={16} />
                            <span>{stmt.recommendationMessage}</span>
                        </div>
                    )
                ) : null}

                {ev?.recommendation?.message ? (
                    <div className="risk-rec-banner" style={{ marginBottom: '1rem' }}>
                        <FiShield size={15} />
                        <span>{ev.recommendation.message}</span>
                    </div>
                ) : null}

                {Array.isArray(ev?.factors) && ev.factors.length > 0 ? (
                    <div className="risk-factors-list" style={{ marginBottom: '1.5rem' }}>
                        {ev.factors.map((factor) => (
                            <div key={factor.key} className="risk-factor-item">
                                <div>
                                    <div className="risk-factor-name">{factor.label}</div>
                                    <div className="risk-factor-detail">{factor.detail}</div>
                                </div>
                                <span className={`risk-factor-delta is-${factor.type}`}>
                                    {factor.impact >= 0 ? `+${factor.impact}` : factor.impact} pts
                                </span>
                            </div>
                        ))}
                    </div>
                ) : null}

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', borderTop: '1px solid var(--border-light)', paddingTop: '1.5rem', flexWrap: 'wrap' }}>
                    <button
                        type="button"
                        className="btn-secondary"
                        onClick={handleResetOnboarding}
                        style={{ padding: '0.75rem 1.75rem', background: 'transparent', border: '1px solid var(--border-light)' }}
                    >
                        Novo Cadastro
                    </button>
                    <button
                        type="button"
                        className="btn-primary"
                        onClick={() => navigate(`/clients/${confirmedResult.clientId}`)}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', padding: '0.75rem 2.25rem', background: 'var(--success)' }}
                    >
                        Ver Perfil do Cliente <FiChevronRight />
                    </button>
                </div>
            </div>
        );
    };

    return (
        <Layout>
            <div style={{ maxWidth: '900px', margin: '0 auto', padding: '2rem 0' }}>
                <header style={{ marginBottom: '3rem', textAlign: 'center' }}>
                    <h1 style={{ fontSize: '2.2rem', fontWeight: 900, letterSpacing: '-1px', marginBottom: '0.5rem' }}>
                        Onboarding
                    </h1>
                    <p style={{ color: 'var(--text-muted)' }}>Siga os passos para cadastrar um novo cliente com validação inteligente.</p>
                </header>

                {confirmedResult ? (
                    renderConfirmedScreen()
                ) : (
                    <>
                        {/* Step Progress Bar (Abas Intercaláveis) */}
                        <div style={{ overflowX: 'auto', paddingBottom: '1rem', margin: '0 -1rem 3rem', padding: '0 1rem' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', position: 'relative', minWidth: '600px' }}>
                                <div style={{ position: 'absolute', top: '24px', left: '5%', right: '5%', height: '2px', background: 'var(--bg-main)', zIndex: 0 }}>
                                    <div style={{ width: `${((currentStep - 1) / 5) * 100}%`, height: '100%', background: 'var(--blue-highlight)', transition: '0.3s' }}></div>
                                </div>
                                {steps.map(step => {
                                    const isActive = currentStep === step.id;
                                    const isCompletedValid = !isActive && step.id < 6 && step.id !== 3 && validateStep(step.id) === null;
                                    return (
                                        <button
                                            key={step.id}
                                            type="button"
                                            className="step-tab-btn"
                                            onClick={() => setCurrentStep(step.id)}
                                            title={`Ir para ${step.title}`}
                                            style={{
                                                zIndex: 1,
                                                textAlign: 'center',
                                                minWidth: '76px',
                                                background: 'none',
                                                border: 'none',
                                                padding: 0,
                                                cursor: 'pointer'
                                            }}
                                        >
                                            <div
                                                className={`step-circle ${isActive ? 'active' : ''}`}
                                                style={{
                                                    width: '48px',
                                                    height: '48px',
                                                    borderRadius: '50%',
                                                    margin: '0 auto 0.75rem',
                                                    background: isActive
                                                        ? '#0284c7'
                                                        : (isCompletedValid ? 'rgba(16, 185, 129, 0.16)' : 'var(--bg-card)'),
                                                    border: isActive
                                                        ? '2px solid var(--blue-highlight)'
                                                        : (isCompletedValid ? '1.5px solid #10b981' : '1.5px solid var(--border-light)'),
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'center',
                                                    transition: '0.25s',
                                                    color: isActive ? '#ffffff' : (isCompletedValid ? '#10b981' : 'var(--text-muted)')
                                                }}
                                            >
                                                {isCompletedValid ? <FiCheckCircle /> : step.icon}
                                            </div>
                                            <span
                                                style={{
                                                    fontSize: '0.75rem',
                                                    fontWeight: isActive ? 800 : (isCompletedValid ? 700 : 600),
                                                    color: isActive ? 'var(--blue-highlight)' : (isCompletedValid ? 'var(--text-main)' : 'var(--text-muted)')
                                                }}
                                            >
                                                {step.title}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        <div className="card glass" style={{ padding: '3rem', minHeight: '500px', display: 'flex', flexDirection: 'column' }}>
                            <div style={{ flexGrow: 1 }}>
                                {renderStep()}
                            </div>

                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '3rem', borderTop: '1px solid var(--border-light)', paddingTop: '2rem' }}>
                                <button
                                    className="btn-secondary"
                                    onClick={() => {
                                        if (currentStep > 1) {
                                            handlePrev();
                                        } else {
                                            navigate(-1); // Voltar para a página anterior (ex: Lista de Clientes)
                                        }
                                    }}
                                    style={{
                                        display: 'flex', alignItems: 'center', gap: '0.5rem',
                                        padding: '0.75rem 2rem',
                                        background: 'transparent', border: '1px solid var(--border-light)'
                                    }}
                                >
                                    <FiChevronLeft /> Voltar
                                </button>

                                {currentStep === 6 ? (
                                    <button
                                        className="btn-primary"
                                        onClick={handleSubmit}
                                        disabled={loading}
                                        style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.75rem 2.5rem', background: 'var(--success)' }}
                                    >
                                        {loading ? 'Processando...' : 'Finalizar Cadastro'} <FiCheckCircle />
                                    </button>
                                ) : (
                                    <button
                                        className="btn-primary"
                                        onClick={handleNext}
                                        style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.75rem 2.5rem', background: 'var(--accent)' }}
                                    >
                                        Próximo <FiChevronRight />
                                    </button>
                                )}
                            </div>
                        </div>
                    </>
                )}
            </div>

            <Modal
                isOpen={modal.isOpen}
                onClose={() => setModal({ ...modal, isOpen: false })}
                title={modal.title}
                message={modal.message}
                type={modal.type}
            />

            <style>{`
                .grid-2 {
                    display: grid;
                    grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
                    gap: 1.5rem;
                }
                .step-title {
                    font-size: 1.75rem;
                    font-weight: 900;
                    margin-bottom: 2.5rem;
                    letter-spacing: -0.5px;
                }
                .step-tab-btn {
                    outline: none;
                    transition: opacity 0.2s;
                }
                .step-tab-btn:hover .step-circle {
                    transform: translateY(-2px);
                    border-color: var(--blue-highlight) !important;
                }
                .step-circle {
                    box-shadow: 0 4px 12px rgba(0,0,0,0.2);
                }
                .step-circle.active {
                    box-shadow: 0 0 20px rgba(56, 189, 248, 0.35);
                }
                .fadeIn {
                    animation: fadeIn 0.5s cubic-bezier(0.4, 0, 0.2, 1);
                }
                @keyframes fadeIn {
                    from { opacity: 0; transform: translateY(15px); }
                    to { opacity: 1; transform: translateY(0); }
                }
                .confidence-preview {
                    border: 1px solid rgba(59, 130, 246, 0.2);
                }
                .review-hero {
                    text-align: center;
                    margin-bottom: 1.75rem;
                }
                .review-hero-badge {
                    width: 64px;
                    height: 64px;
                    border-radius: 50%;
                    margin: 0 auto 1rem;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    background: rgba(16, 185, 129, 0.14);
                    color: var(--success);
                    border: 1px solid rgba(16, 185, 129, 0.3);
                    box-shadow: 0 8px 24px rgba(16, 185, 129, 0.16);
                }
                .review-hero-subtitle {
                    max-width: 540px;
                    margin: 0 auto;
                    color: var(--text-muted);
                    font-size: 0.92rem;
                    line-height: 1.5;
                }
                .review-card {
                    background: var(--bg-main);
                    border: 1px solid var(--border-light);
                    border-radius: 16px;
                    padding: 1.35rem;
                    margin-bottom: 1.25rem;
                }
                .review-card-header {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 1rem;
                    padding-bottom: 1.1rem;
                    margin-bottom: 1.1rem;
                    border-bottom: 1px solid var(--border-light);
                    flex-wrap: wrap;
                }
                .review-identity {
                    display: flex;
                    align-items: center;
                    gap: 0.85rem;
                }
                .review-avatar {
                    width: 44px;
                    height: 44px;
                    border-radius: 12px;
                    background: linear-gradient(135deg, #0284c7, #2563eb);
                    color: #ffffff;
                    font-weight: 800;
                    font-size: 0.95rem;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    letter-spacing: 0.5px;
                    flex-shrink: 0;
                }
                .review-client-name {
                    font-size: 1.05rem;
                    font-weight: 800;
                    color: var(--text-heading);
                    margin-bottom: 0.25rem;
                }
                .review-status-pill {
                    display: inline-flex;
                    align-items: center;
                    gap: 0.35rem;
                    font-size: 0.72rem;
                    font-weight: 700;
                    color: var(--success);
                    background: rgba(16, 185, 129, 0.12);
                    border: 1px solid rgba(16, 185, 129, 0.28);
                    padding: 0.2rem 0.55rem;
                    border-radius: 999px;
                }
                .review-edit-btn {
                    display: inline-flex;
                    align-items: center;
                    gap: 0.4rem;
                    background: var(--bg-card);
                    color: var(--text-main);
                    border: 1px solid var(--border-light);
                    border-radius: 10px;
                    padding: 0.45rem 0.85rem;
                    font-size: 0.78rem;
                    font-weight: 700;
                    cursor: pointer;
                    transition: var(--transition);
                }
                .review-edit-btn:hover {
                    border-color: var(--primary);
                    color: var(--primary);
                }
                .review-grid {
                    display: grid;
                    grid-template-columns: repeat(2, minmax(0, 1fr));
                    gap: 0.85rem;
                }
                .review-item {
                    display: flex;
                    align-items: flex-start;
                    gap: 0.75rem;
                    padding: 0.9rem 1rem;
                    border-radius: 12px;
                    background: var(--bg-card);
                    border: 1px solid var(--border-light);
                    min-width: 0;
                }
                .review-item-icon {
                    width: 34px;
                    height: 34px;
                    border-radius: 10px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    flex-shrink: 0;
                }
                .review-item-icon.is-blue { background: rgba(37, 99, 235, 0.12); color: #3b82f6; }
                .review-item-icon.is-cyan { background: rgba(6, 182, 212, 0.12); color: #06b6d4; }
                .review-item-icon.is-emerald { background: rgba(16, 185, 129, 0.14); color: #10b981; }
                .review-item-icon.is-indigo { background: rgba(99, 102, 241, 0.12); color: #6366f1; }
                .review-item-icon.is-amber { background: rgba(245, 158, 11, 0.14); color: #d97706; }
                .review-item-icon.is-slate { background: rgba(100, 116, 139, 0.14); color: var(--text-muted); }
                .review-item-body {
                    min-width: 0;
                    flex: 1;
                }
                .review-item-label {
                    display: block;
                    font-size: 0.7rem;
                    font-weight: 700;
                    text-transform: uppercase;
                    letter-spacing: 0.04em;
                    color: var(--text-muted);
                    margin-bottom: 0.25rem;
                }
                .review-item-value {
                    font-size: 0.95rem;
                    font-weight: 700;
                    color: var(--text-heading);
                    word-break: break-word;
                }
                .review-item-value.is-highlight {
                    color: var(--success);
                    font-size: 1.05rem;
                    font-weight: 800;
                }
                .review-item-sub {
                    font-size: 0.76rem;
                    color: var(--text-muted);
                    margin-top: 0.2rem;
                    word-break: break-word;
                }
                .review-employment-pill {
                    display: inline-block;
                    padding: 0.22rem 0.65rem;
                    border-radius: 999px;
                    font-size: 0.8rem;
                    font-weight: 700;
                    background: rgba(56, 189, 248, 0.14);
                    color: var(--primary);
                    border: 1px solid rgba(56, 189, 248, 0.28);
                }
                .review-business-bar {
                    display: flex;
                    align-items: center;
                    gap: 0.55rem;
                    margin-top: 0.85rem;
                    padding: 0.75rem 1rem;
                    border-radius: 10px;
                    background: var(--bg-card);
                    border: 1px solid var(--border-light);
                    font-size: 0.84rem;
                    color: var(--text-main);
                }
                .review-consent {
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    gap: 0.6rem;
                    padding: 0.9rem 1.15rem;
                    border-radius: 12px;
                    background: rgba(16, 185, 129, 0.08);
                    border: 1px solid rgba(16, 185, 129, 0.24);
                    color: var(--text-main);
                    font-size: 0.84rem;
                    font-weight: 500;
                }
                .review-consent-icon {
                    color: var(--success);
                    flex-shrink: 0;
                }
                .income-upload-card {
                    margin-top: 1.75rem;
                    padding: 1.25rem;
                    border-radius: 16px;
                    background: var(--bg-main);
                    border: 1px solid var(--border-light);
                }
                .income-upload-header {
                    display: flex;
                    align-items: flex-start;
                    justify-content: space-between;
                    gap: 1rem;
                    margin-bottom: 1rem;
                    flex-wrap: wrap;
                }
                .income-upload-title {
                    font-size: 1rem;
                    font-weight: 800;
                    color: var(--text-heading);
                    margin-bottom: 0.25rem;
                }
                .income-upload-subtitle {
                    font-size: 0.82rem;
                    color: var(--text-muted);
                    margin: 0;
                }
                .income-badge {
                    font-size: 0.72rem;
                    font-weight: 700;
                    color: var(--primary);
                    background: rgba(56, 189, 248, 0.14);
                    border: 1px solid rgba(56, 189, 248, 0.28);
                    padding: 0.25rem 0.65rem;
                    border-radius: 999px;
                    white-space: nowrap;
                }
                .income-dropzone {
                    display: flex;
                    align-items: center;
                    gap: 1rem;
                    padding: 1.15rem 1.25rem;
                    border: 1.5px dashed var(--border-light);
                    border-radius: 12px;
                    background: var(--bg-card);
                    cursor: pointer;
                    transition: var(--transition);
                }
                .income-dropzone:hover,
                .income-dropzone.is-dragging {
                    border-color: var(--primary);
                    background: rgba(56, 189, 248, 0.06);
                }
                .income-dropzone-icon {
                    width: 46px;
                    height: 46px;
                    border-radius: 12px;
                    background: rgba(37, 99, 235, 0.12);
                    color: var(--primary);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    flex-shrink: 0;
                }
                .income-dropzone-text {
                    display: flex;
                    flex-direction: column;
                    gap: 0.2rem;
                }
                .income-dropzone-text strong {
                    font-size: 0.9rem;
                    color: var(--text-heading);
                }
                .income-dropzone-text span {
                    font-size: 0.78rem;
                    color: var(--text-muted);
                }
                .income-file-chip {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 0.85rem;
                    padding: 0.85rem 1rem;
                    border-radius: 12px;
                    background: var(--bg-card);
                    border: 1px solid rgba(16, 185, 129, 0.35);
                    flex-wrap: wrap;
                }
                .income-file-info {
                    display: flex;
                    align-items: center;
                    gap: 0.75rem;
                    min-width: 0;
                    flex: 1;
                }
                .income-file-ext {
                    padding: 0.35rem 0.55rem;
                    border-radius: 8px;
                    background: rgba(16, 185, 129, 0.14);
                    color: var(--success);
                    font-size: 0.72rem;
                    font-weight: 800;
                    flex-shrink: 0;
                }
                .income-file-name {
                    font-size: 0.88rem;
                    font-weight: 700;
                    color: var(--text-heading);
                    white-space: nowrap;
                    overflow: hidden;
                    text-overflow: ellipsis;
                }
                .income-file-meta {
                    font-size: 0.75rem;
                    color: var(--text-muted);
                    margin-top: 0.1rem;
                }
                .income-file-actions {
                    display: flex;
                    align-items: center;
                    gap: 0.5rem;
                }
                .income-remove-btn {
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    width: 32px;
                    height: 32px;
                    border-radius: 8px;
                    border: 1px solid rgba(244, 63, 94, 0.28);
                    background: rgba(244, 63, 94, 0.1);
                    color: var(--danger);
                    cursor: pointer;
                }
                .risk-sim-panel {
                    margin-top: 1.25rem;
                    padding: 1.35rem;
                    border-radius: 16px;
                    background: var(--bg-main);
                    border: 1px solid var(--border-light);
                }
                .risk-sim-panel.is-low { border-color: rgba(16, 185, 129, 0.35); }
                .risk-sim-panel.is-high { border-color: rgba(244, 63, 94, 0.35); }
                .risk-sim-top {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 1rem;
                    flex-wrap: wrap;
                }
                .risk-sim-icon {
                    width: 40px;
                    height: 40px;
                    border-radius: 11px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    background: rgba(56, 189, 248, 0.14);
                    color: var(--primary);
                }
                .risk-sim-icon.is-low { background: rgba(16, 185, 129, 0.14); color: var(--success); }
                .risk-sim-icon.is-high { background: rgba(244, 63, 94, 0.14); color: var(--danger); }
                .risk-sim-title {
                    font-size: 0.98rem;
                    font-weight: 800;
                    color: var(--text-heading);
                    margin: 0;
                }
                .risk-sim-tier {
                    font-size: 0.78rem;
                    color: var(--text-muted);
                    font-weight: 600;
                }
                .risk-error-box {
                    margin-top: 0.85rem;
                    display: flex;
                    align-items: center;
                    gap: 0.5rem;
                    padding: 0.65rem 0.85rem;
                    border-radius: 10px;
                    background: rgba(244, 63, 94, 0.1);
                    color: var(--danger);
                    font-size: 0.82rem;
                }
                .risk-score-row {
                    margin-top: 1.1rem;
                }
                .risk-score-value-wrap {
                    display: flex;
                    align-items: baseline;
                    justify-content: space-between;
                    margin-bottom: 0.45rem;
                }
                .risk-score-percent {
                    font-size: 1.85rem;
                    font-weight: 900;
                    color: var(--primary);
                }
                .risk-score-percent.is-low { color: var(--success); }
                .risk-score-percent.is-high { color: var(--danger); }
                .risk-score-pts {
                    font-size: 0.8rem;
                    font-weight: 700;
                    color: var(--text-muted);
                }
                .risk-bar-track {
                    height: 10px;
                    border-radius: 999px;
                    background: var(--bg-card);
                    overflow: hidden;
                    border: 1px solid var(--border-light);
                }
                .risk-bar-fill {
                    height: 100%;
                    border-radius: 999px;
                    transition: width 0.35s ease;
                    background: linear-gradient(90deg, #0284c7, #38bdf8);
                }
                .risk-bar-fill.is-low { background: linear-gradient(90deg, #059669, #10b981); }
                .risk-bar-fill.is-high { background: linear-gradient(90deg, #e11d48, #f43f5e); }
                .risk-kpis {
                    display: grid;
                    grid-template-columns: repeat(3, minmax(0, 1fr));
                    gap: 0.75rem;
                    margin-top: 1.1rem;
                }
                .risk-kpi-box {
                    padding: 0.75rem 0.85rem;
                    border-radius: 12px;
                    background: var(--bg-card);
                    border: 1px solid var(--border-light);
                }
                .risk-kpi-label {
                    display: block;
                    font-size: 0.7rem;
                    font-weight: 700;
                    text-transform: uppercase;
                    color: var(--text-muted);
                    margin-bottom: 0.25rem;
                }
                .risk-kpi-val {
                    font-size: 0.95rem;
                    font-weight: 800;
                    color: var(--text-heading);
                }
                .risk-kpi-val.is-accent { color: var(--success); }
                .risk-rec-banner {
                    display: flex;
                    align-items: center;
                    gap: 0.6rem;
                    margin-top: 1rem;
                    padding: 0.75rem 0.95rem;
                    border-radius: 10px;
                    background: var(--bg-card);
                    border: 1px solid var(--border-light);
                    font-size: 0.83rem;
                    color: var(--text-main);
                }
                .risk-factors-list {
                    display: grid;
                    gap: 0.55rem;
                    margin-top: 0.9rem;
                }
                .risk-factor-item {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 0.75rem;
                    padding: 0.65rem 0.85rem;
                    border-radius: 10px;
                    background: var(--bg-card);
                    border: 1px solid var(--border-light);
                }
                .risk-factor-name {
                    font-size: 0.82rem;
                    font-weight: 700;
                    color: var(--text-heading);
                }
                .risk-factor-detail {
                    font-size: 0.75rem;
                    color: var(--text-muted);
                }
                .risk-factor-delta {
                    font-size: 0.75rem;
                    font-weight: 800;
                    padding: 0.2rem 0.55rem;
                    border-radius: 999px;
                    white-space: nowrap;
                }
                .risk-factor-delta.is-positive {
                    color: var(--success);
                    background: rgba(16, 185, 129, 0.14);
                }
                .risk-factor-delta.is-negative {
                    color: var(--danger);
                    background: rgba(244, 63, 94, 0.14);
                }
                .risk-factor-delta.is-neutral {
                    color: var(--text-muted);
                    background: rgba(100, 116, 139, 0.14);
                }
                .income-pending-note {
                    display: flex;
                    align-items: center;
                    gap: 0.6rem;
                    margin-top: 0.85rem;
                    padding: 0.75rem 0.95rem;
                    border-radius: 10px;
                    background: rgba(56, 189, 248, 0.08);
                    border: 1px solid rgba(56, 189, 248, 0.24);
                    color: var(--text-main);
                    font-size: 0.82rem;
                    line-height: 1.45;
                }
                .confirm-verdict-banner {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 1rem;
                    padding: 1.15rem 1.3rem;
                    border-radius: 14px;
                    background: var(--bg-main);
                    border: 1px solid var(--border-light);
                    margin-bottom: 0.95rem;
                    flex-wrap: wrap;
                }
                .confirm-verdict-banner.is-low {
                    background: rgba(16, 185, 129, 0.08);
                    border-color: rgba(16, 185, 129, 0.35);
                }
                .confirm-verdict-banner.is-high {
                    background: rgba(244, 63, 94, 0.08);
                    border-color: rgba(244, 63, 94, 0.35);
                }
                .confirm-verdict-left {
                    display: flex;
                    align-items: center;
                    gap: 0.85rem;
                }
                .confirm-verdict-kicker {
                    font-size: 0.72rem;
                    font-weight: 700;
                    text-transform: uppercase;
                    letter-spacing: 0.05em;
                    color: var(--text-muted);
                }
                .confirm-verdict-title {
                    font-size: 1.15rem;
                    font-weight: 900;
                    color: var(--text-heading);
                    margin: 0.1rem 0 0.2rem;
                }
                .confirm-verdict-score {
                    display: flex;
                    flex-direction: column;
                    align-items: flex-end;
                }
                @media (max-width: 640px) {
                    .review-grid,
                    .risk-kpis {
                        grid-template-columns: 1fr;
                    }
                    .confirm-verdict-score {
                        align-items: flex-start;
                    }
                }
            `}</style>
        </Layout>
    );
};

export default ClientOnboarding;
