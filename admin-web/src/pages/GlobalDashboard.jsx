import React, { useState, useEffect } from 'react';
import Layout from '../components/Layout';
import { FiTrendingUp, FiBriefcase, FiAlertCircle, FiCheckCircle, FiGlobe, FiActivity } from 'react-icons/fi';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell, LabelList } from 'recharts';
import api from '../api';

const GlobalDashboard = () => {
    const [stats, setStats] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const fetchGlobalStats = async () => {
            try {
                const response = await api.get('/institutions/stats/global');
                setStats(response.data.data);
            } catch (error) {
                console.error('Erro ao buscar stats globais:', error);
            } finally {
                setLoading(false);
            }
        };
        fetchGlobalStats();
    }, []);

    if (loading) return (
        <Layout>
            <div style={{ height: '80vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--blue-highlight)' }}>
                <div className="loader">Carregando visão global...</div>
            </div>
        </Layout>
    );

    const data = (stats?.institutions || [])
        .filter(inst => inst.isActive !== false && (!inst.status || inst.status === 'Ativa'))
        .map(inst => ({
            name: inst.name,
            value: inst.value || 0
        }));

    const COLORS = ['#38bdf8', '#10b981', '#f59e0b', '#f43f5e', '#a78bfa'];

    const defaultDistribution = [
        { level: 5, label: 'Nível 5 — Muito Confiável', percentage: 0, count: 0, color: '#16A34A' },
        { level: 4, label: 'Nível 4 — Confiável', percentage: 0, count: 0, color: '#2563EB' },
        { level: 3, label: 'Nível 3 — Moderado', percentage: 0, count: 0, color: '#EAB308' },
        { level: 2, label: 'Nível 2 — Arriscado', percentage: 0, count: 0, color: '#F97316' },
        { level: 1, label: 'Nível 1 — Muito Arriscado', percentage: 0, count: 0, color: '#DC2626' }
    ];
    const portfolioDistribution = stats?.portfolioDistribution?.length ? stats.portfolioDistribution : defaultDistribution;
    const paymentMetrics = stats?.paymentMetrics || {};
    const criticalAlerts = stats?.criticalAlerts || { total: 0, overdueCredits: 0, overdueInstallments: 0 };

    const formatMT = (val) => `${new Intl.NumberFormat('pt-MZ', { maximumFractionDigits: 0 }).format(val || 0)} MT`;

    return (
        <Layout>
            <div style={{ padding: '2rem', maxWidth: '1400px', margin: '0 auto', animation: 'fadeIn 0.5s ease-out' }}>
                <header style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-end',
                    marginBottom: '3rem'
                }}>
                    <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.5rem' }}>
                            <div style={{ padding: '0.5rem', background: 'rgba(56, 189, 248, 0.15)', borderRadius: '12px', color: 'var(--blue-highlight)' }}>
                                <FiGlobe size={24} />
                            </div>
                            <h1 style={{ fontSize: '2.4rem', fontWeight: 900, letterSpacing: '-1px' }}>Dashboard Global</h1>
                        </div>
                        <p style={{ color: 'var(--text-muted)', fontSize: '1.1rem' }}>Controle centralizado e métricas agregadas de todas as instituições.</p>
                    </div>
                </header>

                {/* Main Stats Grid */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '2rem', marginBottom: '3rem' }}>
                    <div className="card glass" style={{ padding: '2rem', position: 'relative', overflow: 'hidden' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.5rem' }}>
                            <div style={{ width: '56px', height: '56px', background: 'rgba(56, 189, 248, 0.14)', borderRadius: '16px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.5rem', color: 'var(--blue-highlight)' }}>
                                <FiBriefcase />
                            </div>
                            <div style={{ textAlign: 'right' }}>
                                <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', fontWeight: 600 }}>Instituições Totais</p>
                                <h2 style={{ fontSize: '2.5rem', fontWeight: 900, letterSpacing: '-1px' }}>{stats?.totalInstitutions || 0}</h2>
                            </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.9rem', color: 'var(--success)', fontWeight: 700 }}>
                            <FiTrendingUp /> <span>+{stats?.newInstitutionsThisMonth || 0} este mês</span>
                        </div>
                        {/* Subtle background decoration */}
                        <div style={{ position: 'absolute', bottom: '-20px', right: '-20px', opacity: 0.05, transform: 'rotate(-15deg)' }}>
                            <FiBriefcase size={120} />
                        </div>
                    </div>

                    <div className="card glass" style={{ padding: '2rem', position: 'relative', overflow: 'hidden' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.5rem' }}>
                            <div style={{ width: '56px', height: '56px', background: 'rgba(16, 185, 129, 0.1)', borderRadius: '16px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.5rem', color: 'var(--success)' }}>
                                <FiCheckCircle />
                            </div>
                            <div style={{ textAlign: 'right' }}>
                                <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', fontWeight: 600 }}>Status Operacional</p>
                                <h2 style={{ fontSize: '2.5rem', fontWeight: 900, letterSpacing: '-1px' }}>{stats?.activeInstitutions || 0}</h2>
                            </div>
                        </div>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', padding: '0.4rem 0.8rem', borderRadius: '30px', background: 'rgba(16, 185, 129, 0.15)', color: 'var(--success)', fontSize: '0.75rem', fontWeight: 800, textTransform: 'uppercase' }}>
                            <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--success)', animation: 'pulse 2s infinite' }}></div>
                            Tudo operacional
                        </div>
                        <div style={{ position: 'absolute', bottom: '-20px', right: '-20px', opacity: 0.05, transform: 'rotate(-15deg)' }}>
                            <FiActivity size={120} />
                        </div>
                    </div>

                    <div className="card glass" style={{ padding: '2rem', position: 'relative', overflow: 'hidden' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.5rem' }}>
                            <div style={{ width: '56px', height: '56px', background: 'rgba(239, 68, 68, 0.1)', borderRadius: '16px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.5rem', color: 'var(--danger)' }}>
                                <FiAlertCircle />
                            </div>
                            <div style={{ textAlign: 'right' }}>
                                <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', fontWeight: 600 }}>Alertas Críticos</p>
                                <h2 style={{ fontSize: '2.5rem', fontWeight: 900, letterSpacing: '-1px', color: criticalAlerts.total > 0 ? 'var(--danger)' : 'inherit' }}>{criticalAlerts.total}</h2>
                            </div>
                        </div>
                        <p style={{ fontSize: '0.9rem', color: criticalAlerts.total > 0 ? 'var(--danger)' : 'var(--text-muted)', fontWeight: 500 }}>
                            {criticalAlerts.total > 0
                                ? `${criticalAlerts.overdueCredits} crédito(s) em atraso e ${criticalAlerts.overdueInstallments} prestação(ões) vencida(s)`
                                : 'Nenhuma anomalia detectada no sistema.'}
                        </p>
                        <div style={{ position: 'absolute', bottom: '-20px', right: '-20px', opacity: 0.05, transform: 'rotate(-15deg)' }}>
                            <FiAlertCircle size={120} />
                        </div>
                    </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1.8fr 1.2fr', gap: '2rem' }}>
                    <div className="card glass" style={{ padding: '2.5rem', borderRadius: '24px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '3rem' }}>
                            <div>
                                <h3 style={{ fontSize: '1.5rem', fontWeight: 900, letterSpacing: '-0.5px' }}>Performance por Instituição</h3>
                                <p style={{ color: 'var(--text-muted)' }}>Métricas de adesão e volume financeiro comparado (apenas microcréditos ativos).</p>
                            </div>
                        </div>

                        <div style={{ height: '350px', width: '100%', minWidth: 0 }}>
                            {data.length > 0 ? (
                                <ResponsiveContainer width="100%" height={350} minWidth={0}>
                                    <BarChart data={data} margin={{ top: 28, right: 30, left: 10, bottom: 20 }}>
                                        <defs>
                                            <linearGradient id="barGradient" x1="0" y1="0" x2="0" y2="1">
                                                <stop offset="5%" stopColor="var(--blue-highlight)" stopOpacity={0.9} />
                                                <stop offset="95%" stopColor="var(--blue-highlight)" stopOpacity={0.3} />
                                            </linearGradient>
                                        </defs>
                                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148, 163, 184, 0.16)" />
                                        <XAxis
                                            dataKey="name"
                                            axisLine={false}
                                            tickLine={false}
                                            tick={{ fill: 'var(--text-main)', fontSize: 13, fontWeight: 600 }}
                                            dy={10}
                                        />
                                        <YAxis
                                            width={72}
                                            axisLine={false}
                                            tickLine={false}
                                            tick={{ fill: 'var(--text-main)', fontSize: 13, fontWeight: 600 }}
                                            tickFormatter={(v) => Number(v).toLocaleString('pt-MZ')}
                                        />
                                        <Tooltip
                                            cursor={{ fill: 'rgba(56, 189, 248, 0.08)' }}
                                            content={({ active, payload }) => {
                                                if (active && payload && payload.length) {
                                                    return (
                                                        <div style={{
                                                            background: 'var(--bg-card-solid)',
                                                            border: '1px solid var(--blue-highlight)',
                                                            padding: '0.9rem 1.1rem',
                                                            borderRadius: '12px',
                                                            boxShadow: '0 12px 24px rgba(0, 0, 0, 0.45)'
                                                        }}>
                                                            <p style={{ color: 'var(--text-heading)', fontSize: '0.92rem', fontWeight: 800, margin: '0 0 0.25rem' }}>{payload[0].payload.name}</p>
                                                            <p style={{ color: 'var(--blue-highlight)', fontSize: '1.08rem', fontWeight: 900, margin: 0 }}>Volume: {formatMT(payload[0].value)}</p>
                                                        </div>
                                                    );
                                                }
                                                return null;
                                            }}
                                        />
                                        <Bar dataKey="value" radius={[12, 12, 0, 0]} barSize={40}>
                                            {data.map((entry, index) => (
                                                <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} opacity={0.95} />
                                            ))}
                                            <LabelList dataKey="value" position="top" formatter={(v) => formatMT(v)} style={{ fill: 'var(--text-heading)', fontSize: '12px', fontWeight: 700 }} />
                                        </Bar>
                                    </BarChart>
                                </ResponsiveContainer>
                            ) : (
                                <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: '0.95rem' }}>
                                    Nenhum microcrédito ativo encontrado.
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="card glass" style={{ padding: '2.5rem', borderRadius: '24px' }}>
                        <h3 style={{ fontSize: '1.2rem', fontWeight: 900, marginBottom: '2rem' }}>Distribuição de Carteira</h3>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                            {portfolioDistribution.map((item, idx) => (
                                <div key={item.level || idx}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', marginBottom: '0.5rem' }}>
                                        <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>{item.label}</span>
                                        <span style={{ fontWeight: 800, color: item.color }}>
                                            {item.count} {item.count === 1 ? 'cliente' : 'clientes'} • {item.percentage}%
                                        </span>
                                    </div>
                                    <div style={{ height: '8px', background: 'var(--bg-card-hover)', borderRadius: '4px', overflow: 'hidden' }}>
                                        <div style={{ width: `${item.percentage}%`, height: '100%', background: item.color, borderRadius: '4px', transition: 'width 0.4s ease' }}></div>
                                    </div>
                                </div>
                            ))}
                        </div>

                        <div style={{
                            marginTop: '1.75rem',
                            paddingTop: '1.25rem',
                            borderTop: '1px solid var(--border-light)',
                            display: 'grid',
                            gridTemplateColumns: 'repeat(3, 1fr)',
                            gap: '0.75rem'
                        }}>
                            <div>
                                <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', margin: '0 0 0.25rem' }}>Clientes Avaliados</p>
                                <p style={{ fontSize: '1rem', fontWeight: 800, margin: 0 }}>{paymentMetrics.totalClients || 0}</p>
                            </div>
                            <div>
                                <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', margin: '0 0 0.25rem' }}>Total Pago ({paymentMetrics.collectionRate || 0}%)</p>
                                <p style={{ fontSize: '1rem', fontWeight: 800, color: 'var(--success)', margin: 0 }}>{formatMT(paymentMetrics.totalPaidAmount)}</p>
                            </div>
                            <div>
                                <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', margin: '0 0 0.25rem' }}>Pontualidade</p>
                                <p style={{ fontSize: '1rem', fontWeight: 800, color: 'var(--blue-highlight, #38bdf8)', margin: 0 }}>
                                    {paymentMetrics.onTimePaymentRate !== null && paymentMetrics.onTimePaymentRate !== undefined
                                        ? `${paymentMetrics.onTimePaymentRate}%`
                                        : 'Sem vencimentos'}
                                </p>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <style>{`
                .recharts-wrapper:focus, .recharts-surface:focus { outline: none; }
                @keyframes fadeIn {
                    from { opacity: 0; transform: translateY(10px); }
                    to { opacity: 1; transform: translateY(0); }
                }
                @keyframes pulse {
                    0% { transform: scale(1); opacity: 0.8; }
                    50% { transform: scale(1.5); opacity: 0.3; }
                    100% { transform: scale(1); opacity: 0.8; }
                }
            `}</style>
        </Layout>
    );
};

export default GlobalDashboard;
