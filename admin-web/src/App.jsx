import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Layout from './components/Layout';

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

import ClientList from './pages/ClientList';
import ClientProfile from './pages/ClientProfile';
import LoanList from './pages/LoanList';
import LoanDetail from './pages/LoanDetail';
import PaymentList from './pages/PaymentList';
import InstitutionSettings from './pages/InstitutionSettings';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import OwnerRegister from './pages/OwnerRegister';
import Reports from './pages/Reports';
import CommissionSettings from './pages/CommissionSettings';
import AgentPerformance from './pages/AgentPerformance';
import MyCommissions from './pages/MyCommissions';
import SmsLogs from './pages/SmsLogs';
import AuditLogs from './pages/AuditLogs';
import PendingDocuments from './pages/PendingDocuments';
import WhatsAppSettings from './pages/WhatsAppSettings';
import ContractTemplates from './pages/ContractTemplates';
import MySubscription from './pages/MySubscription';
import GlobalDashboard from './pages/GlobalDashboard';
import ClientOnboarding from './pages/ClientOnboarding';
import CreditRequestPremium from './pages/CreditRequestPremium';
import InstitutionOnboarding from './pages/InstitutionOnboarding';
import InstitutionManagement from './pages/InstitutionManagement';
import SystemStatus from './pages/SystemStatus';
import CashFlow from './pages/CashFlow';
import MonthlyReport from './pages/MonthlyReport';
import QuarterlyReport from './pages/QuarterlyReport';
import BomReport from './pages/BomReport';
import CommunicationDashboard from './pages/CommunicationDashboard.jsx';
import MessageScheduler from './pages/MessageScheduler.jsx';
import CommunicationTemplates from './pages/CommunicationTemplates.jsx';
import CommunicationHistory from './pages/CommunicationHistory.jsx';
import UserList from './pages/UserList.jsx';
import UserForm from './pages/UserForm.jsx';
import LegalPrivacy from './pages/LegalPrivacy.jsx';
import TermsAndConditions from './pages/TermsAndConditions.jsx';
import RolesManagement from './pages/RolesManagement.jsx';
import SuperAdminPackages from './pages/SuperAdminPackages.jsx';
import CreditSimulatorSettings from './pages/CreditSimulatorSettings.jsx';
import RiskManagement from './pages/RiskManagement.jsx';

import LandingPage from './pages/LandingPage.jsx';
import PlansPage from './pages/PlansPage.jsx';

import { ThemeProvider } from './context/ThemeContext';

function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <Router>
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
            <Route path="/credits/:id" element={<ProtectedRoute><LoanDetail /></ProtectedRoute>} />
            <Route path="/payments" element={<ProtectedRoute><PaymentList /></ProtectedRoute>} />
            <Route path="/reports" element={<ProtectedRoute><Reports /></ProtectedRoute>} />
            <Route path="/commissions" element={<ProtectedRoute><CommissionSettings /></ProtectedRoute>} />
            <Route path="/agent-performance" element={<ProtectedRoute><AgentPerformance /></ProtectedRoute>} />
            <Route path="/my-commissions" element={<ProtectedRoute><MyCommissions /></ProtectedRoute>} />
            <Route path="/sms-logs" element={<ProtectedRoute><SmsLogs /></ProtectedRoute>} />
            <Route path="/audit-logs" element={<ProtectedRoute roles={['owner', 'admin']}><AuditLogs /></ProtectedRoute>} />
            <Route path="/pending-documents" element={<ProtectedRoute roles={['owner', 'manager', 'admin', 'super_admin', 'supervisor', 'agent', 'analyst', 'representative']}><PendingDocuments /></ProtectedRoute>} />
            <Route path="/whatsapp-settings" element={<ProtectedRoute><WhatsAppSettings /></ProtectedRoute>} />
            <Route path="/contract-templates" element={<ProtectedRoute roles={['owner', 'manager', 'admin', 'super_admin', 'supervisor']}><ContractTemplates /></ProtectedRoute>} />
            <Route path="/global-dashboard" element={<ProtectedRoute roles={['owner', 'super_admin']}><GlobalDashboard /></ProtectedRoute>} />
            <Route path="/settings" element={<ProtectedRoute roles={['owner', 'admin']}><InstitutionSettings /></ProtectedRoute>} />
            <Route path="/settings/credit-simulator" element={<ProtectedRoute roles={['owner', 'admin', 'manager', 'super_admin']}><CreditSimulatorSettings /></ProtectedRoute>} />
            <Route path="/credit-simulator" element={<ProtectedRoute roles={['owner', 'admin', 'manager', 'super_admin']}><CreditSimulatorSettings /></ProtectedRoute>} />
            <Route path="/risk-management" element={<ProtectedRoute roles={['owner', 'admin', 'manager', 'supervisor', 'super_admin', 'analyst', 'auditor']}><RiskManagement /></ProtectedRoute>} />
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
        </Router>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
