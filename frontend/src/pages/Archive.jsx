import { useState, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { statusColor, formatHMS } from "@/lib/format";
import { toast } from "sonner";
import { ArrowClockwise, Trash, Warning } from "@phosphor-icons/react";

export default function Archive() {
  const qc = useQueryClient();
  const data = useQuery({ queryKey: ["archive"], queryFn: async () => (await api.get("/archive")).data });
  const [selectedCases, setSelectedCases] = useState(new Set());
  const [selectedTasks, setSelectedTasks] = useState(new Set());

  const cases = data.data?.cases || [];
  const tasks = data.data?.tasks || [];
  const batches = data.data?.batches || [];

  const restoreItem = async (kind, id) => {
    try { await api.post(`/${kind}/${id}/restore`); toast.success(`${kind === "cases" ? "Case" : "Task"} restored`); qc.invalidateQueries(); }
    catch (e) { toast.error(e?.response?.data?.detail || "Failed"); }
  };
  const restoreBatch = async (batch_id) => {
    try { const r = await api.post("/archive/restore-batch", { batch_id }); toast.success(`Restored ${r.data.restored_cases} case(s) and ${r.data.restored_tasks} task(s)`); qc.invalidateQueries(); }
    catch (e) { toast.error(e?.response?.data?.detail || "Failed"); }
  };
  const restoreAll = async () => {
    try { const r = await api.post("/archive/restore-all"); toast.success(`Restored ${r.data.restored_cases} case(s) and ${r.data.restored_tasks} task(s)`); qc.invalidateQueries(); }
    catch (e) { toast.error(e?.response?.data?.detail || "Failed"); }
  };
  const purge = async (case_ids, task_ids) => {
    try {
      const r = await api.post("/archive/purge", { case_ids, task_ids });
      toast.success(`Permanently deleted ${r.data.purged_cases} case(s), ${r.data.purged_tasks} task(s), ${r.data.purged_sessions} sessions`);
      setSelectedCases(new Set()); setSelectedTasks(new Set());
      qc.invalidateQueries();
    } catch (e) { toast.error(e?.response?.data?.detail || "Failed"); }
  };

  const toggle = (set, setter) => (id) => {
    const next = new Set(set);
    if (next.has(id)) next.delete(id); else next.add(id);
    setter(next);
  };

  return (
    <div className="space-y-6" data-testid="archive-page">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <div className="text-xs uppercase tracking-widest text-muted-foreground">Recover</div>
          <h1 className="font-heading font-extrabold text-4xl tracking-tighter">Archive</h1>
          <p className="text-sm text-muted-foreground mt-1">Archived items don't count toward reports, KPIs, or working time. Restore or permanently delete.</p>
        </div>
        <div className="flex gap-2">
          {batches.length > 0 && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="outline" data-testid="restore-all-btn"><ArrowClockwise size={16} className="mr-1" /> Restore All</Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Restore every archived item?</AlertDialogTitle>
                  <AlertDialogDescription>All archived cases and tasks will be brought back and will resume counting in reports.</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction data-testid="confirm-restore-all" onClick={restoreAll}>Restore all</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      </div>

      {batches.length > 0 && (
        <Card className="rounded-sm p-4">
          <div className="text-xs uppercase tracking-widest text-muted-foreground mb-3">Delete Batches</div>
          <div className="space-y-2">
            {batches.map((b) => (
              <div key={b.batch_id} className="flex items-center gap-3 border border-border rounded-sm p-3 bg-background/50" data-testid={`batch-${b.batch_id}`}>
                <div className="flex-1 min-w-0">
                  <div className="text-sm">
                    <span className="font-mono text-xs text-muted-foreground">{b.batch_id.startsWith("case:") || b.batch_id.startsWith("task:") ? "single" : b.batch_id.slice(0, 8)}</span>
                    <span className="mx-2 text-muted-foreground">·</span>
                    <span className="font-mono text-xs">{b.deleted_at ? new Date(b.deleted_at).toLocaleString() : "—"}</span>
                  </div>
                  <div className="text-xs text-muted-foreground mt-0.5">
                    {b.cases.length} case(s), {b.tasks.length} task(s)
                  </div>
                </div>
                <Button variant="outline" size="sm" onClick={() => restoreBatch(b.batch_id)} data-testid={`restore-batch-${b.batch_id}`}>
                  <ArrowClockwise size={14} className="mr-1" /> Restore batch
                </Button>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Tabs defaultValue="cases">
        <TabsList>
          <TabsTrigger value="cases" data-testid="archive-tab-cases">Cases <span className="ml-2 font-mono text-xs text-muted-foreground">{cases.length}</span></TabsTrigger>
          <TabsTrigger value="tasks" data-testid="archive-tab-tasks">Tasks <span className="ml-2 font-mono text-xs text-muted-foreground">{tasks.length}</span></TabsTrigger>
        </TabsList>

        <TabsContent value="cases">
          <div className="flex items-center gap-2 mb-2">
            {selectedCases.size > 0 && (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="destructive" size="sm" data-testid="bulk-purge-cases-btn"><Trash size={14} className="mr-1" /> Permanently delete {selectedCases.size}</Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle className="flex items-center gap-2"><Warning className="text-destructive" /> Permanently delete {selectedCases.size} case(s)?</AlertDialogTitle>
                    <AlertDialogDescription>This cannot be undone. All associated tasks and time sessions will also be permanently removed.</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction data-testid="confirm-bulk-purge-cases" onClick={() => purge(Array.from(selectedCases), [])}>Delete forever</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            )}
          </div>
          <Card className="rounded-sm p-0 overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <Checkbox checked={cases.length > 0 && selectedCases.size === cases.length}
                      onCheckedChange={() => setSelectedCases(selectedCases.size === cases.length ? new Set() : new Set(cases.map(c => c.id)))}
                      data-testid="archive-cases-select-all" />
                  </TableHead>
                  <TableHead>Number</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Deleted at</TableHead>
                  <TableHead></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {cases.map(c => (
                  <TableRow key={c.id} data-state={selectedCases.has(c.id) ? "selected" : undefined}>
                    <TableCell>
                      <Checkbox checked={selectedCases.has(c.id)} onCheckedChange={() => toggle(selectedCases, setSelectedCases)(c.id)} data-testid={`select-archive-case-${c.id}`} />
                    </TableCell>
                    <TableCell className="font-mono text-xs">{c.case_number}</TableCell>
                    <TableCell className="font-medium">{c.name}</TableCell>
                    <TableCell><Badge variant="outline" className={`rounded-sm ${statusColor(c.status)}`}>{c.status}</Badge></TableCell>
                    <TableCell className="text-xs font-mono text-muted-foreground">{c.deleted_at ? new Date(c.deleted_at).toLocaleString() : "—"}</TableCell>
                    <TableCell className="flex gap-1">
                      <Button variant="outline" size="sm" onClick={() => restoreItem("cases", c.id)} data-testid={`restore-case-${c.id}`}>
                        <ArrowClockwise size={14} className="mr-1" /> Restore
                      </Button>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button variant="ghost" size="icon" data-testid={`purge-case-${c.id}`}><Trash size={14} /></Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Permanently delete "{c.name}"?</AlertDialogTitle>
                            <AlertDialogDescription>This case and all its tasks + time sessions will be permanently removed. This cannot be undone.</AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction data-testid={`confirm-purge-case-${c.id}`} onClick={() => purge([c.id], [])}>Delete forever</AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </TableCell>
                  </TableRow>
                ))}
                {cases.length === 0 && (
                  <TableRow><TableCell colSpan={6} className="text-center py-8 text-muted-foreground">Archive is empty.</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>

        <TabsContent value="tasks">
          <div className="flex items-center gap-2 mb-2">
            {selectedTasks.size > 0 && (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="destructive" size="sm" data-testid="bulk-purge-tasks-btn"><Trash size={14} className="mr-1" /> Permanently delete {selectedTasks.size}</Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle className="flex items-center gap-2"><Warning className="text-destructive" /> Permanently delete {selectedTasks.size} task(s)?</AlertDialogTitle>
                    <AlertDialogDescription>This cannot be undone. Time sessions will also be permanently removed.</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction data-testid="confirm-bulk-purge-tasks" onClick={() => purge([], Array.from(selectedTasks))}>Delete forever</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            )}
          </div>
          <Card className="rounded-sm p-0 overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <Checkbox checked={tasks.length > 0 && selectedTasks.size === tasks.length}
                      onCheckedChange={() => setSelectedTasks(selectedTasks.size === tasks.length ? new Set() : new Set(tasks.map(t => t.id)))}
                      data-testid="archive-tasks-select-all" />
                  </TableHead>
                  <TableHead>Task</TableHead>
                  <TableHead>Case</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Duration</TableHead>
                  <TableHead>Deleted at</TableHead>
                  <TableHead></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {tasks.map(t => (
                  <TableRow key={t.id} data-state={selectedTasks.has(t.id) ? "selected" : undefined}>
                    <TableCell>
                      <Checkbox checked={selectedTasks.has(t.id)} onCheckedChange={() => toggle(selectedTasks, setSelectedTasks)(t.id)} data-testid={`select-archive-task-${t.id}`} />
                    </TableCell>
                    <TableCell className="font-medium">{t.name}</TableCell>
                    <TableCell className="font-mono text-xs">{t.case_id?.slice(0, 8)}</TableCell>
                    <TableCell><Badge variant="outline" className={`rounded-sm ${statusColor(t.status)}`}>{t.status}</Badge></TableCell>
                    <TableCell className="font-mono text-xs">{formatHMS(t.duration_seconds)}</TableCell>
                    <TableCell className="text-xs font-mono text-muted-foreground">{t.deleted_at ? new Date(t.deleted_at).toLocaleString() : "—"}</TableCell>
                    <TableCell className="flex gap-1">
                      <Button variant="outline" size="sm" onClick={() => restoreItem("tasks", t.id)} data-testid={`restore-task-${t.id}`}>
                        <ArrowClockwise size={14} className="mr-1" /> Restore
                      </Button>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button variant="ghost" size="icon" data-testid={`purge-task-${t.id}`}><Trash size={14} /></Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Permanently delete "{t.name}"?</AlertDialogTitle>
                            <AlertDialogDescription>This task and its time sessions will be permanently removed. This cannot be undone.</AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction data-testid={`confirm-purge-task-${t.id}`} onClick={() => purge([], [t.id])}>Delete forever</AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </TableCell>
                  </TableRow>
                ))}
                {tasks.length === 0 && (
                  <TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground">No archived tasks.</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
