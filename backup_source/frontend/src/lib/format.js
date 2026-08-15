export function formatHMS(totalSeconds) {
  const s = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
}

export function formatHours(seconds) {
  return (Number(seconds || 0) / 3600).toFixed(2);
}

export function statusColor(status) {
  const map = {
    "Open": "bg-zinc-500/20 text-zinc-300 border-zinc-500/40",
    "In Progress": "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
    "Paused": "bg-amber-500/20 text-amber-300 border-amber-500/40",
    "On Hold": "bg-orange-500/20 text-orange-300 border-orange-500/40",
    "Completed": "bg-lime-500/20 text-lime-300 border-lime-500/40",
    "Cancelled": "bg-red-500/20 text-red-300 border-red-500/40",
    "Skipped": "bg-purple-500/20 text-purple-300 border-purple-500/40",
    "Blocked": "bg-rose-500/20 text-rose-300 border-rose-500/40",
  };
  return map[status] || map["Open"];
}

export function priorityColor(p) {
  const map = {
    Low: "bg-sky-500/20 text-sky-300 border-sky-500/40",
    Medium: "bg-amber-500/20 text-amber-300 border-amber-500/40",
    High: "bg-orange-500/20 text-orange-300 border-orange-500/40",
    Urgent: "bg-red-500/20 text-red-300 border-red-500/40",
    Critical: "bg-rose-500/20 text-rose-300 border-rose-500/40",
  };
  return map[p] || map.Medium;
}

export const CASE_STATUSES = ["Open","In Progress","Paused","On Hold","Completed","Cancelled"];
export const TASK_STATUSES = ["Open","In Progress","Paused","Completed","Cancelled","Skipped","Blocked"];
export const PRIORITIES = ["Low","Medium","High","Urgent","Critical"];
export const ROLES = ["super_admin","admin","manager","user","viewer"];
