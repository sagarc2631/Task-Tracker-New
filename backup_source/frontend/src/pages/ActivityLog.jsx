import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Card } from "@/components/ui/card";

export default function ActivityLog() {
  const data = useQuery({ queryKey: ["activity-all"], queryFn: async () => (await api.get("/activity")).data, refetchInterval: 10000 });
  return (
    <div className="space-y-6" data-testid="activity-page">
      <div>
        <div className="text-xs uppercase tracking-widest text-muted-foreground">Audit</div>
        <h1 className="font-heading font-extrabold text-4xl tracking-tighter">Activity Log</h1>
      </div>
      <Card className="p-4 rounded-sm">
        <div className="space-y-1">
          {(data.data || []).map(a => (
            <div key={a.id} className="grid grid-cols-[180px_120px_140px_1fr] gap-3 text-sm p-2 border-b border-border font-mono text-xs">
              <span className="text-muted-foreground">{new Date(a.timestamp).toLocaleString()}</span>
              <span className="text-primary">{a.action}</span>
              <span>{a.user_name}</span>
              <span className="truncate text-muted-foreground">{a.entity_type} · {a.entity_id.slice(0,8)}</span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
