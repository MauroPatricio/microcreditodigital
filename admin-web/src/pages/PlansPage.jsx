import React, { useState, useEffect } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import {
  FiCheck,
  FiMinus,
  FiUsers,
  FiFileText,
  FiArrowRight,
  FiArrowLeft,
  FiSun,
  FiMoon,
  FiLock,
  FiPhone,
  FiMail,
  FiCreditCard,
  FiSmartphone,
  FiShield,
  FiHelpCircle,
  FiCheckCircle,
  FiLayers,
  FiActivity
} from 'react-icons/fi';
import api from '../api';
import { useTheme } from '../context/ThemeContext';
import './PlansPage.css';

// Fallback catalog se API não responder
const DEFAULT_FEATURES_CATALOG = [
  { code: 'dashboard', name: 'Painel Principal & Indicadores', category: 'Operacional', description: 'Dashboard operacional com métricas da carteira e alertas' },
  { code: 'clients', name: 'Gestão de Clientes & KYC', category: 'Operacional', description: 'Cadastro completo, BI, NUIT, referências e comprovativos' },
  { code: 'loans', name: 'Empréstimos & Simulações', category: 'Crédito', description: 'Simulador dinâmico, plano de amortização e aprovação' },
  { code: 'payments', name: 'Cobranças, Pagamentos & Recibos', category: 'Financeiro', description: 'Registo de pagamentos, amortizações e emissão de recibos PDF' },
  { code: 'cashflow', name: 'Fluxo de Caixa & Reconciliação', category: 'Financeiro', description: 'Controlo de capital em caixa, entradas/saídas e fecho' },
  { code: 'contracts', name: 'Modelos & Geração de Contratos', category: 'Jurídico', description: 'Geração de contratos PDF com assinatura digital' },
  { code: 'documents', name: 'Gestão Documental & Pendentes', category: 'Jurídico', description: 'Controlo de garantias, fotos e documentos obrigatórios' },
  { code: 'reports', name: 'Relatórios (Mensal, Trimestral & BdM)', category: 'Compliance', description: 'Exportação nos padrões do Banco de Moçambique e Excel' },
  { code: 'commissions', name: 'Comissões & Performance de Agentes', category: 'Operacional', description: 'Metas comerciais, comissões de gestores e agentes' },
  { code: 'communication', name: 'Central de Comunicação & Agendamentos', category: 'Comunicação', description: 'Mensagens pré-definidas e régua de cobrança programada' },
  { code: 'whatsapp', name: 'Integração & Alertas WhatsApp', category: 'Comunicação', description: 'Envio automático de lembretes e extratos via WhatsApp', isPremiumOnly: true },
  { code: 'sms', name: 'Logs & Notificações SMS', category: 'Comunicação', description: 'Disparo de alertas SMS para clientes em atraso', isPremiumOnly: true },
  { code: 'audit', name: 'Auditoria & Rastreabilidade', category: 'Segurança', description: 'Registo detalhado de todas as alterações feitas no sistema' },
  { code: 'rbac', name: 'Perfis e Permissões Avançadas (RBAC)', category: 'Segurança', description: 'Controlo granular de acessos por utilizador e função' },
  { code: 'mobile_app', name: 'Aplicação Mobile & PWA (Android/iOS)', category: 'Canais Digitais', description: 'Disponibilidade para agentes de campo e clientes via App nativo e PWA instalável Android/iOS', isPremiumOnly: true },
  { code: 'multi_institution', name: 'Multi-Instituição / Filiais', category: 'Expansão', description: 'Gestão de múltiplas empresas ou balcões numa só conta', isPremiumOnly: true },
  { code: 'marketing', name: 'Gestão de Pacotes & Promoções', category: 'Marketing', description: 'Criação de campanhas promocionais, pacotes comerciais de crédito, cupons e bónus', isPremiumOnly: true },
  { code: 'risk_management', name: 'Gestão de Risco & Limites Inteligentes', category: 'Integrações & Recursos Premium', description: 'Avaliação automática de risco por cliente, escalonamento dinâmico e aprovação/ajuste de limites de crédito', isPremiumOnly: true },
  { code: 'esistafe_retention', name: 'Retenção na Fonte (e-SISTAFE)', category: 'Integrações & Recursos Premium', description: 'Integração com a API Gateway do e-SISTAFE para fixação, alteração, cancelamento, consulta e reconciliação de descontos salariais na fonte (FAE)', isPremiumOnly: true }
];

