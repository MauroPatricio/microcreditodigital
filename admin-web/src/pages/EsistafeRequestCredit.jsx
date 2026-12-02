import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FiCheckCircle, FiSearch, FiSliders, FiLock, FiArrowRight, FiAlertCircle } from 'react-icons/fi';
import Layout from '../components/Layout';
import api from '../api';
import { useAuth } from '../context/AuthContext';
import { computeAgeFromISO, formatCurrency, getApiError } from '../utils/esistafeFormat';

const EsistafeRequestCredit = () => {
    const { user, hasFeature } = useAuth();
    const navigate = useNavigate();
    const hasAccess = user?.role === 'super_admin' || hasFeature('esistafe_retention');

    const [config, setConfig] = useState(null);
    const [loadingConfig, setLoadingConfig] = useState(true);

    const [nuit, setNuit] = useState('');
    const [searchingEmployee, setSearchingEmployee] = useState(false);
    const [employee, setEmployee] = useState(null);
    const [employeeAge, setEmployeeAge] = useState(null);

    const [purposeType, setPurposeType] = useState('Crédito Consumo');
    const [organicCode, setOrganicCode] = useState('');
    const [netSalary, setNetSalary] = useState('');
    const [requestedAmount, setRequestedAmount] = useState('');
    const [installments, setInstallments] = useState('12');

    const [simulation, setSimulation] = useState(null);
    const [step, setStep] = useState('form'); // 'form' | 'confirm'
    const [submitting, setSubmitting] = useState(false);
    const [feedback, setFeedback] = useState({ type: '', text: '' });

    useEffect(() => {
        if (!hasAccess) {
            setLoadingConfig(false);
            return;
        }
        api.get('/esistafe/credit-config')
            .then((res) => {
                if (res.data?.success && res.data.data) {
                    setConfig(res.data.data);
                    setInstallments(String(res.data.data.installmentsMinLimit || 6));
                }
            })
            .catch(() => setConfig(null))
            .finally(() => setLoadingConfig(false));
    }, [hasAccess]);

    const showMessage = (type, text) => {
        setFeedback({ type, text });
    };

    const handleLookupEmployee = async () => {
        setFeedback({ type: '', text: '' });
        if (!/^\d{9}$/.test(nuit.trim())) {
            showMessage('danger', 'Introduza um NUIT válido com 9 dígitos.');
            return;
        }
        setSearchingEmployee(true);
        setSimulation(null);
        try {
            const res = await api.get(`/esistafe/employees/${nuit.trim()}`);
            const emp = res.data?.data;
            if (!emp) {
                showMessage('danger', 'Funcionário público não encontrado.');
                setEmployee(null);
                return;
            }
            if (emp.isBlocked) {
                showMessage('danger', 'Este cliente encontra-se bloqueado.');
                setEmployee(null);
                return;
            }
            const age = emp.age ?? computeAgeFromISO(emp.birthDate) ?? 30;
            setEmployee(emp);
            setEmployeeAge(age);
            setOrganicCode(emp.organicCode || '');
            setNetSalary(emp.netSalary ? String(emp.netSalary) : '');
        } catch (err) {
            setEmployee(null);
            setEmployeeAge(null);
            showMessage('danger', getApiError(err));
        } finally {
            setSearchingEmployee(false);
        }
    };

    const handleCalculate = async (e) => {
        e.preventDefault();
        setFeedback({ type: '', text: '' });
        if (!employee || employeeAge === null) {
            showMessage('danger', 'Pesquise primeiro um cliente / funcionário público válido pelo NUIT.');
            return;
        }
        try {
            const res = await api.post('/esistafe/credits/simulate', {
                requestedAmount: Number(requestedAmount),
                installments: Number(installments),
                netSalary: Number(netSalary),
                age: employeeAge,
            });
            const sim = res.data?.data;
            setSimulation(sim);
            if (!sim?.affordable) {
                showMessage(
                    'danger',
                    `A prestação mensal (${formatCurrency(sim?.monthlyPayment)}) excede 1/3 do salário líquido (${formatCurrency(sim?.maxAllowedMonthlyPayment)}). Ajuste o valor ou o número de prestações.`
                );
            } else {
                setStep('confirm');
            }
        } catch (err) {
            setSimulation(null);
            showMessage('danger', getApiError(err));
        }
    };

    const handleConfirmSubmit = async () => {
        if (!employee || !simulation) return;
        setSubmitting(true);
        setFeedback({ type: '', text: '' });
        try {
            const res = await api.post('/esistafe/credits/request', {
                nuit: employee.nuit || nuit.trim(),
                clientId: employee._id,
                requestedAmount: simulation.requestedAmount,
                installments: simulation.installments,
                netSalary: simulation.netSalary,
                purposeType,
                organicCode: organicCode.trim(),
            });
            showMessage('success', res.data?.message || 'Solicitação de crédito registada com sucesso!');
            setTimeout(() => navigate('/esistafe/solicitar-fixacao'), 1200);
        } catch (err) {
            showMessage('danger', getApiError(err));
        } finally {
            setSubmitting(false);
        }
    };

    if (!hasAccess) {
        return (
            <Layout>
                <div className="card" style={{ maxWidth: '720px', margin: '2rem auto', padding: '2.5rem', textAlign: 'center' }}>
                    <div style={{ width: 64, height: 64, borderRadius: 16, margin: '0 auto 1rem', background: '#fef3c7', color: '#d97706', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <FiLock size={28} />
                    </div>
                    <h2 className="page-title" style={{ marginBottom: 8 }}>Funcionalidade Exclusiva Premium</h2>
                    <p className="page-subtitle" style={{ marginBottom: 20 }}>
                        A solicitação de crédito com retenção na fonte (e-SISTAFE) faz parte do pacote Premium.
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
            <div className="page-header">
                <div>
                    <h2 className="page-title">Solicitação de Crédito (Retenção na Fonte)</h2>
                    <p className="page-subtitle">
                        Registo de nova solicitação de crédito com desconto em folha salarial (regra de 1/3 do salário líquido)
                    </p>
                </div>
            </div>

            {feedback.text && (
                <div className={`alert alert-${feedback.type || 'info'}`}>
                    <FiAlertCircle size={17} style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>{feedback.text}</span>
                </div>
            )}

            {loadingConfig ? (
                <div className="card tqm-card">
                    <div className="card-body empty-state">A carregar configurações de crédito...</div>
                </div>
            ) : !config ? (
                <div className="alert alert-danger">
                    Não foi possível carregar as configurações de crédito para retenção na fonte.
                </div>
            ) : step === 'form' ? (
                <div className="card tqm-card">
                    <div className="card-body">
                        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 20 }}>
                            <div className="form-group" style={{ minWidth: 260 }}>
                                <label className="form-label">NUIT do Cliente / Funcionário Público *</label>
                                <input
                                    className="form-input"
                                    maxLength={9}
                                    placeholder="Ex: 107669159"
                                    value={nuit}
                                    onChange={(e) => setNuit(e.target.value.replace(/\D/g, ''))}
                                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleLookupEmployee(); } }}
                                />
                            </div>
                            <button
                                type="button"
                                className="btn btn-primary"
                                disabled={searchingEmployee}
                                onClick={handleLookupEmployee}
                            >
                                <FiSearch size={15} />
                                <span>{searchingEmployee ? 'A pesquisar...' : 'Pesquisar por NUIT'}</span>
                            </button>
                        </div>

                        {employee && (
                            <>
                                <div className="alert alert-success">
                                    <div>
                                        <strong>{employee.fullName}</strong> (NUIT: <code>{employee.nuit || nuit}</code>) · Idade:{' '}
                                        <strong>{employeeAge} anos</strong> · Orgânico:{' '}
                                        <strong>{employee.organicCode || 'Não definido'}</strong>
                                    </div>
                                </div>

                                <form onSubmit={handleCalculate}>
                                    <div className="form-grid">
                                        <div className="form-group">
                                            <label className="form-label">Finalidade do Crédito</label>
                                            <select
                                                className="form-select"
                                                value={purposeType}
                                                onChange={(e) => setPurposeType(e.target.value)}
                                            >
                                                <option value="Crédito Consumo">Crédito Consumo</option>
                                                <option value="Crédito Habitação">Crédito Habitação</option>
                                                <option value="Crédito Educação">Crédito Educação</option>
                                                <option value="Crédito Emergência">Crédito Emergência</option>
                                            </select>
                                        </div>
                                        <div className="form-group">
                                            <label className="form-label">Código Orgânico (e-SISTAFE)</label>
                                            <input
                                                className="form-input"
                                                placeholder="Ex: 0101"
                                                value={organicCode}
                                                onChange={(e) => setOrganicCode(e.target.value)}
                                            />
                                        </div>
                                        <div className="form-group">
                                            <label className="form-label">Salário Líquido Mensal (MT) *</label>
                                            <input
                                                type="number"
                                                step="0.01"
                                                min={1}
                                                className="form-input"
                                                value={netSalary}
                                                onChange={(e) => setNetSalary(e.target.value)}
                                                required
                                            />
                                        </div>
                                        <div className="form-group">
                                            <label className="form-label">
                                                Montante Solicitado ({formatCurrency(config.creditMinValue)} – {formatCurrency(config.creditMaxValue)}) *
                                            </label>
                                            <input
                                                type="number"
                                                step="100"
                                                min={config.creditMinValue}
                                                max={config.creditMaxValue}
                                                className="form-input"
                                                value={requestedAmount}
                                                onChange={(e) => setRequestedAmount(e.target.value)}
                                                required
                                            />
                                        </div>
                                        <div className="form-group">
                                            <label className="form-label">
                                                Prestações ({config.installmentsMinLimit} – {config.installmentsMaxLimit} meses) *
                                            </label>
                                            <input
                                                type="number"
                                                min={config.installmentsMinLimit}
                                                max={config.installmentsMaxLimit}
                                                className="form-input"
                                                value={installments}
                                                onChange={(e) => setInstallments(e.target.value)}
                                                required
                                            />
                                        </div>
                                    </div>

                                    <div className="form-actions">
                                        <button type="submit" className="btn btn-primary">
                                            <FiSliders size={15} />
                                            <span>Calcular e Avançar para Confirmação</span>
                                        </button>
                                    </div>
                                </form>
                            </>
                        )}
                    </div>
                </div>
            ) : (
                simulation && employee && (
                    <div className="card tqm-card">
                        <div className="card-header">
                            <h3 className="card-title">Confirmar Solicitação de Crédito</h3>
                            <span className="badge badge-info">{purposeType}</span>
                        </div>
                        <div className="card-body">
                            <div className="summary-grid" style={{ marginBottom: 20 }}>
                                <div className="summary-item">
                                    <div className="summary-item-label">Cliente / Funcionário</div>
                                    <div className="summary-item-value" style={{ fontSize: 15 }}>{employee.fullName}</div>
                                </div>
                                <div className="summary-item">
                                    <div className="summary-item-label">NUIT / Idade</div>
                                    <div className="summary-item-value" style={{ fontSize: 15 }}>{employee.nuit || nuit} · {employeeAge} anos</div>
                                </div>
                                <div className="summary-item">
                                    <div className="summary-item-label">Salário Líquido</div>
                                    <div className="summary-item-value" style={{ fontSize: 15 }}>{formatCurrency(simulation.netSalary)}</div>
                                </div>
                                <div className="summary-item">
                                    <div className="summary-item-label">Montante Solicitado</div>
                                    <div className="summary-item-value">{formatCurrency(simulation.requestedAmount)}</div>
                                </div>
                                <div className="summary-item">
                                    <div className="summary-item-label">Prestações</div>
                                    <div className="summary-item-value">{simulation.installments} meses</div>
                                </div>
                                <div className="summary-item">
                                    <div className="summary-item-label">Taxa de Juro Mensal</div>
                                    <div className="summary-item-value">{simulation.monthlyInterestRate}%</div>
                                </div>
                                <div className="summary-item">
                                    <div className="summary-item-label">Seguro de Vida</div>
                                    <div className="summary-item-value">{formatCurrency(simulation.lifeInsurance)}</div>
                                </div>
                                <div className="summary-item">
                                    <div className="summary-item-label">Custos Administrativos</div>
                                    <div className="summary-item-value">{formatCurrency(simulation.administrativeCosts)}/mês</div>
                                </div>
                                <div className="summary-item">
                                    <div className="summary-item-label">Prestação Mensal ({simulation.effortRate}%)</div>
                                    <div className="summary-item-value" style={{ color: '#0f4c81' }}>{formatCurrency(simulation.monthlyPayment)}</div>
                                </div>
                                <div className="summary-item">
                                    <div className="summary-item-label">Total a Pagar</div>
                                    <div className="summary-item-value" style={{ color: '#059669' }}>{formatCurrency(simulation.updatedValue)}</div>
                                </div>
                            </div>

                            <div className="form-actions">
                                <button type="button" className="btn btn-secondary" onClick={() => setStep('form')}>
                                    Voltar e Editar
                                </button>
                                <button
                                    type="button"
                                    className="btn btn-success"
                                    disabled={submitting}
                                    onClick={handleConfirmSubmit}
                                >
                                    <FiCheckCircle size={15} />
                                    <span>{submitting ? 'A submeter...' : 'Confirmar Solicitação de Crédito'}</span>
                                </button>
                            </div>
                        </div>
                    </div>
                )
            )}
        </Layout>
    );
};

export default EsistafeRequestCredit;
