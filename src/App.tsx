import React, { useEffect, useState } from 'react';
import { PracticeProvider, usePractice } from './context/PracticeContext';
import { Sidebar } from './components/layout/Sidebar';
import { Topbar } from './components/layout/Topbar';
import { QuickAddModal } from './components/layout/QuickAddModal';
import { CommandPalette } from './components/layout/CommandPalette';
import { FinSightCopilotDrawer } from './components/copilot/FinSightCopilotDrawer';
import { ToastContainer } from './components/ui/ToastContainer';
import { Modal } from './components/ui/Modal';

import { ErrorBoundary } from './components/ui/ErrorBoundary';

import { DashboardPage } from './pages/DashboardPage';
import { IntelligencePage } from './pages/IntelligencePage';
import { ClientsPage } from './pages/ClientsPage';
import { DocumentsPage } from './pages/DocumentsPage';
import { AiScannerPage } from './pages/AiScannerPage';
import { ValidationPage } from './pages/ValidationPage';
import { CompliancePage } from './pages/CompliancePage';
import { FinancialOverviewPage } from './pages/FinancialOverviewPage';
import { RemindersPage } from './pages/RemindersPage';
import { TasksPage } from './pages/TasksPage';
import { ClientPortalPage } from './pages/ClientPortalPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { HelpSupportPage } from './pages/HelpSupportPage';
import { RbacEmbeddingsPage } from './pages/RbacEmbeddingsPage';

