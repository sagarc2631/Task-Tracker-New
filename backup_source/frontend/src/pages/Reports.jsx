import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatHMS } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Download } from "@phosphor-icons/react";

function downloadCSV(name, rows) {
  if (!rows.length) return;
  const keys = Object.keys(rows[0]);
  const csv = [keys.join(","), ...rows.map(r => keys.map(k => JSON.stringify(r[k] ?? "")).join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = `${name}.csv`; a.click(); URL.revokeObjectURL(url);
}

export default function Reports() {
  const prod = useQuery({ queryKey: ["prod"], queryFn: async () => (await api.get("/reports/productivity")).data });
  const time = useQuery({ queryKey: ["time-report"], queryFn: async () => (await api.get("/reports/time")).data });
  const aging = useQuery({ queryKey: ["aging"], queryFn: async () => (await api.get("/reports/aging")).data });

  return (
    <div className="space-y-6" data-testid="reports-page">
      <div>
        <div className="text-xs uppercase tracking-widest text-muted-foreground">Insights</div>
        <h1 className="font-heading font-extrabold text-4xl tracking-tighter">Reports</h1>
      </div>
      <Tabs defaultValue="productivity">
        <TabsList>
          <TabsTrigger value="productivity">Productivity</TabsTrigger>
          <TabsTrigger value="time">Time Tracking</TabsTrigger>
          <TabsTrigger value="aging">Case Aging</TabsTrigger>
        </TabsList>
        <TabsContent value="productivity">
          <Card className="p-4 rounded-sm">
            <div className="flex justify-between mb-3">
              <div className="text-xs uppercase tracking-widest text-muted-foreground">User Productivity</div>
              <Button size="sm" variant="outline" onClick={() => downloadCSV("productivity", prod.data || [])} data-testid="export-productivity-btn"><Download size={14} className="mr-1" /> CSV</Button>
            </div>
            <Table>
              <TableHeader><TableRow>
                <TableHead>User</TableHead><TableHead>Completed Tasks</TableHead>
                <TableHead>Overdue</TableHead><TableHead>Working Time</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {(prod.data || []).map(r => (
                  <TableRow key={r.user_id}>
                    <TableCell>{r.name}</TableCell>
                    <TableCell className="font-mono">{r.completed_tasks}</TableCell>
                    <TableCell className="font-mono">{r.overdue_tasks}</TableCell>
                    <TableCell className="font-mono">{formatHMS(r.working_seconds)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>
        <TabsContent value="time">
          <Card className="p-4 rounded-sm">
            <div className="flex justify-between mb-3">
              <div className="text-xs uppercase tracking-widest text-muted-foreground">Time Sessions</div>
              <Button size="sm" variant="outline" onClick={() => downloadCSV("time-sessions", time.data || [])}><Download size={14} className="mr-1" /> CSV</Button>
            </div>
            <Table>
              <TableHeader><TableRow>
                <TableHead>User</TableHead><TableHead>Task</TableHead>
                <TableHead>Start</TableHead><TableHead>End</TableHead><TableHead>Duration</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {(time.data || []).map(s => (
                  <TableRow key={s.id}>
                    <TableCell>{s.user_name}</TableCell>
                    <TableCell>{s.task_name}</TableCell>
                    <TableCell className="font-mono text-xs">{new Date(s.session_start).toLocaleString()}</TableCell>
                    <TableCell className="font-mono text-xs">{s.session_end ? new Date(s.session_end).toLocaleString() : "-"}</TableCell>
                    <TableCell className="font-mono">{formatHMS(s.duration_seconds)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>
        <TabsContent value="aging">
          <Card className="p-4 rounded-sm">
            <div className="text-xs uppercase tracking-widest text-muted-foreground mb-3">Case Aging</div>
            <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
              {(aging.data || []).map(a => (
                <div key={a.name} className="border border-border rounded-sm p-3">
                  <div className="text-xs text-muted-foreground">{a.name} days</div>
                  <div className="font-mono text-2xl font-bold mt-1">{a.value}</div>
                </div>
              ))}
            </div>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
