import { useParams, Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { statusColor, priorityColor, formatHMS, PRIORITIES, TASK_STATUSES } from "@/lib/format";
import { useState } from "react";
import { toast } from "sonner";
import { TaskTimerButtons } from "./CaseDetail";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Trash } from "@phosphor-icons/react";
import { useNavigate } from "react-router-dom";

export default function TaskDetail() {
  const { id } = useParams();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const task = useQuery({ queryKey: ["task", id], queryFn: async () => (await api.get(`/tasks/${id}`)).data, refetchInterval: 2000 });
  const sessions = useQuery({ queryKey: ["task-sessions", id], queryFn: async () => (await api.get(`/timer/sessions/${id}`)).data, refetchInterval: 3000 });
  const comments = useQuery({ queryKey: ["comments", "task", id], queryFn: async () => (await api.get("/comments", { params: { entity_type: "task", entity_id: id } })).data });
  const activity = useQuery({ queryKey: ["activity", id], queryFn: async () => (await api.get("/activity", { params: { entity_id: id } })).data });
  const users = useQuery({ queryKey: ["users"], queryFn: async () => (await api.get("/users")).data });
  const [comment, setComment] = useState("");
  const [editOpen, setEditOpen] = useState(false);
  const [edit, setEdit] = useState({});

  if (!task.data) return <div className="text-muted-foreground">Loading…</div>;
  const t = task.data;

  const addComment = async () => {
    if (!comment.trim()) return;
    await api.post("/comments", { entity_type: "task", entity_id: id, comment });
    setComment("");
    qc.invalidateQueries({ queryKey: ["comments", "task", id] });
  };

  const openEdit = () => {
    setEdit({ name: t.name, description: t.description, priority: t.priority, status: t.status, due_date: t.due_date || "", assigned_to: t.assigned_to || "" });
    setEditOpen(true);
  };
  const saveEdit = async (e) => {
    e.preventDefault();
    try {
      const payload = { ...edit };
      if (!payload.due_date) payload.due_date = null;
      if (!payload.assigned_to) payload.assigned_to = null;
      await api.patch(`/tasks/${id}`, payload);
      toast.success("Task updated");
      setEditOpen(false);
      qc.invalidateQueries({ queryKey: ["task", id] });
    } catch (e) { toast.error(e?.response?.data?.detail || "Failed"); }
  };

  return (
    <div className="space-y-6" data-testid="task-detail-page">
      <div>
        <Link to={`/cases/${t.case_id}`} className="text-xs uppercase tracking-widest text-muted-foreground hover:text-foreground">← Back to case</Link>
        <h1 className="font-heading font-extrabold text-4xl tracking-tighter mt-1">{t.name}</h1>
        <div className="flex gap-2 mt-2 items-center">
          <Badge variant="outline" className={`rounded-sm ${statusColor(t.status)}`}>{t.status}</Badge>
          <Badge variant="outline" className={`rounded-sm ${priorityColor(t.priority)}`}>{t.priority}</Badge>
          <span className="text-xs text-muted-foreground font-mono">Seq #{t.sequence}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card className="p-4 rounded-sm">
          <div className="text-[10px] uppercase tracking-widest text-muted-foreground">Duration</div>
          <div className="mt-2 font-mono text-3xl font-bold" data-testid="task-duration">{formatHMS(t.duration_seconds)}</div>
        </Card>
        <Card className="p-4 rounded-sm">
          <div className="text-[10px] uppercase tracking-widest text-muted-foreground">Timer</div>
          <div className="mt-3"><TaskTimerButtons t={t} /></div>
        </Card>
        <Card className="p-4 rounded-sm">
          <div className="text-[10px] uppercase tracking-widest text-muted-foreground">Assignee</div>
          <div className="mt-2">{(users.data || []).find(u => u.id === t.assigned_to)?.name || "Unassigned"}</div>
        </Card>
        <Card className="p-4 rounded-sm">
          <div className="text-[10px] uppercase tracking-widest text-muted-foreground">Due</div>
          <div className="mt-2 font-mono">{t.due_date || "—"}</div>
        </Card>
      </div>

      <div className="flex gap-2">
        <Button variant="outline" onClick={openEdit} data-testid="edit-task-btn">Edit Task</Button>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="destructive" data-testid="delete-task-btn"><Trash size={16} className="mr-1" /> Delete Task</Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete task "{t.name}"?</AlertDialogTitle>
              <AlertDialogDescription>The task will be archived and removed from its case.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction data-testid="confirm-delete-task" onClick={async () => {
                try {
                  await api.delete(`/tasks/${id}`);
                  toast.success("Task deleted");
                  qc.invalidateQueries();
                  navigate(`/cases/${t.case_id}`);
                } catch (e) { toast.error(e?.response?.data?.detail || "Failed"); }
              }}>Delete</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>

      <Tabs defaultValue="sessions">
        <TabsList>
          <TabsTrigger value="sessions" data-testid="tab-sessions">Time Sessions</TabsTrigger>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="comments">Comments</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
        </TabsList>
        <TabsContent value="sessions" className="space-y-2">
          <div className="text-xs text-muted-foreground">Each session captures Start → Pause (or Stop). Durations are summed to the total.</div>
          <div className="border border-border rounded-sm bg-card">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-left p-2 font-medium">#</th>
                  <th className="text-left p-2 font-medium">Start</th>
                  <th className="text-left p-2 font-medium">End</th>
                  <th className="text-left p-2 font-medium">Duration</th>
                  <th className="text-left p-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {(sessions.data || []).map((s, i) => (
                  <tr key={s.id} className="border-b border-border/60" data-testid={`session-row-${i}`}>
                    <td className="p-2 font-mono">{i + 1}</td>
                    <td className="p-2 font-mono text-xs">{new Date(s.session_start).toLocaleString()}</td>
                    <td className="p-2 font-mono text-xs">{s.session_end ? new Date(s.session_end).toLocaleString() : "—"}</td>
                    <td className="p-2 font-mono">{formatHMS(s.duration_seconds)}</td>
                    <td className="p-2"><Badge variant="outline" className="rounded-sm">{s.status}</Badge></td>
                  </tr>
                ))}
                {(sessions.data || []).length === 0 && (
                  <tr><td colSpan={5} className="text-center p-6 text-muted-foreground">No sessions yet. Start the timer.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </TabsContent>
        <TabsContent value="overview">
          <Card className="p-6 rounded-sm space-y-3">
            <div><span className="text-muted-foreground text-sm">Description:</span> {t.description || "—"}</div>
            <div><span className="text-muted-foreground text-sm">Remarks:</span> {t.remarks || "—"}</div>
            <div><span className="text-muted-foreground text-sm">Start:</span> <span className="font-mono">{t.start_time || "—"}</span></div>
            <div><span className="text-muted-foreground text-sm">Pause:</span> <span className="font-mono">{t.pause_time || "—"}</span></div>
            <div><span className="text-muted-foreground text-sm">Resume:</span> <span className="font-mono">{t.resume_time || "—"}</span></div>
            <div><span className="text-muted-foreground text-sm">Stop:</span> <span className="font-mono">{t.stop_time || "—"}</span></div>
          </Card>
        </TabsContent>
        <TabsContent value="comments" className="space-y-2">
          <div className="flex gap-2">
            <Input value={comment} onChange={(e)=>setComment(e.target.value)} placeholder="Write a comment…" data-testid="task-comment-input" />
            <Button onClick={addComment} data-testid="task-comment-btn">Post</Button>
          </div>
          {(comments.data || []).map(c => (
            <Card key={c.id} className="p-3 rounded-sm">
              <div className="text-xs text-muted-foreground font-mono">{c.user_name} · {new Date(c.created_at).toLocaleString()}</div>
              <div className="mt-1">{c.comment}</div>
            </Card>
          ))}
        </TabsContent>
        <TabsContent value="activity">
          <div className="space-y-1">
            {(activity.data || []).map(a => (
              <div key={a.id} className="border border-border rounded-sm p-2 px-3 text-xs font-mono flex gap-3">
                <span className="text-muted-foreground">{new Date(a.timestamp).toLocaleString()}</span>
                <span className="text-primary">{a.action}</span>
                <span>{a.user_name}</span>
              </div>
            ))}
          </div>
        </TabsContent>
      </Tabs>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Edit Task</DialogTitle></DialogHeader>
          <form onSubmit={saveEdit} className="space-y-3" data-testid="edit-task-form">
            <div><Label>Name</Label><Input value={edit.name || ""} onChange={(e)=>setEdit({...edit, name: e.target.value})} required /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Status</Label>
                <Select value={edit.status} onValueChange={(v)=>setEdit({...edit, status: v})}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{TASK_STATUSES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div><Label>Priority</Label>
                <Select value={edit.priority} onValueChange={(v)=>setEdit({...edit, priority: v})}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{PRIORITIES.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <div><Label>Assignee</Label>
              <Select value={edit.assigned_to || "none"} onValueChange={(v)=>setEdit({...edit, assigned_to: v === "none" ? "" : v})}>
                <SelectTrigger><SelectValue placeholder="Unassigned" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Unassigned</SelectItem>
                  {(users.data || []).filter(u => u.status === "active").map(u => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div><Label>Due Date</Label><Input type="date" value={edit.due_date || ""} onChange={(e)=>setEdit({...edit, due_date: e.target.value})} /></div>
            <div><Label>Description</Label><Textarea rows={3} value={edit.description || ""} onChange={(e)=>setEdit({...edit, description: e.target.value})} /></div>
            <DialogFooter><Button type="submit" data-testid="edit-task-save-btn">Save</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
