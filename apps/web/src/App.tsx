import { Navigate, Route, Routes, useParams } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import AppShell from './components/layout/AppShell';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import CandidatesPage from './pages/CandidatesPage';
import CandidateDetailPage from './pages/CandidateDetailPage';
import LeavePage from './pages/LeavePage';
import TimesheetsPage from './pages/TimesheetsPage';
import DeliveryReviewsPage from './pages/DeliveryReviewsPage';
import ApprovalsPage from './pages/ApprovalsPage';
import ClientsPage from './pages/ClientsPage';
import SettingsUsersPage from './pages/SettingsUsersPage';
import SettingsLookupsPage from './pages/SettingsLookupsPage';
import SettingsAuditPage from './pages/SettingsAuditPage';
import SettingsImportPage from './pages/SettingsImportPage';
import InvoicesPage from './pages/InvoicesPage';
import FinanceDashboardPage from './pages/finance/FinanceDashboardPage';
import FinanceEmployeesPage from './pages/finance/FinanceEmployeesPage';
import FinanceEmployeeDetailPage from './pages/finance/FinanceEmployeeDetailPage';
import FinanceClientsPage from './pages/finance/FinanceClientsPage';
import FinanceClientDetailPage from './pages/finance/FinanceClientDetailPage';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { accessToken } = useAuth();
  if (!accessToken) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function HomeRedirect() {
  const { user } = useAuth();
  if (user?.role === 'FINANCE_OWNER') {
    return <Navigate to="/finance" replace />;
  }
  return <Navigate to="/dashboard" replace />;
}

function FinanceRoleRoute({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (user?.role !== 'ADMIN' && user?.role !== 'FINANCE_OWNER') {
    return <Navigate to="/dashboard" replace />;
  }
  return <>{children}</>;
}

function BlockFinanceOwnerFromDelivery({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user } = useAuth();
  if (user?.role === 'FINANCE_OWNER') {
    return <Navigate to="/finance" replace />;
  }
  return <>{children}</>;
}

function RedirectCandidateToEmployee() {
  const { id } = useParams();
  return <Navigate to={`/employees/${id}`} replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        element={
          <ProtectedRoute>
            <AppShell />
          </ProtectedRoute>
        }
      >
        <Route path="/" element={<HomeRedirect />} />
        <Route
          path="/dashboard"
          element={
            <BlockFinanceOwnerFromDelivery>
              <DashboardPage />
            </BlockFinanceOwnerFromDelivery>
          }
        />
        <Route
          path="/employees"
          element={
            <BlockFinanceOwnerFromDelivery>
              <CandidatesPage />
            </BlockFinanceOwnerFromDelivery>
          }
        />
        <Route
          path="/employees/:id"
          element={
            <BlockFinanceOwnerFromDelivery>
              <CandidateDetailPage />
            </BlockFinanceOwnerFromDelivery>
          }
        />
        <Route
          path="/candidates"
          element={<Navigate to="/employees" replace />}
        />
        <Route
          path="/candidates/:id"
          element={<RedirectCandidateToEmployee />}
        />
        <Route
          path="/leave"
          element={
            <BlockFinanceOwnerFromDelivery>
              <LeavePage />
            </BlockFinanceOwnerFromDelivery>
          }
        />
        <Route path="/leaves" element={<Navigate to="/leave" replace />} />
        <Route
          path="/timesheets"
          element={
            <BlockFinanceOwnerFromDelivery>
              <TimesheetsPage />
            </BlockFinanceOwnerFromDelivery>
          }
        />
        <Route
          path="/delivery-reviews"
          element={
            <BlockFinanceOwnerFromDelivery>
              <DeliveryReviewsPage />
            </BlockFinanceOwnerFromDelivery>
          }
        />
        <Route
          path="/approvals"
          element={
            <BlockFinanceOwnerFromDelivery>
              <ApprovalsPage />
            </BlockFinanceOwnerFromDelivery>
          }
        />
        <Route path="/invoices" element={<InvoicesPage />} />
        <Route
          path="/clients"
          element={
            <BlockFinanceOwnerFromDelivery>
              <ClientsPage />
            </BlockFinanceOwnerFromDelivery>
          }
        />
        <Route
          path="/settings/users"
          element={
            <BlockFinanceOwnerFromDelivery>
              <SettingsUsersPage />
            </BlockFinanceOwnerFromDelivery>
          }
        />
        <Route
          path="/settings/lookups"
          element={
            <BlockFinanceOwnerFromDelivery>
              <SettingsLookupsPage />
            </BlockFinanceOwnerFromDelivery>
          }
        />
        <Route
          path="/settings/audit"
          element={
            <BlockFinanceOwnerFromDelivery>
              <SettingsAuditPage />
            </BlockFinanceOwnerFromDelivery>
          }
        />
        <Route
          path="/settings/import"
          element={
            <BlockFinanceOwnerFromDelivery>
              <SettingsImportPage />
            </BlockFinanceOwnerFromDelivery>
          }
        />
        <Route
          path="/finance"
          element={
            <FinanceRoleRoute>
              <FinanceDashboardPage />
            </FinanceRoleRoute>
          }
        />
        <Route
          path="/finance/employees"
          element={
            <FinanceRoleRoute>
              <FinanceEmployeesPage />
            </FinanceRoleRoute>
          }
        />
        <Route
          path="/finance/employees/:id"
          element={
            <FinanceRoleRoute>
              <FinanceEmployeeDetailPage />
            </FinanceRoleRoute>
          }
        />
        <Route
          path="/finance/clients"
          element={
            <FinanceRoleRoute>
              <FinanceClientsPage />
            </FinanceRoleRoute>
          }
        />
        <Route
          path="/finance/clients/:id"
          element={
            <FinanceRoleRoute>
              <FinanceClientDetailPage />
            </FinanceRoleRoute>
          }
        />
      </Route>
      <Route path="*" element={<HomeRedirect />} />
    </Routes>
  );
}
