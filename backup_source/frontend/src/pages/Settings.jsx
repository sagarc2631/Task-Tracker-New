import { useState, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";

export default function Settings() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const settings = useQuery({ queryKey: ["settings"], queryFn: async () => (await api.get("/settings")).data });
  const [form, setForm] = useState({});
  const [pw, setPw] = useState({ old: "", new: "" });

  useEffect(() => { if (settings.data) setForm(settings.data); }, [settings.data]);

  const save = async () => {
    try { await api.put("/settings", form); toast.success("Settings saved"); qc.invalidateQueries({ queryKey: ["settings"] }); }
    catch (e) { toast.error(e?.response?.data?.detail || "Failed"); }
  };
  const changePw = async () => {
    if (!pw.old || !pw.new) return;
    try {
      await api.post("/auth/change-password", { old_password: pw.old, new_password: pw.new });
      toast.success("Password changed");
      setPw({ old: "", new: "" });
    } catch (e) { toast.error(e?.response?.data?.detail || "Failed"); }
  };

  return (
    <div className="space-y-6" data-testid="settings-page">
      <div>
        <div className="text-xs uppercase tracking-widest text-muted-foreground">Configuration</div>
        <h1 className="font-heading font-extrabold text-4xl tracking-tighter">Settings</h1>
      </div>
      <Card className="p-6 rounded-sm space-y-4 max-w-2xl">
        <div className="text-xs uppercase tracking-widest text-muted-foreground">Company</div>
        <div className="grid grid-cols-2 gap-3">
          <div><Label>Company Name</Label><Input value={form.company_name || ""} onChange={(e)=>setForm({...form, company_name: e.target.value})} data-testid="company-name-input" /></div>
          <div><Label>Timezone</Label><Input value={form.timezone || ""} onChange={(e)=>setForm({...form, timezone: e.target.value})} /></div>
          <div><Label>Date Format</Label><Input value={form.date_format || ""} onChange={(e)=>setForm({...form, date_format: e.target.value})} /></div>
          <div><Label>Time Format</Label><Input value={form.time_format || ""} onChange={(e)=>setForm({...form, time_format: e.target.value})} /></div>
        </div>
        <Button onClick={save} data-testid="save-settings-btn">Save Settings</Button>
      </Card>

      <Card className="p-6 rounded-sm space-y-4 max-w-md">
        <div className="text-xs uppercase tracking-widest text-muted-foreground">Change Password</div>
        <div><Label>Current password</Label><Input type="password" value={pw.old} onChange={(e)=>setPw({...pw, old: e.target.value})} /></div>
        <div><Label>New password</Label><Input type="password" value={pw.new} onChange={(e)=>setPw({...pw, new: e.target.value})} /></div>
        <Button onClick={changePw} data-testid="change-password-btn">Change Password</Button>
      </Card>

      <Card className="p-6 rounded-sm max-w-2xl">
        <div className="text-xs uppercase tracking-widest text-muted-foreground mb-2">My Account</div>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div><span className="text-muted-foreground">Name:</span> {user?.name}</div>
          <div><span className="text-muted-foreground">Email:</span> <span className="font-mono">{user?.email}</span></div>
          <div><span className="text-muted-foreground">Role:</span> {user?.role}</div>
          <div><span className="text-muted-foreground">Employee ID:</span> {user?.employee_id}</div>
        </div>
      </Card>
    </div>
  );
}
