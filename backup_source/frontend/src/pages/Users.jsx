import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { Plus, PencilSimple, Trash, Key, ShieldWarning } from "@phosphor-icons/react";
import { ROLES } from "@/lib/format";
import { useAuth } from "@/context/AuthContext";

const blank = () => ({ email: "", password: "", name: "", role: "user", department: "", designation: "", employee_id: "" });

export default function Users() {
  const qc = useQueryClient();
  const { user: me } = useAuth();
  const users = useQuery({ queryKey: ["users"], queryFn: async () => (await api.get("/users")).data });
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null); // user object or null
  const [form, setForm] = useState(blank());
  const [resetting, setResetting] = useState(null); // user object or null
  const [resetPw, setResetPw] = useState("");
  const [resetResult, setResetResult] = useState(null);

  const openCreate = () => { setEditing(null); setForm(blank()); setOpen(true); };
  const openEdit = (u) => {
    setEditing(u);
    setForm({ email: u.email, password: "", name: u.name, role: u.role, department: u.department || "", designation: u.designation || "", employee_id: u.employee_id || "" });
    setOpen(true);
  };

  const submit = async (e) => {
    e.preventDefault();
    try {
      if (editing) {
        const payload = {
          name: form.name, role: form.role, department: form.department,
          designation: form.designation, employee_id: form.employee_id,
        };
        await api.patch(`/users/${editing.id}`, payload);
        toast.success("User updated");
      } else {
        await api.post("/auth/register", form);
        toast.success("User created");
      }
      setOpen(false); setForm(blank()); setEditing(null);
      qc.invalidateQueries({ queryKey: ["users"] });
    } catch (e) { toast.error(e?.response?.data?.detail || "Failed"); }
  };

  const updateRole = async (id, role) => {
    try { await api.patch(`/users/${id}`, { role }); qc.invalidateQueries({ queryKey: ["users"] }); }
    catch (e) { toast.error(e?.response?.data?.detail || "Failed"); }
  };
  const updateStatus = async (id, status) => {
    try { await api.patch(`/users/${id}`, { status }); qc.invalidateQueries({ queryKey: ["users"] }); }
    catch (e) { toast.error(e?.response?.data?.detail || "Failed"); }
  };
  const del = async (u) => {
    try { await api.delete(`/users/${u.id}`); toast.success("User deleted"); qc.invalidateQueries({ queryKey: ["users"] }); }
    catch (e) { toast.error(e?.response?.data?.detail || "Failed"); }
  };

  const openReset = (u) => { setResetting(u); setResetPw(""); setResetResult(null); };
  const doReset = async () => {
    try {
      const r = await api.post(`/users/${resetting.id}/reset-password`, { new_password: resetPw || null });
      setResetResult(r.data);
      toast.success("Password reset");
      qc.invalidateQueries({ queryKey: ["users"] });
    } catch (e) { toast.error(e?.response?.data?.detail || "Failed"); }
  };

  return (
    <div className="space-y-6" data-testid="users-page">
      <div className="flex items-end justify-between">
        <div>
          <div className="text-xs uppercase tracking-widest text-muted-foreground">Admin</div>
          <h1 className="font-heading font-extrabold text-4xl tracking-tighter">Users</h1>
        </div>
        <Button onClick={openCreate} data-testid="new-user-btn"><Plus size={16} className="mr-1" /> Add User</Button>
      </div>

      <div className="border border-border rounded-sm p-3 bg-card/60 flex items-start gap-2 text-sm">
        <ShieldWarning size={18} className="text-primary shrink-0 mt-0.5" />
        <div>
          <span className="font-medium">Password privacy.</span>{" "}
          <span className="text-muted-foreground">Passwords are one-way hashed and cannot be shown to anyone — not even to admins. If a user forgets their password, use the <em>Reset Password</em> button to issue a new one and share it securely.</span>
        </div>
      </div>

      <Dialog open={open} onOpenChange={(o)=>{ setOpen(o); if (!o) setEditing(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? "Edit User" : "Create User"}</DialogTitle>
            <DialogDescription>{editing ? "Update user details. Use Reset Password to change the password." : "Create a new account. Choose a role — permissions apply immediately."}</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-3">
            <div><Label>Name</Label><Input required value={form.name} onChange={(e)=>setForm({...form, name: e.target.value})} data-testid="user-name-input" /></div>
            <div><Label>Email</Label><Input required type="email" value={form.email} onChange={(e)=>setForm({...form, email: e.target.value})} disabled={!!editing} data-testid="user-email-input" /></div>
            {!editing && (
              <div><Label>Password</Label><Input required type="password" minLength={6} value={form.password} onChange={(e)=>setForm({...form, password: e.target.value})} data-testid="user-password-input" /></div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Role</Label>
                <Select value={form.role} onValueChange={(v)=>setForm({...form, role: v})}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{ROLES.map(r => <SelectItem key={r} value={r}>{r.replace("_", " ")}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div><Label>Employee ID</Label><Input value={form.employee_id} onChange={(e)=>setForm({...form, employee_id: e.target.value})} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Department</Label><Input value={form.department} onChange={(e)=>setForm({...form, department: e.target.value})} /></div>
              <div><Label>Designation</Label><Input value={form.designation} onChange={(e)=>setForm({...form, designation: e.target.value})} /></div>
            </div>
            <DialogFooter><Button type="submit" data-testid="user-submit-btn">{editing ? "Save Changes" : "Create"}</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!resetting} onOpenChange={(o)=>{ if (!o) { setResetting(null); setResetResult(null); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reset password — {resetting?.name}</DialogTitle>
            <DialogDescription>Type a new password below or leave blank to generate a random one. Share it securely with the user; they can change it in Settings later.</DialogDescription>
          </DialogHeader>
          {!resetResult ? (
            <div className="space-y-3">
              <div><Label>New password (optional)</Label>
                <Input type="text" placeholder="Leave empty to generate" value={resetPw} onChange={(e)=>setResetPw(e.target.value)} data-testid="reset-pw-input" />
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={()=>setResetting(null)}>Cancel</Button>
                <Button onClick={doReset} data-testid="reset-pw-confirm-btn"><Key size={16} className="mr-1" /> Reset</Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="border border-primary/40 bg-primary/10 rounded-sm p-4 space-y-1">
                <div className="text-xs uppercase tracking-widest text-muted-foreground">New password{resetResult.generated ? " (auto-generated)" : ""}</div>
                <div className="font-mono text-2xl font-bold tracking-tight break-all" data-testid="new-password-display">{resetResult.new_password}</div>
              </div>
              <div className="text-xs text-muted-foreground">Copy this now — it will not be shown again.</div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => navigator.clipboard.writeText(resetResult.new_password)} data-testid="copy-password-btn">Copy</Button>
                <Button onClick={()=>{ setResetting(null); setResetResult(null); }}>Done</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Card className="p-0 rounded-sm overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Employee</TableHead>
              <TableHead>Department</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Last Login</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(users.data || []).map(u => (
              <TableRow key={u.id} data-testid={`user-row-${u.id}`}>
                <TableCell className="font-medium">{u.name}</TableCell>
                <TableCell className="font-mono text-xs">{u.email}</TableCell>
                <TableCell className="font-mono text-xs">{u.employee_id}</TableCell>
                <TableCell>{u.department}</TableCell>
                <TableCell>
                  <Select value={u.role} onValueChange={(v)=>updateRole(u.id, v)}>
                    <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
                    <SelectContent>{ROLES.map(r => <SelectItem key={r} value={r}>{r.replace("_", " ")}</SelectItem>)}</SelectContent>
                  </Select>
                </TableCell>
                <TableCell>
                  <Select value={u.status || "active"} onValueChange={(v)=>updateStatus(u.id, v)}>
                    <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="active">Active</SelectItem>
                      <SelectItem value="inactive">Inactive</SelectItem>
                      <SelectItem value="suspended">Suspended</SelectItem>
                    </SelectContent>
                  </Select>
                </TableCell>
                <TableCell className="text-xs text-muted-foreground font-mono">{u.last_login || "—"}</TableCell>
                <TableCell>
                  <div className="flex gap-1">
                    <Button variant="outline" size="icon" onClick={() => openEdit(u)} data-testid={`edit-user-${u.id}`} title="Edit"><PencilSimple size={14} /></Button>
                    <Button variant="outline" size="icon" onClick={() => openReset(u)} data-testid={`reset-user-${u.id}`} title="Reset password"><Key size={14} /></Button>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button variant="outline" size="icon" disabled={u.id === me?.id} data-testid={`delete-user-${u.id}`} title="Delete"><Trash size={14} /></Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Delete user "{u.name}"?</AlertDialogTitle>
                          <AlertDialogDescription>This permanently removes the account. Their cases and tasks remain, but they can no longer sign in. This cannot be undone.</AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction data-testid={`confirm-delete-user-${u.id}`} onClick={() => del(u)}>Delete</AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
