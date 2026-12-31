import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import Layout from '../components/Layout';
import api from '../api';
import { FiSearch, FiUserPlus, FiMoreVertical, FiCheckCircle, FiXCircle, FiArrowRight } from 'react-icons/fi';
import { Link } from 'react-router-dom';
import ConfidenceIndicator from '../components/ConfidenceIndicator';

const ClientList = () => {
    const [clients, setClients] = useState([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');

    useEffect(() => {
        const fetchClients = async () => {
            try {
                const res = await api.get('/clients', { params: { search: searchTerm } });
                if (res.data.success) {
                    setClients(res.data.data.clients);
                }
            } catch (error) {
                console.error("Error fetching clients", error);
            } finally {
                setLoading(false);
            }
        };

        const timer = setTimeout(() => {
            fetchClients();
        }, 300);

        const handleRealtime = (e) => {
            const eventType = e?.detail?.eventType;
            if (!eventType || ['client_registered', 'document_submitted'].includes(eventType)) {
                fetchClients();
            }
        };
        window.addEventListener('nhiquela:realtime', handleRealtime);

        return () => {
            clearTimeout(timer);
            window.removeEventListener('nhiquela:realtime', handleRealtime);
        };
    }, [searchTerm]);

    return (
        <Layout>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
                <div>
                    <h1 style={{ fontSize: '1.8rem', fontWeight: 800 }}>Gestão de Clientes</h1>
                    <p style={{ color: 'var(--text-muted)' }}>Visualize e gerencie todos os clientes da instituição.</p>
                </div>
                <Link to="/clients/new">
                    <button className="btn-primary" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <FiUserPlus /> Novo Cliente
                    </button>
                </Link>
            </div>

            <div className="card" style={{ padding: '0' }}>
                <div style={{ padding: '1.5rem', borderBottom: '1px solid var(--border-light)', position: 'relative' }}>
                    <FiSearch style={{ position: 'absolute', left: '2.5rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                    <input
                        type="text"
                        placeholder="Buscar por nome, email ou telefone..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        style={{
                            width: '100%',
                            padding: '0.75rem 1rem 0.75rem 2.8rem',
                            background: 'var(--bg-main)',
                            border: '1px solid var(--border-light)',
                            borderRadius: '12px',
                            color: 'var(--text-main)'
                        }}
                    />
                </div>

                <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                        <thead>
                            <tr style={{ background: 'var(--bg-main)' }}>
                                <th style={{ padding: '1rem 1.5rem', color: 'var(--text-muted)', fontWeight: 600, fontSize: '0.85rem' }}>CLIENTE</th>
                                <th style={{ padding: '1rem 1.5rem', color: 'var(--text-muted)', fontWeight: 600, fontSize: '0.85rem' }}>STATUS</th>
                                <th style={{ padding: '1rem 1.5rem', color: 'var(--text-muted)', fontWeight: 600, fontSize: '0.85rem' }}>NÍVEL DE CONFIANÇA</th>
                                <th style={{ padding: '1rem 1.5rem', color: 'var(--text-muted)', fontWeight: 600, fontSize: '0.85rem' }}>DATA CADASTRO</th>
                                <th style={{ padding: '1rem 1.5rem', textAlign: 'right' }}></th>
                            </tr>
                        </thead>
                        <tbody>
                            {loading ? (
                                <tr>
                                    <td colSpan="5" style={{ padding: '3rem', textAlign: 'center', color: 'var(--accent)' }}>Carregando clientes...</td>
                                </tr>
                            ) : clients.length > 0 ? (
                                clients.map(client => (
                                    <tr key={client._id} style={{ borderBottom: '1px solid var(--border-light)', transition: 'var(--transition)' }}>
                                        <td style={{ padding: '1rem 1.5rem' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                                <div style={{
                                                    width: '36px', height: '36px', borderRadius: '10px', background: 'var(--primary-light)',
                                                    display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700
                                                }}>{client.name.charAt(0)}</div>
                                                <div>
                                                    <p style={{ fontWeight: 600, fontSize: '0.95rem' }}>{client.name}</p>
                                                    <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{client.phone}</p>
                                                </div>
                                            </div>
                                        </td>
                                        <td style={{ padding: '1rem 1.5rem' }}>
                                            {client.isVerified ? (
                                                <span style={{
                                                    display: 'inline-flex', alignItems: 'center', gap: '0.25rem', padding: '0.25rem 0.6rem',
                                                    borderRadius: '6px', background: 'rgba(16, 185, 129, 0.1)', color: 'var(--success)', fontSize: '0.75rem', fontWeight: 600
                                                }}><FiCheckCircle /> Verificado</span>
                                            ) : (
                                                <span style={{
                                                    display: 'inline-flex', alignItems: 'center', gap: '0.25rem', padding: '0.25rem 0.6rem',
                                                    borderRadius: '6px', background: 'rgba(239, 68, 68, 0.1)', color: 'var(--danger)', fontSize: '0.75rem', fontWeight: 600
                                                }}><FiXCircle /> Pendente</span>
                                            )}
                                        </td>
                                        <td style={{ padding: '1rem 1.5rem', minWidth: '180px' }}>
                                            <ConfidenceIndicator
                                                level={client.confidenceAnalysis?.level || 3}
                                                label={client.confidenceAnalysis?.label}
                                                percentage={client.confidenceAnalysis?.percentage || 50}
                                                showScore={false}
                                            />
                                        </td>
                                        <td style={{ padding: '1rem 1.5rem', fontSize: '0.9rem', color: 'var(--text-muted)' }}>
                                            {new Date(client.createdAt).toLocaleDateString('pt-MZ')}
                                        </td>
                                        <td style={{ padding: '1rem 1.5rem', textAlign: 'right' }}>
                                            <Link to={`/clients/${client._id}`} style={{ color: '#38bdf8', textDecoration: 'none', fontSize: '0.85rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.25rem' }}>Ver Detalhes <FiArrowRight /></Link>
                                        </td>
                                    </tr>
                                ))
                            ) : (
                                <tr>
                                    <td colSpan="5" style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>Nenhum cliente encontrado.</td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </Layout>
    );
};

export default ClientList;
