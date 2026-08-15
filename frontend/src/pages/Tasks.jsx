import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { statusColor, priorityColor, formatHMS, TASK_STATUSES, PRIORITIES } from "@/lib/format";
import { Link } from "react-router-dom";
import { TaskTimerButtons } from "./CaseDetail";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Trash } from "@phosphor-icons/react";
import { toast } from "sonner";

export default function Tasks() {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [statusF, setStatusF] = useState("all");
  const [priorityF, setPriorityF] = useState("all");
  const [selected, setSelected] = useState(new Set());

  const tasks = useQuery({
    queryKey: ["tasks-all", q, statusF, priorityF],
    queryFn: async () => {
      const params = {};
      if (q) params.q = q;
      if (statusF !== "all") params.status = statusF;
      if (priorityF !== "all") params.priority = priorityF;
      return (await api.get("/tasks", { params })).data;
    },
    refetchInterval: 3000,
  });
  const cases = useQuery({ queryKey: ["cases-map"], queryFn: async () => (await api.get("/cases")).data });
  const caseMap = Object.fromEntries((cases.data || []).map(c => [c.id, c]));
  const list = tasks.data || [];
  const allSelected = list.length > 0 && selected.size === list.length;

  const toggleAll = () => allSelected ? setSelected(new Set()) : setSelected(new Set(list.map(t => t.id)));
  const toggle = (id) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id); else next.add(id);
    setSelected(next);
  };
  const bulkDelete = async () => {
    try {
      const r = await api.post("/tasks/bulk-delete", { ids: Array.from(selected) });
      toast.success(`Deleted ${r.data.deleted} task(s)`);
      setSelected(new Set());
      qc.invalidateQueries();
    } catch (e) { toast.error(e?.response?.data?.detail || "Failed"); }
  };

  return (
    <div className="space-y-6" data-testid="tasks-page">
      <div>
        <div className="text-xs uppercase tracking-widest text-muted-foreground">Work</div>
        <h1 className="font-heading font-extrabold text-4xl tracking-tighter">Tasks</h1>
      </div>
      <div className="flex gap-3 items-center flex-wrap">
        <Input placeholder="Search tasks…" value={q} onChange={(e)=>setQ(e.target.value)} data-testid="tasks-search-input" className="max-w-md" />
        <Select value={statusF} onValueChange={setStatusF}>
          <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            {TASK_STATUSES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={priorityF} onValueChange={setPriorityF}>
          <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All priorities</SelectItem>
            {PRIORITIES.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}
          </SelectContent>
        </Select>
        {selected.size > 0 && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="destructive" data-testid="bulk-delete-tasks-btn">
                <Trash size={16} className="mr-1" /> Delete {selected.size} selected
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete {selected.size} task(s)?</AlertDialogTitle>
                <AlertDialogDescription>Archived tasks can be restored from Archive.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction data-testid="confirm-bulk-delete-tasks" onClick={bulkDelete}>Delete</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>
      <div className="border border-border rounded-sm bg-card overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <Checkbox checked={allSelected} onCheckedChange={toggleAll} data-testid="tasks-select-all" />
              </TableHead>
              <TableHead>Task Name</TableHead>
              <TableHead>Case Name</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Priority</TableHead>
              <TableHead>Duration</TableHead>
              <TableHead>Due</TableHead>
              <TableHead>Timer</TableHead>
              <TableHead></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.map(t => {
              const c = caseMap[t.case_id];
              return (
                <TableRow key={t.id} data-state={selected.has(t.id) ? "selected" : undefined}>
                  <TableCell>
                    <Checkbox checked={selected.has(t.id)} onCheckedChange={() => toggle(t.id)} data-testid={`select-task-${t.id}`} />
                  </TableCell>
                  <TableCell className="font-medium">
                    <Link to={`/tasks/${t.id}`} className="hover:underline" data-testid={`task-name-link-${t.id}`}>{t.name}</Link>
                  </TableCell>
                  <TableCell>
                    {c ? (
                      <Link to={`/cases/${c.id}`} className="hover:underline" data-testid={`task-case-link-${t.id}`}>
                        <span className="font-mono text-xs text-muted-foreground mr-2">{c.case_number}</span>
                        {c.name}
                      </Link>
                    ) : <span className="text-muted-foreground">—</span>}
                  </TableCell>
                  <TableCell><Badge variant="outline" className={`rounded-sm ${statusColor(t.status)}`}>{t.status}</Badge></TableCell>
                  <TableCell><Badge variant="outline" className={`rounded-sm ${priorityColor(t.priority)}`}>{t.priority}</Badge></TableCell>
                  <TableCell className="font-mono text-xs">{formatHMS(t.duration_seconds)}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{t.due_date || "-"}</TableCell>
                  <TableCell><TaskTimerButtons t={t} /></TableCell>
                  <TableCell>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button variant="outline" size="icon" data-testid={`delete-task-btn-${t.id}`}><Trash size={14} /></Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Delete task "{t.name}"?</AlertDialogTitle>
                          <AlertDialogDescription>The task will be archived and can be restored.</AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction data-testid={`confirm-delete-task-${t.id}`} onClick={async () => {
                            try { await api.delete(`/tasks/${t.id}`); toast.success("Task deleted"); qc.invalidateQueries(); }
                            catch (e) { toast.error(e?.response?.data?.detail || "Failed"); }
                          }}>Delete</AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </TableCell>
                </TableRow>
              );
            })}
            {list.length === 0 && (
              <TableRow><TableCell colSpan={9} className="text-center py-8 text-muted-foreground">No tasks yet. Create one from a case.</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