const DEFAULT_PACKAGES = [
  {
    _id: 'pkg-starter',
    name: 'Starter',
    slug: 'starter',
    description: 'Ideal para microcréditos em início de actividade com operação essencial.',
    price: 1700,
    currency: 'MT',
    durationDays: 30,
    badgeColor: '#64748b',
    isFeatured: false,
    limits: { maxUsers: 1, maxClients: 10, maxActiveLoans: 100 },
    features: ['dashboard', 'clients', 'loans', 'payments', 'contracts', 'documents']
  },
  {
    _id: 'pkg-standard',
    name: 'Standard',
    slug: 'standard',
    description: 'Gestão completa web com fluxos de caixa, contratos, relatórios BdM e RBAC.',
    price: 3200,
    currency: 'MT',
    durationDays: 30,
    badgeColor: '#0284c7',
    isFeatured: false,
    limits: { maxUsers: 3, maxClients: 100, maxActiveLoans: 1000 },
    features: ['dashboard', 'clients', 'loans', 'payments', 'cashflow', 'contracts', 'documents', 'reports', 'commissions', 'communication', 'audit', 'rbac']
  },
  {
    _id: 'pkg-premium',
    name: 'Premium',
    slug: 'premium',
    description: 'Suite completa com Retenção na Fonte (e-SISTAFE), Gestão de Risco, Pacotes & Promoções, App Mobile & PWA (iOS/Android), WhatsApp automático, SMS e Multi-Instituição.',
    price: 5000,
    currency: 'MT',
    durationDays: 30,
    badgeColor: '#059669',
    isFeatured: true,
    limits: { maxUsers: 0, maxClients: 0, maxActiveLoans: 0 },
    features: ['dashboard', 'clients', 'loans', 'payments', 'cashflow', 'contracts', 'documents', 'reports', 'commissions', 'communication', 'whatsapp', 'sms', 'audit', 'rbac', 'mobile_app', 'multi_institution', 'marketing', 'risk_management', 'esistafe_retention']
  }
];

