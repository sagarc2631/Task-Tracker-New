import { useState, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, API } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { statusColor, priorityColor, PRIORITIES, CASE_STATUSES } from "@/lib/format";
import { toast } from "sonner";
import { Link } from "react-router-dom";
import { Plus, MagnifyingGlass, Trash, DownloadSimple, UploadSimple } from "@phosphor-icons/react";

export default function Cases() {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [statusF, setStatusF] = useState("all");
  const [priorityF, setPriorityF] = useState("all");
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(new Set());
  const [importOpen, setImportOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState(null);
  const fileRef = useRef(null);

  const users = useQuery({ queryKey: ["users"], queryFn: async () => (await api.get("/users")).data });
  const templates = useQuery({ queryKey: ["templates"], queryFn: async () => (await api.get("/templates")).data });
  const cases = useQuery({
    queryKey: ["cases", q, statusF, priorityF],
    queryFn: async () => {
      const params = {};
      if (q) params.q = q;
      if (statusF !== "all") params.status = statusF;
      if (priorityF !== "all") params.priority = priorityF;
      return (await api.get("/cases", { params })).data;
    },
  });

  const [form, setForm] = useState({ name: "", case_type: "General", description: "", priority: "Medium", assigned_to: "", due_date: "", template_id: "" });

  const submit = async (e) => {
    e.preventDefault();
    try {
      const payload = { ...form };
      if (!payload.assigned_to) delete payload.assigned_to;
      if (!payload.due_date) delete payload.due_date;
      if (!payload.template_id) delete payload.template_id;
      await api.post("/cases", payload);
      toast.success("Case created");
      setOpen(false);
      setForm({ name: "", case_type: "General", description: "", priority: "Medium", assigned_to: "", due_date: "", template_id: "" });
      qc.invalidateQueries({ queryKey: ["cases"] });
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Failed to create case");
    }
  };

  const list = cases.data || [];
  const allSelected = list.length > 0 && selected.size === list.length;
  const toggleAll = () => {
    if (allSelected) setSelected(new Set());
    else setSelected(new Set(list.map(c => c.id)));
  };
  const toggle = (id) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id); else next.add(id);
    setSelected(next);
  };
  const bulkDelete = async () => {
    try {
      const r = await api.post("/cases/bulk-delete", { ids: Array.from(selected) });
      toast.success(`Deleted ${r.data.deleted} case(s) · ${r.data.cascade_tasks} tasks archived`);
      setSelected(new Set());
      qc.invalidateQueries();
    } catch (e) { toast.error(e?.response?.data?.detail || "Failed"); }
  };

  const downloadTemplate = async () => {
    try {
      const r = await api.get("/import/template", { responseType: "blob" });
      const url = URL.createObjectURL(r.data);
      const a = document.createElement("a");
      a.href = url; a.download = "task-tracker-import-template.xlsx"; a.click();
      URL.revokeObjectURL(url);
    } catch (e) { toast.error("Could not download template"); }
  };

  const uploadFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true); setImportResult(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const token = localStorage.getItem("tt_token");
      const res = await fetch(`${API}/import/upload`, {
        method: "POST",
        body: fd,
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Upload failed");
      setImportResult(data);
      toast.success(`Imported ${data.created_cases} case(s), ${data.created_tasks} task(s)`);
      qc.invalidateQueries({ queryKey: ["cases"] });
    } catch (err) {
      toast.error(err.message || "Upload failed");
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <div className="space-y-6" data-testid="cases-page">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <div className="text-xs uppercase tracking-widest text-muted-foreground">Work</div>
          <h1 className="font-heading font-extrabold text-4xl tracking-tighter">Cases</h1>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button variant="outline" onClick={downloadTemplate} data-testid="download-template-btn">
            <DownloadSimple size={16} className="mr-1" /> Excel Template
          </Button>
          <Dialog open={importOpen} onOpenChange={(o)=>{ setImportOpen(o); if (!o) setImportResult(null); }}>
            <DialogTrigger asChild>
              <Button variant="outline" data-testid="import-btn"><UploadSimple size={16} className="mr-1" /> Import</Button>
            </DialogTrigger>
            <DialogContent className="max-w-xl">
              <DialogHeader>
                <DialogTitle>Import Cases &amp; Tasks</DialogTitle>
                <DialogDescription>Upload a filled-in copy of the Excel template. Cases are created first, then tasks are linked by <code className="font-mono">case_name</code>.</DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <ol className="list-decimal list-inside text-sm text-muted-foreground space-y-1">
                  <li>Download the template using the <em>Excel Template</em> button.</li>
                  <li>Fill in the <strong>Cases</strong> and <strong>Tasks</strong> sheets.</li>
                  <li>Upload the file below — invalid rows are reported without stopping the import.</li>
                </ol>
                <input ref={fileRef} type="file" accept=".xlsx" onChange={uploadFile} disabled={importing} data-testid="import-file-input"
                  className="block w-full text-sm border border-border rounded-sm p-2 bg-card" />
                {importing && <div className="text-sm text-muted-foreground">Uploading…</div>}
                {importResult && (
                  <div className="border border-border rounded-sm p-3 bg-card text-sm space-y-2">
                    <div className="font-mono">
                      Created <span className="text-primary">{importResult.created_cases}</span> case(s),{" "}
                      <span className="text-primary">{importResult.created_tasks}</span> task(s).
                    </div>
                    {importResult.errors?.length > 0 && (
                      <div>
                        <div className="font-medium text-destructive mb-1">{importResult.errors.length} row(s) had errors:</div>
                        <ul className="text-xs font-mono space-y-1 max-h-40 overflow-auto">
                          {importResult.errors.map((er, i) => (
                            <li key={i} className="text-muted-foreground">
                              <span className="text-destructive">[{er.sheet}:row {er.row}]</span> {er.error}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>
              <DialogFooter><Button variant="outline" onClick={() => setImportOpen(false)}>Close</Button></DialogFooter>
            </DialogContent>
          </Dialog>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button data-testid="new-case-btn"><Plus size={16} className="mr-1" /> New Case</Button>
            </DialogTrigger>
            <DialogContent className="max-w-lg">
              <DialogHeader>
                <DialogTitle>Create Case</DialogTitle>
                <DialogDescription>Cases are the parent record for one or more tasks.</DialogDescription>
              </DialogHeader>
              <form onSubmit={submit} className="space-y-4" data-testid="case-form">
                <div><Label>Name</Label><Input required data-testid="case-name-input" value={form.name} onChange={(e)=>setForm({...form, name: e.target.value})} /></div>
                <div className="grid grid-cols-2 gap-3">
                  <div><Label>Case Type</Label><Input value={form.case_type} onChange={(e)=>setForm({...form, case_type: e.target.value})} /></div>
                  <div><Label>Priority</Label>
                    <Select value={form.priority} onValueChange={(v)=>setForm({...form, priority: v})}>
                      <SelectTrigger data-testid="case-priority-select"><SelectValue /></SelectTrigger>
                      <SelectContent>{PRIORITIES.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div><Label>Assigned To</Label>
                    <Select value={form.assigned_to || "none"} onValueChange={(v)=>setForm({...form, assigned_to: v === "none" ? "" : v})}>
                      <SelectTrigger><SelectValue placeholder="Unassigned" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Unassigned</SelectItem>
                        {(users.data || []).filter(u => u.status === "active").map(u => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div><Label>Due Date</Label><Input type="date" value={form.due_date} onChange={(e)=>setForm({...form, due_date: e.target.value})} /></div>
                </div>
                <div><Label>Template (optional)</Label>
                  <Select value={form.template_id || "none"} onValueChange={(v)=>setForm({...form, template_id: v === "none" ? "" : v})}>
                    <SelectTrigger><SelectValue placeholder="No template" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">No template</SelectItem>
                      {(templates.data || []).map(t => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div><Label>Description</Label><Textarea rows={3} value={form.description} onChange={(e)=>setForm({...form, description: e.target.value})} /></div>
                <DialogFooter>
                  <Button type="submit" data-testid="case-submit-btn">Create Case</Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <div className="flex gap-3 flex-wrap items-center">
        <div className="relative flex-1 min-w-[240px]">
          <MagnifyingGlass size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input data-testid="cases-search-input" placeholder="Search cases..." className="pl-9" value={q} onChange={(e)=>setQ(e.target.value)} />
        </div>
        <Select value={statusF} onValueChange={setStatusF}>
          <SelectTrigger className="w-40" data-testid="cases-status-filter"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            {CASE_STATUSES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={priorityF} onValueChange={setPriorityF}>
          <SelectTrigger className="w-40" data-testid="cases-priority-filter"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All priorities</SelectItem>
            {PRIORITIES.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}
          </SelectContent>
        </Select>
        {selected.size > 0 && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="destructive" data-testid="bulk-delete-cases-btn">
                <Trash size={16} className="mr-1" /> Delete {selected.size} selected
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete {selected.size} case(s)?</AlertDialogTitle>
                <AlertDialogDescription>All tasks under these cases will also be archived. You can restore them from Archive.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction data-testid="confirm-bulk-delete-cases" onClick={bulkDelete}>Delete</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>

      <div className="border border-border rounded-sm overflow-hidden bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <Checkbox checked={allSelected} onCheckedChange={toggleAll} data-testid="cases-select-all" />
              </TableHead>
              <TableHead>Number</TableHead>
              <TableHead>Name</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Priority</TableHead>
              <TableHead>Progress</TableHead>
              <TableHead>Due</TableHead>
              <TableHead></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.map(c => (
              <TableRow key={c.id} data-testid={`case-row-${c.id}`} data-state={selected.has(c.id) ? "selected" : undefined}>
                <TableCell>
                  <Checkbox checked={selected.has(c.id)} onCheckedChange={() => toggle(c.id)} data-testid={`select-case-${c.id}`} />
                </TableCell>
                <TableCell className="font-mono text-xs">
                  <Link to={`/cases/${c.id}`} className="text-primary hover:underline" data-testid={`case-number-link-${c.id}`}>{c.case_number}</Link>
                </TableCell>
                <TableCell className="font-medium">
                  <Link to={`/cases/${c.id}`} className="hover:underline" data-testid={`case-name-link-${c.id}`}>{c.name}</Link>
                </TableCell>
                <TableCell className="text-muted-foreground">{c.case_type}</TableCell>
                <TableCell><Badge variant="outline" className={`rounded-sm ${statusColor(c.status)}`}>{c.status}</Badge></TableCell>
                <TableCell><Badge variant="outline" className={`rounded-sm ${priorityColor(c.priority)}`}>{c.priority}</Badge></TableCell>
                <TableCell className="font-mono text-xs">{c.completed_tasks}/{c.total_tasks} · {c.progress}%</TableCell>
                <TableCell className="text-muted-foreground text-xs">{c.due_date || "-"}</TableCell>
                <TableCell className="flex gap-1">
                  <Link to={`/cases/${c.id}`}><Button variant="outline" size="sm" data-testid={`open-case-${c.id}`}>Open</Button></Link>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button variant="outline" size="icon" data-testid={`delete-case-btn-${c.id}`}><Trash size={14} /></Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Delete case "{c.name}"?</AlertDialogTitle>
                        <AlertDialogDescription>The case and all its tasks will be archived. You can restore them anytime.</AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction data-testid={`confirm-delete-case-${c.id}`} onClick={async () => {
                          try { await api.delete(`/cases/${c.id}`); toast.success("Case deleted"); qc.invalidateQueries({ queryKey: ["cases"] }); }
                          catch (e) { toast.error(e?.response?.data?.detail || "Failed"); }
                        }}>Delete</AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </TableCell>
              </TableRow>
            ))}
            {list.length === 0 && (
              <TableRow><TableCell colSpan={9} className="text-center py-8 text-muted-foreground">No cases yet. Click "New Case" or "Import".</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
