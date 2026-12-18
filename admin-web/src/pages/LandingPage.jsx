import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../api';
import { useTheme } from '../context/ThemeContext';
import {
  FiArrowRight,
  FiCheckCircle,
  FiShield,
  FiSmartphone,
  FiCreditCard,
  FiPieChart,
  FiZap,
  FiUsers,
  FiLock,
  FiChevronDown,
  FiMail,
  FiPhone,
  FiMapPin,
  FiDownload,
  FiActivity,
  FiTrendingUp,
  FiCheck,
  FiHelpCircle,
  FiStar,
  FiSun,
  FiMoon,
  FiX,
  FiClock,
  FiSend,
  FiSliders,
  FiBriefcase,
  FiFileText,
  FiBell,
  FiAward,
  FiCpu,
  FiMenu,
  FiExternalLink,
  FiCopy
} from 'react-icons/fi';
import './LandingPage.css';

const CLIENT_PWA_URL = 'https://cliente.gestaomodernaonline.com/';

export default function LandingPage() {
  const { theme, toggleTheme, setTheme } = useTheme();
  const navigate = useNavigate();

  useEffect(() => {
    setTheme('dark', false);
  }, []);

  // Mobile Menu state
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Credit Simulator State
  const [simAmount, setSimAmount] = useState(25000); // 25.000 MT default
  const [simMonths, setSimMonths] = useState(6); // 6 meses default
  const [simRate, setSimRate] = useState(4.5); // 4.5% taxa mensal por defeito

  // Calculate Loan Details
  const totalInterest = (simAmount * (simRate / 100) * simMonths);
  const totalRepayment = simAmount + totalInterest;
  const monthlyInstallment = totalRepayment / simMonths;

  // Pricing Toggle (Monthly vs Annual)
  const [billingPeriod, setBillingPeriod] = useState('monthly'); // 'monthly' | 'annual'

  // FAQ Accordion State
  const [openFaq, setOpenFaq] = useState(null);
  const toggleFaq = (index) => {
    setOpenFaq(openFaq === index ? null : index);
  };

  // Pacotes definidos pelo Superadmin
  const [landingPackages, setLandingPackages] = useState([
    {
      name: 'Starter',
      slug: 'starter',
      description: 'Ideal para microcréditos em início de actividade com operação essencial.',
      price: 1700,
      currency: 'MT',
      isFeatured: false,
      limits: { maxUsers: 1, maxClients: 10, maxActiveLoans: 100 },
      features: ['dashboard', 'clients', 'loans', 'payments', 'contracts', 'documents']
    },
    {
      name: 'Standard',
      slug: 'standard',
      description: 'Gestão completa web com fluxos de caixa, contratos, relatórios BdM e RBAC.',
      price: 3200,
      currency: 'MT',
      isFeatured: false,
      limits: { maxUsers: 3, maxClients: 100, maxActiveLoans: 1000 },
      features: ['dashboard', 'clients', 'loans', 'payments', 'cashflow', 'contracts', 'documents', 'reports', 'commissions', 'communication', 'audit', 'rbac']
    },
    {
      name: 'Premium',
      slug: 'premium',
      description: 'Suite completa com Retenção na Fonte (e-SISTAFE), Gestão de Risco, Pacotes & Promoções, App Mobile & PWA (iOS/Android), WhatsApp automático e Multi-Instituição.',
      price: 5000,
      currency: 'MT',
      isFeatured: true,
      limits: { maxUsers: 0, maxClients: 0, maxActiveLoans: 0 },
      features: [
        'dashboard', 'clients', 'loans', 'payments', 'cashflow', 'contracts', 'documents',
        'reports', 'commissions', 'communication', 'whatsapp', 'sms', 'audit', 'rbac',
        'mobile_app', 'multi_institution', 'marketing', 'risk_management', 'esistafe_retention'
      ]
    }
  ]);

  const featureNamesMap = {
    dashboard: 'Painel Principal & Métricas',
    clients: 'Gestão de Clientes & KYC',
    loans: 'Empréstimos & Simulação',
    payments: 'Cobranças & Recibos PDF',
    cashflow: 'Fluxo de Caixa & Tesouraria',
    contracts: 'Contratos com Assinatura Digital',
    documents: 'Validação Documental',
    reports: 'Relatórios BdM & Mensal',
    commissions: 'Comissões de Agentes',
    communication: 'Central de Notificações',
    whatsapp: 'Lembretes WhatsApp Automáticos',
    sms: 'Notificações SMS',
    audit: 'Auditoria & Logs de Segurança',
    rbac: 'Perfis & Permissões RBAC',
    mobile_app: 'Aplicação Mobile & PWA (iOS & Android)',
    multi_institution: 'Multi-Instituição & Filiais',
    marketing: 'Gestão de Pacotes & Promoções',
    risk_management: 'Gestão de Risco & Limites Inteligentes',
    esistafe_retention: 'Retenção na Fonte (e-SISTAFE)'
  };

  useEffect(() => {
    const loadPackages = async () => {
      try {
        const res = await api.get('/subscriptions/public-packages');
        if (res.data.success && res.data.data && res.data.data.length > 0) {
          setLandingPackages(res.data.data);
        }
      } catch (err) {
        console.warn('Usando pacotes locais de demonstração');
      }
    };
    loadPackages();
  }, []);

  // Modals
  const [showAppModal, setShowAppModal] = useState(false);
  const [showDemoModal, setShowDemoModal] = useState(false);
  const [copiedAppLink, setCopiedAppLink] = useState(false);

  const handleCopyPwaLink = () => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(CLIENT_PWA_URL).then(() => {
        setCopiedAppLink(true);
        setTimeout(() => setCopiedAppLink(false), 2500);
      }).catch(() => {});
    }
  };

  // Lead Form state
  const [leadEmail, setLeadEmail] = useState('');
  const [leadSubmitted, setLeadSubmitted] = useState(false);

  const handleLeadSubmit = (e) => {
    e.preventDefault();
    if (leadEmail) {
      setLeadSubmitted(true);
      setTimeout(() => {
        setLeadSubmitted(false);
        setLeadEmail('');
      }, 4000);
    }
  };

  // Format currency in Meticais (MT)
  const formatMT = (val) => {
    return new Intl.NumberFormat('pt-MZ', { style: 'currency', currency: 'MZN', maximumFractionDigits: 0 })
      .format(val)
      .replace('MZN', 'MT');
  };

  return (
    <div className="landing-container">
      {/* Background Ambient Glowing Orbs */}
      <div className="landing-ambient-bg">
        <div className="glow-orb glow-orb-1"></div>
        <div className="glow-orb glow-orb-2"></div>
        <div className="glow-orb glow-orb-3"></div>
      </div>

      {/* NAVBAR */}
      <nav className="landing-navbar">
        <div className="navbar-inner">
          <Link to="/" className="landing-brand">
            <div className="brand-icon-wrapper">
              <span className="brand-letter-icon">M</span>
            </div>
            <span className="brand-text">
              Microcrédito<span style={{ color: 'var(--primary)', marginLeft: '4px' }}>Digital</span>
            </span>
            <span className="brand-badge">MOÇAMBIQUE</span>
          </Link>

          <ul className={`nav-menu ${mobileMenuOpen ? 'active' : ''}`}>
            <li><a href="#simulador" className="nav-link">Simulador</a></li>
            <li><a href="#como-funciona" className="nav-link">Como Funciona</a></li>
            <li><a href="#planos" className="nav-link">Planos</a></li>
            <li><a href="#faq" className="nav-link">FAQ</a></li>
          </ul>

          <div className="nav-actions">
            <button className="btn-theme-toggle" onClick={toggleTheme} title="Alternar Tema">
              {theme === 'dark' ? <FiSun /> : <FiMoon />}
            </button>

            <Link to="/login" className="btn-secondary-outline">
              <FiLock /> Painel Login
            </Link>

            <button className="btn-primary-gradient" onClick={() => setShowDemoModal(true)}>
              Criar Conta <FiArrowRight />
            </button>

            <button
              className="mobile-nav-toggle"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-label="Abrir Menu"
            >
              {mobileMenuOpen ? <FiX /> : <FiMenu />}
            </button>
          </div>
        </div>
      </nav>

      {/* HERO SECTION */}
      <header className="hero-section">
        <div className="hero-grid">
          <div className="hero-content">
            <div className="hero-tag">
              <span className="hero-tag-pulse"></span>
              Microcrédito Digital
            </div>

            <h1 className="hero-title">
              Conceda, Gerencie e Cobre Créditos <span className="gradient-text">100% Digitalmente</span>
            </h1>

            <p className="hero-subtitle">
              A plataforma inteligente para instituições financeiras, cooperativas, ONGs e Fintechs.
              Automatize todo o ciclo do crédito — do cadastro inteligente à recuperação via M-Pesa & e-Mola.
            </p>

            <div className="hero-cta-group">
              <a href="#simulador" className="btn-primary-gradient" style={{ padding: '0.85rem 1.8rem', fontSize: '1rem' }}>
                <FiSliders /> Simular Crédito Agora
              </a>

              <button className="btn-secondary-outline" style={{ padding: '0.85rem 1.6rem', fontSize: '1rem' }} onClick={() => setShowAppModal(true)}>
                <FiSmartphone /> Baixar App Cliente
              </button>
            </div>

            <div className="hero-trust-row">
              <div className="trust-item">
                <FiCheckCircle className="trust-icon" /> +45% Retorno na Cobrança
              </div>
              <div className="trust-item">
                <FiShield className="trust-icon" /> Encriptação de Nível Bancário
              </div>
              <div className="trust-item">
                <FiZap className="trust-icon" /> Aprovações em Mínimos Minutos
              </div>
            </div>
          </div>

          {/* HERO DYNAMIC INTERACTIVE CARD */}
          <div className="hero-preview-wrapper">
            <div className="hero-preview-card">
              <div className="preview-header">
                <div className="preview-user-info">
                  <div className="avatar-badge">MP</div>
                  <div>
                    <div style={{ fontWeight: 700, color: 'var(--text-heading)', fontSize: '0.95rem' }}>
                      Solicitação #CR-8942
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      Cliente: Mateus Patricio (Maputo)
                    </div>
                  </div>
                </div>
                <span className="preview-status-pill">✓ Aprovado via Score IA</span>
              </div>

              <div className="preview-stats-grid">
                <div className="preview-stat-box">
                  <div className="preview-stat-label">Valor Aprovado</div>
                  <div className="preview-stat-value">50.000 MT</div>
                </div>
                <div className="preview-stat-box">
                  <div className="preview-stat-label">Prazo Escolhido</div>
                  <div className="preview-stat-value">12 Meses</div>
                </div>
              </div>

              <div className="preview-chart-mockup">
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  <span>Evolução da Carteira & Recups</span>
                  <span style={{ color: '#10b981', fontWeight: 600 }}>+98.4% Pontual</span>
                </div>
                <div className="chart-bar-row">
                  <div className="chart-bar" style={{ height: '40%' }}></div>
                  <div className="chart-bar" style={{ height: '60%' }}></div>
                  <div className="chart-bar" style={{ height: '75%' }}></div>
                  <div className="chart-bar" style={{ height: '55%' }}></div>
                  <div className="chart-bar active" style={{ height: '95%' }}></div>
                  <div className="chart-bar" style={{ height: '80%' }}></div>
                </div>
              </div>

              <div className="preview-disbursement-row">
                <span><FiCreditCard className="preview-disbursement-icon" /> Canal Desembolso:</span>
                <span className="preview-disbursement-val">M-Pesa Automático</span>
              </div>
            </div>

            {/* Floating Notification */}
            <div className="floating-notif-card">
              <div className="floating-notif-icon">
                <FiBell />
              </div>
              <div>
                <div className="floating-notif-title">
                  Pagamento Recebido!
                </div>
                <div className="floating-notif-sub">
                  4.850 MT via e-Mola · Contrato #9812
                </div>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* CREDIT SIMULATOR SECTION */}
      <section id="simulador" className="section-wrapper">
        <div className="section-header">
          <span className="section-badge">Calculadora Inteligente</span>
          <h2 className="section-title">Simule o Seu Microcrédito</h2>
          <p className="section-subtitle">
            Transparência total. Veja exatamente o valor da parcela, juros acumulados e prazo de reembolso em tempo real.
          </p>
        </div>

        <div className="simulator-card">
          <div className="simulator-controls">
            {/* Slider 1: Amount */}
            <div className="sim-group">
              <div className="sim-label-row">
                <span className="sim-label">Montante Solicitado</span>
                <span className="sim-value-badge">{formatMT(simAmount)}</span>
              </div>
              <input
                type="range"
                min="1000"
                max="250000"
                step="1000"
                value={simAmount}
                onChange={(e) => setSimAmount(Number(e.target.value))}
                className="sim-slider"
              />
              <div className="sim-pills-row">
                {[5000, 15000, 50000, 100000, 200000].map((preset) => (
                  <button
                    key={preset}
                    className={`sim-pill ${simAmount === preset ? 'active' : ''}`}
                    onClick={() => setSimAmount(preset)}
                  >
                    {formatMT(preset)}
                  </button>
                ))}
              </div>
            </div>

            {/* Slider 2: Term in Months */}
            <div className="sim-group">
              <div className="sim-label-row">
                <span className="sim-label">Prazo de Reembolso</span>
                <span className="sim-value-badge">{simMonths} {simMonths === 1 ? 'Mês' : 'Meses'}</span>
              </div>
              <input
                type="range"
                min="1"
                max="24"
                step="1"
                value={simMonths}
                onChange={(e) => setSimMonths(Number(e.target.value))}
                className="sim-slider"
              />
              <div className="sim-pills-row">
                {[1, 3, 6, 12, 18, 24].map((m) => (
                  <button
                    key={m}
                    className={`sim-pill ${simMonths === m ? 'active' : ''}`}
                    onClick={() => setSimMonths(m)}
                  >
                    {m} {m === 1 ? 'mês' : 'meses'}
                  </button>
                ))}
              </div>
            </div>

            {/* Select Interest Tier */}
            <div className="sim-group">
              <span className="sim-label">Plano de Taxa de Juros</span>
              <div className="sim-pills-row" style={{ marginTop: '0.5rem' }}>
                <button
                  className={`sim-pill ${simRate === 3.5 ? 'active' : ''}`}
                  onClick={() => setSimRate(3.5)}
                >
                  3.5% (Preferencial)
                </button>
                <button
                  className={`sim-pill ${simRate === 4.5 ? 'active' : ''}`}
                  onClick={() => setSimRate(4.5)}
                >
                  4.5% (Padrão)
                </button>
                <button
                  className={`sim-pill ${simRate === 6.0 ? 'active' : ''}`}
                  onClick={() => setSimRate(6.0)}
                >
                  6.0% (Flexível)
                </button>
              </div>
            </div>
          </div>

          {/* Summary Box */}
          <div className="simulator-summary">
            <h3 className="summary-title">Resumo da Simulação</h3>

            <div className="summary-item">
              <span className="summary-item-label">Capital Inicial:</span>
              <span className="summary-item-val">{formatMT(simAmount)}</span>
            </div>

            <div className="summary-item">
              <span className="summary-item-label">Taxa Mensal:</span>
              <span className="summary-item-val">{simRate}% / mês</span>
            </div>

            <div className="summary-item">
              <span className="summary-item-label">Juros Totais do Período:</span>
              <span className="summary-item-val" style={{ color: '#f59e0b' }}>
                +{formatMT(totalInterest)}
              </span>
            </div>

            <div className="summary-item">
              <span className="summary-item-label">Total a Reembolsar:</span>
              <span className="summary-item-val">{formatMT(totalRepayment)}</span>
            </div>

            <div className="summary-highlight">
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '0.2rem' }}>
                PARCELA MENSAL ESTIMADA
              </div>
              <div className="summary-highlight-val">
                {formatMT(monthlyInstallment)} <span style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>/mês</span>
              </div>
            </div>

            <button
              className="btn-primary-gradient"
              style={{ width: '100%', justifyContent: 'center', marginTop: '0.5rem', padding: '0.85rem' }}
              onClick={() => setShowDemoModal(true)}
            >
              Pedir Crédito com Este Plano <FiArrowRight />
            </button>
          </div>
        </div>
      </section>

      {/* HOW IT WORKS TIMELINE */}
      <section id="como-funciona" className="section-wrapper">
        <div className="section-header">
          <span className="section-badge">Passo a Passo</span>
          <h2 className="section-title">Como Funciona a Plataforma</h2>
          <p className="section-subtitle">
            Um processo rápido, transparente e sem burocracia para instituições e clientes.
          </p>
        </div>

        <div className="timeline-grid">
          <div className="timeline-step-card">
            <div className="step-number">01</div>
            <h3 className="step-title">Registo & Onboarding</h3>
            <p className="step-desc">
              O cliente descarrega a app ou regista-se presencialmente. Os documentos BI são submetidos e validados.
            </p>
          </div>

          <div className="timeline-step-card">
            <div className="step-number">02</div>
            <h3 className="step-title">Simulação & Análise IA</h3>
            <p className="step-desc">
              Escolha de valor e prazo. O motor de risco avalia o perfil e gera uma recomendação instantânea.
            </p>
          </div>

          <div className="timeline-step-card">
            <div className="step-number">03</div>
            <h3 className="step-title">Aprovação & Desembolso</h3>
            <p className="step-desc">
              O contrato é assinado digitalmente e o montante é transferido de imediato via M-Pesa ou banco.
            </p>
          </div>

          <div className="timeline-step-card">
            <div className="step-number">04</div>
            <h3 className="step-title">Gestão & Cobrança</h3>
            <p className="step-desc">
              Lembretes automáticos por SMS/WhatsApp. O cliente efetua reembolsos sem filas.
            </p>
          </div>
        </div>
      </section>


      {/* TESTIMONIALS */}
      <section className="section-wrapper">
        <div className="section-header">
          <span className="section-badge">Casos de Sucesso</span>
          <h2 className="section-title">O que Dizem os Nossos Clientes</h2>
          <p className="section-subtitle">
            Instituições e clientes que transformaram a sua gestão financeira.
          </p>
        </div>

        <div className="testimonials-grid">
          <div className="testimonial-card">
            <div>
              <div className="testimonial-stars">
                <FiStar /><FiStar /><FiStar /><FiStar /><FiStar />
              </div>
              <p className="testimonial-text">
                "A automação das cobranças via M-Pesa reduziu o nosso incumprimento de 28% para menos de 6% em apenas 4 meses. O sistema é extremamente prático."
              </p>
            </div>
            <div className="testimonial-author">
              <div className="author-avatar">AM</div>
              <div>
                <div className="author-name">Alberto Macamo</div>
                <div className="author-role">Director Operacional</div>
              </div>
            </div>
          </div>

          <div className="testimonial-card">
            <div>
              <div className="testimonial-stars">
                <FiStar /><FiStar /><FiStar /><FiStar /><FiStar />
              </div>
              <p className="testimonial-text">
                "O aplicativo mobile permitiu que os nossos associados solicitem e paguem empréstimos"
              </p>
            </div>
            <div className="testimonial-author">
              <div className="author-avatar">SL</div>
              <div>
                <div className="author-name">Sofia Langa</div>
                <div className="author-role">Presidente da Cooperativa</div>
              </div>
            </div>
          </div>

          <div className="testimonial-card">
            <div>
              <div className="testimonial-stars">
                <FiStar /><FiStar /><FiStar /><FiStar /><FiStar />
              </div>
              <p className="testimonial-text">
                "Conseguimos aprovar créditos com segurança. Os relatórios financeiros simplificam imenso as nossas auditorias."
              </p>
            </div>
            <div className="testimonial-author">
              <div className="author-avatar">TC</div>
              <div>
                <div className="author-name">Tomás Cossa</div>
                <div className="author-role">Gerente de Risco</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* PLANOS & PACOTES OFICIAIS */}
      <section id="planos" className="section-wrapper">
        <div className="section-header">
          <span className="section-badge">Planos & Subscrições</span>
          <h2 className="section-title">Escolha o Pacote Ideal para a Sua Instituição</h2>
          <p className="section-subtitle">
            Planos customizados e mantidos pelo Super Administrador da Microcrédito Digital. Selecione um pacote para abrir a página detalhada com todas as especificações e limites.
          </p>
        </div>

        <div className="landing-plans-grid">
          {landingPackages.map((pkg) => (
            <div
              key={pkg.slug}
              className={`landing-plan-card ${pkg.isFeatured ? 'featured' : ''}`}
            >
              {pkg.isFeatured && (
                <div className="landing-plan-badge-top">Recomendado</div>
              )}
              <div className="landing-plan-header">
                <h3 className="landing-plan-name">{pkg.name}</h3>
                <p className="landing-plan-desc">{pkg.description || 'Pacote parametrizado para microcrédito digital.'}</p>
                <div className="landing-plan-price-wrap">
                  <span className="landing-plan-price">
                    {Number(pkg.price).toLocaleString()}
                  </span>
                  <span className="landing-plan-currency"> {pkg.currency || 'MT'} / mês</span>
                </div>
              </div>

              <div className="landing-plan-limits">
                <div className="landing-limit-row">
                  <FiUsers className="limit-icon" />
                  <span>
                    <strong>Utilizadores:</strong> {pkg.limits?.maxUsers === 0 ? 'Ilimitados' : `Até ${pkg.limits?.maxUsers}`}
                  </span>
                </div>
                <div className="landing-limit-row">
                  <FiFileText className="limit-icon" />
                  <span>
                    <strong>Clientes na Carteira:</strong> {pkg.limits?.maxClients === 0 ? 'Ilimitados' : `Até ${pkg.limits?.maxClients}`}
                  </span>
                </div>
                <div className="landing-limit-row">
                  <FiCreditCard className="limit-icon" />
                  <span>
                    <strong>Contratos Ativos:</strong> {pkg.limits?.maxActiveLoans === 0 ? 'Ilimitados' : `Até ${pkg.limits?.maxActiveLoans}`}
                  </span>
                </div>
              </div>

              <ul className="landing-plan-features">
                {pkg.features?.slice(0, 5).map((fCode) => (
                  <li key={fCode}>
                    <FiCheck className="feature-check" />
                    <span>{featureNamesMap[fCode] || fCode}</span>
                  </li>
                ))}
                {pkg.features?.length > 5 && (
                  <li className="feature-more">
                    + {pkg.features.length - 5} outras funcionalidades incluídas
                  </li>
                )}
              </ul>

              <div style={{ marginTop: 'auto', paddingTop: '1.5rem' }}>
                <Link
                  to={`/planos?pacote=${pkg.slug}`}
                  className={`btn-plan-select ${pkg.isFeatured ? 'btn-primary-gradient' : 'btn-secondary-outline'}`}
                >
                  Ver Detalhes do Pacote <FiArrowRight />
                </Link>
              </div>
            </div>
          ))}
        </div>

        <div className="landing-plans-callout">
          <div>
            <h4>Pretende ver a matriz comparativa completa com todas as permissões e parâmetros do Superadmin?</h4>
            <p>Consulte todos os limites operacionais, ferramentas regulamentares e contas de liquidação na nova página de detalhes.</p>
          </div>
          <Link to="/planos" className="btn-primary-gradient" style={{ whiteSpace: 'nowrap' }}>
            Explorar Todos os Pacotes <FiArrowRight />
          </Link>
        </div>
      </section>

      {/* FAQ SECTION */}
      <section id="faq" className="section-wrapper">
        <div className="section-header">
          <span className="section-badge">Dúvidas Frequentes</span>
          <h2 className="section-title">Perguntas & Respostas</h2>
          <p className="section-subtitle">
            Esclareça as suas dúvidas principais sobre a implementação e segurança da plataforma.
          </p>
        </div>

        <div className="faq-list">
          {[
            {
              q: "Quanto tempo demora a ativação do Microcrédito Digital para a minha instituição?",
              a: "A ativação do painel web pode ser feita no próprio dia. Para soluções personalizadas, o processo de homologação e configuração de marca demora entre 3 a 7 dias úteis."
            },
            {
              q: "Como funciona a integração com Pagamentos?",
              a: "A plataforma apresenta formas de pagamentos usadas pela microcredito."
            },
            {
              q: "Os dados e contratos dos clientes estão seguros?",
              a: "Sim. Toda a comunicação é encriptada com backups diários automatizados. Cumprimos com as directivas de protecção de dados pessoais e regulamentos financeiros."
            },
            {
              q: "É possível personalizar a taxa de juros e termos de contrato?",
              a: "Com certeza. No painel administrativo pode configurar múltiplas modalidades de crédito, prazos flexíveis, taxas de juros nominais, penalizações por atraso e modelos de contrato customizados."
            }
          ].map((faq, idx) => (
            <div key={idx} className="faq-item">
              <button className="faq-question" onClick={() => toggleFaq(idx)}>
                <span>{faq.q}</span>
                <FiChevronDown className={`faq-chevron ${openFaq === idx ? 'open' : ''}`} />
              </button>
              {openFaq === idx && (
                <div className="faq-answer">
                  {faq.a}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* CALL TO ACTION DEMO BANNER */}
      <section className="section-wrapper">
        <div className="cta-banner-card">
          <h2 className="cta-banner-title">Pronto para Modernizar o Seu Microcrédito?</h2>
          <p className="cta-banner-subtitle">
            Junte-se a dezenas de instituições em Moçambique que já estão a automatizar a concessão e cobrança de créditos com eficiência e segurança.
          </p>

          <form onSubmit={handleLeadSubmit} className="cta-input-group">
            <input
              type="email"
              placeholder="Introduza o seu email institucional..."
              value={leadEmail}
              onChange={(e) => setLeadEmail(e.target.value)}
              required
              className="cta-input"
            />
            <button type="submit" className="cta-submit-btn">
              {leadSubmitted ? '✓ Solicitado com Sucesso!' : 'Pedir Demonstração'}
            </button>
          </form>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="landing-footer">
        <div className="footer-inner">
          <div>
            <Link to="/" className="landing-brand" style={{ marginBottom: '1rem', display: 'inline-flex' }}>
              <div className="brand-icon-wrapper">
                <span className="brand-letter-icon">M</span>
              </div>
              <span className="brand-text">
                Microcrédito<span style={{ color: '#3b82f6', marginLeft: '4px' }}>Digital</span>
              </span>
            </Link>
            <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)', lineHeight: '1.6', maxWidth: '320px' }}>
              Plataforma premium de gestão, concessão e acompanhamento de microcréditos em Moçambique. Inclusão financeira digital simples, rápida e segura.
            </p>
          </div>

          <div>
            <h4 className="footer-col-title">Plataforma</h4>
            <ul className="footer-links">
              <li><a href="#simulador" className="footer-link">Simulador de Crédito</a></li>
              <li><a href="#como-funciona" className="footer-link">Como Funciona</a></li>
              <li><Link to="/planos" className="footer-link">Planos de Subscrição</Link></li>
              <li><a href="#faq" className="footer-link">Perguntas Frequentes</a></li>
            </ul>
          </div>

          <div>
            <h4 className="footer-col-title">Acesso Rápido</h4>
            <ul className="footer-links">
              <li><a href={CLIENT_PWA_URL} target="_blank" rel="noopener noreferrer" className="footer-link">App Cliente (iOS & Android)</a></li>
              <li><Link to="/login" className="footer-link">Entrar no Painel</Link></li>
              <li><Link to="/register-owner" className="footer-link">Registar Instituição</Link></li>
              <li><Link to="/privacy" className="footer-link">Política de Privacidade</Link></li>
              <li><Link to="/terms" className="footer-link">Termos e Condições</Link></li>
              <li><a href="#faq" className="footer-link">Perguntas Frequentes</a></li>
            </ul>
          </div>

          <div>
            <h4 className="footer-col-title">Contactos & Suporte</h4>
            <ul className="footer-links">
              <li style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <FiMail style={{ color: '#3b82f6' }} /> nhiquelaservicos@gmail.com
              </li>
              <li style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <FiPhone style={{ color: '#10b981' }} /> +258 85 360 0036
              </li>
              <li style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <FiMapPin style={{ color: '#f59e0b' }} /> Av. Julius Nyerere, Maputo - Moçambique
              </li>
            </ul>
          </div>
        </div>

        <div className="footer-bottom">
          <div>© {new Date().getFullYear()} Microcrédito Digital Moçambique. Todos os direitos reservados.</div>
          <div style={{ display: 'flex', gap: '1.5rem' }}>
            <Link to="/privacy" className="footer-link">Privacidade</Link>
            <Link to="/terms" className="footer-link">Termos e Condições</Link>
          </div>
        </div>
      </footer>

      {/* MODAL: APP DOWNLOAD (PWA iOS & Android) */}
      {showAppModal && (
        <div className="modal-overlay" onClick={() => setShowAppModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <button className="modal-close-btn" onClick={() => setShowAppModal(false)}>
              <FiX />
            </button>
            <h3 className="modal-title">App Cliente TaquiMola (iOS & Android)</h3>
            <p className="modal-subtitle">
              Instale directamente no telemóvel pelo navegador, sem precisar da App Store ou Play Store.
            </p>

            <div style={{ background: 'rgba(59,130,246,0.06)', border: '1px solid var(--border-light)', padding: '1.15rem', borderRadius: '16px', marginBottom: '1.25rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.85rem' }}>
                <div style={{ fontSize: '2rem', color: '#3b82f6' }}>📱</div>
                <div>
                  <div style={{ fontWeight: 700, color: 'var(--text-heading)' }}>
                    TaquiMola PWA — Web App Instalável
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', wordBreak: 'break-all' }}>
                    {CLIENT_PWA_URL}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', fontSize: '0.84rem', color: 'var(--text-main)', lineHeight: '1.45' }}>
                <div>
                  <strong>🤖 Android (Chrome):</strong> Abra o link e toque em <em>&ldquo;Instalar&rdquo;</em> ou no menu <strong>⋮ → Adicionar ao ecrã inicial</strong>.
                </div>
                <div>
                  <strong>🍎 iOS (iPhone/iPad via Safari):</strong> Abra o link no Safari, toque em <strong>Partilhar → Adicionar ao ecrã principal</strong>.
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <a
                href={CLIENT_PWA_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary-gradient"
                style={{ justifyContent: 'center', textDecoration: 'none' }}
                onClick={() => setShowAppModal(false)}
              >
                <FiExternalLink /> Abrir App Cliente (iOS & Android)
              </a>

              <button
                type="button"
                className="btn-secondary-outline"
                style={{ justifyContent: 'center' }}
                onClick={handleCopyPwaLink}
              >
                {copiedAppLink ? <><FiCheck /> Link Copiado!</> : <><FiCopy /> Copiar Link ({CLIENT_PWA_URL})</>}
              </button>

              <button
                type="button"
                className="btn-secondary-outline"
                style={{ justifyContent: 'center' }}
                onClick={() => setShowAppModal(false)}
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: DEMO / REGISTAR INSTITUIÇÃO */}
      {showDemoModal && (
        <div className="modal-overlay" onClick={() => setShowDemoModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <button className="modal-close-btn" onClick={() => setShowDemoModal(false)}>
              <FiX />
            </button>
            <h3 className="modal-title">Comece Já a Usar</h3>
            <p className="modal-subtitle">
              Escolha como deseja prosseguir com a sua instituição ou como cliente.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginBottom: '1.5rem' }}>
              <div
                style={{
                  padding: '1.25rem',
                  background: 'rgba(59,130,246,0.1)',
                  border: '1px solid var(--primary)',
                  borderRadius: '16px',
                  cursor: 'pointer',
                  transition: 'all 0.2s ease'
                }}
                onClick={() => {
                  setShowDemoModal(false);
                  navigate('/register-owner');
                }}
              >
                <div style={{ fontWeight: 700, color: 'var(--text-heading)', fontSize: '1.05rem', marginBottom: '0.2rem' }}>
                  🏢 Registar Nova Instituição
                </div>
                <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                  Crie a conta da sua empresa/cooperativa e aceda ao painel administrativo.
                </div>
              </div>

              <div
                style={{
                  padding: '1.25rem',
                  background: 'rgba(255,255,255,0.03)',
                  border: '1px solid var(--border-light)',
                  borderRadius: '16px',
                  cursor: 'pointer',
                  transition: 'all 0.2s ease'
                }}
                onClick={() => {
                  setShowDemoModal(false);
                  navigate('/login');
                }}
              >
                <div style={{ fontWeight: 700, color: 'var(--text-heading)', fontSize: '1.05rem', marginBottom: '0.2rem' }}>
                  🔐 Já Tenho Conta (Fazer Login)
                </div>
                <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                  Entrar no painel com as suas credenciais de utilizador.
                </div>
              </div>
            </div>

            <button
              className="btn-secondary-outline"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={() => setShowDemoModal(false)}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
