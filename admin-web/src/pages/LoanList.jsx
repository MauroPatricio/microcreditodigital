import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import Layout from '../components/Layout';
import api from '../api';
import { FiSearch, FiFilter, FiCheckCircle, FiXCircle, FiClock, FiDollarSign, FiPlus, FiUser, FiArrowRight, FiX, FiActivity, FiDownload, FiFileText, FiTrash2, FiAlertTriangle } from 'react-icons/fi';
import { Link, useNavigate } from 'react-router-dom';
import ConfidenceIndicator from '../components/ConfidenceIndicator';
import Modal from '../components/Modal';
import ContractViewer from '../components/ContractViewer';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import 'jspdf-autotable';

const DELETABLE_STATUSES = [
    'draft',
    'pending',
    'submitted',
    'under_analysis',
    'under_review',
    'waiting_documents',
    'awaiting_correction',
    'recommended',
    'rejected',
    'cancelled'
];

const LoanList = () => {
    const { user } = useAuth();
    const canDeleteRole = ['owner', 'manager', 'admin', 'super_admin'].includes(user?.role);

    const [loans, setLoans] = useState([]);
    const [loading, setLoading] = useState(true);
    const [statusFilter, setStatusFilter] = useState('');
    const [riskFilter, setRiskFilter] = useState('');
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [clientSearch, setClientSearch] = useState('');
    const [clients, setClients] = useState([]);
    const [searchingClients, setSearchingClients] = useState(false);
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [deleting, setDeleting] = useState(false);
    const [contractModalLoan, setContractModalLoan] = useState(null);
    const [feedbackModal, setFeedbackModal] = useState({ isOpen: false, title: '', message: '', type: 'success' });
    const navigate = useNavigate();

    useEffect(() => {
        const fetchClients = async () => {
            if (!isModalOpen) return;
            setSearchingClients(true);
            try {
                const res = await api.get('/clients', { params: { search: clientSearch, limit: 5 } });
                if (res.data.success) {
                    setClients(res.data.data.clients);
                }
            } catch (error) {
                console.error("Error fetching clients", error);
            } finally {
                setSearchingClients(false);
            }
        };

        const timer = setTimeout(fetchClients, 300);
        return () => clearTimeout(timer);
    }, [clientSearch, isModalOpen]);

    const getRemainingBalance = (loan) => {
        if (!loan || loan.status === 'paid') return 0;
        if (typeof loan.remainingBalance === 'number' && loan.remainingBalance > 0) {
            return loan.remainingBalance;
        }
        return Math.max(0, (loan.totalPayable || 0) - (loan.totalPaid || 0));
    };

    const fetchLoans = async (targetPage = page) => {
        setLoading(true);
        try {
            const res = await api.get('/credits', {
                params: {
                    status: statusFilter,
                    riskCategory: riskFilter,
                    page: targetPage,
                    limit: 20
                }
            });
            if (res.data.success) {
                setLoans(res.data.data.credits || []);
                setTotalPages(res.data.data.pagination?.pages || 1);
            }
        } catch (error) {
            console.error("Error fetching loans", error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        setPage(1);
    }, [statusFilter, riskFilter]);

    useEffect(() => {
        fetchLoans(page);
        const handleRealtime = (e) => {
            const eventType = e?.detail?.eventType;
            if (['credit_requested', 'credit_simulated', 'payment_submitted'].includes(eventType)) {
                fetchLoans(page);
            }
        };
        window.addEventListener('nhiquela:realtime', handleRealtime);
        return () => window.removeEventListener('nhiquela:realtime', handleRealtime);
    }, [statusFilter, riskFilter, page]);

    const getStatusStyle = (status) => {
        switch (status) {
            case 'active': return { bg: 'rgba(59, 130, 246, 1)', color: 'white', label: 'Ativo' };
            case 'paid': return { bg: 'rgba(16, 185, 129, 1)', color: 'white', label: 'Liquidado' };
            case 'pending': return { bg: 'rgba(245, 158, 11, 1)', color: 'white', label: 'Pendente' };
            case 'under_analysis': return { bg: '#0284c7', color: 'white', label: 'Em Análise' };
            case 'awaiting_correction': return { bg: '#ea580c', color: 'white', label: 'Aguarda Correcção' };
            case 'rejected': return { bg: 'rgba(239, 68, 68, 1)', color: 'white', label: 'Rejeitado' };
            case 'approved': return { bg: 'rgba(16, 185, 129, 1)', color: 'white', label: 'Aprovado' };
            case 'overdue': return { bg: '#ef4444', color: 'white', label: 'Em Atraso' };
            default: return { bg: '#e2e8f0', color: '#334155', label: status };
        }
    };

    const handleConfirmDelete = async () => {
        if (!deleteTarget) return;
        setDeleting(true);
        try {
            const res = await api.delete(`/credits/${deleteTarget._id}`);
            if (res.data?.success) {
                setLoans(prev => prev.filter(l => l._id !== deleteTarget._id));
                setDeleteTarget(null);
                setFeedbackModal({
                    isOpen: true,
                    title: 'Empréstimo Removido',
                    message: res.data.message || 'O empréstimo foi removido com sucesso.',
                    type: 'success'
                });
            }
        } catch (error) {
            setDeleteTarget(null);
            setFeedbackModal({
                isOpen: true,
                title: 'Não Foi Possível Remover',
                message: error.response?.data?.message || 'Erro ao remover o empréstimo.',
                type: 'error'
            });
        } finally {
            setDeleting(false);
        }
    };

    const exportToExcel = () => {
        const data = loans.map(l => ({
            'ID': l._id,
            'Nº': l.loanNumber || 'N/A',
            'Cliente': l.client?.name,
            'Valor': l.amount,
            'Saldo Devedor': getRemainingBalance(l),
            'Valor Pago': l.totalPaid || 0,
            'Status': l.status,
            'Confiança': l.riskProfile?.label || 'N/A',
            'Data': new Date(l.createdAt).toLocaleDateString()
        }));
        const ws = XLSX.utils.json_to_sheet(data);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Empréstimos");
        XLSX.writeFile(wb, "Relatorio_Emprestimos.xlsx");
    };

    const exportToPDF = () => {
        const doc = new jsPDF();
        doc.text("Relatório de Empréstimos - Fintech Digital", 14, 15);
        const tableColumn = ["ID", "Cliente", "Valor", "Saldo", "Valor Pago", "Status", "Data"];
        const tableRows = loans.map(l => [
            l.loanNumber || l._id.substring(0, 8),
            l.client?.name,
            `${l.amount.toLocaleString()} MT`,
            `${getRemainingBalance(l).toLocaleString()} MT`,
            `${(l.totalPaid || 0).toLocaleString()} MT`,
            l.status.toUpperCase(),
            new Date(l.createdAt).toLocaleDateString()
        ]);
        doc.autoTable(tableColumn, tableRows, { startY: 20 });
        doc.save("Relatorio_Emprestimos.pdf");
    };

    return (
        <Layout>
            <div className="ll-page">
                <div className="ll-header">
                    <div className="ll-title-group">
                        <h1 className="ll-title">Gestão de Empréstimos</h1>
                        <p className="ll-subtitle">Acompanhe solicitações, aprovações e o status da carteira.</p>
                    </div>
                    <div className="ll-toolbar">
                        <div className="ll-filter-wrap">
                            <FiFilter className="ll-filter-icon" />
                            <select
                                value={statusFilter}
                                onChange={(e) => setStatusFilter(e.target.value)}
                                className="ll-select ll-select-status"
                            >
                                <option value="">Status: Todos</option>
                                <option value="pending">Pendentes</option>
                                <option value="under_analysis">Em Análise</option>
                                <option value="awaiting_correction">Aguarda Correcção</option>
                                <option value="approved">Aprovados</option>
                                <option value="active">Ativos</option>
                                <option value="paid">Liquidados</option>
                                <option value="overdue">Em Atraso</option>
                                <option value="rejected">Rejeitados</option>
                            </select>
                        </div>
                        <select
                            value={riskFilter}
                            onChange={(e) => setRiskFilter(e.target.value)}
                            className="ll-select ll-select-risk"
                        >
                            <option value="">Risco: Todos</option>
                            <option value="low">Baixo</option>
                            <option value="medium">Médio</option>
                            <option value="high">Alto</option>
                        </select>

                        <div className="ll-actions-group">
                            <button onClick={exportToExcel} className="btn-secondary ll-btn-icon" title="Exportar Excel">
                                <FiDownload />
                            </button>
                            <button onClick={exportToPDF} className="btn-secondary ll-btn-icon" title="Exportar PDF">
                                <FiFileText />
                            </button>
                            <button
                                onClick={() => setIsModalOpen(true)}
                                className="btn-primary ll-btn-new"
                            >
                                <FiPlus /> Novo
                            </button>
                        </div>
                    </div>
                </div>

                <div className="card ll-card-container" style={{ padding: '0' }}>
                    {/* Vista Tabela (Desktop) */}
                    <div className="ll-desktop-table">
                        <div style={{ overflowX: 'auto', width: '100%' }}>
                            <table className="ll-table">
                                <thead>
                                    <tr>
                                        <th>Protocolo / Cliente</th>
                                        <th>Valor Solicitado</th>
                                        <th>Saldo Devedor</th>
                                        <th>Valor Pago</th>
                                        <th>Status / Risco</th>
                                        <th>Atraso / Prox. Pv</th>
                                        <th style={{ textAlign: 'right' }}>Acções</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {loading ? (
                                        <tr>
                                            <td colSpan="7" className="ll-empty-cell" style={{ color: 'var(--accent)' }}>Carregando empréstimos...</td>
                                        </tr>
                                    ) : loans.length > 0 ? (
                                        loans.map(loan => {
                                            const isDeletable = DELETABLE_STATUSES.includes(loan.status) && !(Number(loan.totalPaid || 0) > 0);
                                            const st = getStatusStyle(loan.status);
                                            const proto = loan.loanNumber || loan._id.substring(loan._id.length - 8).toUpperCase();
                                            return (
                                                <tr key={loan._id} className="ll-row">
                                                    <td>
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0 }}>
                                                            <div className="ll-avatar">{loan.client?.name?.charAt(0) || 'C'}</div>
                                                            <div style={{ minWidth: 0 }}>
                                                                <p className="ll-client-name">{loan.client?.name || 'Cliente'}</p>
                                                                <p className="ll-proto">#{proto}</p>
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td>
                                                        <p style={{ fontWeight: 800, fontSize: '0.88rem', whiteSpace: 'nowrap' }}>{loan.amount.toLocaleString()} MT</p>
                                                        <p style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{loan.term} {loan.term === 1 ? 'mês' : 'meses'}</p>
                                                    </td>
                                                    <td>
                                                        <p style={{ fontWeight: 900, fontSize: '0.9rem', whiteSpace: 'nowrap', color: loan.status === 'overdue' ? 'var(--danger)' : 'var(--text-main)' }}>
                                                            {getRemainingBalance(loan).toLocaleString()} <span style={{ fontSize: '0.7rem' }}>MT</span>
                                                        </p>
                                                    </td>
                                                    <td>
                                                        <p style={{ fontWeight: 800, fontSize: '0.9rem', whiteSpace: 'nowrap', color: 'var(--success)' }}>
                                                            {(loan.totalPaid || 0).toLocaleString()} <span style={{ fontSize: '0.7rem' }}>MT</span>
                                                        </p>
                                                    </td>
                                                    <td>
                                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                                                            <span className="ll-status-pill" style={{ background: st.bg, color: st.color }}>{st.label}</span>
                                                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                                                                <div style={{ width: '6px', height: '6px', borderRadius: '50%', background: loan.riskProfile?.confidenceLevel > 3 ? 'var(--success)' : 'var(--warning)' }}></div>
                                                                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700 }}>{loan.riskProfile?.label || 'Moderado'}</span>
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td>
                                                        {loan.status === 'overdue' ? (
                                                            <p style={{ color: 'var(--danger)', fontWeight: 800, fontSize: '0.82rem' }}>{loan.overdueDays || 0} dias atraso</p>
                                                        ) : (
                                                            <p style={{ fontSize: '0.82rem', fontWeight: 700 }}>{loan.nextDueDate ? new Date(loan.nextDueDate).toLocaleDateString('pt-MZ') : new Date(loan.createdAt).toLocaleDateString('pt-MZ')}</p>
                                                        )}
                                                        <p style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600 }}>Término: {loan.endDate ? new Date(loan.endDate).toLocaleDateString('pt-MZ') : '---'}</p>
                                                        <p style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Agente: {loan.agent?.name || 'Sistema'}</p>
                                                    </td>
                                                    <td style={{ textAlign: 'right' }}>
                                                        <div className="ll-row-actions">
                                                            <button
                                                                type="button"
                                                                onClick={() => setContractModalLoan(loan)}
                                                                title={loan.contract || loan.signedContractUrl ? 'Visualizar Contrato Associado' : 'Visualizar / Gerar Contrato'}
                                                                className={`ll-btn-contract ${(loan.contract || loan.signedContractUrl) ? 'has-contract' : ''}`}
                                                            >
                                                                <FiFileText size={14} />
                                                                <span>Contrato</span>
                                                            </button>
                                                            <button
                                                                onClick={() => navigate(`/credits/${loan._id}`)}
                                                                className="btn-secondary ll-btn-details"
                                                                title="Ver Detalhes"
                                                            >
                                                                <FiArrowRight />
                                                            </button>
                                                            {canDeleteRole && (
                                                                <button
                                                                    type="button"
                                                                    disabled={!isDeletable}
                                                                    onClick={() => isDeletable && setDeleteTarget(loan)}
                                                                    title={isDeletable ? 'Remover Empréstimo' : 'Não é possível remover empréstimos já aprovados ou com pagamentos registados.'}
                                                                    className="ll-btn-delete"
                                                                    style={{ opacity: isDeletable ? 1 : 0.35, cursor: isDeletable ? 'pointer' : 'not-allowed' }}
                                                                >
                                                                    <FiTrash2 size={14} />
                                                                </button>
                                                            )}
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })
                                    ) : (
                                        <tr>
                                            <td colSpan="7" className="ll-empty-cell">Nenhum empréstimo encontrado.</td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {/* Vista Cartões (Tablet & Mobile) */}
                    <div className="ll-mobile-cards">
                        {loading ? (
                            <div className="ll-empty-cell" style={{ color: 'var(--accent)' }}>Carregando empréstimos...</div>
                        ) : loans.length > 0 ? (
                            loans.map(loan => {
                                const isDeletable = DELETABLE_STATUSES.includes(loan.status) && !(Number(loan.totalPaid || 0) > 0);
                                const st = getStatusStyle(loan.status);
                                const proto = loan.loanNumber || loan._id.substring(loan._id.length - 8).toUpperCase();
                                return (
                                    <div key={loan._id} className="ll-mobile-card">
                                        <div className="ll-mc-top">
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0, flex: 1 }}>
                                                <div className="ll-avatar">{loan.client?.name?.charAt(0) || 'C'}</div>
                                                <div style={{ minWidth: 0 }}>
                                                    <p className="ll-client-name">{loan.client?.name || 'Cliente'}</p>
                                                    <p className="ll-proto">#{proto}</p>
                                                </div>
                                            </div>
                                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.25rem', flexShrink: 0 }}>
                                                <span className="ll-status-pill" style={{ background: st.bg, color: st.color }}>{st.label}</span>
                                                <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                                                    {loan.riskProfile?.label || 'Moderado'}
                                                </span>
                                            </div>
                                        </div>

                                        <div className="ll-mc-metrics">
                                            <div className="ll-mc-metric">
                                                <span className="ll-mc-label">Solicitado</span>
                                                <strong className="ll-mc-val">{loan.amount.toLocaleString()} MT</strong>
                                            </div>
                                            <div className="ll-mc-metric">
                                                <span className="ll-mc-label">Saldo Devedor</span>
                                                <strong className="ll-mc-val" style={{ color: loan.status === 'overdue' ? 'var(--danger)' : 'var(--text-main)' }}>
                                                    {getRemainingBalance(loan).toLocaleString()} MT
                                                </strong>
                                            </div>
                                            <div className="ll-mc-metric">
                                                <span className="ll-mc-label">Pago</span>
                                                <strong className="ll-mc-val" style={{ color: 'var(--success)' }}>
                                                    {(loan.totalPaid || 0).toLocaleString()} MT
                                                </strong>
                                            </div>
                                        </div>

                                        <div className="ll-mc-meta">
                                            <span>
                                                {loan.status === 'overdue'
                                                    ? `${loan.overdueDays || 0} dias atraso`
                                                    : `Próx.: ${loan.nextDueDate ? new Date(loan.nextDueDate).toLocaleDateString('pt-MZ') : new Date(loan.createdAt).toLocaleDateString('pt-MZ')}`}
                                            </span>
                                            <span>•</span>
                                            <span>Prazo: {loan.term} {loan.term === 1 ? 'mês' : 'meses'}</span>
                                            <span>•</span>
                                            <span>Agente: {loan.agent?.name || 'Sistema'}</span>
                                        </div>

                                        <div className="ll-mc-actions">
                                            <button
                                                type="button"
                                                onClick={() => setContractModalLoan(loan)}
                                                className={`ll-btn-contract ${(loan.contract || loan.signedContractUrl) ? 'has-contract' : ''}`}
                                            >
                                                <FiFileText size={14} />
                                                <span>Contrato</span>
                                            </button>
                                            <button
                                                onClick={() => navigate(`/credits/${loan._id}`)}
                                                className="btn-primary ll-mc-detail-btn"
                                            >
                                                <span>Detalhes</span>
                                                <FiArrowRight size={14} />
                                            </button>
                                            {canDeleteRole && (
                                                <button
                                                    type="button"
                                                    disabled={!isDeletable}
                                                    onClick={() => isDeletable && setDeleteTarget(loan)}
                                                    className="ll-btn-delete"
                                                    style={{ opacity: isDeletable ? 1 : 0.35, cursor: isDeletable ? 'pointer' : 'not-allowed' }}
                                                    title={isDeletable ? 'Remover Empréstimo' : 'Não removível'}
                                                >
                                                    <FiTrash2 size={14} />
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                );
                            })
                        ) : (
                            <div className="ll-empty-cell">Nenhum empréstimo encontrado.</div>
                        )}
                    </div>

                    {totalPages > 1 && (
                        <div className="ll-pagination">
                            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Página {page} de {totalPages}</span>
                            <div style={{ display: 'flex', gap: '0.5rem' }}>
                                <button type="button" className="btn-secondary" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                                    Anterior
                                </button>
                                <button type="button" className="btn-secondary" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>
                                    Próxima
                                </button>
                            </div>
                        </div>
                    )}
                </div>

                {/* Client Selection Modal */}
                {isModalOpen && (
                    <div className="ll-modal-overlay">
                        <div className="glass ll-modal-card" style={{ maxWidth: '500px', overflow: 'hidden' }}>
                            <div style={{ padding: '1.25rem 1.5rem', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <h3 style={{ fontSize: '1.15rem', fontWeight: 800 }}>Selecionar Cliente</h3>
                                <button onClick={() => setIsModalOpen(false)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
                                    <FiX size={20} />
                                </button>
                            </div>

                            <div style={{ padding: '1.25rem 1.5rem' }}>
                                <div style={{ position: 'relative', marginBottom: '1.25rem' }}>
                                    <FiSearch style={{ position: 'absolute', left: '1rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                                    <input
                                        type="text"
                                        placeholder="Buscar cliente por nome ou NUIT..."
                                        value={clientSearch}
                                        onChange={(e) => setClientSearch(e.target.value)}
                                        autoFocus
                                        style={{
                                            width: '100%',
                                            padding: '0.85rem 1rem 0.85rem 2.8rem',
                                            background: 'var(--bg-main)',
                                            border: '1px solid var(--border-light)',
                                            borderRadius: '12px',
                                            color: 'var(--text-main)',
                                            outline: 'none'
                                        }}
                                    />
                                </div>

                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', maxHeight: '300px', overflowY: 'auto' }}>
                                    {searchingClients ? (
                                        <p style={{ textAlign: 'center', padding: '1rem', color: 'var(--accent)', fontSize: '0.9rem' }}>Buscando...</p>
                                    ) : clients.length > 0 ? (
                                        clients.map(client => (
                                            <div
                                                key={client._id}
                                                onClick={() => navigate(`/clients/${client._id}/request-credit`)}
                                                className="client-item-hover"
                                                style={{
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'space-between',
                                                    padding: '0.85rem 1rem',
                                                    borderRadius: '12px',
                                                    cursor: 'pointer',
                                                    transition: 'all 0.2s',
                                                    background: 'var(--bg-main)',
                                                    gap: '0.75rem'
                                                }}
                                            >
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0 }}>
                                                    <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-main)', fontWeight: 800, fontSize: '0.8rem', flexShrink: 0 }}>
                                                        {client.name.charAt(0)}
                                                    </div>
                                                    <div style={{ minWidth: 0 }}>
                                                        <p style={{ fontWeight: 600, fontSize: '0.9rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{client.name}</p>
                                                        <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                                                            <FiActivity size={12} /> Confiança: {client.confidenceAnalysis?.label || 'Moderado'}
                                                        </p>
                                                    </div>
                                                </div>
                                                <FiArrowRight size={16} color="var(--accent)" style={{ flexShrink: 0 }} />
                                            </div>
                                        ))
                                    ) : clientSearch.length > 0 ? (
                                        <p style={{ textAlign: 'center', padding: '1rem', color: 'var(--text-muted)', fontSize: '0.9rem' }}>Nenhum cliente encontrado.</p>
                                    ) : (
                                        <p style={{ textAlign: 'center', padding: '1rem', color: 'var(--text-muted)', fontSize: '0.9rem' }}>Digite para buscar um cliente...</p>
                                    )}
                                </div>
                            </div>

                            <div style={{ padding: '1.1rem', background: 'var(--bg-main)', borderTop: '1px solid var(--border-light)', textAlign: 'center' }}>
                                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                    Não encontrou o cliente? <Link to="/clients/new" style={{ color: 'var(--accent)', fontWeight: 700, textDecoration: 'none' }}>Cadastrar Novo</Link>
                                </p>
                            </div>
                        </div>
                    </div>
                )}

                {/* Modal de Confirmação de Remoção de Empréstimo */}
                {deleteTarget && (
                    <div className="ll-modal-overlay">
                        <div className="glass ll-modal-card" style={{ maxWidth: '460px', padding: '1.5rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                                    <FiAlertTriangle size={20} color="#ef4444" />
                                    <h3 style={{ fontSize: '1.15rem', fontWeight: 800, color: '#ef4444', margin: 0 }}>
                                        Remover Empréstimo
                                    </h3>
                                </div>
                                <button
                                    onClick={() => !deleting && setDeleteTarget(null)}
                                    style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
                                >
                                    <FiX size={20} />
                                </button>
                            </div>

                            <div style={{
                                background: 'var(--bg-main)',
                                border: '1px solid var(--border-light)',
                                borderRadius: '12px',
                                padding: '1rem',
                                marginBottom: '1rem',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '0.4rem',
                                fontSize: '0.88rem'
                            }}>
                                <p style={{ margin: 0 }}><strong>Cliente:</strong> {deleteTarget.client?.name || 'Cliente'}</p>
                                <p style={{ margin: 0 }}><strong>Protocolo:</strong> #{deleteTarget.loanNumber || deleteTarget._id?.substring(deleteTarget._id.length - 8).toUpperCase()}</p>
                                <p style={{ margin: 0 }}><strong>Valor:</strong> {(deleteTarget.amount || 0).toLocaleString('pt-MZ')} MT</p>
                                <p style={{ margin: 0 }}><strong>Estado:</strong> {getStatusStyle(deleteTarget.status).label}</p>
                            </div>

                            <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)', lineHeight: 1.5, marginBottom: '1.5rem' }}>
                                Esta acção é irreversível e irá eliminar permanentemente este registo de empréstimo.
                            </p>

                            <div style={{ display: 'flex', justifyContent: 'flex-end', flexWrap: 'wrap', gap: '0.75rem' }}>
                                <button
                                    type="button"
                                    disabled={deleting}
                                    onClick={() => setDeleteTarget(null)}
                                    className="btn-secondary"
                                    style={{ padding: '0.65rem 1.15rem', borderRadius: '10px', fontWeight: 700 }}
                                >
                                    Cancelar
                                </button>
                                <button
                                    type="button"
                                    disabled={deleting}
                                    onClick={handleConfirmDelete}
                                    style={{
                                        padding: '0.65rem 1.25rem',
                                        borderRadius: '10px',
                                        border: 'none',
                                        background: '#dc2626',
                                        color: '#ffffff',
                                        fontWeight: 700,
                                        cursor: deleting ? 'not-allowed' : 'pointer',
                                        opacity: deleting ? 0.65 : 1,
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '0.4rem'
                                    }}
                                >
                                    <FiTrash2 size={15} />
                                    {deleting ? 'A remover...' : 'Confirmar Remoção'}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Modal de Visualização de Contrato Associado */}
                {contractModalLoan && (
                    <div className="ll-modal-overlay">
                        <div className="glass ll-modal-card" style={{ maxWidth: '860px', maxHeight: '92vh', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                            <div style={{
                                padding: '1.1rem 1.35rem',
                                borderBottom: '1px solid var(--border-light)',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                gap: '0.75rem'
                            }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0 }}>
                                    <FiFileText size={20} color="var(--blue-highlight, #38bdf8)" style={{ flexShrink: 0 }} />
                                    <div style={{ minWidth: 0 }}>
                                        <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                            Contrato #{contractModalLoan.loanNumber || contractModalLoan._id?.substring(contractModalLoan._id.length - 8).toUpperCase()}
                                        </h3>
                                        <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                            Cliente: {contractModalLoan.client?.name || 'Cliente'}
                                        </p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setContractModalLoan(null)}
                                    style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '0.25rem', flexShrink: 0 }}
                                    title="Fechar"
                                >
                                    <FiX size={20} />
                                </button>
                            </div>
                            <div style={{ overflowY: 'auto', flex: 1 }}>
                                <ContractViewer
                                    creditId={contractModalLoan._id}
                                    loanNumber={contractModalLoan.loanNumber}
                                    clientName={contractModalLoan.client?.name}
                                    onUpdate={fetchLoans}
                                    embedded
                                />
                            </div>
                        </div>
                    </div>
                )}

                <Modal
                    isOpen={feedbackModal.isOpen}
                    onClose={() => setFeedbackModal(prev => ({ ...prev, isOpen: false }))}
                    title={feedbackModal.title}
                    message={feedbackModal.message}
                    type={feedbackModal.type}
                />

                <style>{`
                    @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
                    .client-item-hover:hover {
                        background: rgba(59, 130, 246, 0.1) !important;
                        transform: translateX(5px);
                    }
                    .ll-page {
                        width: 100%;
                        max-width: 100%;
                        box-sizing: border-box;
                    }
                    .ll-header {
                        display: flex;
                        justify-content: space-between;
                        align-items: flex-end;
                        flex-wrap: wrap;
                        gap: 1rem;
                        margin-bottom: 1.5rem;
                    }
                    .ll-title-group {
                        min-width: 220px;
                        flex: 1 1 260px;
                    }
                    .ll-title {
                        font-size: clamp(1.35rem, 2.5vw, 1.8rem);
                        font-weight: 800;
                        margin: 0;
                    }
                    .ll-subtitle {
                        color: var(--text-muted);
                        margin-top: 0.25rem;
                        font-size: 0.9rem;
                    }
                    .ll-toolbar {
                        display: flex;
                        align-items: center;
                        flex-wrap: wrap;
                        gap: 0.65rem;
                        flex: 1 1 auto;
                        justify-content: flex-end;
                    }
                    .ll-filter-wrap {
                        position: relative;
                        display: flex;
                        align-items: center;
                        flex: 1 1 165px;
                        min-width: 0;
                        max-width: 220px;
                    }
                    .ll-filter-icon {
                        position: absolute;
                        left: 0.75rem;
                        color: var(--text-muted);
                        pointer-events: none;
                    }
                    .ll-select {
                        width: 100%;
                        padding: 0.65rem 0.75rem;
                        background: var(--bg-card);
                        border: 1px solid var(--border-light);
                        border-radius: 8px;
                        color: var(--text-main);
                        font-size: 0.85rem;
                        min-width: 0;
                    }
                    .ll-select-status {
                        padding-left: 2.2rem;
                    }
                    .ll-select-risk {
                        flex: 1 1 135px;
                        max-width: 170px;
                    }
                    .ll-actions-group {
                        display: flex;
                        align-items: center;
                        gap: 0.5rem;
                        flex-wrap: nowrap;
                    }
                    .ll-btn-icon {
                        padding: 0.68rem;
                        display: inline-flex;
                        align-items: center;
                        justify-content: center;
                    }
                    .ll-btn-new {
                        display: inline-flex;
                        align-items: center;
                        gap: 0.45rem;
                        white-space: nowrap;
                    }
                    .ll-card-container {
                        width: 100%;
                        max-width: 100%;
                        overflow: hidden;
                    }
                    .ll-table {
                        width: 100%;
                        border-collapse: collapse;
                        text-align: left;
                    }
                    .ll-table thead tr {
                        background: var(--bg-main);
                    }
                    .ll-table th {
                        padding: 0.9rem 1rem;
                        color: var(--text-muted);
                        font-weight: 600;
                        font-size: 0.73rem;
                        text-transform: uppercase;
                        white-space: nowrap;
                    }
                    .ll-table td {
                        padding: 0.9rem 1rem;
                        vertical-align: middle;
                    }
                    .ll-row {
                        border-bottom: 1px solid var(--border-light);
                        transition: var(--transition);
                    }
                    .ll-avatar {
                        width: 34px;
                        height: 34px;
                        border-radius: 10px;
                        background: var(--bg-main);
                        border: 1px solid var(--border-light);
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        font-weight: 800;
                        font-size: 0.85rem;
                        color: var(--accent);
                        flex-shrink: 0;
                    }
                    .ll-client-name {
                        font-weight: 800;
                        font-size: 0.88rem;
                        margin: 0;
                        overflow: hidden;
                        text-overflow: ellipsis;
                        white-space: nowrap;
                        max-width: 180px;
                    }
                    .ll-proto {
                        font-size: 0.7rem;
                        color: var(--text-muted);
                        font-weight: 600;
                        margin: 0.1rem 0 0 0;
                    }
                    .ll-status-pill {
                        display: inline-block;
                        padding: 0.2rem 0.55rem;
                        border-radius: 6px;
                        font-size: 0.65rem;
                        font-weight: 900;
                        width: fit-content;
                        text-transform: uppercase;
                        white-space: nowrap;
                    }
                    .ll-row-actions {
                        display: inline-flex;
                        justify-content: flex-end;
                        align-items: center;
                        gap: 0.4rem;
                        flex-wrap: nowrap;
                    }
                    .ll-btn-contract {
                        padding: 0.45rem 0.65rem;
                        border-radius: 8px;
                        background: var(--bg-main);
                        border: 1px solid var(--border-light);
                        color: var(--text-main);
                        display: inline-flex;
                        align-items: center;
                        gap: 0.35rem;
                        font-size: 0.78rem;
                        font-weight: 700;
                        cursor: pointer;
                        white-space: nowrap;
                    }
                    .ll-btn-contract.has-contract {
                        background: rgba(56, 189, 248, 0.14);
                        border-color: rgba(56, 189, 248, 0.35);
                        color: var(--blue-highlight, #38bdf8);
                    }
                    .ll-btn-details {
                        padding: 0.45rem 0.55rem;
                        border-radius: 8px;
                        display: inline-flex;
                        align-items: center;
                    }
                    .ll-btn-delete {
                        padding: 0.45rem 0.6rem;
                        border-radius: 8px;
                        background: rgba(239, 68, 68, 0.12);
                        border: 1px solid rgba(239, 68, 68, 0.35);
                        color: #ef4444;
                        display: inline-flex;
                        align-items: center;
                        gap: 0.3rem;
                        font-size: 0.78rem;
                        font-weight: 700;
                    }
                    .ll-empty-cell {
                        padding: 2.5rem 1.25rem;
                        text-align: center;
                        color: var(--text-muted);
                    }
                    .ll-mobile-cards {
                        display: none;
                    }
                    .ll-pagination {
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                        flex-wrap: wrap;
                        gap: 0.75rem;
                        padding: 1rem 1.25rem;
                        border-top: 1px solid var(--border-light);
                    }
                    .ll-modal-overlay {
                        position: fixed;
                        inset: 0;
                        z-index: 2100;
                        background: rgba(2, 6, 23, 0.8);
                        backdrop-filter: blur(4px);
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        padding: 1rem;
                        animation: fadeIn 0.2s ease-out;
                    }
                    .ll-modal-card {
                        width: 100%;
                        max-height: 92vh;
                        overflow-y: auto;
                        background: var(--bg-card-solid, var(--bg-card));
                        border-radius: 20px;
                        border: 1px solid var(--border-light);
                        box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.5);
                    }

                    @media (max-width: 1080px) {
                        .ll-toolbar {
                            width: 100%;
                            justify-content: flex-start;
                        }
                    }

                    @media (max-width: 960px) {
                        .ll-desktop-table {
                            display: none;
                        }
                        .ll-mobile-cards {
                            display: flex;
                            flex-direction: column;
                            gap: 0.85rem;
                            padding: 0.85rem;
                        }
                        .ll-mobile-card {
                            background: var(--bg-main);
                            border: 1px solid var(--border-light);
                            border-radius: 14px;
                            padding: 0.95rem;
                            display: flex;
                            flex-direction: column;
                            gap: 0.75rem;
                        }
                        .ll-mc-top {
                            display: flex;
                            align-items: flex-start;
                            justify-content: space-between;
                            gap: 0.75rem;
                        }
                        .ll-client-name {
                            max-width: 100%;
                        }
                        .ll-mc-metrics {
                            display: grid;
                            grid-template-columns: repeat(3, 1fr);
                            gap: 0.5rem;
                            padding: 0.65rem;
                            border-radius: 10px;
                            background: var(--bg-card);
                            border: 1px solid var(--border-light);
                        }
                        .ll-mc-metric {
                            display: flex;
                            flex-direction: column;
                            min-width: 0;
                        }
                        .ll-mc-label {
                            font-size: 0.66rem;
                            font-weight: 700;
                            color: var(--text-muted);
                            text-transform: uppercase;
                        }
                        .ll-mc-val {
                            font-size: 0.82rem;
                            font-weight: 800;
                            margin-top: 0.15rem;
                            word-break: break-word;
                        }
                        .ll-mc-meta {
                            display: flex;
                            flex-wrap: wrap;
                            gap: 0.4rem;
                            font-size: 0.74rem;
                            color: var(--text-muted);
                        }
                        .ll-mc-actions {
                            display: flex;
                            align-items: center;
                            flex-wrap: wrap;
                            gap: 0.5rem;
                        }
                        .ll-mc-detail-btn {
                            flex: 1;
                            min-width: 110px;
                            padding: 0.48rem 0.85rem;
                            font-size: 0.8rem;
                            border-radius: 8px;
                        }
                    }

                    @media (max-width: 640px) {
                        .ll-filter-wrap,
                        .ll-select-risk {
                            max-width: none;
                            flex: 1 1 100%;
                        }
                        .ll-actions-group {
                            width: 100%;
                        }
                        .ll-btn-new {
                            flex: 1;
                        }
                        .ll-mc-metrics {
                            grid-template-columns: 1fr;
                        }
                        .ll-modal-overlay {
                            padding: 0.65rem;
                        }
                    }
                `}</style>
            </div>
        </Layout>
    );
};

export default LoanList;
