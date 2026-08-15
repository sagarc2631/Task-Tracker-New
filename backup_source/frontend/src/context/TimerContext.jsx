import { createContext, useContext, useEffect, useRef, useState, useCallback } from "react";
import { api } from "@/lib/api";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { useQueryClient } from "@tanstack/react-query";

const TimerContext = createContext(null);
export const useTimer = () => useContext(TimerContext);

export function TimerProvider({ children }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [current, setCurrent] = useState(null); // { active, task, case, session, accumulated_seconds, current_session_seconds }
  const [tick, setTick] = useState(0);
  const startRef = useRef(null); // Date of session_start

  const bust = () => {
    qc.invalidateQueries();
  };

  const refresh = useCallback(async () => {
    if (!user) { setCurrent(null); return; }
    try {
      const { data } = await api.get("/timer/current");
      if (data.active) {
        setCurrent(data);
        startRef.current = new Date(data.session.session_start);
      } else {
        setCurrent(null);
        startRef.current = null;
      }
    } catch { /* ignore */ }
  }, [user]);

  useEffect(() => { refresh(); }, [refresh]);

  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, []);

  // live seconds = accumulated + (now - session_start)
  const liveSeconds = (() => {
    if (!current || !current.active) return 0;
    const start = startRef.current || new Date(current.session.session_start);
    const now = new Date();
    const elapsed = Math.max(0, Math.floor((now - start) / 1000));
    return (current.accumulated_seconds || 0) + elapsed;
  })();

  const start = async (taskId) => {
    try {
      await api.post(`/timer/start/${taskId}`);
      await refresh();
      bust();
      toast.success("Timer started");
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Failed to start");
    }
  };
  const pause = async (taskId) => {
    try {
      await api.post(`/timer/pause/${taskId}`);
      await refresh();
      bust();
      toast.success("Timer paused");
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Failed to pause");
    }
  };
  const resume = async (taskId) => {
    try {
      await api.post(`/timer/resume/${taskId}`);
      await refresh();
      bust();
      toast.success("Timer resumed");
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Failed to resume");
    }
  };
  const stop = async (taskId) => {
    try {
      await api.post(`/timer/stop/${taskId}`);
      await refresh();
      bust();
      toast.success("Task completed");
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Failed to stop");
    }
  };

  return (
    <TimerContext.Provider value={{ current, liveSeconds, tick, refresh, start, pause, resume, stop }}>
      {children}
    </TimerContext.Provider>
  );
}
