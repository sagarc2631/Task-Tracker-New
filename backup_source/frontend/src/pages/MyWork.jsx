import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { statusColor, priorityColor, formatHMS } from "@/lib/format";
import { Link } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { TaskTimerButtons } from "./CaseDetail";

export default function MyWork() {
  const { user } = useAuth();
  const tasks = useQuery({ queryKey: ["my-tasks"], queryFn: async () => (await api.get("/tasks", { params: { assigned_to: user.id } })).data, refetchInterval: 4000 });
  const cases = useQuery({ queryKey: ["my-cases"], queryFn: async () => (await api.get("/cases", { params: { assigned_to: user.id } })).data });

  const today = new Date(); today.setHours(0,0,0,0);
  const tomorrow = new Date(today); tomorrow.setDate(tomorrow.getDate() + 1);
  const nextDay = new Date(tomorrow); nextDay.setDate(nextDay.getDate() + 1);

  const inRange = (d, s, e) => d && new Date(d) >= s && new Date(d) < e;

  const all = tasks.data || [];
  const overdue = all.filter(t => t.due_date && new Date(t.due_date) < today && !["Completed","Cancelled"].includes(t.status));
  const dueToday = all.filter(t => inRange(t.due_date, today, tomorrow));
  const dueTomorrow = all.filter(t => inRange(t.due_date, tomorrow, nextDay));
  const paused = all.filter(t => t.status === "Paused");
  const inProgress = all.filter(t => t.status === "In Progress");
  const recent = all.filter(t => t.status === "Completed").slice(0, 10);

  const Section = ({ title, items }) => (
    <Card className="p-4 rounded-sm">
      <div className="text-xs uppercase tracking-widest text-muted-foreground mb-3">{title} <span className="font-mono">({items.length})</span></div>
      <div className="space-y-2">
        {items.length === 0 && <div className="text-sm text-muted-foreground">Nothing here.</div>}
        {items.map(t => (
          <div key={t.id} className="flex items-center gap-2 border border-border rounded-sm p-2">
            <Link to={`/tasks/${t.id}`} className="flex-1 min-w-0 truncate hover:underline">{t.name}</Link>
            <Badge variant="outline" className={`rounded-sm text-xs ${statusColor(t.status)}`}>{t.status}</Badge>
            <Badge variant="outline" className={`rounded-sm text-xs ${priorityColor(t.priority)}`}>{t.priority}</Badge>
            <div className="font-mono text-xs w-20 text-right">{formatHMS(t.duration_seconds)}</div>
            <TaskTimerButtons t={t} />
          </div>
        ))}
      </div>
    </Card>
  );

  return (
    <div className="space-y-6" data-testid="my-work-page">
      <div>
        <div className="text-xs uppercase tracking-widest text-muted-foreground">Personal</div>
        <h1 className="font-heading font-extrabold text-4xl tracking-tighter">My Work</h1>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Section title="In Progress" items={inProgress} />
        <Section title="Paused" items={paused} />
        <Section title="Due Today" items={dueToday} />
        <Section title="Overdue" items={overdue} />
        <Section title="Due Tomorrow" items={dueTomorrow} />
        <Section title="Recently Completed" items={recent} />
      </div>
      <Card className="p-4 rounded-sm">
        <div className="text-xs uppercase tracking-widest text-muted-foreground mb-3">My Cases</div>
        <div className="space-y-1">
          {(cases.data || []).map(c => (
            <Link key={c.id} to={`/cases/${c.id}`} className="flex items-center gap-3 p-2 border border-border rounded-sm hover:bg-accent">
              <span className="font-mono text-xs text-muted-foreground w-24">{c.case_number}</span>
              <span className="flex-1 truncate">{c.name}</span>
              <Badge variant="outline" className={`rounded-sm ${statusColor(c.status)}`}>{c.status}</Badge>
              <span className="font-mono text-xs">{c.progress}%</span>
            </Link>
          ))}
        </div>
      </Card>
    </div>
  );
}
