import "@/App.css";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { TimerProvider } from "@/context/TimerContext";
import { Toaster } from "@/components/ui/sonner";
import Layout from "@/components/Layout";
import Login from "@/pages/Login";
import Dashboard from "@/pages/Dashboard";
import Cases from "@/pages/Cases";
import CaseDetail from "@/pages/CaseDetail";
import Tasks from "@/pages/Tasks";
import TaskDetail from "@/pages/TaskDetail";
import MyWork from "@/pages/MyWork";
import Calendar from "@/pages/Calendar";
import Timer from "@/pages/Timer";
import Templates from "@/pages/Templates";
import Reports from "@/pages/Reports";
import Analytics from "@/pages/Analytics";
import Notifications from "@/pages/Notifications";
import ActivityLog from "@/pages/ActivityLog";
import Users from "@/pages/Users";
import Settings from "@/pages/Settings";
import Archive from "@/pages/Archive";
import Leaderboard from "@/pages/Leaderboard";

function Protected({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="min-h-screen flex items-center justify-center bg-background text-muted-foreground">Loading…</div>;
  if (!user) return <Navigate to="/login" replace />;
  return <Layout>{children}</Layout>;
}

function App() {
  return (
    <div className="App">
      <BrowserRouter>
        <AuthProvider>
          <TimerProvider>
            <Routes>
              <Route path="/login" element={<Login />} />
              <Route path="/" element={<Protected><Dashboard /></Protected>} />
              <Route path="/my-work" element={<Protected><MyWork /></Protected>} />
              <Route path="/cases" element={<Protected><Cases /></Protected>} />
              <Route path="/cases/:id" element={<Protected><CaseDetail /></Protected>} />
              <Route path="/tasks" element={<Protected><Tasks /></Protected>} />
              <Route path="/tasks/:id" element={<Protected><TaskDetail /></Protected>} />
              <Route path="/calendar" element={<Protected><Calendar /></Protected>} />
              <Route path="/timer" element={<Protected><Timer /></Protected>} />
              <Route path="/templates" element={<Protected><Templates /></Protected>} />
              <Route path="/reports" element={<Protected><Reports /></Protected>} />
              <Route path="/analytics" element={<Protected><Analytics /></Protected>} />
              <Route path="/notifications" element={<Protected><Notifications /></Protected>} />
              <Route path="/activity" element={<Protected><ActivityLog /></Protected>} />
              <Route path="/users" element={<Protected><Users /></Protected>} />
              <Route path="/settings" element={<Protected><Settings /></Protected>} />
              <Route path="/archive" element={<Protected><Archive /></Protected>} />
              <Route path="/leaderboard" element={<Protected><Leaderboard /></Protected>} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
            <Toaster position="top-right" richColors />
          </TimerProvider>
        </AuthProvider>
      </BrowserRouter>
    </div>
  );
}

export default App;
