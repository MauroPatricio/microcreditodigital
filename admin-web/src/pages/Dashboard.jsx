import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import api from '../api';
import {
    FiUsers, FiTrendingUp, FiAlertCircle,
    FiCheckCircle, FiDollarSign, FiCreditCard, FiBarChart2, FiArrowRight, FiBell
} from 'react-icons/fi';
import NotifyFundsModal from '../components/NotifyFundsModal';
import { AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from 'recharts';

const fmt = (v) => `${new Intl.NumberFormat('pt-MZ').format(v || 0)} MT`;
const fmtNum = (v) => new Intl.NumberFormat('pt-MZ').format(v || 0);

const Dashboard = () => {
    const { user } = useAuth();
    const navigate = useNavigate();
    const now = new Date();
    const [stats, setStats] = useState({
        clients: { total: 0, verified: 0 },
        portfolio: { activeCredits: 0, totalActiveAmount: 0, overdueAmount: 0, par: 0, totalRecovered: 0 },
        performance: { totalRevenue: 0, pendingApprovals: 0, agentPerformance: [] },
        monthly: { creditsIssued: 0, revenue: 0, interestIncome: 0 }
    });
    const [monthlyData, setMonthlyData] = useState(null);
    const [cashSummary, setCashSummary] = useState(null);
    const [portfolioData, setPortfolioData] = useState(null);
    const [revenueData, setRevenueData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [showNotifyFundsModal, setShowNotifyFundsModal] = useState(false);

    const canNotifyFunds = ['owner', 'admin', 'manager', 'financial', 'supervisor'].includes(user?.role);

    useEffect(() => {
        const fetchAll = async () => {
            try {
                const [dashRes, monthlyRes, cashRes, portRes, revRes] = await Promise.allSettled([
                    api.get('/analytics/dashboard'),
                    api.get(`/reports/monthly?month=${now.getMonth() + 1}&year=${now.getFullYear()}`),
                    api.get(`/cashflow/summary?month=${now.getMonth() + 1}&year=${now.getFullYear()}`),
                    api.get('/analytics/portfolio'),
                    api.get('/analytics/revenue?months=6')
                ]);
                if (dashRes.status === 'fulfilled' && dashRes.value.data.success) setStats(dashRes.value.data.data);
                if (monthlyRes.status === 'fulfilled' && monthlyRes.value.data.success) setMonthlyData(monthlyRes.value.data.data);
                if (cashRes.status === 'fulfilled' && cashRes.value.data.success) setCashSummary(cashRes.value.data.data);
                if (portRes.status === 'fulfilled' && portRes.value.data.success) setPortfolioData(portRes.value.data.data);
                
                if (revRes.status === 'fulfilled' && revRes.value.data.success) {
                    const revMap = revRes.value.data.data.revenueByMonth;
                    const chartData = Object.keys(revMap).sort().map(k => {
                        const [year, month] = k.split('-');
                        const monthName = new Date(year, parseInt(month)-1, 1).toLocaleString('pt-MZ', { month: 'short' });
                        return { name: monthName, valor: revMap[k] };
                    });
                    setRevenueData(chartData);
                }
            } catch (error) {
                console.error('Dashboard error', error);
            } finally {
                setLoading(false);
            }
        };
        fetchAll();
    }, []);

    const getIconBg = (color) => {
        if (color === 'var(--success)') return '#d1fae5';
        if (color === 'var(--danger)') return '#fee2e2';
        if (color === 'var(--warning)') return '#fef3c7';
        if (color === '#8b5cf6') return '#ede9fe';
        return '#e0f2fe';
    };

    const StatCard = ({ title, value, icon: Icon, color, subtitle, onClick }) => (
        <div className="kpi-card" style={{ flex: 1, cursor: onClick ? 'pointer' : 'default', transition: 'transform 0.15s, border-color 0.15s' }}
            onClick={onClick}
            onMouseEnter={e => { if (onClick) { e.currentTarget.style.transform = 'translateY(-2px)'; e.currentTarget.style.borderColor = 'var(--primary)'; } }}
            onMouseLeave={e => { if (onClick) { e.currentTarget.style.transform = ''; e.currentTarget.style.borderColor = ''; } }}
        >
            <div style={{ minWidth: 0 }}>
                <div className="kpi-label">{title}</div>
                <div className="kpi-value" style={{ fontSize: '22px' }}>{value}</div>
                <div className="kpi-hint">{subtitle}</div>
            </div>
            <div className="kpi-icon" style={{ background: getIconBg(color), color }}>
                <Icon size={20} />
            </div>
        </div>
    );

    if (loading) return <div style={{ color: 'var(--accent)', padding: '2rem' }}>Carregando métricas...</div>;

    const taxaInadimplencia = monthlyData?.taxaInadimplencia || '0.00';
    const lucroBruto = monthlyData?.lucroBruto || 0;

    return (
        <div>
            <div style={{ marginBottom: '2rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
                <div>
                    <h1 style={{ fontSize: '2rem', fontWeight: 800, marginBottom: '0.5rem', color: 'var(--text-main)' }}>
                        Olá, {user?.name?.split(' ')[0]}!
                    </h1>
                    <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                        Bem-vindo ao painel — <strong style={{ color: 'var(--text-main)' }}>{user?.institution?.name || 'Administração Global'}</strong>
                    </p>
                </div>
                {canNotifyFunds && (
                    <button
                        type="button"
                        onClick={() => setShowNotifyFundsModal(true)}
                        className="btn-primary"
                        style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.5rem',
                            padding: '0.7rem 1.25rem',
                            background: '#10b981',
                            border: 'none',
                            borderRadius: '12px',
                            fontWeight: 700,
                            cursor: 'pointer'
                        }}
                    >
                        <FiBell size={16} /> Notificar Saldo Disponível
                    </button>
                )}
            </div>

            {user?.role === 'super_admin' && (
                <div style={{
                    background: 'rgba(59, 130, 246, 0.12)',
                    border: '1px solid rgba(59, 130, 246, 0.35)',
                    padding: '1rem 1.5rem',
                    borderRadius: '16px',
                    marginBottom: '2rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '1rem'
                }}>
                    <div>
                        <strong style={{ color: 'var(--accent)', fontSize: '0.95rem' }}>Perfil Super Administrador</strong>
                        <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                            Para visualizar a performance unificada e gerir todas as instituições e subscrições, use a visão global.
                        </p>
                    </div>
                    <button onClick={() => navigate('/global-dashboard')} className="btn-primary" style={{ padding: '0.6rem 1.25rem', fontSize: '0.85rem', borderRadius: '12px', fontWeight: 700 }}>
                        Dashboard Global
                    </button>
                </div>
            )}

            {/* KPI Row 1 */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1.25rem', marginBottom: '1.5rem' }}>
                <StatCard
                    title="Dinheiro em Caixa"
                    value={fmt(stats.portfolio.currentBalance)}
                    icon={FiCreditCard}
                    color={stats.portfolio.currentBalance >= 0 ? 'var(--success)' : 'var(--danger)'}
                    subtitle="Disponível para empréstimo"
                    onClick={() => navigate('/cashflow')}
                />
                <StatCard
                    title="Capital em Carteira"
                    value={fmt(stats.portfolio.totalActiveAmount)}
                    icon={FiTrendingUp}
                    color="var(--blue-highlight)"
                    subtitle={`${fmtNum(stats.portfolio.activeCredits)} créditos ativos`}
                    onClick={() => navigate('/loans')}
                />
                <StatCard
                    title="Valor em Atraso"
                    value={fmt(stats.portfolio.overdueAmount)}
                    icon={FiAlertCircle}
                    color="var(--danger)"
                    subtitle="Risco de inadimplência"
                    onClick={() => navigate('/loans')}
                />
                <StatCard
                    title="Taxa de Inadimplência"
                    value={`${stats.performance?.defaultRate || 0}%`}
                    icon={FiBarChart2}
                    color={stats.performance?.defaultRate > 5 ? 'var(--danger)' : 'var(--success)'}
                    subtitle={`${stats.performance?.defaultedCredits || 0} créditos em atraso`}
                    onClick={() => navigate('/loans')}
                />
                <StatCard
                    title="Capital Recuperado"
                    value={fmt(stats.portfolio.totalRecovered)}
                    icon={FiCheckCircle}
                    color="var(--success)"
                    subtitle="Volume total reembolsado"
                />
                <StatCard
                    title="Lucro Acumulado"
                    value={fmt(stats.performance.totalRevenue)}
                    icon={FiDollarSign}
                    color="var(--warning)"
                    subtitle="Juros recebidos global"
                    onClick={() => navigate('/cashflow')}
                />
                <StatCard
                    title="Clientes Ativos"
                    value={fmtNum(stats.clients.total)}
                    icon={FiUsers}
                    color="#8b5cf6"
                    subtitle={`${fmtNum(stats.clients.verified)} verificados`}
                    onClick={() => navigate('/clients')}
                />
            </div>

            {/* Second row */}
            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '1.5rem', marginBottom: '1.5rem' }}>
                {/* Pending Approvals */}
                <div className="card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                        <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text-main)' }}>Solicitações Pendentes</h3>
                        <button onClick={() => navigate('/loans')} style={{ color: 'var(--blue-highlight)', fontSize: '0.82rem', fontWeight: 600, background: 'none', display: 'flex', alignItems: 'center', gap: '0.35rem', cursor: 'pointer', border: 'none' }}>
                            Ver tudo <FiArrowRight size={13} />
                        </button>
                    </div>
                    {stats.performance.pendingApprovals > 0 ? (
                        <div style={{ textAlign: 'center', padding: '1.5rem' }}>
                            <div style={{ fontSize: '2.5rem', color: 'var(--warning)', marginBottom: '1rem' }}><FiAlertCircle /></div>
                            <p style={{ color: 'var(--text-main)' }}>Existem <strong style={{ color: 'var(--blue-highlight)' }}>{stats.performance.pendingApprovals}</strong> pedidos aguardando revisão.</p>
                            <button className="btn-primary" onClick={() => navigate('/loans')} style={{ marginTop: '1rem' }}>Analisar Pedidos</button>
                        </div>
                    ) : (
                        <div style={{ textAlign: 'center', padding: '1.5rem', color: 'var(--text-muted)' }}>
                            <FiCheckCircle style={{ fontSize: '2.5rem', color: 'var(--success)', marginBottom: '1rem' }} />
                            <p>Não há solicitações pendentes.</p>
                        </div>
                    )}
                </div>

                {/* Ranking de Agentes */}
                <div className="card">
                    <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text-main)', marginBottom: '1.5rem' }}>Top Performance: Agentes</h3>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                        {stats.performance.agentPerformance?.length > 0 ? (
                            stats.performance.agentPerformance.map(agent => (
                                <div key={agent._id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <div>
                                        <p style={{ fontWeight: 700, fontSize: '0.88rem' }}>{agent.agentName}</p>
                                        <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{agent.activeLoans} créditos ativos</p>
                                    </div>
                                    <div style={{ textAlign: 'right' }}>
                                        <p style={{ fontWeight: 800, color: 'var(--accent)' }}>{(agent.recoveryRate * 100).toFixed(1)}%</p>
                                        <div style={{ width: '60px', height: '4px', background: 'var(--border)', borderRadius: '2px', marginTop: '0.2rem' }}>
                                            <div style={{ width: `${agent.recoveryRate * 100}%`, height: '100%', background: 'var(--accent)', borderRadius: '2px' }}></div>
                                        </div>
                                    </div>
                                </div>
                            ))
                        ) : (
                            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', textAlign: 'center' }}>Nenhum dado de agente disponível.</p>
                        )}
                    </div>
                </div>

                {/* Gráfico de Produção */}
                <div className="card" style={{ gridColumn: '1 / 2', minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                        <div>
                            <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text-main)' }}>Evolução de Receita</h3>
                            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Receita de juros e capital nos últimos 6 meses</p>
                        </div>
                    </div>
                    <div style={{ height: 300, minHeight: 300, width: '100%', minWidth: 0 }}>
                        <ResponsiveContainer width="99%" height={300} minWidth={1} minHeight={200}>
                            <AreaChart data={revenueData || []}>
                                <defs>
                                    <linearGradient id="colorValor" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="5%" stopColor="#10b981" stopOpacity={0.4}/>
                                        <stop offset="95%" stopColor="#10b981" stopOpacity={0.0}/>
                                    </linearGradient>
                                </defs>
                                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-light)" vertical={false} />
                                <XAxis dataKey="name" stroke="var(--text-muted)" fontSize={12} tickLine={false} axisLine={false} />
                                <YAxis stroke="var(--text-muted)" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(value) => `${value / 1000}k`} />
                                <Tooltip 
                                    contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border-light)', borderRadius: '8px' }}
                                    itemStyle={{ color: 'var(--text-main)', fontWeight: 600 }}
                                />
                                <Area type="monotone" dataKey="valor" stroke="#10b981" strokeWidth={3} fillOpacity={1} fill="url(#colorValor)" />
                            </AreaChart>
                        </ResponsiveContainer>
                    </div>
                </div>

                {/* Gráfico de Portfolio */}
                <div className="card" style={{ gridColumn: '2 / 3', minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                        <div>
                            <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text-main)' }}>Estado do Portfolio</h3>
                            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Distribuição dos créditos ativos</p>
                        </div>
                    </div>
                    <div style={{ height: 300, minHeight: 300, width: '100%', minWidth: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <ResponsiveContainer width="100%" height={300} minWidth={1} minHeight={200}>
                            <PieChart>
                                <Pie
                                    data={[
                                        { name: 'Em dia', value: stats.portfolio.activeCredits },
                                        { name: 'Em atraso', value: stats.portfolio.overdueCredits }
                                    ]}
                                    cx="50%"
                                    cy="50%"
                                    innerRadius={70}
                                    outerRadius={90}
                                    paddingAngle={5}
                                    dataKey="value"
                                >
                                    <Cell key="cell-1" fill="#10b981" />
                                    <Cell key="cell-2" fill="#ef4444" />
                                </Pie>
                                <Tooltip 
                                    contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border-light)', borderRadius: '8px' }}
                                    itemStyle={{ color: 'var(--text-main)', fontWeight: 600 }}
                                />
                                <Legend verticalAlign="bottom" height={36}/>
                            </PieChart>
                        </ResponsiveContainer>
                    </div>
                </div>
            </div>

            {/* KPI: Canais de Transferência nos Desembolsos */}
            <div className="card" style={{ marginBottom: '1.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1.25rem' }}>
                    <div>
                        <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <FiCreditCard style={{ color: 'var(--blue-highlight)' }} /> KPI: Canais de Transferência nos Desembolsos
                        </h3>
                        <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                            Preferência dos clientes por canal (VISA, e-Mola, M-Pesa, mKesh e outros)
                        </p>
                    </div>
                    {stats.topDisbursementChannel && (
                        <div style={{
                            padding: '0.45rem 0.85rem',
                            borderRadius: '999px',
                            background: 'rgba(16, 185, 129, 0.12)',
                            border: '1px solid rgba(16, 185, 129, 0.3)',
                            color: '#10b981',
                            fontSize: '0.8rem',
                            fontWeight: 700
                        }}>
                            Mais utilizado: {stats.topDisbursementChannel.label} ({stats.topDisbursementChannel.percentage}% • {fmtNum(stats.topDisbursementChannel.count)}x)
                        </div>
                    )}
                </div>

                {Array.isArray(stats.disbursementChannels) && stats.disbursementChannels.length > 0 ? (
                    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(260px, 1.3fr) minmax(240px, 1fr)', gap: '1.5rem', alignItems: 'center' }}>
                        <div style={{ height: 240, minHeight: 240, width: '100%', minWidth: 0 }}>
                            <ResponsiveContainer width="100%" height={240} minWidth={1} minHeight={200}>
                                <BarChart data={stats.disbursementChannels} margin={{ top: 10, right: 16, left: 0, bottom: 5 }}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-light)" vertical={false} />
                                    <XAxis dataKey="label" stroke="var(--text-muted)" fontSize={12} tickLine={false} axisLine={false} />
                                    <YAxis allowDecimals={false} stroke="var(--text-muted)" fontSize={12} tickLine={false} axisLine={false} />
                                    <Tooltip
                                        contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border-light)', borderRadius: '8px' }}
                                        formatter={(value, name) => name === 'count' ? [`${value} desembolso(s)`, 'Quantidade'] : [fmt(value), 'Volume']}
                                    />
                                    <Bar dataKey="count" name="Quantidade" radius={[6, 6, 0, 0]} fill="#0284c7" />
                                </BarChart>
                            </ResponsiveContainer>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
                            {stats.disbursementChannels.map((ch) => (
                                <div key={ch.method} style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    padding: '0.65rem 0.9rem',
                                    borderRadius: '10px',
                                    background: 'var(--bg-card-hover)',
                                    border: '1px solid var(--border-light)'
                                }}>
                                    <div>
                                        <p style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--text-main)', margin: 0 }}>{ch.label}</p>
                                        <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', margin: '0.15rem 0 0 0' }}>
                                            {fmtNum(ch.count)} pedido(s) • {ch.percentage}%
                                        </p>
                                    </div>
                                    <div style={{ textAlign: 'right' }}>
                                        <p style={{ fontWeight: 800, fontSize: '0.88rem', color: 'var(--accent)', margin: 0 }}>{fmt(ch.totalAmount)}</p>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                ) : (
                    <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', textAlign: 'center', padding: '1rem 0' }}>
                        Ainda não existem desembolsos registados para apurar os canais de transferência.
                    </p>
                )}
            </div>

            {/* Painel Administrativo de Gestão (Visível para cargos administrativos) */}
            {['owner', 'admin', 'manager', 'supervisor'].includes(user?.role) && stats.adminMetrics && (
                <div style={{ marginTop: '2.5rem', borderTop: '1px solid var(--border-light)', paddingTop: '2rem' }}>
                    <h2 style={{ fontSize: '1.4rem', fontWeight: 800, marginBottom: '1.5rem', color: 'var(--text-main)' }}>
                        Painel de Administração & Recursos
                    </h2>
                    
                    {/* Indicadores Administrativos */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1.25rem', marginBottom: '2rem' }}>
                        <div className="card" style={{ background: 'var(--bg-card-hover)' }}>
                            <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem', fontWeight: 600, textTransform: 'uppercase' }}>Utilizadores Gerais</span>
                            <div style={{ fontSize: '1.6rem', fontWeight: 800, marginTop: '0.5rem', color: 'var(--text-main)' }}>{stats.adminMetrics.totalUsers}</div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>{stats.adminMetrics.activeUsers} utilizadores ativos</div>
                        </div>
                        <div className="card" style={{ background: 'var(--bg-card-hover)' }}>
                            <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem', fontWeight: 600, textTransform: 'uppercase' }}>Agentes Ativos</span>
                            <div style={{ fontSize: '1.6rem', fontWeight: 800, marginTop: '0.5rem', color: 'var(--accent)' }}>{stats.adminMetrics.activeAgents}</div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>Operando no terreno</div>
                        </div>
                        <div className="card" style={{ background: 'var(--bg-card-hover)' }}>
                            <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem', fontWeight: 600, textTransform: 'uppercase' }}>Representantes Ativos</span>
                            <div style={{ fontSize: '1.6rem', fontWeight: 800, marginTop: '0.5rem', color: '#10b981' }}>{stats.adminMetrics.activeRepresentatives}</div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>Gerindo carteiras comerciais</div>
                        </div>
                        <div className="card" style={{ background: 'var(--bg-card-hover)' }}>
                            <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem', fontWeight: 600, textTransform: 'uppercase' }}>Novos Clientes (Mês)</span>
                            <div style={{ fontSize: '1.6rem', fontWeight: 800, marginTop: '0.5rem', color: '#3b82f6' }}>{stats.adminMetrics.newClients}</div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>Registados este mês</div>
                        </div>
                    </div>

                    {/* Produção por Agente e Representante */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(350px, 1fr))', gap: '1.5rem', marginBottom: '1.5rem' }}>
                        {/* Produção por Agente */}
                        <div className="card">
                            <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text-main)', marginBottom: '1.25rem' }}>Produção por Agente (Volume de Crédito)</h3>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                                {stats.adminMetrics.agentProduction?.length > 0 ? (
                                    stats.adminMetrics.agentProduction.map((agent, i) => (
                                        <div key={agent._id || i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-light)', paddingBottom: '0.5rem' }}>
                                            <div>
                                                <p style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--text-main)' }}>{agent.name || 'Agente Sem Nome'}</p>
                                                <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>ID: {agent._id}</p>
                                            </div>
                                            <div style={{ textAlign: 'right' }}>
                                                <p style={{ fontWeight: 800, color: 'var(--accent)' }}>{fmt(agent.total)}</p>
                                            </div>
                                        </div>
                                    ))
                                ) : (
                                    <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', textAlign: 'center' }}>Nenhum registo de produção de agentes.</p>
                                )}
                            </div>
                        </div>

                        {/* Produção por Representante */}
                        <div className="card">
                            <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text-main)', marginBottom: '1.25rem' }}>Produção por Representante</h3>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                                {stats.adminMetrics.representativeProduction?.length > 0 ? (
                                    stats.adminMetrics.representativeProduction.map((rep, i) => (
                                        <div key={rep._id || i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-light)', paddingBottom: '0.5rem' }}>
                                            <div>
                                                <p style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--text-main)' }}>{rep.name || 'Representante Sem Nome'}</p>
                                                <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>ID: {rep._id}</p>
                                            </div>
                                            <div style={{ textAlign: 'right' }}>
                                                <p style={{ fontWeight: 800, color: '#10b981' }}>{fmt(rep.total)}</p>
                                            </div>
                                        </div>
                                    ))
                                ) : (
                                    <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', textAlign: 'center' }}>Nenhum registo de produção de representantes.</p>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            )}
            <NotifyFundsModal
                isOpen={showNotifyFundsModal}
                onClose={() => setShowNotifyFundsModal(false)}
                currentBalance={stats?.portfolio?.currentBalance}
                institutionName={user?.activeInstitution?.name || user?.institution?.name}
            />
        </div>
    );
};

export default Dashboard;
