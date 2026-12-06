import React, { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Layout from './components/Layout';
import LandingPage from './pages/LandingPage.jsx';
import PlansPage from './pages/PlansPage.jsx';

const RouteLoader = () => (
  <div style={{
    height: '100vh',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'var(--bg-main)',
    color: 'var(--accent)'
  }}>
    A carregar...
  </div>
);

const ProtectedRoute = ({ children, roles }) => {
  const { user, loading } = useAuth();

  if (loading) return (
    <div style={{
      height: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'var(--bg-main)',
      color: 'var(--accent)'
    }}>
      Loading...
    </div>
  );

  if (!user) return <Navigate to="/login" />;

  if (user.mustChangePassword) {
    return <Navigate to="/login" replace />;
  }

  if (roles && !roles.includes(user.role)) {
    return <Navigate to="/dashboard" />;
  }

  return children;
};

// Placeholder components or actual pages
const Placeholder = ({ title }) => (
  <Layout>
    <div className="card">
      <h2>{title}</h2>
      <p style={{ color: 'var(--text-muted)', marginTop: '1rem' }}>Esta funcionalidade está em desenvolvimento.</p>
    </div>
  </Layout>
);

const ClientList = lazy(() => import('./pages/ClientList'));
const ClientProfile = lazy(() => import('./pages/ClientProfile'));
const LoanList = lazy(() => import('./pages/LoanList'));
const LoanDetail = lazy(() => import('./pages/LoanDetail'));
const PaymentList = lazy(() => import('./pages/PaymentList'));
const InstitutionSettings = lazy(() => import('./pages/InstitutionSettings'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));
const OwnerRegister = lazy(() => import('./pages/OwnerRegister'));
const Reports = lazy(() => import('./pages/Reports'));
const CommissionSettings = lazy(() => import('./pages/CommissionSettings'));
const AgentPerformance = lazy(() => import('./pages/AgentPerformance'));
const MyCommissions = lazy(() => import('./pages/MyCommissions'));
const SmsLogs = lazy(() => import('./pages/SmsLogs'));
const AuditLogs = lazy(() => import('./pages/AuditLogs'));
const PendingDocuments = lazy(() => import('./pages/PendingDocuments'));
const WhatsAppSettings = lazy(() => import('./pages/WhatsAppSettings'));
const ContractTemplates = lazy(() => import('./pages/ContractTemplates'));
const MySubscription = lazy(() => import('./pages/MySubscription'));
const GlobalDashboard = lazy(() => import('./pages/GlobalDashboard'));
const ClientOnboarding = lazy(() => import('./pages/ClientOnboarding'));
const CreditRequestPremium = lazy(() => import('./pages/CreditRequestPremium'));
const InstitutionOnboarding = lazy(() => import('./pages/InstitutionOnboarding'));
const InstitutionManagement = lazy(() => import('./pages/InstitutionManagement'));
const SystemStatus = lazy(() => import('./pages/SystemStatus'));
const CashFlow = lazy(() => import('./pages/CashFlow'));
const MonthlyReport = lazy(() => import('./pages/MonthlyReport'));
const QuarterlyReport = lazy(() => import('./pages/QuarterlyReport'));
const BomReport = lazy(() => import('./pages/BomReport'));
const CommunicationDashboard = lazy(() => import('./pages/CommunicationDashboard.jsx'));
const MessageScheduler = lazy(() => import('./pages/MessageScheduler.jsx'));
const CommunicationTemplates = lazy(() => import('./pages/CommunicationTemplates.jsx'));
const CommunicationHistory = lazy(() => import('./pages/CommunicationHistory.jsx'));
const UserList = lazy(() => import('./pages/UserList.jsx'));
const UserForm = lazy(() => import('./pages/UserForm.jsx'));
const LegalPrivacy = lazy(() => import('./pages/LegalPrivacy.jsx'));
const TermsAndConditions = lazy(() => import('./pages/TermsAndConditions.jsx'));
const RolesManagement = lazy(() => import('./pages/RolesManagement.jsx'));
const SuperAdminPackages = lazy(() => import('./pages/SuperAdminPackages.jsx'));
const CreditSimulatorSettings = lazy(() => import('./pages/CreditSimulatorSettings.jsx'));
const RiskManagement = lazy(() => import('./pages/RiskManagement.jsx'));
const EsistafeRetention = lazy(() => import('./pages/EsistafeRetention.jsx'));
const EsistafeRequestCredit = lazy(() => import('./pages/EsistafeRequestCredit.jsx'));
const EsistafeFinancialStatement = lazy(() => import('./pages/EsistafeFinancialStatement.jsx'));
const EsistafeRequestFixation = lazy(() => import('./pages/EsistafeRequestFixation.jsx'));
const EsistafeFixationsList = lazy(() => import('./pages/EsistafeFixationsList.jsx'));
const EsistafeGrantCredit = lazy(() => import('./pages/EsistafeGrantCredit.jsx'));
const EsistafeFixationReports = lazy(() => import('./pages/EsistafeFixationReports.jsx'));

import { ThemeProvider } from './context/ThemeContext';

function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <Router>
          <Suspense fallback={<RouteLoader />}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/landing" element={<LandingPage />} />
            <Route path="/planos" element={<PlansPage />} />
            <Route path="/planos/:slug" element={<PlansPage />} />
            <Route path="/plans" element={<PlansPage />} />
            <Route path="/institution-management" element={<ProtectedRoute roles={['super_admin']}><InstitutionManagement /></ProtectedRoute>} />
            <Route path="/superadmin-packages" element={<ProtectedRoute roles={['super_admin']}><SuperAdminPackages initialTab="packages" /></ProtectedRoute>} />
            <Route path="/superadmin-subscriptions" element={<ProtectedRoute roles={['super_admin']}><SuperAdminPackages initialTab="subscriptions" /></ProtectedRoute>} />
            <Route path="/superadmin-emails" element={<ProtectedRoute roles={['super_admin']}><SuperAdminPackages initialTab="emails" /></ProtectedRoute>} />
            <Route path="/login" element={<Login />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password/:token" element={<ResetPassword />} />
            <Route path="/register-owner" element={<OwnerRegister />} />

            <Route path="/dashboard" element={<ProtectedRoute><Layout><Dashboard /></Layout></ProtectedRoute>} />
            <Route path="/clients" element={<ProtectedRoute><ClientList /></ProtectedRoute>} />
            <Route path="/clients/new" element={<ProtectedRoute><ClientOnboarding /></ProtectedRoute>} />
            <Route path="/clients/:id" element={<ProtectedRoute><ClientProfile /></ProtectedRoute>} />
            <Route path="/clients/:clientId/request-credit" element={<ProtectedRoute><CreditRequestPremium /></ProtectedRoute>} />
            <Route path="/loans" element={<ProtectedRoute><LoanList /></ProtectedRoute>} />
            <Route path="/credits" element={<ProtectedRoute><LoanList /></ProtectedRoute>} />
            <Route path="/credits/:id" element={<ProtectedRoute><LoanDetail /></ProtectedRoute>} />
            <Route path="/payments" element={<ProtectedRoute><PaymentList /></ProtectedRoute>} />
            <Route path="/reports" element={<ProtectedRoute><Reports /></ProtectedRoute>} />
            <Route path="/commissions" element={<ProtectedRoute><CommissionSettings /></ProtectedRoute>} />
            <Route path="/agent-performance" element={<ProtectedRoute><AgentPerformance /></ProtectedRoute>} />
            <Route path="/my-commissions" element={<ProtectedRoute><MyCommissions /></ProtectedRoute>} />
            <Route path="/sms-logs" element={<ProtectedRoute><SmsLogs /></ProtectedRoute>} />
            <Route path="/audit-logs" element={<ProtectedRoute roles={['owner', 'admin', 'auditor', 'super_admin']}><AuditLogs /></ProtectedRoute>} />
            <Route path="/pending-documents" element={<ProtectedRoute roles={['owner', 'manager', 'admin', 'super_admin', 'supervisor', 'agent', 'analyst', 'representative']}><PendingDocuments /></ProtectedRoute>} />
            <Route path="/whatsapp-settings" element={<ProtectedRoute><WhatsAppSettings /></ProtectedRoute>} />
            <Route path="/contract-templates" element={<ProtectedRoute roles={['owner', 'manager', 'admin', 'super_admin', 'supervisor']}><ContractTemplates /></ProtectedRoute>} />
            <Route path="/global-dashboard" element={<ProtectedRoute roles={['owner', 'super_admin']}><GlobalDashboard /></ProtectedRoute>} />
            <Route path="/settings" element={<ProtectedRoute roles={['owner', 'admin']}><InstitutionSettings /></ProtectedRoute>} />
            <Route path="/settings/credit-simulator" element={<ProtectedRoute roles={['owner', 'admin', 'manager', 'super_admin']}><CreditSimulatorSettings /></ProtectedRoute>} />
            <Route path="/credit-simulator" element={<ProtectedRoute roles={['owner', 'admin', 'manager', 'super_admin']}><CreditSimulatorSettings /></ProtectedRoute>} />
            <Route path="/risk-management" element={<ProtectedRoute roles={['owner', 'admin', 'manager', 'supervisor', 'super_admin', 'analyst', 'auditor']}><RiskManagement /></ProtectedRoute>} />
            <Route path="/esistafe" element={<ProtectedRoute roles={['owner', 'manager', 'admin', 'financial', 'analyst', 'auditor', 'super_admin']}><EsistafeRetention /></ProtectedRoute>} />
            <Route path="/esistafe/solicitar-credito" element={<ProtectedRoute roles={['owner', 'manager', 'admin', 'financial', 'analyst', 'agent', 'representative', 'supervisor', 'super_admin']}><EsistafeRequestCredit /></ProtectedRoute>} />
            <Route path="/esistafe/situacao-financeira" element={<ProtectedRoute roles={['owner', 'manager', 'admin', 'financial', 'analyst', 'agent', 'representative', 'supervisor', 'auditor', 'super_admin']}><EsistafeFinancialStatement /></ProtectedRoute>} />
            <Route path="/esistafe/solicitar-fixacao" element={<ProtectedRoute roles={['owner', 'manager', 'admin', 'financial', 'analyst', 'super_admin']}><EsistafeRequestFixation /></ProtectedRoute>} />
            <Route path="/esistafe/fixacoes" element={<ProtectedRoute roles={['owner', 'manager', 'admin', 'financial', 'analyst', 'auditor', 'super_admin']}><EsistafeFixationsList /></ProtectedRoute>} />
            <Route path="/esistafe/conceder-credito" element={<ProtectedRoute roles={['owner', 'manager', 'admin', 'financial', 'super_admin']}><EsistafeGrantCredit /></ProtectedRoute>} />
            <Route path="/esistafe/relatorio-fixacoes" element={<ProtectedRoute roles={['owner', 'manager', 'admin', 'financial', 'analyst', 'auditor', 'super_admin']}><EsistafeFixationReports /></ProtectedRoute>} />
            <Route path="/my-subscription" element={<ProtectedRoute roles={['owner', 'admin', 'super_admin']}><MySubscription /></ProtectedRoute>} />
            <Route path="/institutions/new" element={<ProtectedRoute roles={['owner']}><InstitutionOnboarding /></ProtectedRoute>} />
            <Route path="/system-status" element={<ProtectedRoute roles={['owner', 'admin']}><SystemStatus /></ProtectedRoute>} />
            <Route path="/cashflow" element={<ProtectedRoute><CashFlow /></ProtectedRoute>} />
            <Route path="/reports/monthly" element={<ProtectedRoute><MonthlyReport /></ProtectedRoute>} />
            <Route path="/reports/quarterly" element={<ProtectedRoute><QuarterlyReport /></ProtectedRoute>} />
            <Route path="/reports/bom" element={<ProtectedRoute><BomReport /></ProtectedRoute>} />

            <Route path="/communication" element={<ProtectedRoute><CommunicationDashboard /></ProtectedRoute>} />
            <Route path="/communication/send" element={<ProtectedRoute><MessageScheduler /></ProtectedRoute>} />
            <Route path="/communication/schedules" element={<ProtectedRoute><CommunicationHistory status="pending" /></ProtectedRoute>} />
            <Route path="/communication/templates" element={<ProtectedRoute><CommunicationTemplates /></ProtectedRoute>} />
            <Route path="/communication/history" element={<ProtectedRoute><CommunicationHistory /></ProtectedRoute>} />

            <Route path="/users" element={<ProtectedRoute roles={['owner', 'admin', 'supervisor', 'manager', 'super_admin']}><UserList /></ProtectedRoute>} />
            <Route path="/users/new" element={<ProtectedRoute roles={['owner', 'admin', 'super_admin']}><UserForm /></ProtectedRoute>} />
            <Route path="/users/:id" element={<ProtectedRoute roles={['owner', 'admin', 'super_admin']}><UserForm /></ProtectedRoute>} />
            <Route path="/roles" element={<ProtectedRoute><Layout><RolesManagement /></Layout></ProtectedRoute>} />

            {/* Public Legal Pages for Google Play & Compliance */}
            <Route path="/privacy" element={<LegalPrivacy />} />
            <Route path="/privacy-policy" element={<LegalPrivacy />} />
            <Route path="/politica-de-privacidade" element={<LegalPrivacy />} />
            <Route path="/terms" element={<TermsAndConditions />} />
            <Route path="/terms-and-conditions" element={<TermsAndConditions />} />
            <Route path="/termos" element={<TermsAndConditions />} />
            <Route path="/termos-e-condicoes" element={<TermsAndConditions />} />
          </Routes>
          </Suspense>
        </Router>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
