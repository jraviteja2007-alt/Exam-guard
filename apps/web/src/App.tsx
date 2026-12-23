import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './context/AuthContext';
import { SocketProvider } from './context/SocketContext';
import { ThemeProvider } from './context/ThemeContext';
import { PublicLayout } from './pages/public/PublicLayout';
import { HomePage } from './pages/public/HomePage';
import {
  AboutPage,
  ContactPage,
  FeaturesPage,
  HelpCentrePage,
  HowItWorksPage,
  SecurityPrivacyPage,
  SolutionsPage,
} from './pages/public/PublicPages';
import { LoginPage, RegisterPage, ResetPasswordPage } from './pages/auth/AuthPages';
import { MonitoringLabPage } from './pages/lab/MonitoringLabPage';
import { CandidateDashboard } from './pages/candidate/CandidateDashboard';
import { ExamOnboardingFlow } from './pages/candidate/ExamOnboardingFlow';
import { ExamInterface } from './pages/candidate/ExamInterface';
import { CommandCentrePage } from './pages/invigilator/CommandCentrePage';
import { PortalLayout } from './pages/admin/PortalLayout';
import {
  AIConfigPage,
  AdminOverviewPage,
  AuditLogsPage,
  BrandingSettingsPage,
  CentresPage,
  DevicesAdminPage,
  EvidenceVaultPage,
  ExamsAdminPage,
  IncidentsPage,
  NotificationsAdminPage,
  OrganizationsPage,
  QuestionBankPage,
  ReportsAdminPage,
  ResultsAdminPage,
  UsersAdminPage,
} from './pages/admin/AdminPages';
import type { UserRole } from '@examguard/types';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15000,
      retry: 1,
    },
  },
});

const ProtectedRoute: React.FC<{ children: React.ReactNode; roles?: UserRole[] }> = ({
  children,
  roles,
}) => {
  const { user, loading } = useAuth();
  if (loading) return <div className="p-8 text-center text-sm">Loading session...</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return <>{children}</>;
};

export const App: React.FC = () => (
  <ThemeProvider>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <SocketProvider>
          <BrowserRouter>
            <Routes>
              {/* Entry Sign-In Banner (Candidate Login + Admin/Staff Role Logins) */}
              <Route path="/" element={<LoginPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/login/:roleSlug" element={<LoginPage />} />

              {/* Public Information & Lab Pages */}
              <Route element={<PublicLayout />}>
                <Route path="/home" element={<HomePage />} />
                <Route path="/about" element={<AboutPage />} />
                <Route path="/features" element={<FeaturesPage />} />
                <Route path="/how-it-works" element={<HowItWorksPage />} />
                <Route path="/solutions" element={<SolutionsPage />} />
                <Route path="/security-privacy" element={<SecurityPrivacyPage />} />
                <Route path="/help-centre" element={<HelpCentrePage />} />
                <Route path="/contact" element={<ContactPage />} />
                <Route path="/ai-lab" element={<MonitoringLabPage />} />
                <Route path="/register" element={<RegisterPage />} />
                <Route path="/reset-password" element={<ResetPasswordPage />} />
              </Route>

              {/* Candidate Portal & Distraction-Free Exam Delivery */}
              <Route
                path="/candidate"
                element={
                  <ProtectedRoute roles={['CANDIDATE']}>
                    <CandidateDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/candidate/exam/:examId/onboarding"
                element={
                  <ProtectedRoute roles={['CANDIDATE']}>
                    <ExamOnboardingFlow />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/candidate/exam/:examId/take"
                element={
                  <ProtectedRoute roles={['CANDIDATE']}>
                    <ExamInterface />
                  </ProtectedRoute>
                }
              />

              {/* Invigilator & Enterprise Admin Portal */}
              <Route
                path="/command-centre"
                element={
                  <ProtectedRoute roles={['SUPER_ADMIN', 'ORG_ADMIN', 'INVIGILATOR']}>
                    <PortalLayout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<CommandCentrePage />} />
              </Route>

              <Route
                path="/portal"
                element={
                  <ProtectedRoute roles={['SUPER_ADMIN', 'ORG_ADMIN', 'EXAMINER', 'INVIGILATOR', 'TECH_SUPPORT']}>
                    <PortalLayout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<AdminOverviewPage />} />
                <Route path="organizations" element={<OrganizationsPage />} />
                <Route path="centres" element={<CentresPage />} />
                <Route path="exams" element={<ExamsAdminPage />} />
                <Route path="questions" element={<QuestionBankPage />} />
                <Route path="users" element={<UsersAdminPage />} />
                <Route path="incidents" element={<IncidentsPage />} />
                <Route path="evidence" element={<EvidenceVaultPage />} />
                <Route path="results" element={<ResultsAdminPage />} />
                <Route path="reports" element={<ReportsAdminPage />} />
                <Route path="notifications" element={<NotificationsAdminPage />} />
                <Route path="devices" element={<DevicesAdminPage />} />
                <Route path="ai-config" element={<AIConfigPage />} />
                <Route path="audit-logs" element={<AuditLogsPage />} />
                <Route path="settings" element={<BrandingSettingsPage />} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </SocketProvider>
      </AuthProvider>
    </QueryClientProvider>
  </ThemeProvider>
);
