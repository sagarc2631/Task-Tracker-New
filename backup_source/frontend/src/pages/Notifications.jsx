import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Bell } from "@phosphor-icons/react";

export default function Notifications() {
  const qc = useQueryClient();
  const data = useQuery({ queryKey: ["notifs"], queryFn: async () => (await api.get("/notifications")).data, refetchInterval: 15000 });
  const markRead = async (id) => { await api.post(`/notifications/${id}/read`); qc.invalidateQueries({ queryKey: ["notifs"] }); qc.invalidateQueries({ queryKey: ["notif-count"] }); };
  const markAll = async () => { await api.post("/notifications/read-all"); qc.invalidateQueries({ queryKey: ["notifs"] }); qc.invalidateQueries({ queryKey: ["notif-count"] }); };

  return (
    <div className="space-y-6" data-testid="notifications-page">
      <div className="flex items-end justify-between">
        <div>
          <div className="text-xs uppercase tracking-widest text-muted-foreground">Center</div>
          <h1 className="font-heading font-extrabold text-4xl tracking-tighter">Notifications</h1>
        </div>
        <Button variant="outline" onClick={markAll} data-testid="mark-all-read-btn">Mark all as read</Button>
      </div>
      <div className="space-y-2">
        {(data.data?.items || []).length === 0 && <div className="text-muted-foreground">No notifications yet.</div>}
        {(data.data?.items || []).map(n => (
          <Card key={n.id} className={`p-3 rounded-sm flex items-start gap-3 ${!n.read ? "border-primary" : ""}`}>
            <div className={`w-8 h-8 rounded-sm flex items-center justify-center ${n.read ? "bg-muted" : "bg-primary/20"}`}>
              <Bell size={16} />
            </div>
            <div className="flex-1">
              <div className="font-medium">{n.title}</div>
              <div className="text-sm text-muted-foreground">{n.body}</div>
              <div className="text-xs text-muted-foreground font-mono mt-1">{new Date(n.created_at).toLocaleString()}</div>
            </div>
            {!n.read && <Button size="sm" variant="ghost" onClick={() => markRead(n.id)}>Mark read</Button>}
          </Card>
        ))}
      </div>
    </div>
  );
}
