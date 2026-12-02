import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FiDownload, FiPrinter, FiSearch, FiLock, FiArrowRight, FiAlertCircle } from 'react-icons/fi';
import Layout from '../components/Layout';
import api from '../api';
import { useAuth } from '../context/AuthContext';
import {
    downloadCSV,
    formatCurrency,
    formatDateTime,
    formatFixationStatus,
    getApiError
} from '../utils/esistafeFormat';

const EsistafeFixationReports = () => {
    const { user, hasFeature } = useAuth();
    const navigate = useNavigate();
    const hasAccess = user?.role === 'super_admin' || hasFeature('esistafe_retention');

    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [fixationStatus, setFixationStatus] = useState('ALL');
    const [rows, setRows] = useState([]);
    const [searched, setSearched] = useState(false);
    const [loading, setLoading] = useState(false);
    const [feedback, setFeedback] = useState({ type: '', text: '' });

    const instName = user?.activeInstitution?.name || user?.institution?.name || 'Microcrédito Digital';

    const handleGenerate = async (e) => {
        e.preventDefault();
        setLoading(true);
        setFeedback({ type: '', text: '' });
        try {
            const res = await api.get('/esistafe/reports/fixations', {
                params: {
                    startDate: startDate || undefined,
                    endDate: endDate || undefined,
                    fixationStatus,
                },
            });
            setRows(res.data?.data || []);
            setSearched(true);
        } catch (err) {
            setFeedback({ type: 'danger', text: getApiError(err) });
        } finally {
            setLoading(false);
        }
    };

    const handleExportCSV = () => {
        if (rows.length === 0) return;
        const headers = [
            'NUIT',
            'Cliente',
            'Referencia Bancaria',
            'Valor Desconto',
            'Data Inicio',
            'Data Fim',
            'Operacao',
            'Estado',
            'Motivo',
            'Criacao',
        ];
        const lines = rows.map((r) =>
            [
                r.nuit,
                r.fullName,
                r.bankReference,
                r.discountValue,
                r.startDate,
                r.endDate,
                r.remarks,
                formatFixationStatus(r.fixationStatus),
                r.reason || '',
                formatDateTime(r.creationTime),
            ]
                .map((v) => `"${String(v).replace(/"/g, '""')}"`)
                .join(',')
        );
        downloadCSV('relatorio_fixacoes_desconto.csv', `${headers.join(',')}\n${lines.join('\n')}`);
        setFeedback({ type: 'success', text: 'Relatório exportado em CSV com sucesso.' });
    };

    const totalValue = rows.reduce((sum, r) => sum + (Number(r.discountValue) || 0), 0);

    if (!hasAccess) {
        return (
            <Layout>
                <div className="card" style={{ maxWidth: '720px', margin: '2rem auto', padding: '2.5rem', textAlign: 'center' }}>
                    <div style={{ width: 64, height: 64, borderRadius: 16, margin: '0 auto 1rem', background: '#fef3c7', color: '#d97706', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <FiLock size={28} />
                    </div>
                    <h2 className="page-title" style={{ marginBottom: 8 }}>Funcionalidade Exclusiva Premium</h2>
                    <p className="page-subtitle" style={{ marginBottom: 20 }}>
                        O relatório de fixações de desconto na fonte faz parte do pacote Premium.
                    </p>
                    <button type="button" className="btn btn-primary" onClick={() => navigate('/my-subscription')}>
                        <span>Fazer Upgrade</span>
                        <FiArrowRight size={15} />
                    </button>
                </div>
            </Layout>
        );
    }

    return (
        <Layout>
            <div className="page-header no-print">
                <div>
                    <h2 className="page-title">Relatório de Fixações de Desconto</h2>
                    <p className="page-subtitle">
                        Consulta e exportação de fixações de descontos de crédito por período e estado (e-SISTAFE)
                    </p>
                </div>
                {rows.length > 0 && (
                    <div className="table-actions">
                        <button type="button" className="btn btn-success" onClick={handleExportCSV}>
                            <FiDownload size={15} />
                            <span>Exportar CSV</span>
                        </button>
                        <button type="button" className="btn btn-secondary" onClick={() => window.print()}>
                            <FiPrinter size={15} />
                            <span>Imprimir / PDF</span>
                        </button>
                    </div>
                )}
            </div>

            {feedback.text && (
                <div className={`alert alert-${feedback.type || 'info'} no-print`}>
                    <FiAlertCircle size={17} style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>{feedback.text}</span>
                </div>
            )}

            <div className="card tqm-card no-print">
                <div className="card-body">
                    <form onSubmit={handleGenerate}>
                        <div className="form-grid">
                            <div className="form-group">
                                <label className="form-label">Data de Início</label>
                                <input
                                    type="date"
                                    className="form-input"
                                    value={startDate}
                                    onChange={(e) => setStartDate(e.target.value)}
                                />
                            </div>
                            <div className="form-group">
                                <label className="form-label">Data de Fim</label>
                                <input
                                    type="date"
                                    className="form-input"
                                    value={endDate}
                                    onChange={(e) => setEndDate(e.target.value)}
                                />
                            </div>
                            <div className="form-group">
                                <label className="form-label">Estado da Fixação</label>
                                <select
                                    className="form-select"
                                    value={fixationStatus}
                                    onChange={(e) => setFixationStatus(e.target.value)}
                                >
                                    <option value="ALL">Todos os Estados</option>
                                    <option value="PENDENTE">Pendente</option>
                                    <option value="SUCESSO">Sucesso (100)</option>
                                    <option value="INSUCESSO">Insucesso (Rejeitado / Cancelado)</option>
                                </select>
                            </div>
                        </div>
                        <div className="form-actions">
                            <button type="submit" className="btn btn-primary" disabled={loading}>
                                <FiSearch size={15} />
                                <span>{loading ? 'A gerar...' : 'Gerar Relatório'}</span>
                            </button>
                        </div>
                    </form>
                </div>
            </div>

            {searched && (
                <div className="card tqm-card">
                    <div className="card-header">
                        <h3 className="card-title">
                            {instName} — Relatório de Fixações de Descontos ({rows.length} registo(s))
                        </h3>
                        <span className="badge badge-info">Total: {formatCurrency(totalValue)}</span>
                    </div>
                    <div className="card-body">
                        <div className="table-wrap">
                            <table className="data-table">
                                <thead>
                                    <tr>
                                        <th>NUIT</th>
                                        <th>Cliente / Funcionário</th>
                                        <th>Referência Bancária</th>
                                        <th>Valor</th>
                                        <th>Período</th>
                                        <th>Operação</th>
                                        <th>Estado</th>
                                        <th>Motivo</th>
                                        <th>Data</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {rows.length === 0 ? (
                                        <tr>
                                            <td colSpan={9} className="empty-state">
                                                Nenhum registo encontrado para os critérios seleccionados.
                                            </td>
                                        </tr>
                                    ) : (
                                        rows.map((r) => (
                                            <tr key={r.id}>
                                                <td><code>{r.nuit || '—'}</code></td>
                                                <td style={{ fontWeight: 600 }}>{r.fullName || '—'}</td>
                                                <td><code>{r.bankReference}</code></td>
                                                <td>{formatCurrency(r.discountValue)}</td>
                                                <td>{r.startDate} → {r.endDate}</td>
                                                <td>{r.remarks}</td>
                                                <td>
                                                    <span
                                                        className={`badge ${
                                                            r.fixationStatus === '100'
                                                                ? 'badge-success'
                                                                : r.fixationStatus === 'PENDENTE'
                                                                    ? 'badge-warning'
                                                                    : 'badge-danger'
                                                        }`}
                                                    >
                                                        {formatFixationStatus(r.fixationStatus)}
                                                    </span>
                                                </td>
                                                <td>{r.reason || '—'}</td>
                                                <td>{formatDateTime(r.creationTime)}</td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}
        </Layout>
    );
};

export default EsistafeFixationReports;
