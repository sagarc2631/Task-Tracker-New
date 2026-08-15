import { useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Timer as TimerIcon } from "@phosphor-icons/react";
import { useNavigate } from "react-router-dom";

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("sagar.developer2631@gmail.com");
  const [password, setPassword] = useState("Admin@123");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true); setErr("");
    try {
      await login(email, password);
      toast.success("Signed in");
      navigate("/");
    } catch (e) {
      const msg = e?.response?.data?.detail || e.message || "Login failed";
      setErr(typeof msg === "string" ? msg : "Login failed");
    } finally { setLoading(false); }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-background text-foreground">
      <div className="hidden lg:flex flex-col justify-between p-12 border-r border-border bg-card">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-sm bg-primary flex items-center justify-center">
            <TimerIcon size={20} weight="bold" className="text-primary-foreground" />
          </div>
          <div>
            <div className="font-heading font-bold text-xl leading-none tracking-tight">Task Tracker</div>
            <div className="text-[11px] text-muted-foreground uppercase tracking-widest">Enterprise Productivity</div>
          </div>
        </div>
        <div className="space-y-6 max-w-md">
          <h1 className="font-heading font-extrabold text-6xl tracking-tighter leading-none">
            Track every second.
            <br /><span className="text-primary">Ship on time.</span>
          </h1>
          <p className="text-muted-foreground text-base leading-relaxed">
            A session-based time tracker built for teams that run on cases,
            tasks and SLAs. Database-backed. Timer survives refresh.
          </p>
          <div className="grid grid-cols-3 gap-4 pt-6 border-t border-border">
            {[["Cases","∞"],["Tasks","∞"],["Sessions","24/7"]].map(([k,v]) => (
              <div key={k}>
                <div className="font-mono text-2xl font-bold">{v}</div>
                <div className="text-[11px] text-muted-foreground uppercase tracking-widest">{k}</div>
              </div>
            ))}
          </div>
        </div>
        <div className="text-xs text-muted-foreground font-mono">© Task Tracker · Session-based timing engine</div>
      </div>
      <div className="flex items-center justify-center p-8">
        <form onSubmit={submit} className="w-full max-w-sm space-y-5" data-testid="login-form">
          <div>
            <h2 className="font-heading font-bold text-3xl tracking-tight">Sign in</h2>
            <p className="text-sm text-muted-foreground mt-1">Use your email and password to continue.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input id="email" data-testid="login-email-input" type="email" value={email}
              onChange={(e) => setEmail(e.target.value)} required autoFocus />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <Input id="password" data-testid="login-password-input" type="password" value={password}
              onChange={(e) => setPassword(e.target.value)} required />
          </div>
          {err && <div className="text-sm text-destructive" data-testid="login-error">{err}</div>}
          <Button type="submit" className="w-full" disabled={loading} data-testid="login-submit-btn">
            {loading ? "Signing in..." : "Sign in"}
          </Button>
          <div className="text-xs text-muted-foreground font-mono border border-border p-3 rounded-sm bg-card">
            Default admin: <strong>sagar.developer2631@gmail.com / Admin@123</strong>
          </div>
        </form>
      </div>
    </div>
  );
}
