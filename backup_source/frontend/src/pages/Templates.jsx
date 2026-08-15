import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { Plus, Trash, PencilSimple } from "@phosphor-icons/react";
import { PRIORITIES } from "@/lib/format";

const empty = () => ({ name: "", description: "", case_type: "General", items: [{ name: "", description: "", sequence: 1, default_priority: "Medium", sla_hours: null }] });

export default function Templates() {
  const qc = useQueryClient();
  const templates = useQuery({ queryKey: ["templates"], queryFn: async () => (await api.get("/templates")).data });
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(empty());

  const openCreate = () => { setEditingId(null); setForm(empty()); setOpen(true); };
  const openEdit = (t) => {
    setEditingId(t.id);
    setForm({ name: t.name, description: t.description || "", case_type: t.case_type || "General",
      items: (t.items || []).map(i => ({ ...i })) });
    setOpen(true);
  };

  const submit = async (e) => {
    e.preventDefault();
    try {
      if (editingId) {
        await api.patch(`/templates/${editingId}`, form);
        toast.success("Template updated");
      } else {
        await api.post("/templates", form);
        toast.success("Template created");
      }
      setOpen(false);
      setForm(empty());
      qc.invalidateQueries({ queryKey: ["templates"] });
    } catch (e) { toast.error(e?.response?.data?.detail || "Failed"); }
  };

  const del = async (id) => {
    try { await api.delete(`/templates/${id}`); toast.success("Template deleted"); qc.invalidateQueries({ queryKey: ["templates"] }); }
    catch (e) { toast.error(e?.response?.data?.detail || "Failed"); }
  };

  return (
    <div className="space-y-6" data-testid="templates-page">
      <div className="flex justify-between items-end">
        <div>
          <div className="text-xs uppercase tracking-widest text-muted-foreground">Reuse</div>
          <h1 className="font-heading font-extrabold text-4xl tracking-tighter">Templates</h1>
        </div>
        <Button data-testid="new-template-btn" onClick={openCreate}><Plus size={16} className="mr-1" /> New Template</Button>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editingId ? "Edit Template" : "Create Template"}</DialogTitle>
            <DialogDescription>Templates auto-create their tasks whenever they are applied to a new case.</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-3" data-testid="template-form">
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Name</Label><Input required value={form.name} onChange={(e)=>setForm({...form, name: e.target.value})} data-testid="template-name-input" /></div>
              <div><Label>Case Type</Label><Input value={form.case_type} onChange={(e)=>setForm({...form, case_type: e.target.value})} /></div>
            </div>
            <div><Label>Description</Label><Textarea rows={2} value={form.description} onChange={(e)=>setForm({...form, description: e.target.value})} /></div>
            <div>
              <div className="flex justify-between mb-2">
                <Label>Tasks</Label>
                <Button type="button" size="sm" variant="outline" onClick={() => setForm({ ...form, items: [...form.items, { name: "", description: "", sequence: form.items.length + 1, default_priority: "Medium", sla_hours: null }] })}>
                  <Plus size={14} /> Add Task
                </Button>
              </div>
              <div className="space-y-2 max-h-80 overflow-y-auto tt-scroll">
                {form.items.map((it, i) => (
                  <div key={i} className="flex gap-2 items-center border border-border p-2 rounded-sm">
                    <span className="font-mono text-xs w-6">{i + 1}</span>
                    <Input placeholder="Task name" value={it.name} onChange={(e) => {
                      const copy = form.items.map((x, idx) => idx === i ? { ...x, name: e.target.value } : x);
                      setForm({ ...form, items: copy });
                    }} required data-testid={`template-item-name-${i}`} />
                    <Select value={it.default_priority} onValueChange={(v) => {
                      const copy = form.items.map((x, idx) => idx === i ? { ...x, default_priority: v } : x);
                      setForm({ ...form, items: copy });
                    }}>
                      <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
                      <SelectContent>{PRIORITIES.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
                    </Select>
                    <Input type="number" placeholder="SLA hrs" className="w-24" value={it.sla_hours || ""} onChange={(e) => {
                      const copy = form.items.map((x, idx) => idx === i ? { ...x, sla_hours: e.target.value ? Number(e.target.value) : null } : x);
                      setForm({ ...form, items: copy });
                    }} />
                    <Button type="button" variant="ghost" size="icon" onClick={() => setForm({ ...form, items: form.items.filter((_, idx) => idx !== i) })}><Trash size={16} /></Button>
                  </div>
                ))}
              </div>
            </div>
            <DialogFooter><Button type="submit" data-testid="template-submit-btn">{editingId ? "Save Changes" : "Create Template"}</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {(templates.data || []).map(t => (
          <Card key={t.id} className="p-4 rounded-sm space-y-2">
            <div className="flex justify-between items-start">
              <div>
                <div className="font-heading text-xl font-bold">{t.name}</div>
                <div className="text-xs text-muted-foreground">{t.case_type}</div>
              </div>
              <div className="flex gap-1">
                <Button variant="ghost" size="icon" onClick={() => openEdit(t)} data-testid={`edit-template-${t.id}`}><PencilSimple size={16} /></Button>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="ghost" size="icon" data-testid={`del-template-${t.id}`}><Trash size={16} /></Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Delete template "{t.name}"?</AlertDialogTitle>
                      <AlertDialogDescription>This cannot be undone. Existing cases created from this template are not affected.</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction onClick={() => del(t.id)}>Delete</AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            </div>
            <div className="text-sm text-muted-foreground">{t.description}</div>
            <ol className="text-sm list-decimal list-inside space-y-1">
              {(t.items || []).map((i, idx) => <li key={idx}>{i.name} <span className="text-muted-foreground">({i.default_priority}{i.sla_hours ? ` · ${i.sla_hours}h SLA` : ""})</span></li>)}
            </ol>
          </Card>
        ))}
        {(templates.data || []).length === 0 && <div className="text-muted-foreground text-sm">No templates yet.</div>}
      </div>
    </div>
  );
}
