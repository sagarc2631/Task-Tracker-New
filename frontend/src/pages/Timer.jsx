import { useTimer } from "@/context/TimerContext";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { formatHMS } from "@/lib/format";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Link } from "react-router-dom";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { PauseCircle, StopCircle, PlayCircle, ArrowsClockwise } from "@phosphor-icons/react";
import { useAuth } from "@/context/AuthContext";

export default function TimerPage() {
  const { current, liveSeconds, pause, resume, stop } = useTimer();
  const { user } = useAuth();
  const active = current?.active;
  const t = current?.task;
  const c = current?.case;

  const myTasks = useQuery({
    queryKey: ["my-open-tasks"],
    queryFn: async () => (await api.get("/tasks", { params: { assigned_to: user.id } })).data,
    refetchInterval: 4000,
  });

  return (
    <div className="space-y-6" data-testid="timer-page">
      <div>
        <div className="text-xs uppercase tracking-widest text-muted-foreground">Live</div>
        <h1 className="font-heading font-extrabold text-4xl tracking-tighter">Timer</h1>
      </div>

      <Card className="p-8 rounded-sm bg-card border-border">
        {active ? (
          <div className="text-center space-y-6">
            <div className="text-[10px] uppercase tracking-widest text-muted-foreground">Now Tracking</div>
            <div className="font-heading font-extrabold text-2xl">{t?.name}</div>
            <div className="text-sm text-muted-foreground">
              Case: <Link to={`/cases/${c?.id}`} className="font-mono hover:underline">{c?.case_number}</Link>
            </div>
            <div className="flex items-center justify-center gap-2">
              <span className="pulse-dot" />
              <div className="font-mono text-7xl md:text-8xl font-bold tracking-tight" data-testid="timer-page-display">
                {formatHMS(liveSeconds)}
              </div>
            </div>
            <div className="flex items-center justify-center gap-2 pt-4">
              {t?.status === "In Progress" && (
                <Button variant="outline" onClick={() => pause(t.id)} data-testid="timer-page-pause"><PauseCircle size={18} className="mr-1" /> Pause</Button>
              )}
              {t?.status === "Paused" && (
                <Button variant="outline" onClick={() => resume(t.id)} data-testid="timer-page-resume"><ArrowsClockwise size={18} className="mr-1" /> Resume</Button>
              )}
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="destructive" data-testid="timer-page-stop"><StopCircle size={18} className="mr-1" /> Stop &amp; Complete</Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Stop and complete this task?</AlertDialogTitle>
                    <AlertDialogDescription>The current session will be closed and the task marked Completed.</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction onClick={() => stop(t.id)}>Stop &amp; Complete</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          </div>
        ) : (
          <div className="text-center space-y-4 py-8">
            <div className="font-mono text-7xl font-bold text-muted-foreground">00:00:00</div>
            <div className="text-muted-foreground">No task running. Pick one below to start.</div>
          </div>
        )}
      </Card>

      <Card className="p-4 rounded-sm">
        <div className="text-xs uppercase tracking-widest text-muted-foreground mb-3">My Startable Tasks</div>
        <div className="space-y-2">
          {(myTasks.data || []).filter(x => x.status === "Open" || x.status === "Paused").map(x => (
            <Link key={x.id} to={`/tasks/${x.id}`} className="flex items-center gap-3 p-2 border border-border rounded-sm hover:bg-accent">
              <span className="flex-1 truncate">{x.name}</span>
              <span className="text-xs text-muted-foreground">{x.status}</span>
              <span className="font-mono text-xs">{formatHMS(x.duration_seconds)}</span>
            </Link>
          ))}
        </div>
      </Card>
    </div>
  );
}
