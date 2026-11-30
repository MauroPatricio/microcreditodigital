import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import Layout from '../components/Layout';
import api from '../api';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
    FiFileText, FiFilePlus, FiChevronLeft, FiCalendar, FiCheckCircle,
    FiShield, FiAlertTriangle, FiPlus, FiTrash2, FiUpload, FiImage,
    FiX, FiDownload, FiSave, FiSend, FiPercent, FiBriefcase,
    FiInfo, FiChevronDown, FiChevronUp, FiCheck, FiRefreshCw
} from 'react-icons/fi';

const CreditRequestPremium = () => {
    const { clientId } = useParams();
    const navigate = useNavigate();

    // Client & institution state
    const [client, setClient] = useState(null);
    const [loadingClient, setLoadingClient] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [calculating, setCalculating] = useState(false);
    const [showScheduleModal, setShowScheduleModal] = useState(false);
    const [uploadingPhotoIndex, setUploadingPhotoIndex] = useState(null);
    const [draftRestored, setDraftRestored] = useState(false);
    const [toastMessage, setToastMessage] = useState(null);
    const fileInputRefs = useRef({});

    // Simulation Form State
    const [amount, setAmount] = useState(10000);
    const [interestRate, setInterestRate] = useState(10);
    const [rateBase, setRateBase] = useState('monthly'); // 'monthly' | 'annual'
    const [periodicity, setPeriodicity] = useState('monthly'); // 'monthly' | 'biweekly' | 'weekly' | 'daily'
    const [term, setTerm] = useState(12);
    const [termUnit, setTermUnit] = useState('months'); // 'months' | 'days'
    const [amortizationType, setAmortizationType] = useState('price'); // 'price' | 'sac' | 'simples'
    const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0]);
    const [firstDueDate, setFirstDueDate] = useState('');

    // Credit Purpose & Collaterals
    const [purpose, setPurpose] = useState('business');
    const [purposeDescription, setPurposeDescription] = useState('');
    const [collateral, setCollateral] = useState([]);

    // Validation errors
    const [errors, setErrors] = useState({});

    // Toast feedback helper
    const showToast = (msg, type = 'success') => {
        setToastMessage({ text: msg, type });
        setTimeout(() => setToastMessage(null), 4000);
    };

    // Calculate first due date automatically based on start date and periodicity
    const calculateDueDate = (start, period, unit = 'months', termVal = 1) => {
        if (!start) return '';
        const d = new Date(start);
        if (isNaN(d.getTime())) return '';

        if (unit === 'days') {
            d.setDate(d.getDate() + (parseInt(termVal) || 1));
            return d.toISOString().split('T')[0];
        }

        switch (period) {
            case 'daily':
                d.setDate(d.getDate() + 1);
                break;
            case 'weekly':
                d.setDate(d.getDate() + 7);
                break;
            case 'biweekly':
                d.setDate(d.getDate() + 14);
                break;
            case 'monthly':
            default:
                d.setMonth(d.getMonth() + 1);
                break;
        }
        return d.toISOString().split('T')[0];
    };

    // Keep firstDueDate in sync when startDate, periodicity or term changes
    useEffect(() => {
        setFirstDueDate(calculateDueDate(startDate, periodicity, termUnit, term));
    }, [startDate, periodicity, termUnit, term]);

    // Fetch Client Details
    useEffect(() => {
        const fetchClient = async () => {
            try {
                const res = await api.get(`/clients/${clientId}`);
                const c = res.data?.data?.client || res.data?.client;
                setClient(c);
            } catch (err) {
                console.error("Erro ao carregar dados do cliente:", err);
            } finally {
                setLoadingClient(false);
            }
        };
        if (clientId) fetchClient();
    }, [clientId]);

    // Restore Draft from localStorage if present
    useEffect(() => {
        try {
            const savedDraft = localStorage.getItem(`credit_draft_${clientId}`);
            if (savedDraft) {
                const draft = JSON.parse(savedDraft);
                if (draft.amount) setAmount(draft.amount);
                if (draft.interestRate !== undefined) setInterestRate(draft.interestRate);
                if (draft.rateBase) setRateBase(draft.rateBase);
                if (draft.periodicity) setPeriodicity(draft.periodicity);
                if (draft.term) setTerm(draft.term);
                if (draft.termUnit) setTermUnit(draft.termUnit);
                if (draft.amortizationType) setAmortizationType(draft.amortizationType);
                if (draft.startDate) setStartDate(draft.startDate);
                if (draft.firstDueDate) setFirstDueDate(draft.firstDueDate);
                if (draft.purpose) setPurpose(draft.purpose);
                if (draft.purposeDescription) setPurposeDescription(draft.purposeDescription);
                if (draft.collateral && Array.isArray(draft.collateral)) setCollateral(draft.collateral);
                setDraftRestored(true);
            }
        } catch (e) {
            console.error("Erro ao restaurar rascunho:", e);
        }
    }, [clientId]);

    // Save Draft handler
    const handleSaveDraft = () => {
        try {
            const draft = {
                amount,
                interestRate,
                rateBase,
                periodicity,
                term,
                termUnit,
                amortizationType,
                startDate,
                firstDueDate,
                purpose,
                purposeDescription,
                collateral,
                savedAt: new Date().toISOString()
            };
            localStorage.setItem(`credit_draft_${clientId}`, JSON.stringify(draft));
            showToast("Rascunho guardado com sucesso!", "success");
        } catch (err) {
            showToast("Erro ao guardar rascunho.", "error");
        }
    };

    const handleClearDraft = () => {
        localStorage.removeItem(`credit_draft_${clientId}`);
        setDraftRestored(false);
        showToast("Rascunho descartado.");
    };

    // Client-side financial simulation engine
    const simulationResult = useMemo(() => {
        const principal = Math.max(0, parseFloat(amount) || 0);
        const numRate = Math.max(0, parseFloat(interestRate) || 0);
        const numTerm = Math.max(1, parseInt(term) || 1);

        // Effective rate per installment period
        let effectiveRate = numRate;
        if (rateBase === 'annual') {
            // Convert annual to installment periodicity
            if (periodicity === 'monthly') effectiveRate = numRate / 12;
            else if (periodicity === 'biweekly') effectiveRate = numRate / 24;
            else if (periodicity === 'weekly') effectiveRate = numRate / 52;
            else if (periodicity === 'daily') effectiveRate = numRate / 365;
        } else {
            // Rate base is monthly
            if (periodicity === 'biweekly') effectiveRate = numRate / 2;
            else if (periodicity === 'weekly') effectiveRate = numRate / 4;
            else if (periodicity === 'daily') effectiveRate = numRate / 30;
        }

        const r = effectiveRate / 100;
        const n = termUnit === 'days' ? 1 : numTerm; // If days, usually 1 single balloon repayment or daily
        const totalInstallments = termUnit === 'days' ? 1 : numTerm;

        let totalInterest = 0;
        let totalPayable = 0;
        let installmentAmount = 0;
        const schedule = [];

        let curDate = new Date(startDate || new Date());
        let balance = principal;

        if (termUnit === 'days') {
            // Short term microcredit: Flat single payment
            totalInterest = Math.round(principal * (numRate / 100) * 100) / 100;
            totalPayable = principal + totalInterest;
            installmentAmount = totalPayable;

            const dueDate = firstDueDate ? new Date(firstDueDate) : new Date(curDate.getTime() + numTerm * 86400000);
            schedule.push({
                number: 1,
                dueDate: dueDate.toISOString().split('T')[0],
                formattedDate: dueDate.toLocaleDateString('pt-MZ'),
                principal,
                interest: totalInterest,
                amount: totalPayable,
                balance: 0
            });
        } else if (amortizationType === 'price' || !amortizationType) {
            // French / Price amortization (Equal Installments)
            if (r > 0) {
                installmentAmount = principal * (r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
            } else {
                installmentAmount = principal / n;
            }

            for (let i = 1; i <= n; i++) {
                const interestPart = balance * r;
                let principalPart = installmentAmount - interestPart;
                if (i === n) {
                    principalPart = balance;
                    installmentAmount = principalPart + interestPart;
                }
                balance -= principalPart;
                if (balance < 0.01) balance = 0;
                totalInterest += interestPart;

                const dueDate = new Date(curDate);
                if (periodicity === 'monthly') dueDate.setMonth(dueDate.getMonth() + i);
                else if (periodicity === 'biweekly') dueDate.setDate(dueDate.getDate() + i * 14);
                else if (periodicity === 'weekly') dueDate.setDate(dueDate.getDate() + i * 7);
                else if (periodicity === 'daily') dueDate.setDate(dueDate.getDate() + i);

                schedule.push({
                    number: i,
                    dueDate: dueDate.toISOString().split('T')[0],
                    formattedDate: dueDate.toLocaleDateString('pt-MZ'),
                    principal: Math.round(principalPart * 100) / 100,
                    interest: Math.round(interestPart * 100) / 100,
                    amount: Math.round(installmentAmount * 100) / 100,
                    balance: Math.round(balance * 100) / 100
                });
            }
            totalPayable = principal + totalInterest;
        } else if (amortizationType === 'sac') {
            // SAC (Constant Principal Amortization)
            const constantPrincipal = principal / n;
            for (let i = 1; i <= n; i++) {
                const interestPart = balance * r;
                const pmt = constantPrincipal + interestPart;
                balance -= constantPrincipal;
                if (balance < 0.01) balance = 0;
                totalInterest += interestPart;

                const dueDate = new Date(curDate);
                if (periodicity === 'monthly') dueDate.setMonth(dueDate.getMonth() + i);
                else if (periodicity === 'biweekly') dueDate.setDate(dueDate.getDate() + i * 14);
                else if (periodicity === 'weekly') dueDate.setDate(dueDate.getDate() + i * 7);
                else if (periodicity === 'daily') dueDate.setDate(dueDate.getDate() + i);

                schedule.push({
                    number: i,
                    dueDate: dueDate.toISOString().split('T')[0],
                    formattedDate: dueDate.toLocaleDateString('pt-MZ'),
                    principal: Math.round(constantPrincipal * 100) / 100,
                    interest: Math.round(interestPart * 100) / 100,
                    amount: Math.round(pmt * 100) / 100,
                    balance: Math.round(balance * 100) / 100
                });
            }
            totalPayable = principal + totalInterest;
            installmentAmount = schedule[0]?.amount || (totalPayable / n);
        } else {
            // Flat / Simples (Simple interest divided equally)
            totalInterest = principal * r * n;
            totalPayable = principal + totalInterest;
            installmentAmount = totalPayable / n;
            const principalPart = principal / n;
            const interestPart = totalInterest / n;

            for (let i = 1; i <= n; i++) {
                balance -= principalPart;
                if (balance < 0.01) balance = 0;

                const dueDate = new Date(curDate);
                if (periodicity === 'monthly') dueDate.setMonth(dueDate.getMonth() + i);
                else if (periodicity === 'biweekly') dueDate.setDate(dueDate.getDate() + i * 14);
                else if (periodicity === 'weekly') dueDate.setDate(dueDate.getDate() + i * 7);
                else if (periodicity === 'daily') dueDate.setDate(dueDate.getDate() + i);

                schedule.push({
                    number: i,
                    dueDate: dueDate.toISOString().split('T')[0],
                    formattedDate: dueDate.toLocaleDateString('pt-MZ'),
                    principal: Math.round(principalPart * 100) / 100,
                    interest: Math.round(interestPart * 100) / 100,
                    amount: Math.round(installmentAmount * 100) / 100,
                    balance: Math.round(balance * 100) / 100
                });
            }
        }

        return {
            principal,
            totalInterest: Math.round(totalInterest * 100) / 100,
            totalPayable: Math.round(totalPayable * 100) / 100,
            installmentAmount: Math.round(installmentAmount * 100) / 100,
            installmentsCount: totalInstallments,
            schedule
        };
    }, [amount, interestRate, rateBase, periodicity, term, termUnit, amortizationType, startDate, firstDueDate]);

    // Handle Collateral Management
    const handleAddCollateral = () => {
        setCollateral(prev => [
            ...prev,
            { type: 'vehicle', customType: '', description: '', value: 0, photos: [] }
        ]);
    };

    const handleRemoveCollateral = (idx) => {
        setCollateral(prev => prev.filter((_, i) => i !== idx));
    };

    const handleCollateralChange = (idx, field, val) => {
        setCollateral(prev => {
            const next = [...prev];
            next[idx] = { ...next[idx], [field]: val };
            return next;
        });
    };

    const handlePhotoUpload = async (idx, file) => {
        if (!file) return;
        setUploadingPhotoIndex(idx);
        try {
            const formData = new FormData();
            formData.append('photo', file);
            const res = await api.post('/credits/upload-collateral-photo', formData, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });
            if (res.data.success && res.data.photoUrl) {
                setCollateral(prev => {
                    const next = [...prev];
                    const existingPhotos = next[idx].photos || [];
                    next[idx].photos = [...existingPhotos, res.data.photoUrl];
                    return next;
                });
                showToast("Foto da garantia anexada!");
            }
        } catch (err) {
            showToast("Erro ao carregar foto: " + (err.response?.data?.message || err.message), "error");
        } finally {
            setUploadingPhotoIndex(null);
        }
    };

    const handleRemovePhoto = (colIdx, photoIdx) => {
        setCollateral(prev => {
            const next = [...prev];
            next[colIdx].photos = next[colIdx].photos.filter((_, i) => i !== photoIdx);
            return next;
        });
    };

    // Calculate simulation on demand
    const handleTriggerCalculate = () => {
        setCalculating(true);
        setTimeout(() => {
            setCalculating(false);
            showToast("Simulação recalculada com sucesso!");
        }, 300);
    };

    // Validate inputs
    const validateForm = () => {
        const errs = {};
        if (!amount || parseFloat(amount) <= 0) {
            errs.amount = "Insira um valor pretendido válido";
        }
        if (!term || parseInt(term) <= 0) {
            errs.term = "Insira um prazo válido";
        }
        if (!purpose) {
            errs.purpose = "Selecione a finalidade do crédito";
        }
        setErrors(errs);
        return Object.keys(errs).length === 0;
    };

    // Export PDF Proposal
    const handleExportPDF = () => {
        try {
            const doc = new jsPDF();
            const clientName = client?.name || 'Cliente';
            const clientDoc = client?.identityDocument || client?.documentNumber || 'Não especificado';
            const clientPhone = client?.phone || 'Não especificado';
            const clientCity = client?.address?.city || client?.city || 'Maputo';
            const clientCode = client?.clientCode || client?.customId || `#CLI-${(client?._id || '0000').slice(-4).toUpperCase()}`;

            // Brand Header
            doc.setFillColor(109, 40, 217); // Purple #6d28d9
            doc.rect(0, 0, 210, 30, 'F');
            doc.setTextColor(255, 255, 255);
            doc.setFontSize(18);
            doc.setFont('helvetica', 'bold');
            doc.text("NHIQUELA • MICROCRÉDITO DIGITAL", 14, 18);
            doc.setFontSize(10);
            doc.setFont('helvetica', 'normal');
            doc.text("Simulação e Proposta Financeira de Crédito", 14, 25);

            // Document Info
            doc.setTextColor(50, 50, 50);
            doc.setFontSize(9);
            doc.text(`Data de Emissão: ${new Date().toLocaleDateString('pt-MZ')} às ${new Date().toLocaleTimeString('pt-MZ')}`, 14, 38);
            doc.text(`Código: ${clientCode}`, 150, 38);

            // Client Info Box
            doc.setDrawColor(226, 232, 240);
            doc.setFillColor(248, 250, 252);
            doc.roundedRect(14, 42, 182, 28, 3, 3, 'FD');

            doc.setFontSize(11);
            doc.setFont('helvetica', 'bold');
            doc.setTextColor(15, 23, 42);
            doc.text(`Dados do Solicitante: ${clientName}`, 18, 50);

            doc.setFontSize(9);
            doc.setFont('helvetica', 'normal');
            doc.setTextColor(100, 116, 139);
            doc.text(`Doc. Identificação: ${clientDoc}`, 18, 57);
            doc.text(`Telefone: ${clientPhone}`, 18, 64);
            doc.text(`Localização: ${clientCity}`, 110, 57);
            doc.text(`Nível de Confiança: ${client?.confidenceAnalysis?.percentage || client?.riskProfile?.score ? `${client?.confidenceAnalysis?.percentage || 50}%` : '50%'}`, 110, 64);

            // Credit Conditions Box
            doc.setFontSize(11);
            doc.setFont('helvetica', 'bold');
            doc.setTextColor(109, 40, 217);
            doc.text("Condições e Resumo da Operação", 14, 78);

            const summaryBody = [
                ['Capital Pretendido', `${simulationResult.principal.toLocaleString('pt-MZ')} MT`],
                ['Taxa de Juros', `${interestRate}% (${rateBase === 'monthly' ? 'Mensal' : 'Anual'})`],
                ['Periodicidade de Pagamento', periodicity === 'monthly' ? 'Mensal' : periodicity === 'biweekly' ? 'Quinzenal' : periodicity === 'weekly' ? 'Semanal' : 'Diário'],
                ['Prazo Contratado', `${term} ${termUnit === 'months' ? 'Meses' : 'Dias'}`],
                ['Sistema de Amortização', amortizationType === 'price' ? 'Price (Parcelas Fixas)' : amortizationType === 'sac' ? 'Constante (SAC)' : 'Juros Simples / Flat'],
                ['Prestação Estimada', `${simulationResult.installmentAmount.toLocaleString('pt-MZ')} MT`],
                ['Total de Juros', `${simulationResult.totalInterest.toLocaleString('pt-MZ')} MT`],
                ['Total a Reembolsar', `${simulationResult.totalPayable.toLocaleString('pt-MZ')} MT`],
                ['Número de Prestações', `${simulationResult.installmentsCount}`]
            ];

            autoTable(doc, {
                startY: 82,
                body: summaryBody,
                theme: 'striped',
                styles: { fontSize: 9, cellPadding: 2.5 },
                columnStyles: { 0: { fontStyle: 'bold', width: 90 }, 1: { halign: 'right' } }
            });

            // Amortization Schedule Table
            let lastY = doc.lastAutoTable.finalY + 8;
            doc.setFontSize(11);
            doc.setFont('helvetica', 'bold');
            doc.setTextColor(109, 40, 217);
            doc.text("Plano de Pagamentos / Amortização", 14, lastY);

            const tableRows = simulationResult.schedule.map(row => [
                row.number,
                row.formattedDate || row.dueDate,
                `${row.principal.toLocaleString('pt-MZ')} MT`,
                `${row.interest.toLocaleString('pt-MZ')} MT`,
                `${row.amount.toLocaleString('pt-MZ')} MT`,
                `${row.balance.toLocaleString('pt-MZ')} MT`
            ]);

            autoTable(doc, {
                startY: lastY + 4,
                head: [['#', 'Vencimento', 'Capital', 'Juros', 'Prestação', 'Saldo Devedor']],
                body: tableRows,
                headStyles: { fillColor: [109, 40, 217], textColor: [255, 255, 255], fontStyle: 'bold' },
                styles: { fontSize: 8, cellPadding: 2 },
                alternateRowStyles: { fillColor: [248, 250, 252] }
            });

            // Footer notes
            lastY = doc.lastAutoTable.finalY + 8;
            if (lastY > 260) {
                doc.addPage();
                lastY = 20;
            }
            doc.setFontSize(8);
            doc.setFont('helvetica', 'italic');
            doc.setTextColor(148, 163, 184);
            doc.text("Nota: Os valores apresentados nesta proposta são estimativas resultantes da simulação financeira e estão sujeitos à aprovação final de crédito.", 14, lastY);

            doc.save(`Proposta_Credito_${clientName.replace(/\s+/g, '_')}_${simulationResult.principal}MT.pdf`);
            showToast("PDF descarregado com sucesso!");
        } catch (err) {
            console.error("Erro ao gerar PDF:", err);
            showToast("Erro ao exportar PDF: " + err.message, "error");
        }
    };

    // Submit Credit Request
    const handleSubmit = async () => {
        if (!validateForm()) {
            showToast("Por favor corrija os erros nos campos antes de submeter.", "error");
            return;
        }

        setSubmitting(true);
        try {
            const purposeLabels = {
                business: 'Negócio / Investimento',
                consumption: 'Consumo / Pessoal',
                education: 'Educação / Formação',
                health: 'Saúde / Emergência',
                housing: 'Construção / Habitação',
                agriculture: 'Agrícola / Agropecuária',
                other: 'Outro'
            };
            const fullPurpose = purposeDescription 
                ? `${purposeLabels[purpose] || purpose}: ${purposeDescription}`
                : (purposeLabels[purpose] || purpose);

            const normalizedPeriodicity = termUnit === 'days' ? 'daily' : periodicity;
            const normalizedMonthlyRate = (termUnit !== 'days' && rateBase === 'annual')
                ? Math.round((parseFloat(interestRate) / 12) * 10000) / 10000
                : parseFloat(interestRate);
            const normalizedAmortization = termUnit === 'days'
                ? 'bullet'
                : (amortizationType === 'sac' ? 'declining_balance' : amortizationType);

            const payload = {
                clientId,
                amount: simulationResult.principal,
                term: parseInt(term, 10),
                periodicity: normalizedPeriodicity,
                interestRate: normalizedMonthlyRate,
                rateBase,
                termUnit,
                startDate,
                firstDueDate,
                amortizationType: normalizedAmortization,
                purpose: fullPurpose,
                collateral: collateral.map(c => ({
                    type: c.type,
                    customType: c.customType,
                    description: c.description,
                    value: parseFloat(c.value) || 0,
                    photos: c.photos || []
                }))
            };

            const res = await api.post('/credits/request', payload);
            if (res.data?.success) {
                // Clear draft on successful submission
                localStorage.removeItem(`credit_draft_${clientId}`);
                showToast("Solicitação de crédito submetida com sucesso!");
                const createdCredit = res.data?.data?.credit || res.data?.credit;
                if (createdCredit?._id) {
                    navigate(`/credits/${createdCredit._id}`);
                } else {
                    navigate(`/clients/${clientId}`);
                }
            } else {
                showToast(res.data?.message || "Erro ao submeter solicitação", "error");
            }
        } catch (err) {
            console.error("Erro ao submeter solicitação:", err);
            showToast(err.response?.data?.message || err.message || "Erro ao submeter solicitação", "error");
        } finally {
            setSubmitting(false);
        }
    };

    // Client formatted display data
    const clientName = client?.name || 'Cliente';
    const clientPhone = client?.phone || '840 000 000';
    const clientCity = client?.address?.city || client?.city || 'Maputo';
    const clientCode = client?.clientCode || client?.customId || `#CLI-${(client?._id || '0001').slice(-4).toUpperCase()}`;
    const confidencePct = client?.confidenceAnalysis?.percentage || client?.riskProfile?.confidenceLevel ? (client?.riskProfile?.confidenceLevel * 20) : 50;
    const riskLabel = client?.riskProfile?.label || 'Médio';

    const getRiskColor = (label) => {
        const l = (label || '').toLowerCase();
        if (l.includes('baixo') || l.includes('low')) return { bg: '#ecfdf5', text: '#059669', border: '#a7f3d0' };
        if (l.includes('alto') || l.includes('high')) return { bg: '#fef2f2', text: '#dc2626', border: '#fecaca' };
        return { bg: '#fffbeb', text: '#d97706', border: '#fde68a' };
    };
    const riskStyle = getRiskColor(riskLabel);

    const periodicityUnitLabel = {
        monthly: 'mês',
        biweekly: 'quinzena',
        weekly: 'semana',
        daily: 'dia'
    }[periodicity] || 'mês';

    return (
        <Layout>
            <div className="crp-page">
                {/* Toast Notification */}
                {toastMessage && (
                    <div className={`crp-toast ${toastMessage.type === 'error' ? 'toast-error' : 'toast-success'}`}>
                        {toastMessage.type === 'error' ? <FiAlertTriangle /> : <FiCheckCircle />}
                        <span>{toastMessage.text}</span>
                    </div>
                )}

                {/* Draft Restored Banner */}
                {draftRestored && (
                    <div className="crp-draft-banner">
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <FiInfo color="#7c3aed" />
                            <span>Rascunho anterior recuperado automaticamente.</span>
                        </div>
                        <button onClick={handleClearDraft} className="crp-btn-discard">Descartar Rascunho</button>
                    </div>
                )}

                {/* Top Header */}
                <div className="crp-header">
                    <div className="crp-header-left">
                        <div className="crp-header-icon">
                            <FiFilePlus size={24} color="#7c3aed" />
                        </div>
                        <div>
                            <h1 className="crp-title">Nova Solicitação de Crédito</h1>
                            <p className="crp-subtitle">Preencha os dados e simule a sua proposta</p>
                        </div>
                    </div>
                    <button onClick={() => navigate(-1)} className="crp-btn-back">
                        <FiChevronLeft size={16} /> Voltar
                    </button>
                </div>

                {/* Stepper Workflow / Stages (Requirement 12) */}
                <div className="crp-stepper-container">
                    <div className="crp-step active">
                        <div className="crp-step-circle">1</div>
                        <div className="crp-step-info">
                            <span className="crp-step-title">Simulação & Proposta</span>
                            <span className="crp-step-status">Etapa Atual</span>
                        </div>
                    </div>
                    <div className="crp-step-divider"></div>
                    <div className="crp-step">
                        <div className="crp-step-circle">2</div>
                        <div className="crp-step-info">
                            <span className="crp-step-title">Avaliação de Risco</span>
                            <span className="crp-step-status">Análise</span>
                        </div>
                    </div>
                    <div className="crp-step-divider"></div>
                    <div className="crp-step">
                        <div className="crp-step-circle">3</div>
                        <div className="crp-step-info">
                            <span className="crp-step-title">Aprovação</span>
                            <span className="crp-step-status">Comitê</span>
                        </div>
                    </div>
                    <div className="crp-step-divider"></div>
                    <div className="crp-step">
                        <div className="crp-step-circle">4</div>
                        <div className="crp-step-info">
                            <span className="crp-step-title">Desembolso</span>
                            <span className="crp-step-status">Liquidação</span>
                        </div>
                    </div>
                </div>

                {/* Client Info Card */}
                <div className="crp-card crp-client-card">
                    <div className="crp-client-identity">
                        <div className="crp-avatar">
                            {clientName.charAt(0).toUpperCase()}
                        </div>
                        <div className="crp-client-meta">
                            <div className="crp-client-name">{clientName}</div>
                            <div className="crp-client-subtext">
                                Cliente {clientCode} • {clientPhone} • {clientCity}
                            </div>
                        </div>
                    </div>

                    <div className="crp-client-metrics">
                        <div className="crp-confidence-box">
                            <div className="crp-confidence-header">
                                <FiShield color="#7c3aed" size={16} />
                                <span className="crp-confidence-label">Nível de Confiança</span>
                            </div>
                            <div className="crp-confidence-bar-wrapper">
                                <span className="crp-confidence-value">{confidencePct}%</span>
                                <div className="crp-confidence-track">
                                    <div
                                        className="crp-confidence-fill"
                                        style={{ width: `${Math.min(100, Math.max(0, confidencePct))}%` }}
                                    ></div>
                                </div>
                            </div>
                        </div>

                        <div className="crp-risk-badge" style={{ backgroundColor: riskStyle.bg, color: riskStyle.text, borderColor: riskStyle.border }}>
                            <FiAlertTriangle size={14} />
                            <span>Risco: {riskLabel}</span>
                        </div>
                    </div>
                </div>

                {/* Two-Column Grid: Simulator (Left) + Financial Summary (Right) */}
                <div className="crp-grid-columns">
                    {/* Left Column: Simulator */}
                    <div className="crp-card crp-simulator-card">
                        <div className="crp-card-header">
                            <div className="crp-card-title-group">
                                <div className="crp-card-icon-sq">
                                    <FiPercent size={18} color="#7c3aed" />
                                </div>
                                <div>
                                    <h2 className="crp-card-title">Simulador de Crédito</h2>
                                    <p className="crp-card-desc">Defina as condições do seu crédito</p>
                                </div>
                            </div>
                            <span className="crp-pill-blue">Simulação</span>
                        </div>

                        <div className="crp-form-grid">
                            {/* Valor Pretendido */}
                            <div className="crp-form-group">
                                <label className="crp-label">Valor Pretendido (MT)</label>
                                <div className={`crp-input-wrapper ${errors.amount ? 'has-error' : ''}`}>
                                    <input
                                        type="number"
                                        min="0"
                                        step="100"
                                        value={amount}
                                        onChange={(e) => {
                                            const v = Math.max(0, parseFloat(e.target.value) || 0);
                                            setAmount(v);
                                            if (errors.amount) setErrors(prev => ({ ...prev, amount: null }));
                                        }}
                                        className="crp-input"
                                        placeholder="10000"
                                    />
                                    <span className="crp-input-suffix">MT</span>
                                </div>
                                {errors.amount && <span className="crp-field-error">{errors.amount}</span>}
                            </div>

                            {/* Taxa de Juros */}
                            <div className="crp-form-group">
                                <label className="crp-label">Taxa de Juros (%)</label>
                                <div className="crp-input-wrapper">
                                    <input
                                        type="number"
                                        min="0"
                                        step="0.5"
                                        value={interestRate}
                                        onChange={(e) => setInterestRate(Math.max(0, parseFloat(e.target.value) || 0))}
                                        className="crp-input"
                                        placeholder="10"
                                    />
                                    <span className="crp-input-suffix">%</span>
                                </div>
                            </div>

                            {/* Base da Taxa */}
                            <div className="crp-form-group">
                                <label className="crp-label">Base da Taxa</label>
                                <div className="crp-select-wrapper">
                                    <FiCalendar className="crp-select-icon" />
                                    <select
                                        value={rateBase}
                                        onChange={(e) => setRateBase(e.target.value)}
                                        className="crp-select"
                                    >
                                        <option value="monthly">Mensal</option>
                                        <option value="annual">Anual</option>
                                    </select>
                                </div>
                            </div>

                            {/* Periodicidade de Pagamento */}
                            <div className="crp-form-group">
                                <label className="crp-label">Periodicidade de Pagamento</label>
                                <div className="crp-select-wrapper">
                                    <FiCalendar className="crp-select-icon" />
                                    <select
                                        value={periodicity}
                                        onChange={(e) => setPeriodicity(e.target.value)}
                                        className="crp-select"
                                    >
                                        <option value="monthly">Mensal</option>
                                        <option value="biweekly">Quinzenal</option>
                                        <option value="weekly">Semanal</option>
                                        <option value="daily">Diário</option>
                                    </select>
                                </div>
                            </div>

                            {/* Prazo com Seletor de Unidade */}
                            <div className="crp-form-group">
                                <label className="crp-label">Prazo</label>
                                <div className="crp-input-group">
                                    <input
                                        type="number"
                                        min="1"
                                        value={term}
                                        onChange={(e) => {
                                            const v = Math.max(1, parseInt(e.target.value) || 1);
                                            setTerm(v);
                                            if (errors.term) setErrors(prev => ({ ...prev, term: null }));
                                        }}
                                        className="crp-input crp-input-half"
                                        placeholder="12"
                                    />
                                    <select
                                        value={termUnit}
                                        onChange={(e) => setTermUnit(e.target.value)}
                                        className="crp-select crp-select-half"
                                    >
                                        <option value="months">Meses</option>
                                        <option value="days">Dias</option>
                                    </select>
                                </div>
                                {errors.term && <span className="crp-field-error">{errors.term}</span>}
                            </div>

                            {/* Tipo de Amortização */}
                            <div className="crp-form-group">
                                <label className="crp-label">Tipo de Amortização</label>
                                <div className="crp-select-wrapper">
                                    <select
                                        value={amortizationType}
                                        onChange={(e) => setAmortizationType(e.target.value)}
                                        className="crp-select no-icon"
                                    >
                                        <option value="price">Price - Parcelas Fixas</option>
                                        <option value="sac">Constante (SAC)</option>
                                        <option value="simples">Juros Simples / Americano</option>
                                    </select>
                                </div>
                            </div>

                            {/* Data de Início */}
                            <div className="crp-form-group">
                                <label className="crp-label">Data de Início</label>
                                <div className="crp-input-wrapper">
                                    <input
                                        type="date"
                                        value={startDate}
                                        onChange={(e) => setStartDate(e.target.value)}
                                        className="crp-input"
                                    />
                                </div>
                            </div>

                            {/* Primeiro Vencimento */}
                            <div className="crp-form-group">
                                <label className="crp-label">Primeiro Vencimento</label>
                                <div className="crp-input-wrapper">
                                    <input
                                        type="date"
                                        value={firstDueDate}
                                        onChange={(e) => setFirstDueDate(e.target.value)}
                                        className="crp-input"
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Botão Calcular Simulação */}
                        <button
                            type="button"
                            onClick={handleTriggerCalculate}
                            disabled={calculating}
                            className="crp-btn-calculate"
                        >
                            {calculating ? (
                                <><FiRefreshCw className="crp-spin" /> Recalculando...</>
                            ) : (
                                <><FiPercent /> Calcular Simulação</>
                            )}
                        </button>
                    </div>

                    {/* Right Column: Financial Summary */}
                    <div className="crp-card crp-summary-card">
                        <div className="crp-card-header" style={{ marginBottom: '1.25rem' }}>
                            <div className="crp-card-title-group">
                                <div className="crp-icon-circle-green">
                                    <FiCheck size={18} color="#10b981" />
                                </div>
                                <h2 className="crp-card-title">Resumo da Simulação</h2>
                            </div>
                        </div>

                        {/* Hero Purple Highlight Card */}
                        <div className="crp-hero-payment-card">
                            <div className="crp-hero-top">
                                <span className="crp-hero-label">Prestação Estimada</span>
                                <div className="crp-hero-icon">
                                    <FiCalendar size={18} />
                                </div>
                            </div>
                            <div className="crp-hero-amount">
                                {simulationResult.installmentAmount.toLocaleString('pt-MZ')} MT
                                <span className="crp-hero-unit"> / {periodicityUnitLabel}</span>
                            </div>
                        </div>

                        {/* Breakdown Metrics */}
                        <div className="crp-metrics-list">
                            <div className="crp-metric-row">
                                <div className="crp-metric-label">
                                    <span className="crp-metric-icon">🪙</span>
                                    <span>Capital Solicitado</span>
                                </div>
                                <span className="crp-metric-val">
                                    {simulationResult.principal.toLocaleString('pt-MZ')} MT
                                </span>
                            </div>

                            <div className="crp-metric-row">
                                <div className="crp-metric-label">
                                    <span className="crp-metric-icon" style={{ color: '#d97706', fontWeight: 800 }}>%</span>
                                    <span>Juros Totais</span>
                                </div>
                                <span className="crp-metric-val">
                                    {simulationResult.totalInterest.toLocaleString('pt-MZ')} MT
                                </span>
                            </div>

                            <div className="crp-metric-row">
                                <div className="crp-metric-label">
                                    <span className="crp-metric-icon" style={{ color: '#10b981' }}>✓</span>
                                    <span>Total a Pagar</span>
                                </div>
                                <span className="crp-metric-val crp-val-highlight">
                                    {simulationResult.totalPayable.toLocaleString('pt-MZ')} MT
                                </span>
                            </div>

                            <div className="crp-metric-row">
                                <div className="crp-metric-label">
                                    <span className="crp-metric-icon" style={{ color: '#7c3aed', fontWeight: 800 }}>#</span>
                                    <span>N.º de Prestações</span>
                                </div>
                                <span className="crp-metric-val">
                                    {simulationResult.installmentsCount}
                                </span>
                            </div>
                        </div>

                        {/* Informational Disclaimer Alert */}
                        <div className="crp-note-alert">
                            <FiCheckCircle size={18} color="#10b981" />
                            <span>Valores meramente ilustrativos. Confirme antes da submissão.</span>
                        </div>

                        {/* Toggle Amortization Schedule */}
                        <button
                            type="button"
                            onClick={() => setShowScheduleModal(!showScheduleModal)}
                            className="crp-btn-schedule-toggle"
                        >
                            <span>Ver Tabela Detalhada de Amortização ({simulationResult.schedule.length} parcelas)</span>
                            {showScheduleModal ? <FiChevronUp /> : <FiChevronDown />}
                        </button>
                    </div>
                </div>

                {/* Amortization Table Expandable / Modal View (Requirement 8) */}
                {showScheduleModal && (
                    <div className="crp-card crp-schedule-card">
                        <div className="crp-card-header" style={{ marginBottom: '1rem' }}>
                            <div className="crp-card-title-group">
                                <div className="crp-card-icon-sq">
                                    <FiCalendar size={18} color="#7c3aed" />
                                </div>
                                <div>
                                    <h3 className="crp-card-title">Tabela Detalhada de Amortização</h3>
                                    <p className="crp-card-desc">Plano de liquidação previsto de acordo com as condições simuladas</p>
                                </div>
                            </div>
                            <button onClick={() => setShowScheduleModal(false)} className="crp-btn-close-schedule">
                                <FiX /> Ocultar
                            </button>
                        </div>

                        <div className="crp-table-responsive">
                            <table className="crp-table">
                                <thead>
                                    <tr>
                                        <th>#</th>
                                        <th>Vencimento</th>
                                        <th style={{ textAlign: 'right' }}>Capital (MT)</th>
                                        <th style={{ textAlign: 'right' }}>Juros (MT)</th>
                                        <th style={{ textAlign: 'right' }}>Prestação (MT)</th>
                                        <th style={{ textAlign: 'right' }}>Saldo Devedor (MT)</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {simulationResult.schedule.map((row) => (
                                        <tr key={row.number}>
                                            <td style={{ fontWeight: 700, color: '#7c3aed' }}>{row.number}</td>
                                            <td>{row.formattedDate || row.dueDate}</td>
                                            <td style={{ textAlign: 'right' }}>{row.principal.toLocaleString('pt-MZ')}</td>
                                            <td style={{ textAlign: 'right', color: '#d97706' }}>{row.interest.toLocaleString('pt-MZ')}</td>
                                            <td style={{ textAlign: 'right', fontWeight: 700, color: '#0f172a' }}>{row.amount.toLocaleString('pt-MZ')}</td>
                                            <td style={{ textAlign: 'right', color: '#64748b' }}>{row.balance.toLocaleString('pt-MZ')}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

                {/* Detalhes do Crédito Card */}
                <div className="crp-card crp-details-card">
                    <div className="crp-card-header">
                        <div className="crp-card-title-group">
                            <div className="crp-card-icon-sq">
                                <FiFileText size={18} color="#7c3aed" />
                            </div>
                            <div>
                                <h3 className="crp-card-title">Detalhes do Crédito</h3>
                                <p className="crp-card-desc">Informe a finalidade e forneça mais informações</p>
                            </div>
                        </div>
                    </div>

                    <div className="crp-details-grid">
                        <div className="crp-form-group">
                            <label className="crp-label">
                                Finalidade do Crédito <span style={{ color: '#ef4444' }}>*</span>
                            </label>
                            <div className={`crp-select-wrapper ${errors.purpose ? 'has-error' : ''}`}>
                                <FiBriefcase className="crp-select-icon" />
                                <select
                                    value={purpose}
                                    onChange={(e) => {
                                        setPurpose(e.target.value);
                                        if (errors.purpose) setErrors(prev => ({ ...prev, purpose: null }));
                                    }}
                                    className="crp-select"
                                >
                                    <option value="business">Negócio / Investimento</option>
                                    <option value="consumption">Consumo / Pessoal</option>
                                    <option value="education">Educação / Formação</option>
                                    <option value="health">Saúde / Emergência</option>
                                    <option value="housing">Construção / Habitação</option>
                                    <option value="agriculture">Agrícola / Agropecuária</option>
                                    <option value="other">Outro</option>
                                </select>
                            </div>
                            {errors.purpose && <span className="crp-field-error">{errors.purpose}</span>}
                        </div>

                        <div className="crp-form-group">
                            <label className="crp-label">Descrição da Finalidade</label>
                            <textarea
                                rows="3"
                                value={purposeDescription}
                                onChange={(e) => setPurposeDescription(e.target.value)}
                                placeholder="Descreva brevemente a finalidade do crédito..."
                                className="crp-textarea"
                            />
                        </div>
                    </div>
                </div>

                {/* Garantias Adicionais Card */}
                <div className="crp-card crp-guarantees-card">
                    <div className="crp-card-header">
                        <div className="crp-card-title-group">
                            <div className="crp-card-icon-sq">
                                <FiShield size={18} color="#7c3aed" />
                            </div>
                            <div>
                                <h3 className="crp-card-title">Garantias Adicionais</h3>
                                <p className="crp-card-desc">Adicione garantias quando necessário</p>
                            </div>
                        </div>
                        <span className="crp-pill-purple">Opcional</span>
                    </div>

                    {collateral.length === 0 ? (
                        /* Empty State matching design */
                        <div className="crp-empty-guarantee-box">
                            <div className="crp-empty-guarantee-left">
                                <div className="crp-icon-circle-green">
                                    <FiShield size={20} color="#10b981" />
                                </div>
                                <div>
                                    <h4 className="crp-empty-title">Nenhuma garantia adicionada</h4>
                                    <p className="crp-empty-subtitle">Clique no botão para adicionar uma garantia, se aplicável.</p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={handleAddCollateral}
                                className="crp-btn-add-guarantee"
                            >
                                <FiPlus size={16} /> Adicionar Garantia
                            </button>
                        </div>
                    ) : (
                        /* List of added guarantees */
                        <div className="crp-guarantees-list">
                            {collateral.map((item, idx) => (
                                <div key={idx} className="crp-guarantee-item-card">
                                    <div className="crp-guarantee-grid">
                                        <div>
                                            <label className="crp-label-sm">Tipo de Garantia</label>
                                            <select
                                                value={item.type}
                                                onChange={(e) => handleCollateralChange(idx, 'type', e.target.value)}
                                                className="crp-select-sm"
                                            >
                                                <option value="vehicle">Veículo</option>
                                                <option value="real_estate">Imóvel</option>
                                                <option value="guarantor">Fiador</option>
                                                <option value="equipment">Equipamento</option>
                                                <option value="other">Outro</option>
                                            </select>
                                        </div>

                                        {item.type === 'other' && (
                                            <div>
                                                <label className="crp-label-sm">Especificar Garantia</label>
                                                <input
                                                    type="text"
                                                    placeholder="Qual é a garantia?"
                                                    value={item.customType || ''}
                                                    onChange={(e) => handleCollateralChange(idx, 'customType', e.target.value)}
                                                    className="crp-input-sm"
                                                />
                                            </div>
                                        )}

                                        <div>
                                            <label className="crp-label-sm">Descrição</label>
                                            <input
                                                type="text"
                                                placeholder="Detalhes (marca, modelo, registo...)"
                                                value={item.description}
                                                onChange={(e) => handleCollateralChange(idx, 'description', e.target.value)}
                                                className="crp-input-sm"
                                            />
                                        </div>

                                        <div>
                                            <label className="crp-label-sm">Valor Estimado (MT)</label>
                                            <input
                                                type="number"
                                                min="0"
                                                placeholder="Valor Est."
                                                value={item.value || ''}
                                                onChange={(e) => handleCollateralChange(idx, 'value', parseFloat(e.target.value) || 0)}
                                                className="crp-input-sm"
                                            />
                                        </div>

                                        <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                                            <button
                                                type="button"
                                                onClick={() => handleRemoveCollateral(idx)}
                                                className="crp-btn-delete-guarantee"
                                                title="Remover Garantia"
                                            >
                                                <FiTrash2 size={16} />
                                            </button>
                                        </div>
                                    </div>

                                    {/* Collateral Photos */}
                                    <div className="crp-guarantee-photos-area">
                                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                            <span className="crp-photos-title">
                                                <FiImage /> Comprovativos Fotográficos ({item.photos?.length || 0})
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => fileInputRefs.current[idx]?.click()}
                                                disabled={uploadingPhotoIndex === idx}
                                                className="crp-btn-upload-photo"
                                            >
                                                <FiUpload size={14} />
                                                <span>{uploadingPhotoIndex === idx ? 'A carregar...' : 'Anexar Foto'}</span>
                                            </button>
                                            <input
                                                type="file"
                                                accept="image/*"
                                                ref={(el) => fileInputRefs.current[idx] = el}
                                                style={{ display: 'none' }}
                                                onChange={(e) => {
                                                    if (e.target.files && e.target.files[0]) {
                                                        handlePhotoUpload(idx, e.target.files[0]);
                                                        e.target.value = '';
                                                    }
                                                }}
                                            />
                                        </div>

                                        {item.photos && item.photos.length > 0 && (
                                            <div className="crp-photos-grid">
                                                {item.photos.map((url, pIdx) => (
                                                    <div key={pIdx} className="crp-photo-thumb">
                                                        <img src={url} alt={`Garantia ${pIdx + 1}`} />
                                                        <button
                                                            type="button"
                                                            onClick={() => handleRemovePhoto(idx, pIdx)}
                                                            className="crp-photo-remove"
                                                            title="Remover foto"
                                                        >
                                                            <FiX size={12} />
                                                        </button>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            ))}

                            <button
                                type="button"
                                onClick={handleAddCollateral}
                                className="crp-btn-add-more"
                            >
                                <FiPlus size={16} /> Adicionar Outra Garantia
                            </button>
                        </div>
                    )}
                </div>

                {/* Bottom Action Bar */}
                <div className="crp-action-bar">
                    <div className="crp-action-bar-left">
                        <button
                            type="button"
                            onClick={handleExportPDF}
                            className="crp-btn-action-outline"
                        >
                            <FiDownload size={18} />
                            <span>Baixar PDF</span>
                        </button>

                        <button
                            type="button"
                            onClick={handleSaveDraft}
                            className="crp-btn-action-outline"
                        >
                            <FiSave size={18} />
                            <span>Guardar Rascunho</span>
                        </button>
                    </div>

                    <div className="crp-action-bar-right">
                        <button
                            type="button"
                            onClick={handleSubmit}
                            disabled={submitting}
                            className="crp-btn-submit"
                        >
                            {submitting ? (
                                <><FiRefreshCw className="crp-spin" /> Processando Solicitação...</>
                            ) : (
                                <><FiSend size={18} /> Submeter Solicitação</>
                            )}
                        </button>
                    </div>
                </div>
            </div>

            {/* Scoped CSS Styles matching reference image pixel-perfect */}
            <style>{`
                .crp-page {
                    max-width: 1100px;
                    margin: 0 auto;
                    padding: 1.5rem 1rem 4rem 1rem;
                    font-family: inherit;
                    color: #1e293b;
                }

                /* Toast Notifications */
                .crp-toast {
                    position: fixed;
                    top: 24px;
                    right: 24px;
                    display: flex;
                    align-items: center;
                    gap: 0.75rem;
                    padding: 0.875rem 1.25rem;
                    border-radius: 12px;
                    font-size: 0.95rem;
                    font-weight: 600;
                    box-shadow: 0 10px 25px -5px rgba(0,0,0,0.2);
                    z-index: 9999;
                    animation: slideInDown 0.3s cubic-bezier(0.16, 1, 0.3, 1);
                }
                .toast-success {
                    background: #065f46;
                    color: #ecfdf5;
                    border: 1px solid #10b981;
                }
                .toast-error {
                    background: #991b1b;
                    color: #fef2f2;
                    border: 1px solid #ef4444;
                }

                .crp-draft-banner {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    background: #f5f3ff;
                    border: 1px solid #ddd6fe;
                    border-radius: 12px;
                    padding: 0.75rem 1.25rem;
                    margin-bottom: 1.5rem;
                    color: #6d28d9;
                    font-size: 0.9rem;
                    font-weight: 500;
                }
                .crp-btn-discard {
                    background: none;
                    border: none;
                    color: #b91c1c;
                    font-size: 0.85rem;
                    font-weight: 700;
                    cursor: pointer;
                    text-decoration: underline;
                }

                /* Header */
                .crp-header {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    margin-bottom: 1.5rem;
                }
                .crp-header-left {
                    display: flex;
                    align-items: center;
                    gap: 1rem;
                }
                .crp-header-icon {
                    width: 48px;
                    height: 48px;
                    border-radius: 14px;
                    background: #ede9fe;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    box-shadow: 0 2px 8px rgba(109, 40, 217, 0.12);
                }
                .crp-title {
                    font-size: 1.65rem;
                    font-weight: 800;
                    color: #1e1b4b;
                    margin: 0;
                    letter-spacing: -0.5px;
                }
                .crp-subtitle {
                    font-size: 0.95rem;
                    color: #64748b;
                    margin: 0.2rem 0 0 0;
                }
                .crp-btn-back {
                    display: inline-flex;
                    align-items: center;
                    gap: 0.4rem;
                    padding: 0.6rem 1.1rem;
                    background: #ffffff;
                    border: 1px solid #e2e8f0;
                    border-radius: 12px;
                    color: #475569;
                    font-weight: 600;
                    font-size: 0.9rem;
                    cursor: pointer;
                    transition: all 0.2s ease;
                    box-shadow: 0 1px 3px rgba(0,0,0,0.04);
                }
                .crp-btn-back:hover {
                    background: #f8fafc;
                    border-color: #cbd5e1;
                    color: #1e293b;
                }

                /* Stepper / Lifecycle stages (Req 12) */
                .crp-stepper-container {
                    display: flex;
                    align-items: center;
                    background: #ffffff;
                    border: 1px solid #f1f5f9;
                    border-radius: 16px;
                    padding: 0.85rem 1.25rem;
                    margin-bottom: 1.5rem;
                    box-shadow: 0 2px 8px rgba(0,0,0,0.03);
                    overflow-x: auto;
                }
                .crp-step {
                    display: flex;
                    align-items: center;
                    gap: 0.75rem;
                    flex-shrink: 0;
                }
                .crp-step-circle {
                    width: 30px;
                    height: 30px;
                    border-radius: 50%;
                    background: #f1f5f9;
                    color: #64748b;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-weight: 700;
                    font-size: 0.85rem;
                }
                .crp-step.active .crp-step-circle {
                    background: #6d28d9;
                    color: #ffffff;
                    box-shadow: 0 2px 6px rgba(109, 40, 217, 0.3);
                }
                .crp-step-info {
                    display: flex;
                    flex-direction: column;
                }
                .crp-step-title {
                    font-size: 0.85rem;
                    font-weight: 700;
                    color: #1e293b;
                }
                .crp-step.active .crp-step-title {
                    color: #6d28d9;
                }
                .crp-step-status {
                    font-size: 0.72rem;
                    color: #94a3b8;
                }
                .crp-step.active .crp-step-status {
                    color: #10b981;
                    font-weight: 600;
                }
                .crp-step-divider {
                    flex: 1;
                    min-width: 24px;
                    height: 2px;
                    background: #e2e8f0;
                    margin: 0 1rem;
                }

                /* Cards General */
                .crp-card {
                    background: #ffffff;
                    border: 1px solid #eef2f6;
                    border-radius: 18px;
                    padding: 1.5rem;
                    margin-bottom: 1.5rem;
                    box-shadow: 0 4px 20px -2px rgba(0, 0, 0, 0.04), 0 1px 3px rgba(0, 0, 0, 0.02);
                }

                /* Client Card */
                .crp-client-card {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    flex-wrap: wrap;
                    gap: 1.25rem;
                    padding: 1.25rem 1.5rem;
                }
                .crp-client-identity {
                    display: flex;
                    align-items: center;
                    gap: 1rem;
                }
                .crp-avatar {
                    width: 48px;
                    height: 48px;
                    border-radius: 14px;
                    background: #ede9fe;
                    color: #6d28d9;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-weight: 800;
                    font-size: 1.4rem;
                }
                .crp-client-name {
                    font-size: 1.25rem;
                    font-weight: 800;
                    color: #0f172a;
                    line-height: 1.2;
                }
                .crp-client-subtext {
                    font-size: 0.85rem;
                    color: #64748b;
                    margin-top: 0.2rem;
                }
                .crp-client-metrics {
                    display: flex;
                    align-items: center;
                    gap: 1.5rem;
                }
                .crp-confidence-box {
                    display: flex;
                    flex-direction: column;
                    gap: 0.35rem;
                }
                .crp-confidence-header {
                    display: flex;
                    align-items: center;
                    gap: 0.35rem;
                }
                .crp-confidence-label {
                    font-size: 0.78rem;
                    font-weight: 600;
                    color: #64748b;
                }
                .crp-confidence-bar-wrapper {
                    display: flex;
                    align-items: center;
                    gap: 0.6rem;
                }
                .crp-confidence-value {
                    font-size: 1rem;
                    font-weight: 800;
                    color: #0f172a;
                }
                .crp-confidence-track {
                    width: 100px;
                    height: 6px;
                    background: #e2e8f0;
                    border-radius: 999px;
                    overflow: hidden;
                }
                .crp-confidence-fill {
                    height: 100%;
                    background: #10b981;
                    border-radius: 999px;
                    transition: width 0.4s ease;
                }
                .crp-risk-badge {
                    display: inline-flex;
                    align-items: center;
                    gap: 0.4rem;
                    padding: 0.45rem 0.9rem;
                    border-radius: 999px;
                    font-size: 0.82rem;
                    font-weight: 700;
                    border: 1px solid;
                }

                /* Grid 2 Columns */
                .crp-grid-columns {
                    display: grid;
                    grid-template-columns: 1.15fr 0.85fr;
                    gap: 1.5rem;
                    margin-bottom: 1.5rem;
                }

                /* Card Header & Title Group */
                .crp-card-header {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    margin-bottom: 1.5rem;
                }
                .crp-card-title-group {
                    display: flex;
                    align-items: center;
                    gap: 0.75rem;
                }
                .crp-card-icon-sq {
                    width: 36px;
                    height: 36px;
                    border-radius: 10px;
                    background: #f5f3ff;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                }
                .crp-icon-circle-green {
                    width: 32px;
                    height: 32px;
                    border-radius: 50%;
                    background: #ecfdf5;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                }
                .crp-card-title {
                    font-size: 1.15rem;
                    font-weight: 800;
                    color: #0f172a;
                    margin: 0;
                }
                .crp-card-desc {
                    font-size: 0.82rem;
                    color: #64748b;
                    margin: 0.15rem 0 0 0;
                }
                .crp-pill-blue {
                    background: #e0f2fe;
                    color: #0284c7;
                    font-size: 0.75rem;
                    font-weight: 700;
                    padding: 0.25rem 0.7rem;
                    border-radius: 999px;
                }
                .crp-pill-purple {
                    background: #f5f3ff;
                    color: #6d28d9;
                    font-size: 0.75rem;
                    font-weight: 700;
                    padding: 0.25rem 0.7rem;
                    border-radius: 999px;
                }

                /* Simulator Form Grid */
                .crp-form-grid {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 1.1rem;
                    margin-bottom: 1.5rem;
                }
                .crp-form-group {
                    display: flex;
                    flex-direction: column;
                    gap: 0.4rem;
                }
                .crp-label {
                    font-size: 0.82rem;
                    font-weight: 600;
                    color: #334155;
                }
                .crp-input-wrapper {
                    display: flex;
                    align-items: center;
                    background: #ffffff;
                    border: 1px solid #cbd5e1;
                    border-radius: 12px;
                    overflow: hidden;
                    transition: all 0.2s;
                }
                .crp-input-wrapper:focus-within {
                    border-color: #7c3aed;
                    box-shadow: 0 0 0 3px rgba(124, 58, 237, 0.12);
                }
                .crp-input-wrapper.has-error {
                    border-color: #ef4444;
                }
                .crp-input {
                    flex: 1;
                    width: 100%;
                    border: none;
                    outline: none;
                    padding: 0.75rem 0.9rem;
                    font-size: 0.92rem;
                    font-weight: 600;
                    color: #0f172a;
                    background: transparent;
                }
                .crp-input-suffix {
                    padding: 0.75rem 0.9rem;
                    background: #f8fafc;
                    border-left: 1px solid #e2e8f0;
                    font-size: 0.82rem;
                    font-weight: 700;
                    color: #64748b;
                }

                /* Select wrappers with icons */
                .crp-select-wrapper {
                    position: relative;
                    display: flex;
                    align-items: center;
                    background: #ffffff;
                    border: 1px solid #cbd5e1;
                    border-radius: 12px;
                    overflow: hidden;
                    transition: all 0.2s;
                }
                .crp-select-wrapper:focus-within {
                    border-color: #7c3aed;
                    box-shadow: 0 0 0 3px rgba(124, 58, 237, 0.12);
                }
                .crp-select-icon {
                    position: absolute;
                    left: 12px;
                    color: #64748b;
                    pointer-events: none;
                }
                .crp-select {
                    width: 100%;
                    border: none;
                    outline: none;
                    padding: 0.75rem 0.9rem 0.75rem 2.4rem;
                    font-size: 0.9rem;
                    font-weight: 600;
                    color: #0f172a;
                    background: transparent;
                    cursor: pointer;
                    appearance: auto;
                }
                .crp-select.no-icon {
                    padding-left: 0.9rem;
                }

                /* Input Group (Half & Half) */
                .crp-input-group {
                    display: flex;
                    border: 1px solid #cbd5e1;
                    border-radius: 12px;
                    overflow: hidden;
                }
                .crp-input-half {
                    flex: 1;
                    border: none;
                    outline: none;
                    padding: 0.75rem 0.9rem;
                    font-size: 0.92rem;
                    font-weight: 600;
                    color: #0f172a;
                    background: #ffffff;
                }
                .crp-select-half {
                    width: 100px;
                    border: none;
                    border-left: 1px solid #e2e8f0;
                    outline: none;
                    padding: 0.75rem 0.5rem;
                    font-size: 0.85rem;
                    font-weight: 600;
                    color: #334155;
                    background: #f8fafc;
                    cursor: pointer;
                }

                .crp-field-error {
                    font-size: 0.75rem;
                    color: #dc2626;
                    font-weight: 600;
                }

                /* Calculate Button */
                .crp-btn-calculate {
                    width: 100%;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    gap: 0.6rem;
                    padding: 0.85rem 1.25rem;
                    background: #6d28d9;
                    color: #ffffff;
                    border: none;
                    border-radius: 12px;
                    font-size: 0.95rem;
                    font-weight: 700;
                    cursor: pointer;
                    transition: all 0.2s ease;
                    box-shadow: 0 4px 14px rgba(109, 40, 217, 0.25);
                }
                .crp-btn-calculate:hover {
                    background: #5b21b6;
                    transform: translateY(-1px);
                    box-shadow: 0 6px 18px rgba(109, 40, 217, 0.35);
                }

                /* Right Column Hero Card */
                .crp-hero-payment-card {
                    background: linear-gradient(135deg, #6d28d9 0%, #7c3aed 100%);
                    border-radius: 16px;
                    padding: 1.5rem;
                    color: #ffffff;
                    margin-bottom: 1.5rem;
                    box-shadow: 0 8px 20px rgba(109, 40, 217, 0.25);
                }
                .crp-hero-top {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    margin-bottom: 0.5rem;
                }
                .crp-hero-label {
                    font-size: 0.88rem;
                    font-weight: 500;
                    opacity: 0.9;
                }
                .crp-hero-icon {
                    width: 32px;
                    height: 32px;
                    border-radius: 8px;
                    background: rgba(255, 255, 255, 0.15);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                }
                .crp-hero-amount {
                    font-size: 2.1rem;
                    font-weight: 900;
                    letter-spacing: -0.5px;
                }
                .crp-hero-unit {
                    font-size: 1rem;
                    font-weight: 500;
                    opacity: 0.85;
                }

                /* Metrics breakdown */
                .crp-metrics-list {
                    display: flex;
                    flex-direction: column;
                    gap: 1.1rem;
                    margin-bottom: 1.5rem;
                }
                .crp-metric-row {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    font-size: 0.95rem;
                }
                .crp-metric-label {
                    display: flex;
                    align-items: center;
                    gap: 0.6rem;
                    color: #475569;
                    font-weight: 500;
                }
                .crp-metric-icon {
                    font-size: 1rem;
                }
                .crp-metric-val {
                    font-weight: 800;
                    color: #0f172a;
                    font-size: 1rem;
                }
                .crp-val-highlight {
                    color: #0f172a;
                    font-size: 1.05rem;
                }

                /* Note alert */
                .crp-note-alert {
                    display: flex;
                    align-items: center;
                    gap: 0.6rem;
                    background: #ecfdf5;
                    border: 1px solid #a7f3d0;
                    border-radius: 12px;
                    padding: 0.75rem 1rem;
                    font-size: 0.8rem;
                    color: #065f46;
                    font-weight: 600;
                    margin-bottom: 1rem;
                }

                .crp-btn-schedule-toggle {
                    width: 100%;
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    background: #f8fafc;
                    border: 1px dashed #cbd5e1;
                    border-radius: 12px;
                    padding: 0.75rem 1rem;
                    font-size: 0.85rem;
                    font-weight: 700;
                    color: #6d28d9;
                    cursor: pointer;
                    transition: all 0.2s;
                }
                .crp-btn-schedule-toggle:hover {
                    background: #f5f3ff;
                    border-color: #a78bfa;
                }

                /* Amortization Table */
                .crp-schedule-card {
                    margin-top: -0.5rem;
                }
                .crp-btn-close-schedule {
                    background: #f1f5f9;
                    border: none;
                    border-radius: 8px;
                    padding: 0.4rem 0.8rem;
                    font-size: 0.8rem;
                    font-weight: 600;
                    color: #475569;
                    cursor: pointer;
                    display: flex;
                    align-items: center;
                    gap: 0.3rem;
                }
                .crp-table-responsive {
                    overflow-x: auto;
                    max-height: 380px;
                }
                .crp-table {
                    width: 100%;
                    border-collapse: collapse;
                    font-size: 0.85rem;
                }
                .crp-table th {
                    background: #f8fafc;
                    color: #475569;
                    font-weight: 700;
                    padding: 0.65rem 0.75rem;
                    border-bottom: 2px solid #e2e8f0;
                    text-align: left;
                    white-space: nowrap;
                    position: sticky;
                    top: 0;
                    z-index: 10;
                }
                .crp-table td {
                    padding: 0.65rem 0.75rem;
                    border-bottom: 1px solid #f1f5f9;
                    white-space: nowrap;
                }
                .crp-table tr:hover td {
                    background: #f8fafc;
                }

                /* Detalhes do Crédito */
                .crp-details-grid {
                    display: grid;
                    grid-template-columns: 1fr 1.5fr;
                    gap: 1.25rem;
                }
                .crp-textarea {
                    width: 100%;
                    border: 1px solid #cbd5e1;
                    border-radius: 12px;
                    padding: 0.75rem 0.9rem;
                    font-size: 0.9rem;
                    color: #0f172a;
                    font-family: inherit;
                    outline: none;
                    resize: vertical;
                    transition: border 0.2s;
                }
                .crp-textarea:focus {
                    border-color: #7c3aed;
                    box-shadow: 0 0 0 3px rgba(124, 58, 237, 0.12);
                }

                /* Garantias Adicionais */
                .crp-empty-guarantee-box {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    border: 1.5px dashed #c4b5fd;
                    border-radius: 16px;
                    padding: 1.5rem;
                    background: #faf5ff;
                    flex-wrap: wrap;
                    gap: 1rem;
                }
                .crp-empty-guarantee-left {
                    display: flex;
                    align-items: center;
                    gap: 1rem;
                }
                .crp-empty-title {
                    font-size: 0.95rem;
                    font-weight: 700;
                    color: #1e1b4b;
                    margin: 0;
                }
                .crp-empty-subtitle {
                    font-size: 0.82rem;
                    color: #64748b;
                    margin: 0.15rem 0 0 0;
                }
                .crp-btn-add-guarantee {
                    display: inline-flex;
                    align-items: center;
                    gap: 0.4rem;
                    padding: 0.65rem 1.25rem;
                    background: #ffffff;
                    border: 1px solid #7c3aed;
                    border-radius: 12px;
                    color: #6d28d9;
                    font-weight: 700;
                    font-size: 0.85rem;
                    cursor: pointer;
                    transition: all 0.2s;
                    box-shadow: 0 1px 3px rgba(124, 58, 237, 0.1);
                }
                .crp-btn-add-guarantee:hover {
                    background: #f5f3ff;
                    transform: translateY(-1px);
                }

                /* Guarantee Items */
                .crp-guarantees-list {
                    display: flex;
                    flex-direction: column;
                    gap: 1rem;
                }
                .crp-guarantee-item-card {
                    background: #f8fafc;
                    border: 1px solid #e2e8f0;
                    border-radius: 14px;
                    padding: 1.15rem;
                }
                .crp-guarantee-grid {
                    display: grid;
                    grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)) auto;
                    gap: 0.85rem;
                    align-items: flex-end;
                }
                .crp-label-sm {
                    font-size: 0.75rem;
                    font-weight: 600;
                    color: #64748b;
                    display: block;
                    margin-bottom: 0.3rem;
                }
                .crp-input-sm, .crp-select-sm {
                    width: 100%;
                    padding: 0.6rem 0.75rem;
                    border: 1px solid #cbd5e1;
                    border-radius: 10px;
                    background: #ffffff;
                    color: #0f172a;
                    font-size: 0.85rem;
                    font-weight: 600;
                    outline: none;
                }
                .crp-btn-delete-guarantee {
                    padding: 0.6rem;
                    color: #ef4444;
                    background: #fef2f2;
                    border: 1px solid #fecaca;
                    border-radius: 10px;
                    cursor: pointer;
                    transition: background 0.2s;
                }
                .crp-btn-delete-guarantee:hover {
                    background: #fee2e2;
                }
                .crp-guarantee-photos-area {
                    margin-top: 1rem;
                    padding-top: 0.85rem;
                    border-top: 1px dashed #cbd5e1;
                }
                .crp-photos-title {
                    font-size: 0.8rem;
                    font-weight: 700;
                    color: #475569;
                    display: flex;
                    align-items: center;
                    gap: 0.4rem;
                }
                .crp-btn-upload-photo {
                    display: inline-flex;
                    align-items: center;
                    gap: 0.4rem;
                    padding: 0.4rem 0.85rem;
                    background: #ffffff;
                    border: 1px solid #cbd5e1;
                    border-radius: 8px;
                    font-size: 0.78rem;
                    font-weight: 600;
                    color: #334155;
                    cursor: pointer;
                    transition: all 0.2s;
                }
                .crp-btn-upload-photo:hover {
                    background: #f1f5f9;
                }
                .crp-photos-grid {
                    display: flex;
                    flex-wrap: wrap;
                    gap: 0.75rem;
                    margin-top: 0.75rem;
                }
                .crp-photo-thumb {
                    position: relative;
                    width: 80px;
                    height: 80px;
                    border-radius: 10px;
                    overflow: hidden;
                    border: 1px solid #cbd5e1;
                }
                .crp-photo-thumb img {
                    width: 100%;
                    height: 100%;
                    object-fit: cover;
                }
                .crp-photo-remove {
                    position: absolute;
                    top: 3px;
                    right: 3px;
                    background: rgba(239, 68, 68, 0.9);
                    color: white;
                    border: none;
                    border-radius: 50%;
                    width: 20px;
                    height: 20px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    cursor: pointer;
                }
                .crp-btn-add-more {
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    gap: 0.5rem;
                    padding: 0.75rem;
                    background: #f8fafc;
                    border: 1px dashed #a78bfa;
                    border-radius: 12px;
                    color: #6d28d9;
                    font-weight: 700;
                    font-size: 0.85rem;
                    cursor: pointer;
                    transition: all 0.2s;
                }
                .crp-btn-add-more:hover {
                    background: #f5f3ff;
                }

                /* Action Bar */
                .crp-action-bar {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    flex-wrap: wrap;
                    gap: 1rem;
                    padding-top: 1rem;
                }
                .crp-action-bar-left {
                    display: flex;
                    align-items: center;
                    gap: 0.85rem;
                    flex-wrap: wrap;
                }
                .crp-btn-action-outline {
                    display: inline-flex;
                    align-items: center;
                    gap: 0.5rem;
                    padding: 0.8rem 1.4rem;
                    background: #ffffff;
                    border: 1.5px solid #7c3aed;
                    border-radius: 14px;
                    color: #6d28d9;
                    font-size: 0.95rem;
                    font-weight: 700;
                    cursor: pointer;
                    transition: all 0.2s ease;
                    box-shadow: 0 2px 6px rgba(124, 58, 237, 0.08);
                }
                .crp-btn-action-outline:hover {
                    background: #f5f3ff;
                    transform: translateY(-1px);
                    box-shadow: 0 4px 10px rgba(124, 58, 237, 0.15);
                }
                .crp-btn-submit {
                    display: inline-flex;
                    align-items: center;
                    gap: 0.6rem;
                    padding: 0.85rem 2rem;
                    background: #6d28d9;
                    color: #ffffff;
                    border: none;
                    border-radius: 14px;
                    font-size: 1.05rem;
                    font-weight: 800;
                    cursor: pointer;
                    transition: all 0.2s ease;
                    box-shadow: 0 4px 18px rgba(109, 40, 217, 0.35);
                }
                .crp-btn-submit:hover:not(:disabled) {
                    background: #5b21b6;
                    transform: translateY(-1px);
                    box-shadow: 0 6px 24px rgba(109, 40, 217, 0.45);
                }
                .crp-btn-submit:disabled {
                    opacity: 0.65;
                    cursor: not-allowed;
                }

                .crp-spin {
                    animation: spin 1s linear infinite;
                }
                @keyframes spin {
                    from { transform: rotate(0deg); }
                    to { transform: rotate(360deg); }
                }
                @keyframes slideInDown {
                    from {
                        transform: translateY(-20px);
                        opacity: 0;
                    }
                    to {
                        transform: translateY(0);
                        opacity: 1;
                    }
                }

                /* Mobile Responsiveness (Requirement 6) */
                @media (max-width: 900px) {
                    .crp-grid-columns {
                        grid-template-columns: 1fr;
                    }
                    .crp-details-grid {
                        grid-template-columns: 1fr;
                    }
                    .crp-form-grid {
                        grid-template-columns: 1fr;
                    }
                    .crp-client-card {
                        flex-direction: column;
                        align-items: flex-start;
                    }
                    .crp-client-metrics {
                        width: 100%;
                        justify-content: space-between;
                    }
                    .crp-action-bar {
                        flex-direction: column-reverse;
                        align-items: stretch;
                    }
                    .crp-action-bar-left {
                        width: 100%;
                    }
                    .crp-btn-action-outline {
                        flex: 1;
                        justify-content: center;
                    }
                    .crp-btn-submit {
                        width: 100%;
                        justify-content: center;
                    }
                }
            `}</style>
        </Layout>
    );
};

export default CreditRequestPremium;
