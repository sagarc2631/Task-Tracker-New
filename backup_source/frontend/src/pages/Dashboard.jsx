import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { formatHMS } from "@/lib/format";
import { Card } from "@/components/ui/card";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Cell,
  PieChart, Pie, LineChart, Line, Legend
} from "recharts";

const KPI_GROUPS = [
  { title: "Cases", items: [
    ["Total Cases", "total_cases"], ["Open", "open_cases"], ["In Progress", "in_progress_cases"],
    ["Paused", "paused_cases"], ["Completed", "completed_cases"], ["Overdue", "overdue_cases"],
  ]},
  { title: "Tasks", items: [
    ["Total Tasks", "total_tasks"], ["Open", "open_tasks"], ["In Progress", "in_progress_tasks"],
    ["Paused", "paused_tasks"], ["Completed", "completed_tasks"], ["Overdue", "overdue_tasks"],
    ["Due Today", "tasks_due_today"], ["My Tasks", "my_tasks"],
  ]},
];

const CHART_COLORS = ["hsl(var(--chart-1))","hsl(var(--chart-2))","hsl(var(--chart-3))","hsl(var(--chart-4))","hsl(var(--chart-5))"];

export default function Dashboard() {
  const kpis = useQuery({ queryKey: ["kpis"], queryFn: async () => (await api.get("/dashboard/kpis")).data });
  const charts = useQuery({ queryKey: ["charts"], queryFn: async () => (await api.get("/dashboard/charts")).data });

  const k = kpis.data || {};
  const c = charts.data || {};

  return (
    <div className="space-y-8" data-testid="dashboard-page">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <div className="text-xs uppercase tracking-widest text-muted-foreground">Overview</div>
          <h1 className="font-heading font-extrabold text-4xl tracking-tighter">Dashboard</h1>
        </div>
        <div className="grid grid-cols-3 gap-4 min-w-[520px]">
          {[
            ["Today","today_seconds"],
            ["This Week","week_seconds"],
            ["This Month","month_seconds"],
          ].map(([label, key]) => (
            <div key={label} className="border border-border rounded-sm p-4 bg-card">
              <div className="text-[10px] uppercase tracking-widest text-muted-foreground">{label}</div>
              <div className="font-mono text-2xl font-semibold mt-1" data-testid={`kpi-${key}`}>{formatHMS(k[key] || 0)}</div>
            </div>
          ))}
        </div>
      </div>

      {KPI_GROUPS.map((g) => (
        <div key={g.title} className="space-y-3">
          <div className="text-xs uppercase tracking-widest text-muted-foreground">{g.title}</div>
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-4">
            {g.items.map(([label, key]) => (
              <div key={key} className="border border-border rounded-sm p-4 bg-card" data-testid={`kpi-card-${key}`}>
                <div className="text-[10px] uppercase tracking-widest text-muted-foreground">{label}</div>
                <div className="font-mono text-3xl font-bold mt-1">{k[key] ?? 0}</div>
              </div>
            ))}
          </div>
        </div>
      ))}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <ChartCard title="Cases by Status">
          <PieChart>
            <Pie data={c.cases_by_status || []} dataKey="value" nameKey="name" outerRadius={80} label>
              {(c.cases_by_status || []).map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
            </Pie>
            <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))" }} />
            <Legend />
          </PieChart>
        </ChartCard>
        <ChartCard title="Tasks by Status">
          <BarChart data={c.tasks_by_status || []}>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
            <XAxis dataKey="name" stroke="hsl(var(--muted-foreground))" fontSize={11} />
            <YAxis stroke="hsl(var(--muted-foreground))" fontSize={11} />
            <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))" }} />
            <Bar dataKey="value" fill="hsl(var(--chart-1))" />
          </BarChart>
        </ChartCard>
        <ChartCard title="Cases by Priority">
          <BarChart data={c.cases_by_priority || []}>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
            <XAxis dataKey="name" stroke="hsl(var(--muted-foreground))" fontSize={11} />
            <YAxis stroke="hsl(var(--muted-foreground))" fontSize={11} />
            <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))" }} />
            <Bar dataKey="value" fill="hsl(var(--chart-2))" />
          </BarChart>
        </ChartCard>
        <ChartCard title="Working Hours by Day (last 7)" span={2}>
          <BarChart data={c.hours_by_day || []}>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
            <XAxis dataKey="name" stroke="hsl(var(--muted-foreground))" fontSize={11} />
            <YAxis stroke="hsl(var(--muted-foreground))" fontSize={11} />
            <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))" }} />
            <Bar dataKey="hours" fill="hsl(var(--chart-3))" />
          </BarChart>
        </ChartCard>
        <ChartCard title="Working Hours by User">
          <BarChart data={c.hours_by_user || []} layout="vertical">
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
            <XAxis type="number" stroke="hsl(var(--muted-foreground))" fontSize={11} />
            <YAxis dataKey="name" type="category" stroke="hsl(var(--muted-foreground))" fontSize={11} width={90} />
            <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))" }} />
            <Bar dataKey="hours" fill="hsl(var(--chart-4))" />
          </BarChart>
        </ChartCard>
        <ChartCard title="Monthly Case Creation" span={2}>
          <LineChart data={c.monthly_created || []}>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
            <XAxis dataKey="name" stroke="hsl(var(--muted-foreground))" fontSize={11} />
            <YAxis stroke="hsl(var(--muted-foreground))" fontSize={11} />
            <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))" }} />
            <Line type="monotone" dataKey="value" stroke="hsl(var(--chart-1))" strokeWidth={2} />
          </LineChart>
        </ChartCard>
        <ChartCard title="Monthly Case Completion">
          <LineChart data={c.monthly_completed || []}>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
            <XAxis dataKey="name" stroke="hsl(var(--muted-foreground))" fontSize={11} />
            <YAxis stroke="hsl(var(--muted-foreground))" fontSize={11} />
            <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))" }} />
            <Line type="monotone" dataKey="value" stroke="hsl(var(--chart-2))" strokeWidth={2} />
          </LineChart>
        </ChartCard>
      </div>
    </div>
  );
}

function ChartCard({ title, children, span }) {
  return (
    <Card className={`p-4 border-border rounded-sm ${span === 2 ? "lg:col-span-2" : ""}`}>
      <div className="text-xs uppercase tracking-widest text-muted-foreground mb-3">{title}</div>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          {children}
        </ResponsiveContainer>
      </div>
    </Card>
  );
}
