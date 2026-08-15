import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Calendar as CalendarComp } from "@/components/ui/calendar";
import { Badge } from "@/components/ui/badge";
import { Link } from "react-router-dom";
import { statusColor } from "@/lib/format";

export default function CalendarPage() {
  const [month, setMonth] = useState(new Date());
  const [selected, setSelected] = useState(new Date());
  const start = new Date(month.getFullYear(), month.getMonth(), 1).toISOString().slice(0,10);
  const end = new Date(month.getFullYear(), month.getMonth() + 1, 0).toISOString().slice(0,10);
  const items = useQuery({
    queryKey: ["calendar", start, end],
    queryFn: async () => (await api.get("/calendar", { params: { start, end } })).data,
  });

  const dayKey = (d) => new Date(d).toISOString().slice(0,10);
  const selKey = selected ? dayKey(selected) : null;
  const dayTasks = (items.data?.tasks || []).filter(t => t.due_date && dayKey(t.due_date) === selKey);
  const dayCases = (items.data?.cases || []).filter(c => c.due_date && dayKey(c.due_date) === selKey);

  return (
    <div className="space-y-6" data-testid="calendar-page">
      <div>
        <div className="text-xs uppercase tracking-widest text-muted-foreground">Plan</div>
        <h1 className="font-heading font-extrabold text-4xl tracking-tighter">Calendar</h1>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="p-4 rounded-sm lg:col-span-1">
          <CalendarComp
            mode="single"
            selected={selected}
            onSelect={setSelected}
            month={month}
            onMonthChange={setMonth}
            className="rounded-sm border border-border"
          />
        </Card>
        <Card className="p-4 rounded-sm lg:col-span-2 space-y-4">
          <div>
            <div className="text-xs uppercase tracking-widest text-muted-foreground">Selected day</div>
            <div className="font-heading text-2xl font-bold mt-1">{selected?.toDateString()}</div>
          </div>
          <div>
            <div className="text-xs uppercase tracking-widest text-muted-foreground mb-2">Tasks due</div>
            {dayTasks.length === 0 && <div className="text-sm text-muted-foreground">No tasks on this day.</div>}
            {dayTasks.map(t => (
              <Link key={t.id} to={`/tasks/${t.id}`} className="flex items-center gap-2 p-2 border border-border rounded-sm hover:bg-accent">
                <span className="flex-1">{t.name}</span>
                <Badge variant="outline" className={`rounded-sm ${statusColor(t.status)}`}>{t.status}</Badge>
              </Link>
            ))}
          </div>
          <div>
            <div className="text-xs uppercase tracking-widest text-muted-foreground mb-2">Cases due</div>
            {dayCases.length === 0 && <div className="text-sm text-muted-foreground">No cases on this day.</div>}
            {dayCases.map(c => (
              <Link key={c.id} to={`/cases/${c.id}`} className="flex items-center gap-2 p-2 border border-border rounded-sm hover:bg-accent">
                <span className="font-mono text-xs w-24">{c.case_number}</span>
                <span className="flex-1">{c.name}</span>
                <Badge variant="outline" className={`rounded-sm ${statusColor(c.status)}`}>{c.status}</Badge>
              </Link>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
