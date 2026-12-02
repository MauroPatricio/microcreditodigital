import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FiPrinter, FiSearch, FiLock, FiArrowRight, FiAlertCircle } from 'react-icons/fi';
import Layout from '../components/Layout';
import api from '../api';
import { useAuth } from '../context/AuthContext';
import { formatCurrency, formatDate, getApiError } from '../utils/esistafeFormat';

const EsistafeFinancialStatement = () => {
    const { user, hasFeature } = useAuth();
    const navigate = useNavigate();
    const hasAccess = user?.role === 'super_admin' || hasFeature('esistafe_retention');

    const [nuit, setNuit] = useState('');
    const [loading, setLoading] = useState(false);
    const [employee, setEmployee] = useState(null);
    const [operations, setOperations] = useState([]);
    const [errorMsg, setErrorMsg] = useState('');

    const handleSearch = async (e) => {
        e.preventDefault();
        setErrorMsg('');
        if (!/^\d{9}$/.test(nuit.trim())) {
            setErrorMsg('Introduza um NUIT válido com 9 dígitos.');
            return;
        }
        setLoading(true);
        try {
            const res = await api.get(`/esistafe/employees/${nuit.trim()}/statement`);
            setEmployee(res.data?.data?.employee || null);
            setOperations(res.data?.data?.operations || []);
        } catch (err) {
            setEmployee(null);
            setOperations([]);
            setErrorMsg(getApiError(err));
        } finally {
            setLoading(false);
        }
    };

    const totalRequested = operations.reduce((s, o) => s + (Number(o.valorSolicitado) || 0), 0);
    const totalPaid = operations.reduce((s, o) => s + (Number(o.valorPago) || 0), 0);
    const totalRemaining = operations.reduce((s, o) => s + (Number(o.porPagar) || 0), 0);
    const instName = user?.activeInstitution?.name || user?.institution?.name || 'Microcrédito Digital';

    if (!hasAccess) {
        return (
            <Layout>
                <div className="card" style={{ maxWidth: '720px', margin: '2rem auto', padding: '2.5rem', textAlign: 'center' }}>
                    <div style={{ width: 64, height: 64, borderRadius: 16, margin: '0 auto 1rem', background: '#fef3c7', color: '#d97706', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <FiLock size={28} />
                    </div>
                    <h2 className="page-title" style={{ marginBottom: 8 }}>Funcionalidade Exclusiva Premium</h2>
                    <p className="page-subtitle" style={{ marginBottom: 20 }}>
                        A consulta da situação financeira por retenção na fonte faz parte do pacote Premium.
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
                    <h2 className="page-title">Situação Financeira</h2>
                    <p className="page-subtitle">
                        Extracto detalhado de solicitações de crédito, fixações de desconto e amortizações por NUIT
                    </p>
                </div>
                {employee && (
                    <button type="button" className="btn btn-secondary" onClick={() => window.print()}>
                        <FiPrinter size={15} />
                        <span>Imprimir Extracto</span>
                    </button>
                )}
            </div>

            {errorMsg && (
                <div className="alert alert-danger no-print">
                    <FiAlertCircle size={17} style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>{errorMsg}</span>
                </div>
            )}

            <div className="card tqm-card no-print">
                <div className="card-body">
                    <form onSubmit={handleSearch} style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                        <div className="form-group" style={{ minWidth: 260 }}>
                            <label className="form-label">NUIT do Cliente / Funcionário Público</label>
                            <input
                                className="form-input"
                                maxLength={9}
                                placeholder="Ex: 107669159"
                                value={nuit}
                                onChange={(e) => setNuit(e.target.value.replace(/\D/g, ''))}
                            />
                        </div>
                        <button type="submit" className="btn btn-primary" disabled={loading}>
                            <FiSearch size={15} />
                            <span>{loading ? 'A consultar...' : 'Consultar Extracto'}</span>
                        </button>
                    </form>
                </div>
            </div>

            {employee && (
                <div className="card tqm-card">
                    <div className="card-header">
                        <h3 className="card-title">Extracto {instName} — {employee.fullName}</h3>
                        <span className="badge badge-info">NUIT: {employee.nuit || nuit}</span>
                    </div>
                    <div className="card-body">
                        <div className="summary-grid" style={{ marginBottom: 20 }}>
                            <div className="summary-item">
                                <div className="summary-item-label">Orgânico</div>
                                <div className="summary-item-value" style={{ fontSize: 15 }}>
                                    {employee.organicCode || '—'}
                                </div>
                            </div>
                            <div className="summary-item">
                                <div className="summary-item-label">Salário Líquido</div>
                                <div className="summary-item-value" style={{ fontSize: 15 }}>
                                    {formatCurrency(employee.netSalary)}
                                </div>
                            </div>
                            <div className="summary-item">
                                <div className="summary-item-label">Total Solicitado</div>
                                <div className="summary-item-value" style={{ fontSize: 15 }}>
                                    {formatCurrency(totalRequested)}
                                </div>
                            </div>
                            <div className="summary-item">
                                <div className="summary-item-label">Total Amortizado</div>
                                <div className="summary-item-value" style={{ fontSize: 15, color: '#059669' }}>
                                    {formatCurrency(totalPaid)}
                                </div>
                            </div>
                            <div className="summary-item">
                                <div className="summary-item-label">Saldo por Pagar</div>
                                <div className="summary-item-value" style={{ fontSize: 15, color: '#0f4c81' }}>
                                    {formatCurrency(totalRemaining)}
                                </div>
                            </div>
                        </div>

                        <div className="table-wrap">
                            <table className="data-table">
                                <thead>
                                    <tr>
                                        <th>Tipo</th>
                                        <th>Data</th>
                                        <th>Solicitado</th>
                                        <th>Prestação</th>
                                        <th>Total a Pagar</th>
                                        <th>Valor Pago</th>
                                        <th>Por Pagar</th>
                                        <th>Conformidade</th>
                                        <th>Fixação</th>
                                        <th>Estado</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {operations.length === 0 ? (
                                        <tr>
                                            <td colSpan={10} className="empty-state">
                                                Este cliente ainda não possui operações de crédito registadas.
                                            </td>
                                        </tr>
                                    ) : (
                                        operations.map((op) => (
                                            <tr key={op.id}>
                                                <td style={{ fontWeight: 600 }}>
                                                    {op.tipo}
                                                    {op.loanNumber && (
                                                        <div style={{ fontSize: 11, color: '#64748b' }}>{op.loanNumber}</div>
                                                    )}
                                                </td>
                                                <td>{formatDate(op.dataCriacao)}</td>
                                                <td>{formatCurrency(op.valorSolicitado)}</td>
                                                <td>{formatCurrency(op.prestacao)} ({op.prestacoes}x)</td>
                                                <td>{formatCurrency(op.valorTotal)}</td>
                                                <td style={{ color: '#059669', fontWeight: 600 }}>{formatCurrency(op.valorPago)}</td>
                                                <td style={{ fontWeight: 600 }}>{formatCurrency(op.porPagar)}</td>
                                                <td>
                                                    <span
                                                        className={`badge ${
                                                            op.conformidade === 'APROVADA'
                                                                ? 'badge-success'
                                                                : op.conformidade === 'RECUSADA'
                                                                    ? 'badge-danger'
                                                                    : 'badge-warning'
                                                        }`}
                                                    >
                                                        {op.conformidade}
                                                    </span>
                                                </td>
                                                <td>{op.fixacao}</td>
                                                <td>
                                                    <span className="badge badge-info">{op.estado}</span>
                                                </td>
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

export default EsistafeFinancialStatement;