const PlansPage = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();

  const [packages, setPackages] = useState(DEFAULT_PACKAGES);
  const [featuresCatalog, setFeaturesCatalog] = useState(DEFAULT_FEATURES_CATALOG);
  const [paymentConfig, setPaymentConfig] = useState(null);
  const [selectedSlug, setSelectedSlug] = useState('standard');
  const [loading, setLoading] = useState(true);

  // Carregar dados oficiais configurados pelo Super Admin
  useEffect(() => {
    const fetchPublicPackages = async () => {
      try {
        const res = await api.get('/subscriptions/public-packages');
        if (res.data.success) {
          if (res.data.data && res.data.data.length > 0) {
            setPackages(res.data.data);
          }
          if (res.data.featuresCatalog && res.data.featuresCatalog.length > 0) {
            setFeaturesCatalog(res.data.featuresCatalog);
          }
          if (res.data.paymentConfig) {
            setPaymentConfig(res.data.paymentConfig);
          }
        }
      } catch (err) {
        console.warn('Usando pacotes pré-definidos do sistema:', err.message);
      } finally {
        setLoading(false);
      }
    };

    fetchPublicPackages();
  }, []);

  // Pre-selecionar pacote vindo da URL (ex: /planos?pacote=premium)
  useEffect(() => {
    const paramPacote = searchParams.get('pacote') || searchParams.get('plan');
    if (paramPacote && packages.some((p) => p.slug === paramPacote.toLowerCase())) {
      setSelectedSlug(paramPacote.toLowerCase());
    } else if (packages.length > 0) {
      // Default to featured or standard or first
      const featured = packages.find((p) => p.isFeatured) || packages.find((p) => p.slug === 'standard') || packages[0];
      setSelectedSlug(featured.slug);
    }
  }, [searchParams, packages]);

  const currentPkg = packages.find((p) => p.slug === selectedSlug) || packages[0] || DEFAULT_PACKAGES[1];

  // Agrupar catálogo de funcionalidades por categoria
  const categories = Array.from(new Set(featuresCatalog.map((f) => f.category || 'Geral')));

  const handleSelectAndRegister = (slug) => {
    navigate(`/register-owner?plan=${slug}`);
  };

  return (
    <div className="plans-page-wrapper">
      {/* Background Orbs */}
      <div className="plans-bg-glow">
        <div className="plans-glow-orb plans-glow-1"></div>
        <div className="plans-glow-orb plans-glow-2"></div>
      </div>

      {/* NAVBAR */}
      <nav className="plans-navbar">
        <div className="plans-navbar-inner">
          <Link to="/" className="plans-brand">
            <div className="brand-icon-wrapper" style={{ width: '38px', height: '38px' }}>
              <span className="brand-letter-icon" style={{ fontSize: '1.25rem' }}>M</span>
            </div>
            <span className="brand-text" style={{ fontSize: '1.25rem' }}>
              Microcrédito<span style={{ color: 'var(--primary, #3b82f6)', marginLeft: '4px' }}>Digital</span>
            </span>
          </Link>

          <div className="plans-nav-actions">
            <Link to="/" className="plans-back-btn">
              <FiArrowLeft /> Início
            </Link>

            <button className="btn-theme-toggle" onClick={toggleTheme} title="Alternar Tema">
              {theme === 'dark' ? <FiSun /> : <FiMoon />}
            </button>

            <Link to="/login" className="btn-secondary-outline" style={{ padding: '0.55rem 1rem', fontSize: '0.88rem' }}>
              <FiLock /> Painel Login
            </Link>

            <Link to={`/register-owner?plan=${selectedSlug}`} className="btn-primary-gradient" style={{ padding: '0.55rem 1.2rem', fontSize: '0.88rem' }}>
              Aderir Agora
            </Link>
          </div>
        </div>
      </nav>

      {/* MAIN CONTAINER */}
      <div className="plans-container">
        {/* HEADER */}
        <header className="plans-header">
          <div className="plans-badge">
            <FiShield /> Transparência & Governança Oficial
          </div>
          <h1 className="plans-title">Planos de Subscrição da Plataforma</h1>
          <p className="plans-subtitle">
            Conheça todos os detalhes operacionais, limites de utilizadores e ferramentas incluídas nos pacotes configurados pelo Super Administrador da <strong>Microcrédito Digital</strong>.
          </p>

          <div className="superadmin-info-pill">
            <FiCheckCircle /> Pacotes e limites oficiais parametrizados em tempo real pelo Superadmin Nhiquela
          </div>
        </header>

        {/* PACKAGE SELECTOR TABS */}
        <div className="plans-tabs-wrapper">
          {packages.map((pkg) => {
            const isSelected = pkg.slug === selectedSlug;
            return (
              <button
                key={pkg.slug}
                className={`plans-tab-btn ${isSelected ? 'active' : ''}`}
                onClick={() => setSelectedSlug(pkg.slug)}
              >
                <span>{pkg.name}</span>
                {pkg.isFeatured && <span className="tab-badge">Destaque</span>}
                <span style={{ fontSize: '0.85rem', opacity: 0.8 }}>
                  ({Number(pkg.price).toLocaleString()} {pkg.currency || 'MT'})
                </span>
              </button>
            );
          })}
        </div>

        {/* SELECTED PACKAGE CARD (DETAILED VIEW) */}
        {currentPkg && (
          <div className="selected-pkg-card">
            <div className="selected-pkg-header">
              <div className="pkg-title-area">
                <h2>
                  Pacote {currentPkg.name}
                  <span
                    style={{
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      padding: '0.25rem 0.75rem',
                      borderRadius: '9999px',
                      backgroundColor: currentPkg.badgeColor || '#0284c7',
                      color: '#ffffff',
                      textTransform: 'uppercase'
                    }}
                  >
                    {currentPkg.isFeatured ? 'Recomendado' : 'Oficial'}
                  </span>
                </h2>
                <p>{currentPkg.description || 'Configuração otimizada para instituições de microcrédito em Moçambique.'}</p>
              </div>

              <div className="pkg-price-area">
                <div className="pkg-price-value">
                  {Number(currentPkg.price).toLocaleString()} <span style={{ fontSize: '1.2rem', fontWeight: 600 }}>{currentPkg.currency || 'MT'}</span>
                </div>
                <div className="pkg-price-cycle">
                  Faturação a cada {currentPkg.durationDays || 30} dias
                </div>
              </div>
            </div>

            {/* OPERATIONAL LIMITS */}
            <div className="pkg-limits-grid">
              <div className="pkg-limit-box">
                <div className="limit-icon-circle">
                  <FiUsers />
                </div>
                <div>
                  <div className="limit-info-title">Utilizadores Permitidos</div>
                  <div className="limit-info-value">
                    {currentPkg.limits?.maxUsers === 0 ? 'Ilimitados' : `Até ${currentPkg.limits?.maxUsers || 1} Utilizador(es)`}
                  </div>
                </div>
              </div>

              <div className="pkg-limit-box">
                <div className="limit-icon-circle" style={{ background: 'rgba(16, 185, 129, 0.12)', color: '#34d399' }}>
                  <FiFileText />
                </div>
                <div>
                  <div className="limit-info-title">Carteira de Clientes</div>
                  <div className="limit-info-value">
                    {currentPkg.limits?.maxClients === 0 ? 'Ilimitados' : `Até ${currentPkg.limits?.maxClients || 100} Clientes`}
                  </div>
                </div>
              </div>

              <div className="pkg-limit-box">
                <div className="limit-icon-circle" style={{ background: 'rgba(245, 158, 11, 0.12)', color: '#fbbf24' }}>
                  <FiCreditCard />
                </div>
                <div>
                  <div className="limit-info-title">Contratos Ativos</div>
                  <div className="limit-info-value">
                    {currentPkg.limits?.maxActiveLoans === 0 ? 'Ilimitados' : `Até ${currentPkg.limits?.maxActiveLoans || 100} Empréstimos`}
                  </div>
                </div>
              </div>

              <div className="pkg-limit-box">
                <div className="limit-icon-circle" style={{ background: 'rgba(168, 85, 247, 0.12)', color: '#c084fc' }}>
                  <FiShield />
                </div>
                <div>
                  <div className="limit-info-title">Suporte Técnico</div>
                  <div className="limit-info-value">
                    {currentPkg.slug === 'premium' ? 'Prioritário 24/7' : 'Suporte Padrão'}
                  </div>
                </div>
              </div>
            </div>

            {/* FEATURES BY CATEGORY */}
            <div className="pkg-features-section">
              <h3 className="pkg-features-title">
                <FiLayers /> Funcionalidades Incluídas no Pacote {currentPkg.name}
              </h3>

              <div className="features-category-grid">
                {categories.map((cat) => {
                  const itemsInCat = featuresCatalog.filter((f) => f.category === cat);
                  if (itemsInCat.length === 0) return null;

                  return (
                    <div key={cat} className="feature-category-card">
                      <div className="category-name">{cat}</div>
                      <div className="feature-items-list">
                        {itemsInCat.map((feat) => {
                          const isIncluded = currentPkg.features && currentPkg.features.includes(feat.code);
                          return (
                            <div key={feat.code} className="feature-item-row" style={{ opacity: isIncluded ? 1 : 0.45 }}>
                              {isIncluded ? (
                                <FiCheck className="feature-check-icon" />
                              ) : (
                                <FiMinus className="feature-dash-icon" />
                              )}
                              <div>
                                <div className="feature-item-name" style={{ color: isIncluded ? 'var(--text-heading, #ffffff)' : 'var(--text-muted, #94a3b8)', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                  <span>{feat.name}</span>
                                  {feat.isPremiumOnly && (
                                    <span style={{
                                      fontSize: '0.68rem',
                                      fontWeight: 700,
                                      padding: '1px 7px',
                                      borderRadius: '9999px',
                                      background: 'rgba(16, 185, 129, 0.16)',
                                      color: '#10b981',
                                      textTransform: 'uppercase',
                                      letterSpacing: '0.03em'
                                    }}>
                                      Premium
                                    </span>
                                  )}
                                </div>
                                <div className="feature-item-desc">{feat.description}</div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* ACTION CTA BAR */}
            <div className="pkg-cta-bar">
              <div>
                <div style={{ fontWeight: 700, fontSize: '1.1rem', color: 'var(--text-heading, #ffffff)' }}>
                  Pronto para ativar o pacote {currentPkg.name}?
                </div>
                <div style={{ fontSize: '0.88rem', color: 'var(--text-muted, #94a3b8)', marginTop: '0.2rem' }}>
                  O registo é rápido e a ativação é efetuada no próprio dia após envio do comprovativo.
                </div>
              </div>

              <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                <a
                  href="https://wa.me/258853600036?text=Ola%2C%20gostaria%20de%20mais%20informacoes%20sobre%20o%20plano%20da%20Microcredito%20Digital"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-contact-consultant"
                >
                  <FiPhone style={{ color: '#10b981' }} /> Falar no WhatsApp
                </a>

                <button
                  className="btn-select-plan-main"
                  onClick={() => handleSelectAndRegister(currentPkg.slug)}
                >
                  Aderir ao Pacote {currentPkg.name} <FiArrowRight />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* COMPARISON MATRIX SECTION */}
        <section className="comparison-section">
          <div className="comparison-header">
            <span className="plans-badge">Comparação Lado a Lado</span>
            <h2 className="plans-title" style={{ fontSize: '2.2rem' }}>
              Matriz Comparativa de Todos os Pacotes
            </h2>
            <p className="plans-subtitle">
              Veja em detalhe as diferenças entre os planos configurados pelo Superadmin para tomar a melhor decisão para a sua empresa.
            </p>
          </div>

          <div className="comparison-table-wrapper">
            <table className="comparison-table">
              <thead>
                <tr>
                  <th style={{ width: '35%' }}>Funcionalidade / Parâmetro</th>
                  {packages.map((pkg) => (
                    <th key={pkg.slug} className="col-pkg">
                      <div style={{ fontSize: '1.1rem', color: pkg.badgeColor || '#38bdf8' }}>{pkg.name}</div>
                      <div style={{ fontSize: '0.85rem', fontWeight: 500, color: 'var(--text-heading)', marginTop: '0.2rem' }}>
                        {Number(pkg.price).toLocaleString()} {pkg.currency || 'MT'}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {/* LIMITS SECTION */}
                <tr className="row-category-header">
                  <td colSpan={packages.length + 1}>Limites Operacionais</td>
                </tr>
                <tr>
                  <td><strong>Utilizadores Simultâneos</strong></td>
                  {packages.map((pkg) => (
                    <td key={pkg.slug} className="col-pkg">
                      {pkg.limits?.maxUsers === 0 ? 'Ilimitado' : `${pkg.limits?.maxUsers} Utilizador(es)`}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td><strong>Limite de Clientes na Carteira</strong></td>
                  {packages.map((pkg) => (
                    <td key={pkg.slug} className="col-pkg">
                      {pkg.limits?.maxClients === 0 ? 'Ilimitado' : `${pkg.limits?.maxClients} Clientes`}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td><strong>Contratos de Empréstimo Ativos</strong></td>
                  {packages.map((pkg) => (
                    <td key={pkg.slug} className="col-pkg">
                      {pkg.limits?.maxActiveLoans === 0 ? 'Ilimitado' : `${pkg.limits?.maxActiveLoans} Empréstimos`}
                    </td>
                  ))}
                </tr>

                {/* FEATURE ROWS BY CATEGORY */}
                {categories.map((cat) => {
                  const catFeatures = featuresCatalog.filter((f) => f.category === cat);
                  if (catFeatures.length === 0) return null;

                  return (
                    <React.Fragment key={cat}>
                      <tr className="row-category-header">
                        <td colSpan={packages.length + 1}>{cat}</td>
                      </tr>
                      {catFeatures.map((feat) => (
                        <tr key={feat.code}>
                          <td>
                            <div style={{ fontWeight: 600, color: 'var(--text-heading)' }}>{feat.name}</div>
                            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{feat.description}</div>
                          </td>
                          {packages.map((pkg) => {
                            const included = pkg.features && pkg.features.includes(feat.code);
                            return (
                              <td key={pkg.slug} className="col-pkg">
                                {included ? (
                                  <FiCheck className="matrix-check" />
                                ) : (
                                  <span className="matrix-dash">—</span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* PAYMENT ACCOUNTS OFFICIAL INFO */}
        {paymentConfig && paymentConfig.paymentAccounts && paymentConfig.paymentAccounts.length > 0 && (
          <div className="payment-accounts-box">
            <div className="payment-accounts-title">
              <FiCreditCard style={{ color: '#38bdf8' }} /> Contas de Pagamento Oficiais da Nhiquela
            </div>
            <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)' }}>
              Após o registo da instituição, a liquidação do pacote é feita através dos canais oficiais abaixo. Os comprovativos são validados pelo Super Administrador.
            </p>

            <div className="payment-accounts-grid">
              {paymentConfig.paymentAccounts.map((acc, idx) => (
                <div key={acc._id || idx} className="payment-account-item">
                  <h4>{acc.label || acc.bankName || 'Conta de Liquidação'}</h4>
                  {acc.bankName && <p><strong>Instituição / Canal:</strong> {acc.bankName}</p>}
                  {acc.accountHolder && <p><strong>Titular:</strong> {acc.accountHolder}</p>}
                  {acc.accountNumber && <p><strong>Número de Conta:</strong> {acc.accountNumber}</p>}
                  {acc.nib && <p><strong>NIB:</strong> {acc.nib}</p>}
                  {acc.phoneNumber && <p><strong>Contacto M-Pesa:</strong> {acc.phoneNumber}</p>}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* FOOTER CALLOUT */}
        <div className="plans-footer-callout">
          <h3 style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--text-heading, #ffffff)', marginBottom: '0.5rem' }}>
            Precisa de um Pacote Personalizado ou Suporte Dedicado?
          </h3>
          <p style={{ color: 'var(--text-muted, #94a3b8)', maxWidth: '650px', margin: '0 auto 1.5rem auto' }}>
            A equipa da Nhiquela configura planos sob medida para redes de microcrédito, cooperativas de crédito e operadores com grande volume.
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: '1rem', flexWrap: 'wrap' }}>
            <a
              href="mailto:nhiquelaservicos@gmail.com"
              className="btn-secondary-outline"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}
            >
              <FiMail /> Enviar Email
            </a>
            <a
              href="https://wa.me/258853600036"
              target="_blank"
              rel="noopener noreferrer"
              className="btn-primary-gradient"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}
            >
              <FiPhone /> Contactar via WhatsApp
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};

export default PlansPage;

