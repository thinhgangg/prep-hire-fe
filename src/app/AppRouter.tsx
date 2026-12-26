import { Suspense, lazy } from "react";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useNavigate,
} from "react-router-dom";
import { AuthProvider, useAuth } from "../auth/AuthContext";
import { RoleGuard } from "../auth/RoleGuard";
import { getStaffBasePath, HOME_BY_ROLE } from "../auth/types";
import { ErrorBoundary } from "../components/common/ErrorBoundary";
import { Toaster } from "../components/ui/toast";
import { AuthPage } from "../auth/AuthPage";
import { Dashboard, type Page } from "../App";
import { loadInterviewSession } from "../services/interviewApi";

// Route-level code splitting to keep initial /login bundle lightweight
const AccountsPage = lazy(() =>
  import("../admin/pages/AccountsPage").then((m) => ({
    default: m.AccountsPage,
  })),
);
const CandidatesPage = lazy(() =>
  import("../admin/pages/CandidatesPage").then((m) => ({
    default: m.CandidatesPage,
  })),
);
const JobsPage = lazy(() =>
  import("../admin/pages/JobsPage").then((m) => ({ default: m.JobsPage })),
);
const JobEditorPage = lazy(() =>
  import("../admin/pages/JobEditorPage").then((m) => ({
    default: m.JobEditorPage,
  })),
);
const JobWorkspacePage = lazy(() =>
  import("../admin/pages/JobWorkspacePage").then((m) => ({
    default: m.JobWorkspacePage,
  })),
);
const SystemHealthPage = lazy(() =>
  import("../admin/pages/SystemHealthPage").then((m) => ({
    default: m.SystemHealthPage,
  })),
);
const InterviewsPage = lazy(() =>
  import("../Pages").then((m) => ({ default: m.InterviewsPage })),
);
const ReportsPage = lazy(() =>
  import("../Pages").then((m) => ({ default: m.ReportsPage })),
);
const ReportPage = lazy(() =>
  import("../Pages").then((m) => ({ default: m.ReportPage })),
);
const SettingsPage = lazy(() =>
  import("../Pages").then((m) => ({ default: m.SettingsPage })),
);
const HelpCenterPage = lazy(() =>
  import("../Pages").then((m) => ({ default: m.HelpCenterPage })),
);
const AnalysisPage = lazy(() =>
  import("../Pages").then((m) => ({ default: m.AnalysisPage })),
);
const DeviceCheckPage = lazy(() =>
  import("../Pages").then((m) => ({ default: m.DeviceCheckPage })),
);
const InterviewRoom = lazy(() =>
  import("../Pages").then((m) => ({ default: m.InterviewRoom })),
);
const ProcessingPage = lazy(() =>
  import("../Pages").then((m) => ({ default: m.ProcessingPage })),
);

const CandidateHome = lazy(() =>
  import("../candidate/CandidatePages").then((m) => ({
    default: m.CandidateHome,
  })),
);
const CandidateJobs = lazy(() =>
  import("../candidate/CandidatePages").then((m) => ({
    default: m.CandidateJobs,
  })),
);
const CandidateCreateInterview = lazy(() =>
  import("../candidate/CandidatePages").then((m) => ({
    default: m.CandidateCreateInterview,
  })),
);
const CandidateResults = lazy(() =>
  import("../candidate/CandidatePages").then((m) => ({
    default: m.CandidateResults,
  })),
);
const CandidateResultDetail = lazy(() =>
  import("../candidate/CandidatePages").then((m) => ({
    default: m.CandidateResultDetail,
  })),
);
const CandidateSettings = lazy(() =>
  import("../candidate/CandidatePages").then((m) => ({
    default: m.CandidateSettings,
  })),
);
const CandidateHelp = lazy(() =>
  import("../candidate/CandidatePages").then((m) => ({
    default: m.CandidateHelp,
  })),
);

function PageLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f8f9fa]">
      <div className="flex items-center gap-3 rounded-xl border border-zinc-200 bg-white px-5 py-3 text-sm font-medium text-zinc-600 shadow-sm">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-emerald-600 border-t-transparent" />
        Đang tải trang...
      </div>
    </div>
  );
}

