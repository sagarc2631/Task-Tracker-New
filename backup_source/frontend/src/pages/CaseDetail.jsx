import { useParams } from "react-router-dom";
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
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Progress } from "@/components/ui/progress";
import { statusColor, priorityColor, formatHMS, PRIORITIES, TASK_STATUSES, CASE_STATUSES } from "@/lib/format";
import { useState } from "react";
import { toast } from "sonner";
import { useTimer } from "@/context/TimerContext";
import { DragDropContext, Droppable, Draggable } from "@hello-pangea/dnd";
import { PlayCircle, PauseCircle, StopCircle, ArrowsClockwise, Plus, DotsSixVertical, Trash, PencilSimple, ArrowSquareOut } from "@phosphor-icons/react";
import { useNavigate, Link } from "react-router-dom";

export default function CaseDetail() {
  const { id } = useParams();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const kase = useQuery({ queryKey: ["case", id], queryFn: async () => (await api.get(`/cases/${id}`)).data, refetchInterval: 5000 });
  const tasks = useQuery({ queryKey: ["case-tasks", id], queryFn: async () => (await api.get("/tasks", { params: { case_id: id } })).data, refetchInterval: 3000 });
  const activity = useQuery({ queryKey: ["activity", id], queryFn: async () => (await api.get("/activity", { params: { entity_id: id } })).data });
  const comments = useQuery({ queryKey: ["comments", "case", id], queryFn: async () => (await api.get("/comments", { params: { entity_type: "case", entity_id: id } })).data });
  const users = useQuery({ queryKey: ["users"], queryFn: async () => (await api.get("/users")).data });

  const [taskOpen, setTaskOpen] = useState(false);
  const [tform, setTform] = useState({ name: "", description: "", assigned_to: "", due_date: "", priority: "Medium" });
  const [comment, setComment] = useState("");
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({});

  if (kase.isLoading) return <div className="text-muted-foreground">Loading case…</div>;
  if (!kase.data) return <div>Not found</div>;
  const c = kase.data;

  const submitTask = async (e) => {
    e.preventDefault();
    try {
      const payload = { ...tform, case_id: id };
      if (!payload.assigned_to) delete payload.assigned_to;
      if (!payload.due_date) delete payload.due_date;
      await api.post("/tasks", payload);
      toast.success("Task added");
      setTaskOpen(false);
      setTform({ name: "", description: "", assigned_to: "", due_date: "", priority: "Medium" });
      qc.invalidateQueries({ queryKey: ["case-tasks", id] });
      qc.invalidateQueries({ queryKey: ["case", id] });
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Failed");
    }
  };

  const onDragEnd = async (r) => {
    if (!r.destination) return;
    const arr = [...(tasks.data || [])];
    const [moved] = arr.splice(r.source.index, 1);
    arr.splice(r.destination.index, 0, moved);
    qc.setQueryData(["case-tasks", id], arr);
    await api.post("/tasks/reorder", { task_ids: arr.map(t => t.id) });
    qc.invalidateQueries({ queryKey: ["case-tasks", id] });
  };

  const addComment = async () => {
    if (!comment.trim()) return;
    await api.post("/comments", { entity_type: "case", entity_id: id, comment });
    setComment("");
    qc.invalidateQueries({ queryKey: ["comments", "case", id] });
  };

  const openEdit = () => {
    setEditForm({ name: c.name, description: c.description, priority: c.priority, status: c.status,
      case_type: c.case_type, due_date: c.due_date || "", remarks: c.remarks || "" });
    setEditing(true);
  };
  const saveEdit = async (e) => {
    e.preventDefault();
    try {
      const payload = { ...editForm };
      if (!payload.due_date) payload.due_date = null;
      await api.patch(`/cases/${id}`, payload);
      toast.success("Case updated");
      setEditing(false);
      qc.invalidateQueries({ queryKey: ["case", id] });
    } catch (e) { toast.error(e?.response?.data?.detail || "Failed"); }
  };

  return (
    <div className="space-y-6" data-testid="case-detail-page">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <div className="text-xs uppercase tracking-widest text-muted-foreground font-mono">{c.case_number}</div>
          <h1 className="font-heading font-extrabold text-4xl tracking-tighter">{c.name}</h1>
          <div className="flex gap-2 mt-2 items-center">
            <Badge variant="outline" className={`rounded-sm ${statusColor(c.status)}`}>{c.status}</Badge>
            <Badge variant="outline" className={`rounded-sm ${priorityColor(c.priority)}`}>{c.priority}</Badge>
            <span className="text-xs text-muted-foreground">{c.case_type}</span>
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={openEdit} data-testid="edit-case-btn"><PencilSimple size={16} className="mr-1" /> Edit</Button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="destructive" data-testid="delete-case-btn"><Trash size={16} className="mr-1" /> Delete</Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete case "{c.name}"?</AlertDialogTitle>
                <AlertDialogDescription>This will archive the case and all its tasks.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction data-testid="confirm-delete-case" onClick={async () => {
                  try {
                    await api.delete(`/cases/${id}`);
                    toast.success("Case deleted");
                    qc.invalidateQueries({ queryKey: ["cases"] });
                    navigate("/cases");
                  } catch (e) { toast.error(e?.response?.data?.detail || "Failed"); }
                }}>Delete</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card className="p-4 rounded-sm">
          <div className="text-[10px] uppercase tracking-widest text-muted-foreground">Progress</div>
          <div className="mt-2 font-mono text-2xl font-bold">{c.completed_tasks}/{c.total_tasks}</div>
          <Progress value={c.progress} className="mt-2 h-1" />
          <div className="mt-1 text-xs text-muted-foreground">{c.progress}%</div>
        </Card>
        <Card className="p-4 rounded-sm">
          <div className="text-[10px] uppercase tracking-widest text-muted-foreground">Working Time</div>
          <div className="mt-2 font-mono text-2xl font-bold">{formatHMS(c.duration_seconds)}</div>
        </Card>
        <Card className="p-4 rounded-sm">
          <div className="text-[10px] uppercase tracking-widest text-muted-foreground">Due</div>
          <div className="mt-2 text-xl font-mono">{c.due_date || "—"}</div>
        </Card>
        <Card className="p-4 rounded-sm">
          <div className="text-[10px] uppercase tracking-widest text-muted-foreground">Assignee</div>
          <div className="mt-2 text-xl">{(users.data || []).find(u => u.id === c.assigned_to)?.name || "Unassigned"}</div>
        </Card>
      </div>

      <Tabs defaultValue="tasks">
        <TabsList>
          <TabsTrigger value="tasks" data-testid="tab-tasks">Tasks</TabsTrigger>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="comments">Comments</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
          <TabsTrigger value="timeline">Timeline</TabsTrigger>
        </TabsList>

        <TabsContent value="tasks" className="space-y-3">
          <div className="flex justify-between">
            <div className="text-sm text-muted-foreground">Drag tasks to reorder. Click a task to open the timer.</div>
            <Dialog open={taskOpen} onOpenChange={setTaskOpen}>
              <DialogTrigger asChild>
                <Button size="sm" data-testid="add-task-btn"><Plus size={14} className="mr-1" /> Add Task</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle>Add Task</DialogTitle></DialogHeader>
                <form onSubmit={submitTask} className="space-y-4" data-testid="task-form">
                  <div><Label>Name</Label><Input required data-testid="task-name-input" value={tform.name} onChange={(e)=>setTform({...tform, name: e.target.value})} /></div>
                  <div className="grid grid-cols-2 gap-3">
                    <div><Label>Priority</Label>
                      <Select value={tform.priority} onValueChange={(v)=>setTform({...tform, priority: v})}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>{PRIORITIES.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                    <div><Label>Due</Label><Input type="date" value={tform.due_date} onChange={(e)=>setTform({...tform, due_date: e.target.value})} /></div>
                  </div>
                  <div><Label>Assignee</Label>
                    <Select value={tform.assigned_to || "none"} onValueChange={(v)=>setTform({...tform, assigned_to: v === "none" ? "" : v})}>
                      <SelectTrigger><SelectValue placeholder="Unassigned" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Unassigned</SelectItem>
                        {(users.data || []).filter(u => u.status === "active").map(u => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div><Label>Description</Label><Textarea rows={2} value={tform.description} onChange={(e)=>setTform({...tform, description: e.target.value})} /></div>
                  <DialogFooter><Button type="submit" data-testid="task-submit-btn">Add Task</Button></DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          </div>
          <DragDropContext onDragEnd={onDragEnd}>
            <Droppable droppableId="tasks">
              {(provided) => (
                <div ref={provided.innerRef} {...provided.droppableProps} className="space-y-2">
                  {(tasks.data || []).map((t, i) => (
                    <Draggable key={t.id} draggableId={t.id} index={i}>
                      {(p) => (
                        <div ref={p.innerRef} {...p.draggableProps}
                          className="border border-border rounded-sm bg-card p-3 flex items-center gap-3"
                          data-testid={`task-row-${t.id}`}>
                          <div {...p.dragHandleProps} className="text-muted-foreground cursor-grab"><DotsSixVertical size={20} /></div>
                          <div className="font-mono text-xs w-8 text-muted-foreground">{t.sequence}.</div>
                          <Link to={`/tasks/${t.id}`} className="flex-1 min-w-0 group" data-testid={`open-task-link-${t.id}`}>
                            <div className="font-medium truncate group-hover:underline flex items-center gap-1.5">
                              {t.name}
                              <ArrowSquareOut size={12} className="opacity-0 group-hover:opacity-70 transition-opacity" />
                            </div>
                            <div className="text-xs text-muted-foreground truncate">{t.description || "—"}</div>
                          </Link>
                          <Badge variant="outline" className={`rounded-sm ${statusColor(t.status)}`}>{t.status}</Badge>
                          <Badge variant="outline" className={`rounded-sm ${priorityColor(t.priority)}`}>{t.priority}</Badge>
                          <div className="font-mono text-xs w-24 text-right">{formatHMS(t.duration_seconds)}</div>
                          <TaskTimerButtons t={t} />
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button variant="ghost" size="icon" data-testid={`delete-task-btn-${t.id}`}><Trash size={16} /></Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>Delete task "{t.name}"?</AlertDialogTitle>
                                <AlertDialogDescription>The task will be archived and removed from this case.</AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Cancel</AlertDialogCancel>
                                <AlertDialogAction data-testid={`confirm-delete-task-${t.id}`} onClick={async () => {
                                  try {
                                    await api.delete(`/tasks/${t.id}`);
                                    toast.success("Task deleted");
                                    qc.invalidateQueries({ queryKey: ["case-tasks", id] });
                                    qc.invalidateQueries({ queryKey: ["case", id] });
                                  } catch (e) { toast.error(e?.response?.data?.detail || "Failed"); }
                                }}>Delete</AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </div>
                      )}
                    </Draggable>
                  ))}
                  {provided.placeholder}
                </div>
              )}
            </Droppable>
          </DragDropContext>
        </TabsContent>

        <TabsContent value="overview">
          <Card className="p-6 rounded-sm space-y-3">
            <div><span className="text-muted-foreground text-sm">Description:</span> {c.description || "—"}</div>
            <div><span className="text-muted-foreground text-sm">Remarks:</span> {c.remarks || "—"}</div>
            <div><span className="text-muted-foreground text-sm">Created:</span> <span className="font-mono text-xs">{new Date(c.created_at).toLocaleString()}</span></div>
          </Card>
        </TabsContent>

        <TabsContent value="comments" className="space-y-3">
          <div className="flex gap-2">
            <Input value={comment} onChange={(e)=>setComment(e.target.value)} placeholder="Write a comment…" data-testid="case-comment-input" />
            <Button onClick={addComment} data-testid="case-comment-btn">Post</Button>
          </div>
          <div className="space-y-2">
            {(comments.data || []).map(c => (
              <Card key={c.id} className="p-3 rounded-sm">
                <div className="text-xs text-muted-foreground font-mono">{c.user_name} · {new Date(c.created_at).toLocaleString()}</div>
                <div className="mt-1">{c.comment}</div>
              </Card>
            ))}
            {(comments.data || []).length === 0 && <div className="text-muted-foreground text-sm">No comments yet.</div>}
          </div>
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

        <TabsContent value="timeline">
          <div className="border-l-2 border-border ml-4 pl-6 space-y-4">
            {(activity.data || []).slice().reverse().map(a => (
              <div key={a.id} className="relative">
                <div className="absolute -left-[33px] top-1 w-3 h-3 rounded-full bg-primary" />
                <div className="text-xs font-mono text-muted-foreground">{new Date(a.timestamp).toLocaleString()}</div>
                <div className="text-sm">{a.action} by {a.user_name}</div>
              </div>
            ))}
          </div>
        </TabsContent>
      </Tabs>

      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent>
          <DialogHeader><DialogTitle>Edit Case</DialogTitle></DialogHeader>
          <form onSubmit={saveEdit} className="space-y-3" data-testid="edit-case-form">
            <div><Label>Name</Label><Input value={editForm.name || ""} onChange={(e)=>setEditForm({...editForm, name: e.target.value})} required /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Status</Label>
                <Select value={editForm.status} onValueChange={(v)=>setEditForm({...editForm, status: v})}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{CASE_STATUSES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div><Label>Priority</Label>
                <Select value={editForm.priority} onValueChange={(v)=>setEditForm({...editForm, priority: v})}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{PRIORITIES.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <div><Label>Due Date</Label><Input type="date" value={editForm.due_date || ""} onChange={(e)=>setEditForm({...editForm, due_date: e.target.value})} /></div>
            <div><Label>Description</Label><Textarea rows={3} value={editForm.description || ""} onChange={(e)=>setEditForm({...editForm, description: e.target.value})} /></div>
            <DialogFooter><Button type="submit" data-testid="edit-case-save-btn">Save</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function TaskTimerButtons({ t }) {
  const { start, pause, resume, stop } = useTimer();
  const canStart = t.status === "Open";
  const canPause = t.status === "In Progress";
  const canResume = t.status === "Paused";
  const canStop = t.status === "In Progress" || t.status === "Paused";
  return (
    <div className="flex gap-1">
      <Button variant="outline" size="icon" disabled={!canStart} onClick={()=>start(t.id)} data-testid={`start-btn-${t.id}`}>
        <PlayCircle size={16} />
      </Button>
      <Button variant="outline" size="icon" disabled={!canPause} onClick={()=>pause(t.id)} data-testid={`pause-btn-${t.id}`}>
        <PauseCircle size={16} />
      </Button>
      <Button variant="outline" size="icon" disabled={!canResume} onClick={()=>resume(t.id)} data-testid={`resume-btn-${t.id}`}>
        <ArrowsClockwise size={16} />
      </Button>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="outline" size="icon" disabled={!canStop} data-testid={`stop-btn-${t.id}`}>
            <StopCircle size={16} />
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Stop and complete this task?</AlertDialogTitle>
            <AlertDialogDescription>This closes the timer and marks the task as Completed.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid={`stop-cancel-${t.id}`}>Cancel</AlertDialogCancel>
            <AlertDialogAction data-testid={`stop-confirm-${t.id}`} onClick={()=>stop(t.id)}>Stop &amp; Complete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