const AppShell: React.FC = () => {
  const {
    activeSection,
    setActiveSection,
    currentUser,
    authReady,
    firebaseUser,
    authError,
    firestoreReady,
    signInWithGoogle,
    signOutUser,
    settings,
    rbacRole,
    rbacError,
    rbacLoading,
    loginWithRbac,
    canAccessSection,
  } = usePractice();

  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [signingIn, setSigningIn] = useState(false);

  useEffect(() => {
    const handleGlobalKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, []);

  if (!authReady || (firebaseUser && !firestoreReady)) {
    return (
      <div className="min-h-screen bg-[#050A14] flex items-center justify-center p-4">
        <div className="w-full max-w-sm bg-[#0B1426] border border-[#1E2E4E] rounded-xl p-6 space-y-4 shadow-2xl text-center">
          <span className="w-10 h-10 mx-auto rounded-lg bg-teal-600 text-white font-display font-bold flex items-center justify-center">
            FS
          </span>
          <div className="space-y-1">
            <h1 className="text-base font-bold text-slate-100 font-display">FinSight</h1>
            <p className="text-xs text-slate-400">
              {!authReady
                ? 'Checking authentication session...'
                : 'Connecting to Cloud Firestore workspace...'}
            </p>
          </div>
          <div className="w-6 h-6 mx-auto border-2 border-teal-500 border-t-transparent rounded-full animate-spin" />
        </div>
      </div>
    );
  }

  if (!firebaseUser && rbacRole !== 'admin' && rbacRole !== 'user') {
    return (
      <div className="min-h-screen bg-[#050A14] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-[#0B1426] border border-[#1E2E4E] rounded-xl p-6 space-y-5 shadow-2xl">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-lg bg-teal-600 text-white font-display font-bold flex items-center justify-center">
              FS
            </span>
            <div>
              <h1 className="text-lg font-bold text-slate-100 font-display">FinSight</h1>
              <p className="text-xs text-slate-400">
                {settings.firmName} · {settings.city}, {settings.state}
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <h2 className="text-sm font-semibold text-slate-100 font-display">
              Sign in with Role-Based Access Control
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              Sign in as <strong>CA Admin</strong> (full firm access), <strong>Client</strong> (restricted portal &amp; docs), or test <strong>Guest</strong> (blocked 403 by FastAPI RBAC at <code>127.0.0.1:8000</code>).
            </p>
          </div>

          {(authError || rbacError) && (
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
              {rbacError || authError}
            </div>
          )}

          <div className="space-y-2">
            <button
              type="button"
              disabled={rbacLoading}
              onClick={() => void loginWithRbac('admin')}
              className="w-full px-4 py-2.5 text-left rounded-lg bg-purple-600/20 hover:bg-purple-600/30 border border-purple-500/40 transition-colors"
            >
              <div className="text-xs font-bold text-purple-200">Sign in as CA Admin (admin role)</div>
              <div className="text-[11px] text-slate-300">Full access to Command Centre, Clients, Financials, Audit Anomalies &amp; AI</div>
            </button>

            <button
              type="button"
              disabled={rbacLoading}
              onClick={() => void loginWithRbac('user')}
              className="w-full px-4 py-2.5 text-left rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 transition-colors"
            >
              <div className="text-xs font-bold text-emerald-200">Sign in as Client (user role)</div>
              <div className="text-[11px] text-slate-300">Scoped only to Client Portal, Own Documents, Compliance &amp; RBAC Guard</div>
            </button>

            <button
              type="button"
              disabled={rbacLoading}
              onClick={() => void loginWithRbac('guest')}
              className="w-full px-4 py-2 text-left rounded-lg bg-amber-600/15 hover:bg-amber-600/25 border border-amber-500/35 transition-colors"
            >
              <div className="text-xs font-bold text-amber-200">Test Guest Login (guest role)</div>
              <div className="text-[11px] text-slate-300">Demonstrates HTTP 403 Forbidden access block</div>
            </button>
          </div>

          <div className="border-t border-[#1E2E4E] pt-3">
            <button
              type="button"
              disabled={signingIn}
              onClick={async () => {
                setSigningIn(true);
                try {
                  await signInWithGoogle();
                } finally {
                  setSigningIn(false);
                }
              }}
              className="w-full px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-500 disabled:opacity-60 rounded-lg flex items-center justify-center gap-2 transition-colors"
            >
              <span>{signingIn ? 'Signing in...' : 'Continue with Google (Firebase Auth)'}</span>
            </button>
          </div>

          <p className="text-[11px] text-slate-500 text-center">
            Secured by FastAPI JWT RBAC (:8000) &amp; Firebase Firestore Rules
          </p>
        </div>
      </div>
    );
  }

  const renderPage = () => {
    if (!canAccessSection(activeSection)) {
      return (
        <div className="max-w-xl mx-auto mt-10 bg-[#0B1426] border border-rose-500/40 rounded-xl p-6 space-y-4 text-center">
          <div className="inline-flex px-3 py-1 rounded-full bg-rose-500/15 border border-rose-500/30 text-xs font-bold text-rose-300">
            HTTP 403 FORBIDDEN — RBAC ACCESS DENIED
          </div>
          <h2 className="text-lg font-bold text-white font-display">
            CA Admin Role Required
          </h2>
          <p className="text-xs text-slate-300 leading-relaxed">
            Your active JWT role (<code>{rbacRole || 'user'}</code>) is scoped to <strong>Client Access</strong> only.
            Firm-wide dashboards, multi-client ledgers, financial statements, and audit anomalies require the <strong>CA Admin (<code>admin</code>)</strong> role.
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => setActiveSection('portal')}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-teal-600 hover:bg-teal-500 text-white"
            >
              Go to Client Portal
            </button>
            <button
              type="button"
              onClick={() => void loginWithRbac('admin')}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-purple-600/30 hover:bg-purple-600/40 border border-purple-500/40 text-purple-200"
            >
              Switch to CA Admin
            </button>
          </div>
        </div>
      );
    }
    switch (activeSection) {
      case 'dashboard':
        return <DashboardPage />;
      case 'intelligence':
        return <IntelligencePage />;
      case 'clients':
        return <ClientsPage />;
      case 'documents':
        return <DocumentsPage />;
      case 'scanner':
        return <AiScannerPage />;
      case 'validation':
        return <ValidationPage />;
      case 'compliance':
        return <CompliancePage />;
      case 'financial':
        return <FinancialOverviewPage />;
      case 'reminders':
        return <RemindersPage />;
      case 'tasks':
        return <TasksPage />;
      case 'portal':
        return <ClientPortalPage />;
      case 'reports':
        return <ReportsPage />;
      case 'settings':
        return <SettingsPage />;
      case 'help':
        return <HelpSupportPage />;
      case 'rbac_guard':
        return <RbacEmbeddingsPage />;
    }
  };

  return (
    <div className="min-h-screen flex bg-[#050A14] text-slate-100">
      <Sidebar onOpenProfileModal={() => setProfileModalOpen(true)} />

      <div className="flex-1 flex flex-col min-w-0">
        <Topbar
          onOpenProfileModal={() => setProfileModalOpen(true)}
          onOpenCommandPalette={() => setCommandOpen(true)}
        />

        {rbacRole && (
          <div className="bg-[#081225] border-b border-[#1E2E4E] px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span className={`px-2 py-0.5 rounded-full font-bold uppercase text-[10px] ${
                rbacRole === 'admin' ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40' : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
              }`}>
                {rbacRole === 'admin' ? 'CA Admin (Full Access)' : 'Client (Restricted)'}
              </span>
              <span className="text-slate-400">
                Live JWT RBAC via <code className="text-teal-300">127.0.0.1:8000</code>
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void loginWithRbac('admin')}
                className="px-2.5 py-1 rounded bg-purple-600/20 hover:bg-purple-600/30 border border-purple-500/40 text-purple-200 font-medium"
              >
                Switch to CA Admin
              </button>
              <button
                type="button"
                onClick={() => void loginWithRbac('user')}
                className="px-2.5 py-1 rounded bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-200 font-medium"
              >
                Switch to Client
              </button>
              <button
                type="button"
                onClick={() => void signOutUser()}
                className="px-2.5 py-1 rounded bg-rose-600/15 hover:bg-rose-600/25 border border-rose-500/30 text-rose-300 font-medium"
              >
                Sign Out
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto">
          {renderPage()}
        </main>
      </div>

      <CommandPalette open={commandOpen} onClose={() => setCommandOpen(false)} />
      <FinSightCopilotDrawer />
      <QuickAddModal />
      <ToastContainer />

      <Modal
        open={profileModalOpen}
        onClose={() => setProfileModalOpen(false)}
        title={currentUser.name}
        subtitle={`${currentUser.role} · ${currentUser.department}`}
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4 text-xs">
          <dl className="grid grid-cols-2 gap-3 bg-[#081020] p-4 rounded-xl border border-[#1E2E4E]">
            <div>
              <dt className="text-slate-400">Firm</dt>
              <dd className="font-semibold text-slate-100 mt-0.5">{settings.firmName}</dd>
            </div>
            <div>
              <dt className="text-slate-400">Location</dt>
              <dd className="font-medium text-slate-100 mt-0.5">
                {settings.city}, {settings.state}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400">Email</dt>
              <dd className="font-medium text-slate-100 mt-0.5 break-all">{currentUser.email}</dd>
            </div>
            <div>
              <dt className="text-slate-400">Phone</dt>
              <dd className="font-mono text-slate-100 mt-0.5">{currentUser.phone || 'Not set'}</dd>
            </div>
          </dl>

          <div className="flex justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setProfileModalOpen(false);
                void signOutUser();
              }}
              className="px-4 py-2 text-xs font-medium text-rose-300 bg-rose-500/10 border border-rose-500/30 hover:bg-rose-500/20 rounded-lg"
            >
              Sign Out
            </button>
            <button
              type="button"
              onClick={() => {
                setProfileModalOpen(false);
                setActiveSection('settings');
              }}
              className="px-4 py-2 text-xs font-medium text-white bg-teal-600 hover:bg-teal-500 rounded-lg"
            >
              Edit in Settings
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <PracticeProvider>
        <AppShell />
      </PracticeProvider>
    </ErrorBoundary>
  );
}
