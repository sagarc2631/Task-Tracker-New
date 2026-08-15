import { useAuth } from "@/context/AuthContext";
import { useTimer } from "@/context/TimerContext";
import { formatHMS } from "@/lib/format";
import { NavLink, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import {
  Gauge, Briefcase, ListChecks, CalendarBlank, Timer as TimerIcon, Files,
  ChartLine, ChartBar, Bell, Notepad, UsersThree, Gear, SignOut, ListBullets, MoonStars, Sun, PlayCircle, PauseCircle, StopCircle, Archive as ArchiveIcon, Trophy
} from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { statusColor } from "@/lib/format";

const NAV = [
  { to: "/", label: "Dashboard", icon: Gauge, perm: null, testId: "nav-dashboard" },
  { to: "/my-work", label: "My Work", icon: ListBullets, perm: null, testId: "nav-my-work" },
  { to: "/cases", label: "Cases", icon: Briefcase, perm: "case.view", testId: "nav-cases" },
  { to: "/tasks", label: "Tasks", icon: ListChecks, perm: "task.view", testId: "nav-tasks" },
  { to: "/calendar", label: "Calendar", icon: CalendarBlank, perm: null, testId: "nav-calendar" },
  { to: "/timer", label: "Timer", icon: TimerIcon, perm: "timer.use", testId: "nav-timer" },
  { to: "/templates", label: "Templates", icon: Files, perm: null, testId: "nav-templates" },
  { to: "/reports", label: "Reports", icon: ChartLine, perm: "report.view", testId: "nav-reports" },
  { to: "/leaderboard", label: "Leaderboard", icon: Trophy, perm: null, testId: "nav-leaderboard" },
  { to: "/analytics", label: "Analytics", icon: ChartBar, perm: null, testId: "nav-analytics" },
  { to: "/notifications", label: "Notifications", icon: Bell, perm: null, testId: "nav-notifications" },
  { to: "/activity", label: "Activity Log", icon: Notepad, perm: null, testId: "nav-activity" },
  { to: "/archive", label: "Archive", icon: ArchiveIcon, perm: "case.delete", testId: "nav-archive" },
  { to: "/users", label: "Users", icon: UsersThree, perm: "user.manage", testId: "nav-users" },
  { to: "/settings", label: "Settings", icon: Gear, perm: "settings.manage", testId: "nav-settings" },
];

export default function Layout({ children }) {
  const { user, logout, hasPerm } = useAuth();
  const navigate = useNavigate();
  const [theme, setTheme] = useState(() => localStorage.getItem("tt_theme") || "dark");

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    localStorage.setItem("tt_theme", theme);
  }, [theme]);

  const notifQ = useQuery({
    queryKey: ["notif-count"],
    queryFn: async () => (await api.get("/notifications")).data,
    refetchInterval: 30000,
    enabled: !!user,
  });

  return (
    <div className="min-h-screen flex bg-background text-foreground">
      {/* Sidebar */}
      <aside className="w-60 shrink-0 border-r border-border bg-card flex flex-col" data-testid="sidebar">
        <div className="px-5 pt-6 pb-4 border-b border-border">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-sm bg-primary flex items-center justify-center">
              <TimerIcon size={18} weight="bold" className="text-primary-foreground" />
            </div>
            <div>
              <div className="font-heading font-bold tracking-tight text-lg leading-none">Task Tracker</div>
              <div className="text-[10px] text-muted-foreground uppercase tracking-widest">Enterprise</div>
            </div>
          </div>
        </div>
        <nav className="flex-1 overflow-y-auto tt-scroll py-2">
          {NAV.filter((n) => !n.perm || hasPerm(n.perm)).map((n) => {
            const Icon = n.icon;
            return (
              <NavLink key={n.to} to={n.to} end={n.to === "/"} data-testid={n.testId}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-5 py-2.5 text-sm border-l-2 transition-colors ${
                    isActive
                      ? "border-primary bg-accent text-foreground"
                      : "border-transparent text-muted-foreground hover:text-foreground hover:bg-accent"
                  }`
                }>
                <Icon size={18} />
                <span className="flex-1">{n.label}</span>
                {n.to === "/notifications" && notifQ.data?.unread > 0 && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded-sm bg-primary text-primary-foreground font-mono">
                    {notifQ.data.unread}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>
        <div className="border-t border-border p-3 space-y-2">
          <button
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            data-testid="theme-toggle-btn"
            className="w-full flex items-center gap-2 px-3 py-2 text-sm rounded-sm border border-border hover:bg-accent">
            {theme === "dark" ? <Sun size={16} /> : <MoonStars size={16} />}
            {theme === "dark" ? "Light mode" : "Dark mode"}
          </button>
          <div className="flex items-center gap-2 px-2 py-1">
            <div className="w-8 h-8 rounded-sm bg-muted flex items-center justify-center font-mono text-sm">
              {user?.name?.[0]?.toUpperCase() || "U"}
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium truncate">{user?.name}</div>
              <div className="text-[10px] text-muted-foreground uppercase tracking-wider">{user?.role?.replace("_"," ")}</div>
            </div>
            <Button variant="ghost" size="icon" data-testid="logout-btn" onClick={async () => { await logout(); navigate("/login"); }}>
              <SignOut size={16} />
            </Button>
          </div>
        </div>
      </aside>

      {/* Main */}
      <div className="flex-1 flex flex-col min-w-0">
        <GlobalTimerBar />
        <main className="flex-1 overflow-y-auto tt-scroll p-6">{children}</main>
      </div>
    </div>
  );
}

function GlobalTimerBar() {
  const { current, liveSeconds, start, pause, resume, stop } = useTimer();
  const active = current?.active;
  const task = current?.task;
  const kase = current?.case;

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-card/80 backdrop-blur-xl">
      <div className="flex items-center gap-4 px-6 py-3">
        {active ? (
          <div className="flex items-center gap-4 flex-1 min-w-0">
            <div className="flex items-center">
              <span className="pulse-dot" />
              <div className="font-mono text-2xl font-semibold tracking-wide" data-testid="global-timer-display">
                {formatHMS(liveSeconds)}
              </div>
            </div>
            <div className="hidden md:flex flex-col min-w-0">
              <div className="text-xs text-muted-foreground uppercase tracking-wider">Now Tracking</div>
              <div className="text-sm font-medium truncate" data-testid="global-timer-task">
                {task?.name} <span className="text-muted-foreground">· {kase?.case_number}</span>
              </div>
            </div>
            <div className="ml-auto flex items-center gap-2">
              <Button variant="outline" size="sm" data-testid="global-timer-pause-btn" onClick={() => pause(task.id)}>
                <PauseCircle size={16} className="mr-1" /> Pause
              </Button>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="destructive" size="sm" data-testid="global-timer-stop-btn">
                    <StopCircle size={16} className="mr-1" /> Stop
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Stop and complete this task?</AlertDialogTitle>
                    <AlertDialogDescription>
                      This will mark the task as Completed and close the current time session.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel data-testid="global-stop-cancel">Cancel</AlertDialogCancel>
                    <AlertDialogAction data-testid="global-stop-confirm" onClick={() => stop(task.id)}>Stop &amp; Complete</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 flex-1 text-sm text-muted-foreground">
            <TimerIcon size={16} />
            No active task timer. Start a task from the Tasks page.
          </div>
        )}
      </div>
      {active && task && (
        <div className="border-t border-border/60 px-6 py-1.5 flex items-center gap-3 text-xs">
          <Badge variant="outline" className={`rounded-sm ${statusColor(task.status)}`}>{task.status}</Badge>
          <span className="text-muted-foreground">Session started at{" "}
            <span className="font-mono">{new Date(current.session.session_start).toLocaleTimeString()}</span>
          </span>
        </div>
      )}
    </header>
  );
}

export { GlobalTimerBar };