function buildStaffPaths(base: "/hr" | "/admin"): Record<Page, string> {
  return {
    login: "/login",
    dashboard: `${base}/dashboard`,
    start: `${base}/interviews`,
    interviews: `${base}/interviews`,
    candidates: `${base}/candidates`,
    accounts: "/admin/accounts",
    jobs: `${base}/jobs`,
    reports: `${base}/reports`,
    system: "/admin/system",
    settings: `${base}/settings`,
    help: `${base}/help`,
    analysis: `${base}/interviews/active/analysis`,
    device: `${base}/interviews/active/device-check`,
    room: `${base}/interviews/active/room`,
    processing: `${base}/interviews/active/processing`,
    report: `${base}/reports/latest`,
  };
}

function StaffScreen({
  component: Component,
}: {
  component: React.ComponentType<{ go: (page: Page) => void }>;
}) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const paths = buildStaffPaths(getStaffBasePath(user?.role));
  return <Component go={(page) => navigate(paths[page])} />;
}

function CandidateFlow({
  screen,
}: {
  screen: "device" | "room" | "processing";
}) {
  const navigate = useNavigate();
  const go = (page: Page) => {
    const currentSession = loadInterviewSession();
    const targetSessionId = currentSession?.session_id || "latest";
    const paths: Partial<Record<Page, string>> = {
      dashboard: "/app",
      start: "/app/interviews/new",
      device: "/app/interviews/device-check",
      room: "/app/interviews/room",
      processing: "/app/interviews/processing",
      report: `/app/results/${targetSessionId}`,
    };
    navigate(paths[page] || "/app");
  };
  if (screen === "device") return <DeviceCheckPage go={go} />;
  if (screen === "room") return <InterviewRoom go={go} />;
  return <ProcessingPage go={go} />;
}

function LoginRoute() {
  const navigate = useNavigate();
  return (
    <AuthPage
      mode="login"
      onLogin={() => navigate("/")}
      onCandidate={() => navigate("/app")}
    />
  );
}

function RegisterRoute() {
  const navigate = useNavigate();
  return (
    <AuthPage
      mode="register"
      onLogin={() => navigate("/")}
      onCandidate={() => navigate("/app")}
    />
  );
}

function RootRedirect() {
  const { user, authLoading } = useAuth();
  if (authLoading) return <PageLoader />;
  return <Navigate to={user ? HOME_BY_ROLE[user.role] : "/login"} replace />;
}

const adminOnly = (node: React.ReactNode) => (
  <RoleGuard roles={["ADMIN"]}>{node}</RoleGuard>
);
const hrOnly = (node: React.ReactNode) => (
  <RoleGuard roles={["HR"]}>{node}</RoleGuard>
);
const candidate = (node: React.ReactNode) => (
  <RoleGuard roles={["CANDIDATE"]}>{node}</RoleGuard>
);

