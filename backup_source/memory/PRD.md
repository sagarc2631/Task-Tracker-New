# Task Tracker — Product Requirements & Progress

## Product summary
Task Tracker is a production-ready business Task Management & Time Tracking web app. Cases are the parent entity; each Case contains multiple Tasks. A session-based Task Timer (DB is source of truth) is the core differentiator.

## Tech stack (chosen)
- Frontend: React (JS) + Tailwind + ShadCN UI + TanStack Query + Recharts + @hello-pangea/dnd + @phosphor-icons/react
- Backend: FastAPI + Motor (MongoDB)
- Auth: JWT (httpOnly cookie + Bearer fallback), bcrypt password hashing
- DB: MongoDB (source of truth)

## Personas
- Super Admin (seeded): `sagar.developer2631@gmail.com / Admin@123`
- Admin, Manager, User, Viewer (role-based permissions enforced backend + frontend)

## Core requirements
Cases (CRUD + duplicate + soft delete + progress %), Tasks (CRUD + sequence + DnD reorder), Session-based Timer with accumulation (Start/Pause/Resume/Stop, DB-backed, HH:MM:SS >24h), Dashboard (KPIs + Recharts charts), Reports (Productivity, Time, Aging), Templates (create case from template), Comments (Cases/Tasks), Notifications, Activity Log, Users management, Global search + filters, Import/Export CSV, RBAC, Settings, Dark mode.

## Implemented (2026-02-14)
- Auth: login/logout/me/register (admin-gated)/change-password/forgot/reset with JWT
- Seeded Super Admin at startup
- Users: list, patch (role, status), soft-deactivate
- Cases: create (optionally from template), list w/ filters+search, get, patch, delete (soft), restore, duplicate, auto-progress + auto-completion when tasks done
- Tasks: create, list w/ filters, get, patch, delete (soft), reorder
- **Timer (session-based, DB is authoritative)**: `/timer/start`, `/pause`, `/resume`, `/stop`, `/current` (recovery), `/sessions/{task_id}`. TaskTimeSession collection stores every session; task `duration_seconds` accumulates ALL sessions; StartTime never overwritten on resume; server-time based; only one active session per user.
- Comments (Case + Task)
- Notifications (list, mark read, mark all)
- Templates CRUD + apply on Case create
- Activity log auto-populated on every important action
- Reports: productivity, time sessions, case aging
- Dashboard: 20+ KPIs + 7+ charts + working hours over time
- Calendar month view with tasks/cases per day
- Settings + change password
- Frontend routes: Dashboard, MyWork, Cases, CaseDetail (Tabs), Tasks, TaskDetail (Sessions/Comments/Activity), Calendar, Timer, Templates, Reports, Analytics, Notifications, ActivityLog, Users, Settings, Login
- Global sticky Timer bar (across pages) with live HH:MM:SS, pause/stop
- Dark/light theme toggle

## Backlog / P1
- Excel/PDF import & export with row-level validation
- SLA + escalation rules with business calendar
- File attachments (skipped per user choice)
- Realtime WebSocket updates
- Bulk operations & column visibility on tables
- Full text global search
