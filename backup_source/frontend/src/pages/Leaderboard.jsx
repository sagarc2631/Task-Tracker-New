import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatHMS } from "@/lib/format";
import { Trophy, Medal, Fire } from "@phosphor-icons/react";

const RANGES = [
  { value: "7", label: "Last 7 days" },
  { value: "1", label: "Today" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last quarter" },
];

export default function Leaderboard() {
  const [days, setDays] = useState("7");
  const data = useQuery({
    queryKey: ["leaderboard", days],
    queryFn: async () => (await api.get("/reports/leaderboard", { params: { days } })).data,
    refetchInterval: 15000,
  });
  const rows = data.data?.rows || [];
  const top = rows.slice(0, 3);
  const rest = rows.slice(3);
  const maxSeconds = top[0]?.seconds || 1;

  return (
    <div className="space-y-6" data-testid="leaderboard-page">
      <div className="flex items-end justify-between flex-wrap gap-4">
        <div>
          <div className="text-xs uppercase tracking-widest text-muted-foreground">Celebrate</div>
          <h1 className="font-heading font-extrabold text-4xl tracking-tighter">Team Leaderboard</h1>
          <p className="text-sm text-muted-foreground mt-1">Who shipped the most hours and tasks. Archived work is excluded.</p>
        </div>
        <Select value={days} onValueChange={setDays}>
          <SelectTrigger className="w-48" data-testid="leaderboard-range-select"><SelectValue /></SelectTrigger>
          <SelectContent>{RANGES.map(r => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}</SelectContent>
        </Select>
      </div>

      {top.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[1, 0, 2].map((pos) => {
            const r = top[pos]; if (!r) return <div key={pos} />;
            const emphasis = pos === 0;
            const rank = r.rank;
            const icon = rank === 1 ? <Trophy weight="fill" size={28} className="text-primary" /> :
                         rank === 2 ? <Medal weight="fill" size={26} className="text-muted-foreground" /> :
                         <Fire weight="fill" size={24} className="text-orange-400" />;
            return (
              <Card key={r.user_id} className={`p-6 rounded-sm border-border ${emphasis ? "md:scale-105 md:-translate-y-2 border-primary/40 shadow-lg shadow-primary/10" : ""}`} data-testid={`podium-rank-${rank}`}>
                <div className="flex items-center justify-between">
                  <div className="text-[10px] uppercase tracking-widest text-muted-foreground">Rank #{rank}</div>
                  {icon}
                </div>
                <div className="mt-3 font-heading font-extrabold text-2xl truncate">{r.name}</div>
                <div className="text-xs text-muted-foreground font-mono truncate">{r.role?.replace("_"," ")} · {r.department || "—"}</div>
                <div className="mt-4 font-mono text-3xl font-bold tracking-tight">{formatHMS(r.seconds)}</div>
                <div className="text-xs text-muted-foreground uppercase tracking-widest">worked</div>
                <div className="mt-3 flex gap-4 text-sm">
                  <div><span className="font-mono font-bold">{r.completed_tasks}</span> <span className="text-muted-foreground text-xs">tasks</span></div>
                  <div><span className="font-mono font-bold">{r.sessions}</span> <span className="text-muted-foreground text-xs">sessions</span></div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Card className="p-0 rounded-sm overflow-hidden">
        <div className="p-4 border-b border-border text-xs uppercase tracking-widest text-muted-foreground">Full ranking</div>
        <div>
          {rows.length === 0 && <div className="p-8 text-center text-muted-foreground">No completed work in this range yet.</div>}
          {rows.map((r) => (
            <div key={r.user_id} className="grid grid-cols-[60px_1fr_120px_100px_1fr] gap-3 items-center px-4 py-3 border-b border-border last:border-b-0" data-testid={`leaderboard-row-${r.user_id}`}>
              <div className="font-mono text-lg font-bold">#{r.rank}</div>
              <div>
                <div className="font-medium">{r.name}</div>
                <div className="text-xs text-muted-foreground font-mono">{r.role?.replace("_"," ")}</div>
              </div>
              <div className="text-right">
                <div className="font-mono font-bold">{formatHMS(r.seconds)}</div>
                <div className="text-[10px] uppercase tracking-widest text-muted-foreground">worked</div>
              </div>
              <div className="text-right">
                <div className="font-mono font-bold">{r.completed_tasks}</div>
                <div className="text-[10px] uppercase tracking-widest text-muted-foreground">tasks done</div>
              </div>
              <div className="relative h-2 bg-muted rounded-sm overflow-hidden">
                <div className="absolute inset-y-0 left-0 bg-primary" style={{ width: `${Math.min(100, (r.seconds / maxSeconds) * 100)}%` }} />
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