function AppRoutes() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route path="/" element={<RootRedirect />} />
        <Route path="/login" element={<LoginRoute />} />
        <Route path="/register" element={<RegisterRoute />} />

        {/* ADMIN Portal (/admin/*) */}
        <Route
          path="/admin/dashboard"
          element={adminOnly(<StaffScreen component={Dashboard} />)}
        />
        <Route
          path="/admin/interviews"
          element={adminOnly(<StaffScreen component={InterviewsPage} />)}
        />
        <Route
          path="/admin/interviews/new"
          element={<Navigate to="/admin/interviews" replace />}
        />
        <Route
          path="/admin/interviews/:id/analysis"
          element={adminOnly(<StaffScreen component={AnalysisPage} />)}
        />
        <Route
          path="/admin/interviews/:id/device-check"
          element={adminOnly(<StaffScreen component={DeviceCheckPage} />)}
        />
        <Route
          path="/admin/interviews/:id/room"
          element={adminOnly(<StaffScreen component={InterviewRoom} />)}
        />
        <Route
          path="/admin/interviews/:id/processing"
          element={adminOnly(<StaffScreen component={ProcessingPage} />)}
        />
        <Route
          path="/admin/candidates"
          element={adminOnly(<StaffScreen component={CandidatesPage} />)}
        />
        <Route
          path="/admin/accounts"
          element={adminOnly(<StaffScreen component={AccountsPage} />)}
        />
        <Route
          path="/admin/jobs"
          element={adminOnly(<StaffScreen component={JobsPage} />)}
        />
        <Route
          path="/admin/jobs/:id"
          element={adminOnly(<StaffScreen component={JobWorkspacePage} />)}
        />
        <Route
          path="/admin/jobs/:id/edit"
          element={adminOnly(<StaffScreen component={JobEditorPage} />)}
        />
        <Route
          path="/admin/reports"
          element={adminOnly(<StaffScreen component={ReportsPage} />)}
        />
        <Route
          path="/admin/reports/:id"
          element={adminOnly(<StaffScreen component={ReportPage} />)}
        />
        <Route
          path="/admin/settings"
          element={adminOnly(<StaffScreen component={SettingsPage} />)}
        />
        <Route
          path="/admin/system"
          element={adminOnly(<StaffScreen component={SystemHealthPage} />)}
        />
        <Route
          path="/admin/help"
          element={adminOnly(<StaffScreen component={HelpCenterPage} />)}
        />

        {/* HR Portal (/hr/*) */}
        <Route
          path="/hr/dashboard"
          element={hrOnly(<StaffScreen component={Dashboard} />)}
        />
        <Route
          path="/hr/interviews"
          element={hrOnly(<StaffScreen component={InterviewsPage} />)}
        />
        <Route
          path="/hr/interviews/new"
          element={<Navigate to="/hr/interviews" replace />}
        />
        <Route
          path="/hr/interviews/:id/analysis"
          element={hrOnly(<StaffScreen component={AnalysisPage} />)}
        />
        <Route
          path="/hr/interviews/:id/device-check"
          element={hrOnly(<StaffScreen component={DeviceCheckPage} />)}
        />
        <Route
          path="/hr/interviews/:id/room"
          element={hrOnly(<StaffScreen component={InterviewRoom} />)}
        />
        <Route
          path="/hr/interviews/:id/processing"
          element={hrOnly(<StaffScreen component={ProcessingPage} />)}
        />
        <Route
          path="/hr/candidates"
          element={hrOnly(<StaffScreen component={CandidatesPage} />)}
        />
        <Route
          path="/hr/jobs"
          element={hrOnly(<StaffScreen component={JobsPage} />)}
        />
        <Route
          path="/hr/jobs/new"
          element={hrOnly(<StaffScreen component={JobEditorPage} />)}
        />
        <Route
          path="/hr/jobs/:id"
          element={hrOnly(<StaffScreen component={JobWorkspacePage} />)}
        />
        <Route
          path="/hr/jobs/:id/edit"
          element={hrOnly(<StaffScreen component={JobEditorPage} />)}
        />
        <Route
          path="/hr/reports"
          element={hrOnly(<StaffScreen component={ReportsPage} />)}
        />
        <Route
          path="/hr/reports/:id"
          element={hrOnly(<StaffScreen component={ReportPage} />)}
        />
        <Route
          path="/hr/settings"
          element={hrOnly(<StaffScreen component={SettingsPage} />)}
        />
        <Route
          path="/hr/help"
          element={hrOnly(<StaffScreen component={HelpCenterPage} />)}
        />

        <Route path="/app" element={candidate(<CandidateHome />)} />
        <Route path="/app/jobs" element={candidate(<CandidateJobs />)} />
        <Route
          path="/app/interviews/new"
          element={candidate(<CandidateCreateInterview />)}
        />
        <Route
          path="/app/interviews/device-check"
          element={candidate(<CandidateFlow screen="device" />)}
        />
        <Route
          path="/app/interviews/room"
          element={candidate(<CandidateFlow screen="room" />)}
        />
        <Route
          path="/app/interviews/processing"
          element={candidate(<CandidateFlow screen="processing" />)}
        />
        <Route
          path="/app/interviews/:id/device-check"
          element={candidate(<CandidateFlow screen="device" />)}
        />
        <Route
          path="/app/interviews/:id/room"
          element={candidate(<CandidateFlow screen="room" />)}
        />
        <Route
          path="/app/interviews/:id/processing"
          element={candidate(<CandidateFlow screen="processing" />)}
        />
        <Route path="/app/results" element={candidate(<CandidateResults />)} />
        <Route
          path="/app/results/:id"
          element={candidate(<CandidateResultDetail />)}
        />
        <Route
          path="/app/profile"
          element={<Navigate to="/app/settings" replace />}
        />
        <Route path="/app/settings" element={candidate(<CandidateSettings />)} />
        <Route path="/app/help" element={candidate(<CandidateHelp />)} />
        <Route path="*" element={<RootRedirect />} />
      </Routes>
    </Suspense>
  );
}

export default function AppRouter() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AuthProvider>
          <AppRoutes />
          <Toaster />
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
