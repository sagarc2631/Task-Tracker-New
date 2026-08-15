"""Task Tracker — production backend (FastAPI + MongoDB)."""
from dotenv import load_dotenv
from pathlib import Path

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

import os
import uuid
import logging
import secrets
from datetime import datetime, timezone, timedelta
from typing import List, Optional, Dict, Any

import bcrypt
import jwt
from io import BytesIO
from fastapi import FastAPI, APIRouter, HTTPException, Depends, Request, Response, Query, UploadFile, File
from fastapi.responses import StreamingResponse
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field, EmailStr, ConfigDict
from openpyxl import Workbook, load_workbook

# --- Config ---
JWT_SECRET = os.environ["JWT_SECRET"]
JWT_ALG = "HS256"
ACCESS_TOKEN_HOURS = 24  # long-lived so timer survives across days

mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ["DB_NAME"]]

app = FastAPI(title="Task Tracker API")
api = APIRouter(prefix="/api")

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("task-tracker")


# --- Helpers ---
def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def iso(dt: Optional[datetime]) -> Optional[str]:
    return dt.isoformat() if dt else None


def new_id() -> str:
    return str(uuid.uuid4())


def hash_password(pw: str) -> str:
    return bcrypt.hashpw(pw.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(pw: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(pw.encode("utf-8"), hashed.encode("utf-8"))
    except Exception:
        return False


def create_token(user_id: str, email: str) -> str:
    payload = {
        "sub": user_id,
        "email": email,
        "exp": now_utc() + timedelta(hours=ACCESS_TOKEN_HOURS),
        "iat": now_utc(),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALG)


def clean_doc(doc: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    if not doc:
        return None
    doc.pop("_id", None)
    doc.pop("password_hash", None)
    return doc


# --- Roles & Permissions ---
ROLE_PERMS = {
    "super_admin": {"*"},
    "admin": {
        "case.*", "task.*", "timer.use", "report.*", "user.manage",
        "settings.manage", "template.manage", "workflow.manage", "activity.view",
        "notification.view", "comment.*",
    },
    "manager": {
        "case.view", "case.create", "case.edit", "case.complete",
        "task.*", "timer.use", "report.view", "template.view",
        "activity.view", "notification.view", "comment.*",
    },
    "user": {
        "case.view", "case.create", "case.edit",
        "task.view", "task.create", "task.edit", "task.start", "task.pause",
        "task.resume", "task.stop", "task.complete",
        "timer.use", "notification.view", "comment.*",
    },
    "viewer": {"case.view", "task.view", "report.view", "notification.view"},
}


def has_perm(role: str, perm: str) -> bool:
    perms = ROLE_PERMS.get(role, set())
    if "*" in perms:
        return True
    if perm in perms:
        return True
    prefix = perm.split(".")[0] + ".*"
    return prefix in perms


# --- Auth dependency ---
async def get_current_user(request: Request) -> Dict[str, Any]:
    token = request.cookies.get("access_token")
    if not token:
        auth = request.headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            token = auth[7:]
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALG])
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")
    user = await db.users.find_one({"id": payload["sub"]})
    if not user or user.get("status") == "inactive":
        raise HTTPException(status_code=401, detail="User not found or inactive")
    return clean_doc(user)


def require_perm(perm: str):
    async def dep(user: Dict = Depends(get_current_user)):
        if not has_perm(user["role"], perm):
            raise HTTPException(status_code=403, detail=f"Missing permission: {perm}")
        return user
    return dep


# --- Activity log ---
async def log_activity(entity_type: str, entity_id: str, user: Dict, action: str,
                       old_value: Any = None, new_value: Any = None, extra: Dict = None):
    doc = {
        "id": new_id(),
        "entity_type": entity_type,
        "entity_id": entity_id,
        "user_id": user["id"],
        "user_name": user.get("name", ""),
        "action": action,
        "old_value": old_value,
        "new_value": new_value,
        "extra": extra or {},
        "timestamp": iso(now_utc()),
    }
    await db.activity_log.insert_one(doc)


async def notify(user_id: str, kind: str, title: str, body: str, link: str = ""):
    await db.notifications.insert_one({
        "id": new_id(),
        "user_id": user_id,
        "kind": kind,
        "title": title,
        "body": body,
        "link": link,
        "read": False,
        "created_at": iso(now_utc()),
    })


# --- Models ---
class LoginReq(BaseModel):
    email: EmailStr
    password: str


class RegisterReq(BaseModel):
    email: EmailStr
    password: str
    name: str
    role: Optional[str] = "user"
    department: Optional[str] = ""
    designation: Optional[str] = ""
    employee_id: Optional[str] = ""


class UserUpdate(BaseModel):
    name: Optional[str] = None
    role: Optional[str] = None
    department: Optional[str] = None
    designation: Optional[str] = None
    employee_id: Optional[str] = None
    status: Optional[str] = None
    profile_picture: Optional[str] = None


class ChangePw(BaseModel):
    old_password: str
    new_password: str


class AdminResetPw(BaseModel):
    new_password: Optional[str] = None  # if None, a random one is generated


class ForgotPw(BaseModel):
    email: EmailStr


class ResetPw(BaseModel):
    token: str
    new_password: str


class CaseCreate(BaseModel):
    name: str
    case_type: str = "General"
    description: str = ""
    priority: str = "Medium"
    assigned_to: Optional[str] = None
    due_date: Optional[str] = None
    remarks: str = ""
    template_id: Optional[str] = None


class CaseUpdate(BaseModel):
    name: Optional[str] = None
    case_type: Optional[str] = None
    description: Optional[str] = None
    priority: Optional[str] = None
    assigned_to: Optional[str] = None
    due_date: Optional[str] = None
    status: Optional[str] = None
    remarks: Optional[str] = None


class TaskCreate(BaseModel):
    case_id: str
    name: str
    description: str = ""
    assigned_to: Optional[str] = None
    due_date: Optional[str] = None
    priority: str = "Medium"
    sla_hours: Optional[float] = None
    remarks: str = ""


class TaskUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    assigned_to: Optional[str] = None
    due_date: Optional[str] = None
    priority: Optional[str] = None
    status: Optional[str] = None
    remarks: Optional[str] = None
    sequence: Optional[int] = None
    sla_hours: Optional[float] = None


class ReorderReq(BaseModel):
    task_ids: List[str]


class BulkIds(BaseModel):
    ids: List[str]


class ArchivePurge(BaseModel):
    case_ids: List[str] = []
    task_ids: List[str] = []


class RestoreBatch(BaseModel):
    batch_id: str


class CommentCreate(BaseModel):
    entity_type: str  # 'case' or 'task'
    entity_id: str
    comment: str


class TemplateItem(BaseModel):
    name: str
    description: str = ""
    sequence: int
    default_priority: str = "Medium"
    sla_hours: Optional[float] = None


class TemplateCreate(BaseModel):
    name: str
    description: str = ""
    case_type: str = "General"
    items: List[TemplateItem] = []


# --- Startup / seed ---
@app.on_event("startup")
async def startup():
    await db.users.create_index("email", unique=True)
    await db.users.create_index("id", unique=True)
    await db.cases.create_index("id", unique=True)
    await db.tasks.create_index("id", unique=True)
    await db.tasks.create_index([("case_id", 1), ("sequence", 1)])
    await db.task_time_sessions.create_index([("task_id", 1), ("session_start", 1)])
    await db.task_time_sessions.create_index([("user_id", 1), ("status", 1)])
    await db.notifications.create_index([("user_id", 1), ("read", 1)])
    await db.activity_log.create_index([("entity_type", 1), ("entity_id", 1)])
    await db.password_reset_tokens.create_index("expires_at", expireAfterSeconds=0)

    # Seed super admin
    email = os.environ["ADMIN_EMAIL"].lower()
    existing = await db.users.find_one({"email": email})
    if not existing:
        await db.users.insert_one({
            "id": new_id(),
            "email": email,
            "password_hash": hash_password(os.environ["ADMIN_PASSWORD"]),
            "name": os.environ.get("ADMIN_NAME", "Admin"),
            "role": "super_admin",
            "employee_id": "EMP0001",
            "department": "Management",
            "designation": "Super Admin",
            "status": "active",
            "profile_picture": "",
            "created_at": iso(now_utc()),
            "last_login": None,
        })
        log.info("Seeded super admin: %s", email)

    # Default settings
    if not await db.settings.find_one({"id": "global"}):
        await db.settings.insert_one({
            "id": "global",
            "company_name": "Task Tracker",
            "timezone": "Asia/Kolkata",
            "date_format": "YYYY-MM-DD",
            "time_format": "HH:mm",
            "working_days": ["Mon", "Tue", "Wed", "Thu", "Fri"],
            "working_hours": {"start": "09:00", "end": "18:00"},
            "default_priority": "Medium",
            "default_case_status": "Open",
            "default_task_status": "Open",
            "theme": "dark",
            "holidays": [],
        })


# ============================================================
#                    AUTH
# ============================================================
def _set_auth_cookie(resp: Response, token: str):
    resp.set_cookie(
        key="access_token",
        value=token,
        httponly=True,
        secure=True,
        samesite="none",
        max_age=ACCESS_TOKEN_HOURS * 3600,
        path="/",
    )


@api.post("/auth/login")
async def login(req: LoginReq, response: Response):
    email = req.email.lower()
    user = await db.users.find_one({"email": email})
    if not user or not verify_password(req.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    if user.get("status") == "inactive":
        raise HTTPException(status_code=403, detail="Account is inactive")
    token = create_token(user["id"], user["email"])
    _set_auth_cookie(response, token)
    await db.users.update_one({"id": user["id"]}, {"$set": {"last_login": iso(now_utc())}})
    return {"token": token, "user": clean_doc(user)}


@api.post("/auth/logout")
async def logout(response: Response, _u: Dict = Depends(get_current_user)):
    response.delete_cookie("access_token", path="/")
    return {"ok": True}


@api.get("/auth/me")
async def me(user: Dict = Depends(get_current_user)):
    perms = list(ROLE_PERMS.get(user["role"], set()))
    return {"user": user, "permissions": perms}


@api.post("/auth/register")
async def register(req: RegisterReq, response: Response, actor: Dict = Depends(require_perm("user.manage"))):
    email = req.email.lower()
    if await db.users.find_one({"email": email}):
        raise HTTPException(status_code=400, detail="Email already registered")
    role = req.role if req.role in ROLE_PERMS else "user"
    doc = {
        "id": new_id(),
        "email": email,
        "password_hash": hash_password(req.password),
        "name": req.name,
        "role": role,
        "employee_id": req.employee_id or "",
        "department": req.department or "",
        "designation": req.designation or "",
        "status": "active",
        "profile_picture": "",
        "created_at": iso(now_utc()),
        "last_login": None,
    }
    await db.users.insert_one(doc)
    await log_activity("user", doc["id"], actor, "user.created", new_value={"email": email, "role": role})
    return clean_doc(doc)


@api.post("/auth/change-password")
async def change_password(req: ChangePw, user: Dict = Depends(get_current_user)):
    full = await db.users.find_one({"id": user["id"]})
    if not verify_password(req.old_password, full["password_hash"]):
        raise HTTPException(status_code=400, detail="Current password is incorrect")
    await db.users.update_one({"id": user["id"]}, {"$set": {"password_hash": hash_password(req.new_password)}})
    return {"ok": True}


@api.post("/auth/forgot-password")
async def forgot_password(req: ForgotPw):
    user = await db.users.find_one({"email": req.email.lower()})
    if user:
        token = secrets.token_urlsafe(32)
        await db.password_reset_tokens.insert_one({
            "token": token,
            "user_id": user["id"],
            "used": False,
            "expires_at": now_utc() + timedelta(hours=1),
        })
        log.info("Password reset token for %s: %s", req.email, token)
    return {"ok": True, "message": "If the account exists, a reset link has been generated."}


@api.post("/auth/reset-password")
async def reset_password(req: ResetPw):
    tok = await db.password_reset_tokens.find_one({"token": req.token, "used": False})
    if not tok:
        raise HTTPException(status_code=400, detail="Invalid or used token")
    await db.users.update_one({"id": tok["user_id"]}, {"$set": {"password_hash": hash_password(req.new_password)}})
    await db.password_reset_tokens.update_one({"token": req.token}, {"$set": {"used": True}})
    return {"ok": True}


# ============================================================
#                    USERS
# ============================================================
@api.get("/users")
async def list_users(user: Dict = Depends(get_current_user)):
    users = await db.users.find({}, {"password_hash": 0, "_id": 0}).to_list(1000)
    return users


@api.patch("/users/{user_id}")
async def update_user(user_id: str, req: UserUpdate, actor: Dict = Depends(require_perm("user.manage"))):
    updates = {k: v for k, v in req.model_dump().items() if v is not None}
    if "role" in updates and updates["role"] not in ROLE_PERMS:
        raise HTTPException(status_code=400, detail="Invalid role")
    if not updates:
        raise HTTPException(status_code=400, detail="No changes")
    res = await db.users.update_one({"id": user_id}, {"$set": updates})
    if not res.matched_count:
        raise HTTPException(status_code=404, detail="User not found")
    await log_activity("user", user_id, actor, "user.updated", new_value=updates)
    updated = await db.users.find_one({"id": user_id}, {"password_hash": 0, "_id": 0})
    return updated


@api.delete("/users/{user_id}")
async def delete_user(user_id: str, actor: Dict = Depends(require_perm("user.manage"))):
    if user_id == actor["id"]:
        raise HTTPException(status_code=400, detail="You cannot delete your own account")
    existing = await db.users.find_one({"id": user_id})
    if not existing:
        raise HTTPException(status_code=404, detail="User not found")
    await db.users.delete_one({"id": user_id})
    await log_activity("user", user_id, actor, "user.deleted", extra={"email": existing.get("email")})
    return {"ok": True}


@api.post("/users/{user_id}/reset-password")
async def admin_reset_password(user_id: str, req: AdminResetPw, actor: Dict = Depends(require_perm("user.manage"))):
    existing = await db.users.find_one({"id": user_id})
    if not existing:
        raise HTTPException(status_code=404, detail="User not found")
    new_pw = (req.new_password or "").strip()
    generated = False
    if not new_pw:
        new_pw = secrets.token_urlsafe(9)  # ~12 chars
        generated = True
    if len(new_pw) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters")
    await db.users.update_one({"id": user_id}, {"$set": {"password_hash": hash_password(new_pw)}})
    await log_activity("user", user_id, actor, "user.password_reset", extra={"generated": generated})
    return {"ok": True, "new_password": new_pw, "generated": generated}


# ============================================================
#                    CASES
# ============================================================
async def _case_progress(case_id: str) -> Dict[str, Any]:
    tasks = await db.tasks.find({"case_id": case_id, "is_deleted": {"$ne": True}}).to_list(1000)
    total = len(tasks)
    completed = sum(1 for t in tasks if t["status"] == "Completed")
    duration = sum(t.get("duration_seconds", 0) for t in tasks)
    pct = int(round((completed / total) * 100)) if total else 0
    return {"total_tasks": total, "completed_tasks": completed, "progress": pct, "duration_seconds": duration}


async def _next_case_number() -> str:
    counter = await db.counters.find_one_and_update(
        {"id": "case"}, {"$inc": {"seq": 1}}, upsert=True, return_document=True
    )
    n = counter["seq"] if counter and "seq" in counter else 1
    return f"CASE-{n:05d}"


@api.get("/cases")
async def list_cases(
    status: Optional[str] = None,
    priority: Optional[str] = None,
    case_type: Optional[str] = None,
    assigned_to: Optional[str] = None,
    q: Optional[str] = None,
    include_deleted: bool = False,
    user: Dict = Depends(require_perm("case.view")),
):
    filt: Dict[str, Any] = {}
    if not include_deleted:
        filt["is_deleted"] = {"$ne": True}
    if status:
        filt["status"] = status
    if priority:
        filt["priority"] = priority
    if case_type:
        filt["case_type"] = case_type
    if assigned_to:
        filt["assigned_to"] = assigned_to
    if q:
        filt["$or"] = [{"name": {"$regex": q, "$options": "i"}}, {"case_number": {"$regex": q, "$options": "i"}}]
    cases = await db.cases.find(filt, {"_id": 0}).sort("created_at", -1).to_list(2000)
    for c in cases:
        c.update(await _case_progress(c["id"]))
    return cases


@api.post("/cases")
async def create_case(req: CaseCreate, user: Dict = Depends(require_perm("case.create"))):
    case_id = new_id()
    case_number = await _next_case_number()
    doc = {
        "id": case_id,
        "case_number": case_number,
        "name": req.name,
        "case_type": req.case_type,
        "description": req.description,
        "priority": req.priority,
        "status": "Open",
        "assigned_to": req.assigned_to,
        "created_by": user["id"],
        "due_date": req.due_date,
        "completed_date": None,
        "remarks": req.remarks,
        "is_deleted": False,
        "created_at": iso(now_utc()),
        "updated_at": iso(now_utc()),
    }
    await db.cases.insert_one(doc)
    await log_activity("case", case_id, user, "case.created", new_value={"name": req.name})

    # Apply template if provided, otherwise auto-create a mirror task from the case fields
    if req.template_id:
        tpl = await db.templates.find_one({"id": req.template_id})
        if tpl:
            for item in sorted(tpl.get("items", []), key=lambda x: x.get("sequence", 0)):
                t_id = new_id()
                await db.tasks.insert_one({
                    "id": t_id,
                    "case_id": case_id,
                    "sequence": item.get("sequence", 1),
                    "name": item["name"],
                    "description": item.get("description", ""),
                    "assigned_to": None,
                    "assigned_date": iso(now_utc()),
                    "due_date": None,
                    "priority": item.get("default_priority", "Medium"),
                    "status": "Open",
                    "sla_hours": item.get("sla_hours"),
                    "start_time": None,
                    "pause_time": None,
                    "resume_time": None,
                    "stop_time": None,
                    "duration_seconds": 0,
                    "timer_status": "idle",
                    "current_session_start": None,
                    "remarks": "",
                    "created_by": user["id"],
                    "created_at": iso(now_utc()),
                    "updated_at": iso(now_utc()),
                    "updated_by": user["id"],
                    "completed_date": None,
                    "is_deleted": False,
                })
    else:
        # No template — auto-create a single default task mirroring the case fields
        t_id = new_id()
        await db.tasks.insert_one({
            "id": t_id,
            "case_id": case_id,
            "sequence": 1,
            "name": req.name,
            "description": req.description,
            "assigned_to": req.assigned_to,
            "assigned_date": iso(now_utc()) if req.assigned_to else None,
            "due_date": req.due_date,
            "priority": req.priority,
            "status": "Open",
            "sla_hours": None,
            "start_time": None,
            "pause_time": None,
            "resume_time": None,
            "stop_time": None,
            "duration_seconds": 0,
            "timer_status": "idle",
            "current_session_start": None,
            "remarks": req.remarks,
            "created_by": user["id"],
            "created_at": iso(now_utc()),
            "updated_at": iso(now_utc()),
            "updated_by": user["id"],
            "completed_date": None,
            "is_deleted": False,
        })
        await log_activity("task", t_id, user, "task.created", extra={"auto_from_case": case_id})
    if req.assigned_to:
        await notify(req.assigned_to, "case_assigned", "Case assigned",
                     f"You have been assigned case {case_number}", link=f"/cases/{case_id}")
    doc.pop("_id", None)
    result = {**doc, **(await _case_progress(case_id))}
    return result


@api.get("/cases/{case_id}")
async def get_case(case_id: str, user: Dict = Depends(require_perm("case.view"))):
    c = await db.cases.find_one({"id": case_id}, {"_id": 0})
    if not c:
        raise HTTPException(status_code=404, detail="Case not found")
    c.update(await _case_progress(case_id))
    return c


@api.patch("/cases/{case_id}")
async def update_case(case_id: str, req: CaseUpdate, user: Dict = Depends(require_perm("case.edit"))):
    existing = await db.cases.find_one({"id": case_id})
    if not existing:
        raise HTTPException(status_code=404, detail="Case not found")
    updates = {k: v for k, v in req.model_dump().items() if v is not None}
    if "status" in updates:
        valid = {"Open", "In Progress", "Paused", "On Hold", "Completed", "Cancelled"}
        if updates["status"] not in valid:
            raise HTTPException(status_code=400, detail="Invalid status")
        if updates["status"] == "Completed":
            updates["completed_date"] = iso(now_utc())
    updates["updated_at"] = iso(now_utc())
    await db.cases.update_one({"id": case_id}, {"$set": updates})
    await log_activity("case", case_id, user, "case.updated", old_value={k: existing.get(k) for k in updates},
                       new_value=updates)
    updated = await db.cases.find_one({"id": case_id}, {"_id": 0})
    updated.update(await _case_progress(case_id))
    return updated


@api.delete("/cases/{case_id}")
async def delete_case(case_id: str, user: Dict = Depends(require_perm("case.delete"))):
    now_iso = iso(now_utc())
    batch_id = new_id()
    await db.cases.update_one({"id": case_id}, {"$set": {
        "is_deleted": True, "deleted_at": now_iso, "deleted_by": user["id"], "delete_batch_id": batch_id
    }})
    # Cascade soft-delete all tasks and their sessions
    task_ids = [t["id"] async for t in db.tasks.find({"case_id": case_id, "is_deleted": {"$ne": True}}, {"id": 1})]
    if task_ids:
        await db.tasks.update_many(
            {"id": {"$in": task_ids}},
            {"$set": {"is_deleted": True, "deleted_at": now_iso, "deleted_by": user["id"], "delete_batch_id": batch_id}},
        )
        await db.task_time_sessions.update_many(
            {"task_id": {"$in": task_ids}},
            {"$set": {"is_deleted": True}},
        )
    await log_activity("case", case_id, user, "case.deleted", extra={"cascade_tasks": len(task_ids), "batch_id": batch_id})
    return {"ok": True, "batch_id": batch_id}


@api.post("/cases/bulk-delete")
async def bulk_delete_cases(req: BulkIds, user: Dict = Depends(require_perm("case.delete"))):
    if not req.ids:
        return {"ok": True, "deleted": 0}
    now_iso = iso(now_utc())
    batch_id = new_id()
    r = await db.cases.update_many(
        {"id": {"$in": req.ids}},
        {"$set": {"is_deleted": True, "deleted_at": now_iso, "deleted_by": user["id"], "delete_batch_id": batch_id}},
    )
    task_ids = [t["id"] async for t in db.tasks.find({"case_id": {"$in": req.ids}, "is_deleted": {"$ne": True}}, {"id": 1})]
    tr_count = 0
    if task_ids:
        tr = await db.tasks.update_many(
            {"id": {"$in": task_ids}},
            {"$set": {"is_deleted": True, "deleted_at": now_iso, "deleted_by": user["id"], "delete_batch_id": batch_id}},
        )
        tr_count = tr.modified_count
        await db.task_time_sessions.update_many({"task_id": {"$in": task_ids}}, {"$set": {"is_deleted": True}})
    for cid in req.ids:
        await log_activity("case", cid, user, "case.deleted", extra={"bulk": True, "cascade_tasks": tr_count, "batch_id": batch_id})
    return {"ok": True, "deleted": r.modified_count, "cascade_tasks": tr_count, "batch_id": batch_id}


@api.post("/cases/{case_id}/restore")
async def restore_case(case_id: str, user: Dict = Depends(require_perm("case.edit"))):
    await db.cases.update_one({"id": case_id}, {"$set": {"is_deleted": False, "delete_batch_id": None}})
    # Also restore tasks that were archived in the same batch as this case
    case = await db.cases.find_one({"id": case_id})
    await log_activity("case", case_id, user, "case.restored")
    return {"ok": True}


@api.post("/cases/{case_id}/duplicate")
async def duplicate_case(case_id: str, user: Dict = Depends(require_perm("case.create"))):
    src = await db.cases.find_one({"id": case_id})
    if not src:
        raise HTTPException(status_code=404, detail="Case not found")
    new_case_id = new_id()
    new_number = await _next_case_number()
    dup = {**src, "id": new_case_id, "case_number": new_number, "status": "Open",
           "completed_date": None, "created_at": iso(now_utc()), "updated_at": iso(now_utc()),
           "created_by": user["id"], "is_deleted": False}
    dup.pop("_id", None)
    await db.cases.insert_one(dup)
    # duplicate tasks
    tasks = await db.tasks.find({"case_id": case_id, "is_deleted": {"$ne": True}}).to_list(1000)
    for t in tasks:
        t_copy = {**t, "id": new_id(), "case_id": new_case_id, "status": "Open",
                  "start_time": None, "pause_time": None, "resume_time": None,
                  "stop_time": None, "duration_seconds": 0, "timer_status": "idle",
                  "current_session_start": None, "completed_date": None,
                  "created_at": iso(now_utc()), "updated_at": iso(now_utc())}
        t_copy.pop("_id", None)
        await db.tasks.insert_one(t_copy)
    await log_activity("case", new_case_id, user, "case.duplicated", extra={"from": case_id})
    return await get_case(new_case_id, user)


# ============================================================
#                    TASKS
# ============================================================
@api.get("/tasks")
async def list_tasks(
    case_id: Optional[str] = None,
    status: Optional[str] = None,
    priority: Optional[str] = None,
    assigned_to: Optional[str] = None,
    q: Optional[str] = None,
    include_deleted: bool = False,
    user: Dict = Depends(require_perm("task.view")),
):
    filt: Dict[str, Any] = {}
    if not include_deleted:
        filt["is_deleted"] = {"$ne": True}
    if case_id:
        filt["case_id"] = case_id
    if status:
        filt["status"] = status
    if priority:
        filt["priority"] = priority
    if assigned_to:
        filt["assigned_to"] = assigned_to
    if q:
        filt["name"] = {"$regex": q, "$options": "i"}
    tasks = await db.tasks.find(filt, {"_id": 0}).sort([("case_id", 1), ("sequence", 1)]).to_list(5000)
    return tasks


@api.post("/tasks")
async def create_task(req: TaskCreate, user: Dict = Depends(require_perm("task.create"))):
    case = await db.cases.find_one({"id": req.case_id})
    if not case:
        raise HTTPException(status_code=404, detail="Case not found")
    max_seq = await db.tasks.find({"case_id": req.case_id}).sort("sequence", -1).limit(1).to_list(1)
    seq = (max_seq[0]["sequence"] if max_seq else 0) + 1
    t_id = new_id()
    doc = {
        "id": t_id,
        "case_id": req.case_id,
        "sequence": seq,
        "name": req.name,
        "description": req.description,
        "assigned_to": req.assigned_to,
        "assigned_date": iso(now_utc()) if req.assigned_to else None,
        "due_date": req.due_date,
        "priority": req.priority,
        "status": "Open",
        "sla_hours": req.sla_hours,
        "start_time": None,
        "pause_time": None,
        "resume_time": None,
        "stop_time": None,
        "duration_seconds": 0,
        "timer_status": "idle",
        "current_session_start": None,
        "remarks": req.remarks,
        "created_by": user["id"],
        "created_at": iso(now_utc()),
        "updated_at": iso(now_utc()),
        "updated_by": user["id"],
        "completed_date": None,
        "is_deleted": False,
    }
    await db.tasks.insert_one(doc)
    doc.pop("_id", None)
    await log_activity("task", t_id, user, "task.created", new_value={"name": req.name, "case_id": req.case_id})
    if req.assigned_to and req.assigned_to != user["id"]:
        await notify(req.assigned_to, "task_assigned", "Task assigned",
                     f"You have been assigned task '{req.name}'", link=f"/tasks/{t_id}")
    return doc


@api.get("/tasks/{task_id}")
async def get_task(task_id: str, user: Dict = Depends(require_perm("task.view"))):
    t = await db.tasks.find_one({"id": task_id}, {"_id": 0})
    if not t:
        raise HTTPException(status_code=404, detail="Task not found")
    return t


@api.patch("/tasks/{task_id}")
async def update_task(task_id: str, req: TaskUpdate, user: Dict = Depends(require_perm("task.edit"))):
    existing = await db.tasks.find_one({"id": task_id})
    if not existing:
        raise HTTPException(status_code=404, detail="Task not found")
    updates = {k: v for k, v in req.model_dump().items() if v is not None}
    if "status" in updates:
        allowed = {"Open", "In Progress", "Paused", "Completed", "Cancelled", "Skipped", "Blocked"}
        if updates["status"] not in allowed:
            raise HTTPException(status_code=400, detail="Invalid status")
        if updates["status"] == "Completed" and existing.get("status") != "Completed":
            updates["completed_date"] = iso(now_utc())
    updates["updated_at"] = iso(now_utc())
    updates["updated_by"] = user["id"]
    await db.tasks.update_one({"id": task_id}, {"$set": updates})
    await log_activity("task", task_id, user, "task.updated", new_value=updates)
    if req.assigned_to and req.assigned_to != existing.get("assigned_to") and req.assigned_to != user["id"]:
        await notify(req.assigned_to, "task_assigned", "Task assigned",
                     f"You have been assigned task '{existing['name']}'", link=f"/tasks/{task_id}")
    return await db.tasks.find_one({"id": task_id}, {"_id": 0})


@api.delete("/tasks/{task_id}")
async def delete_task(task_id: str, user: Dict = Depends(require_perm("task.delete"))):
    batch_id = new_id()
    await db.tasks.update_one({"id": task_id}, {"$set": {"is_deleted": True, "deleted_at": iso(now_utc()), "deleted_by": user["id"], "delete_batch_id": batch_id}})
    await db.task_time_sessions.update_many({"task_id": task_id}, {"$set": {"is_deleted": True}})
    await log_activity("task", task_id, user, "task.deleted", extra={"batch_id": batch_id})
    return {"ok": True, "batch_id": batch_id}


@api.post("/tasks/bulk-delete")
async def bulk_delete_tasks(req: BulkIds, user: Dict = Depends(require_perm("task.delete"))):
    if not req.ids:
        return {"ok": True, "deleted": 0}
    now_iso = iso(now_utc())
    batch_id = new_id()
    r = await db.tasks.update_many(
        {"id": {"$in": req.ids}},
        {"$set": {"is_deleted": True, "deleted_at": now_iso, "deleted_by": user["id"], "delete_batch_id": batch_id}},
    )
    await db.task_time_sessions.update_many({"task_id": {"$in": req.ids}}, {"$set": {"is_deleted": True}})
    for tid in req.ids:
        await log_activity("task", tid, user, "task.deleted", extra={"bulk": True, "batch_id": batch_id})
    return {"ok": True, "deleted": r.modified_count, "batch_id": batch_id}


@api.post("/tasks/{task_id}/restore")
async def restore_task(task_id: str, user: Dict = Depends(require_perm("task.edit"))):
    await db.tasks.update_one({"id": task_id}, {"$set": {"is_deleted": False, "delete_batch_id": None}})
    await db.task_time_sessions.update_many({"task_id": task_id}, {"$set": {"is_deleted": False}})
    await log_activity("task", task_id, user, "task.restored")
    return {"ok": True}


@api.post("/tasks/reorder")
async def reorder_tasks(req: ReorderReq, user: Dict = Depends(require_perm("task.edit"))):
    for i, tid in enumerate(req.task_ids, start=1):
        await db.tasks.update_one({"id": tid}, {"$set": {"sequence": i, "updated_at": iso(now_utc())}})
    return {"ok": True}


# ============================================================
#                    TIMER (session-based, DB is source of truth)
# ============================================================
async def _active_session_for_user(user_id: str) -> Optional[Dict[str, Any]]:
    return await db.task_time_sessions.find_one({"user_id": user_id, "status": "active"}, {"_id": 0})


async def _sum_completed_sessions(task_id: str) -> int:
    total = 0
    async for s in db.task_time_sessions.find({"task_id": task_id, "status": "completed"}):
        total += int(s.get("duration_seconds", 0))
    return total


@api.post("/timer/start/{task_id}")
async def timer_start(task_id: str, user: Dict = Depends(require_perm("timer.use"))):
    task = await db.tasks.find_one({"id": task_id})
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    if task["status"] not in {"Open"}:
        raise HTTPException(status_code=400, detail=f"Cannot start a task in status '{task['status']}'")

    active = await _active_session_for_user(user["id"])
    if active:
        raise HTTPException(status_code=409, detail="You already have a running task. Pause or stop it first.")

    server_now = now_utc()
    session_id = new_id()
    session = {
        "id": session_id,
        "task_id": task_id,
        "case_id": task["case_id"],
        "user_id": user["id"],
        "session_start": iso(server_now),
        "session_end": None,
        "duration_seconds": 0,
        "status": "active",
        "created_at": iso(server_now),
        "updated_at": iso(server_now),
    }
    await db.task_time_sessions.insert_one(session)

    task_updates: Dict[str, Any] = {
        "status": "In Progress",
        "timer_status": "running",
        "current_session_start": iso(server_now),
        "updated_at": iso(server_now),
    }
    if not task.get("start_time"):
        task_updates["start_time"] = iso(server_now)
    await db.tasks.update_one({"id": task_id}, {"$set": task_updates})

    case = await db.cases.find_one({"id": task["case_id"]})
    if case and case.get("status") == "Open":
        await db.cases.update_one({"id": task["case_id"]},
                                  {"$set": {"status": "In Progress", "updated_at": iso(server_now)}})

    await log_activity("task", task_id, user, "timer.started",
                       old_value={"status": task["status"]},
                       new_value={"status": "In Progress"},
                       extra={"session_id": session_id})
    session.pop("_id", None)
    return {"session": session, "task_id": task_id}


@api.post("/timer/pause/{task_id}")
async def timer_pause(task_id: str, user: Dict = Depends(require_perm("timer.use"))):
    task = await db.tasks.find_one({"id": task_id})
    if not task or task["status"] != "In Progress":
        raise HTTPException(status_code=400, detail="Task is not currently running")
    session = await db.task_time_sessions.find_one({"task_id": task_id, "user_id": user["id"], "status": "active"})
    if not session:
        raise HTTPException(status_code=400, detail="No active session")

    server_now = now_utc()
    start_dt = datetime.fromisoformat(session["session_start"])
    dur = int((server_now - start_dt).total_seconds())
    if dur < 0:
        dur = 0

    await db.task_time_sessions.update_one({"id": session["id"]}, {"$set": {
        "session_end": iso(server_now),
        "duration_seconds": dur,
        "status": "completed",
        "updated_at": iso(server_now),
    }})
    new_total = int(task.get("duration_seconds", 0)) + dur
    await db.tasks.update_one({"id": task_id}, {"$set": {
        "status": "Paused",
        "timer_status": "paused",
        "pause_time": iso(server_now),
        "current_session_start": None,
        "duration_seconds": new_total,
        "updated_at": iso(server_now),
    }})
    await log_activity("task", task_id, user, "timer.paused",
                       extra={"session_id": session["id"], "session_duration": dur, "total": new_total})
    return {"task_id": task_id, "duration_seconds": new_total, "session_duration": dur}


@api.post("/timer/resume/{task_id}")
async def timer_resume(task_id: str, user: Dict = Depends(require_perm("timer.use"))):
    task = await db.tasks.find_one({"id": task_id})
    if not task or task["status"] != "Paused":
        raise HTTPException(status_code=400, detail="Task is not paused")

    active = await _active_session_for_user(user["id"])
    if active:
        raise HTTPException(status_code=409, detail="You already have a running task. Pause or stop it first.")

    server_now = now_utc()
    session_id = new_id()
    session = {
        "id": session_id,
        "task_id": task_id,
        "case_id": task["case_id"],
        "user_id": user["id"],
        "session_start": iso(server_now),
        "session_end": None,
        "duration_seconds": 0,
        "status": "active",
        "created_at": iso(server_now),
        "updated_at": iso(server_now),
    }
    await db.task_time_sessions.insert_one(session)
    await db.tasks.update_one({"id": task_id}, {"$set": {
        "status": "In Progress",
        "timer_status": "running",
        "resume_time": iso(server_now),
        "current_session_start": iso(server_now),
        "updated_at": iso(server_now),
    }})
    await log_activity("task", task_id, user, "timer.resumed", extra={"session_id": session_id})
    session.pop("_id", None)
    return {"session": session, "task_id": task_id}


@api.post("/timer/stop/{task_id}")
async def timer_stop(task_id: str, user: Dict = Depends(require_perm("timer.use"))):
    task = await db.tasks.find_one({"id": task_id})
    if not task or task["status"] not in {"In Progress", "Paused"}:
        raise HTTPException(status_code=400, detail="Task cannot be stopped from current status")

    server_now = now_utc()
    total = int(task.get("duration_seconds", 0))

    if task["status"] == "In Progress":
        session = await db.task_time_sessions.find_one({"task_id": task_id, "user_id": user["id"], "status": "active"})
        if session:
            start_dt = datetime.fromisoformat(session["session_start"])
            dur = int((server_now - start_dt).total_seconds())
            if dur < 0:
                dur = 0
            await db.task_time_sessions.update_one({"id": session["id"]}, {"$set": {
                "session_end": iso(server_now),
                "duration_seconds": dur,
                "status": "completed",
                "updated_at": iso(server_now),
            }})
            total += dur

    await db.tasks.update_one({"id": task_id}, {"$set": {
        "status": "Completed",
        "timer_status": "stopped",
        "stop_time": iso(server_now),
        "current_session_start": None,
        "duration_seconds": total,
        "completed_date": iso(server_now),
        "updated_at": iso(server_now),
    }})
    await log_activity("task", task_id, user, "timer.stopped",
                       new_value={"status": "Completed", "total_seconds": total})

    # Auto-complete case if all tasks are done
    remaining = await db.tasks.count_documents({
        "case_id": task["case_id"], "is_deleted": {"$ne": True},
        "status": {"$nin": ["Completed", "Cancelled", "Skipped"]}
    })
    if remaining == 0:
        await db.cases.update_one({"id": task["case_id"]}, {"$set": {
            "status": "Completed", "completed_date": iso(server_now), "updated_at": iso(server_now)
        }})
        await log_activity("case", task["case_id"], user, "case.completed", extra={"auto": True})

    return {"task_id": task_id, "duration_seconds": total}


@api.get("/timer/current")
async def timer_current(user: Dict = Depends(get_current_user)):
    """Return current running session (if any) plus the task/case for restore."""
    session = await _active_session_for_user(user["id"])
    if not session:
        return {"active": False}
    task = await db.tasks.find_one({"id": session["task_id"]}, {"_id": 0})
    case = await db.cases.find_one({"id": session["case_id"]}, {"_id": 0}) if task else None
    start_dt = datetime.fromisoformat(session["session_start"])
    elapsed = int((now_utc() - start_dt).total_seconds())
    return {
        "active": True,
        "session": session,
        "task": task,
        "case": case,
        "current_session_seconds": max(0, elapsed),
        "accumulated_seconds": int(task.get("duration_seconds", 0)) if task else 0,
        "server_time": iso(now_utc()),
    }


@api.get("/timer/sessions/{task_id}")
async def timer_sessions(task_id: str, user: Dict = Depends(require_perm("task.view"))):
    sessions = await db.task_time_sessions.find({"task_id": task_id}, {"_id": 0}).sort("session_start", 1).to_list(1000)
    return sessions


# ============================================================
#                    ARCHIVE / IMPORT
# ============================================================
@api.get("/archive")
async def list_archive(user: Dict = Depends(get_current_user)):
    cases = await db.cases.find({"is_deleted": True}, {"_id": 0}).sort("deleted_at", -1).to_list(1000)
    tasks = await db.tasks.find({"is_deleted": True}, {"_id": 0}).sort("deleted_at", -1).to_list(2000)
    # Group by batch
    batches: Dict[str, Dict[str, Any]] = {}
    for c in cases:
        bid = c.get("delete_batch_id") or f"case:{c['id']}"
        b = batches.setdefault(bid, {"batch_id": bid, "deleted_at": c.get("deleted_at"), "deleted_by": c.get("deleted_by"), "cases": [], "tasks": []})
        b["cases"].append(c)
        if not b["deleted_at"] or (c.get("deleted_at") and c["deleted_at"] > b["deleted_at"]):
            b["deleted_at"] = c["deleted_at"]
    for t in tasks:
        bid = t.get("delete_batch_id") or f"task:{t['id']}"
        b = batches.setdefault(bid, {"batch_id": bid, "deleted_at": t.get("deleted_at"), "deleted_by": t.get("deleted_by"), "cases": [], "tasks": []})
        b["tasks"].append(t)
        if not b["deleted_at"] or (t.get("deleted_at") and t["deleted_at"] > b["deleted_at"]):
            b["deleted_at"] = t["deleted_at"]
    batch_list = sorted(batches.values(), key=lambda x: x.get("deleted_at") or "", reverse=True)
    return {"cases": cases, "tasks": tasks, "batches": batch_list}


@api.post("/archive/restore-batch")
async def restore_batch(req: RestoreBatch, user: Dict = Depends(require_perm("case.edit"))):
    cr = await db.cases.update_many({"delete_batch_id": req.batch_id, "is_deleted": True},
                                    {"$set": {"is_deleted": False, "delete_batch_id": None}})
    task_ids = [t["id"] async for t in db.tasks.find({"delete_batch_id": req.batch_id, "is_deleted": True}, {"id": 1})]
    tr = await db.tasks.update_many({"delete_batch_id": req.batch_id, "is_deleted": True},
                                    {"$set": {"is_deleted": False, "delete_batch_id": None}})
    if task_ids:
        await db.task_time_sessions.update_many({"task_id": {"$in": task_ids}}, {"$set": {"is_deleted": False}})
    await log_activity("archive", req.batch_id, user, "batch.restored",
                       extra={"cases": cr.modified_count, "tasks": tr.modified_count})
    return {"ok": True, "restored_cases": cr.modified_count, "restored_tasks": tr.modified_count}


@api.post("/archive/restore-all")
async def restore_all(user: Dict = Depends(require_perm("case.edit"))):
    task_ids = [t["id"] async for t in db.tasks.find({"is_deleted": True}, {"id": 1})]
    cr = await db.cases.update_many({"is_deleted": True}, {"$set": {"is_deleted": False, "delete_batch_id": None}})
    tr = await db.tasks.update_many({"is_deleted": True}, {"$set": {"is_deleted": False, "delete_batch_id": None}})
    if task_ids:
        await db.task_time_sessions.update_many({"task_id": {"$in": task_ids}}, {"$set": {"is_deleted": False}})
    await log_activity("archive", "all", user, "archive.restored_all",
                       extra={"cases": cr.modified_count, "tasks": tr.modified_count})
    return {"ok": True, "restored_cases": cr.modified_count, "restored_tasks": tr.modified_count}


@api.post("/archive/purge")
async def purge_archive(req: ArchivePurge, user: Dict = Depends(require_perm("case.delete"))):
    # Permanently delete archived items. Cascade tasks + sessions for each purged case.
    purged_cases = 0
    purged_tasks = 0
    purged_sessions = 0
    if req.case_ids:
        # Only allow purging items already soft-deleted
        cur = db.cases.find({"id": {"$in": req.case_ids}, "is_deleted": True}, {"id": 1})
        real_cases = [c["id"] async for c in cur]
        if real_cases:
            child_task_ids = [t["id"] async for t in db.tasks.find({"case_id": {"$in": real_cases}}, {"id": 1})]
            if child_task_ids:
                sr = await db.task_time_sessions.delete_many({"task_id": {"$in": child_task_ids}})
                purged_sessions += sr.deleted_count
                tr = await db.tasks.delete_many({"id": {"$in": child_task_ids}})
                purged_tasks += tr.deleted_count
            cr = await db.cases.delete_many({"id": {"$in": real_cases}})
            purged_cases = cr.deleted_count
    if req.task_ids:
        cur = db.tasks.find({"id": {"$in": req.task_ids}, "is_deleted": True}, {"id": 1})
        real_tasks = [t["id"] async for t in cur]
        if real_tasks:
            sr = await db.task_time_sessions.delete_many({"task_id": {"$in": real_tasks}})
            purged_sessions += sr.deleted_count
            tr = await db.tasks.delete_many({"id": {"$in": real_tasks}})
            purged_tasks += tr.deleted_count
    await log_activity("archive", "purge", user, "archive.purged",
                       extra={"cases": purged_cases, "tasks": purged_tasks, "sessions": purged_sessions})
    return {"ok": True, "purged_cases": purged_cases, "purged_tasks": purged_tasks, "purged_sessions": purged_sessions}


@api.get("/import/template")
async def import_template(user: Dict = Depends(get_current_user)):
    wb = Workbook()
    ws1 = wb.active
    ws1.title = "Cases"
    ws1.append(["name", "case_type", "priority", "description", "due_date", "assigned_email", "remarks"])
    ws1.append(["Sample Case A", "General", "Medium", "Description here", "2026-06-30", "", "Optional remarks"])
    ws1.append(["Sample Case B", "Support", "High", "", "", "", ""])

    ws2 = wb.create_sheet("Tasks")
    ws2.append(["case_name", "name", "priority", "description", "due_date", "assigned_email", "sla_hours"])
    ws2.append(["Sample Case A", "Prepare Document", "Medium", "", "2026-06-25", "", 4])
    ws2.append(["Sample Case A", "Send for Approval", "High", "", "", "", 8])
    ws2.append(["Sample Case B", "Investigate Issue", "High", "", "", "", 2])

    ws3 = wb.create_sheet("Instructions")
    ws3.append(["Instruction"])
    ws3.append(["1. Fill the Cases sheet first — one row per case."])
    ws3.append(["2. Fill the Tasks sheet — use the EXACT case_name from column A of the Cases sheet to link."])
    ws3.append(["3. priority: Low | Medium | High | Urgent | Critical"])
    ws3.append(["4. due_date: YYYY-MM-DD (optional)"])
    ws3.append(["5. assigned_email: existing user's email (optional; leave blank to keep unassigned)"])
    ws3.append(["6. Save the file and upload it in Cases > Import."])
    for ws in (ws1, ws2, ws3):
        for col in ws.columns:
            ws.column_dimensions[col[0].column_letter].width = 22

    buf = BytesIO()
    wb.save(buf)
    buf.seek(0)
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="task-tracker-import-template.xlsx"'},
    )


@api.post("/import/upload")
async def import_upload(file: UploadFile = File(...), user: Dict = Depends(require_perm("case.create"))):
    if not file.filename.lower().endswith((".xlsx", ".xlsm")):
        raise HTTPException(status_code=400, detail="Please upload an .xlsx file")
    try:
        content = await file.read()
        wb = load_workbook(BytesIO(content), data_only=True)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Cannot read workbook: {e}")

    if "Cases" not in wb.sheetnames:
        raise HTTPException(status_code=400, detail="Workbook is missing 'Cases' sheet")

    def rows_as_dicts(ws):
        rows = list(ws.iter_rows(values_only=True))
        if not rows:
            return []
        headers = [str(h).strip() if h else "" for h in rows[0]]
        out = []
        for r in rows[1:]:
            if not any(v not in (None, "") for v in r):
                continue
            out.append({headers[i]: r[i] for i in range(len(headers))})
        return out

    users_by_email = {u["email"]: u async for u in db.users.find({}, {"password_hash": 0})}
    valid_priorities = {"Low", "Medium", "High", "Urgent", "Critical"}

    case_rows = rows_as_dicts(wb["Cases"])
    task_rows = rows_as_dicts(wb["Tasks"]) if "Tasks" in wb.sheetnames else []

    errors: List[Dict[str, Any]] = []
    created_cases: List[Dict[str, Any]] = []
    name_to_id: Dict[str, str] = {}

    for i, row in enumerate(case_rows, start=2):
        name = (row.get("name") or "").strip()
        if not name:
            errors.append({"sheet": "Cases", "row": i, "error": "name is required"})
            continue
        priority = (row.get("priority") or "Medium").strip()
        if priority not in valid_priorities:
            errors.append({"sheet": "Cases", "row": i, "error": f"invalid priority '{priority}'"})
            continue
        assigned_to = None
        ae = (row.get("assigned_email") or "").strip().lower()
        if ae:
            u = users_by_email.get(ae)
            if not u:
                errors.append({"sheet": "Cases", "row": i, "error": f"assigned_email '{ae}' not found"})
                continue
            assigned_to = u["id"]
        due_date = row.get("due_date")
        if hasattr(due_date, "isoformat"):
            due_date = due_date.date().isoformat() if hasattr(due_date, "date") else due_date.isoformat()
        case_id = new_id()
        case_number = await _next_case_number()
        doc = {
            "id": case_id, "case_number": case_number, "name": name,
            "case_type": (row.get("case_type") or "General").strip(),
            "description": row.get("description") or "",
            "priority": priority, "status": "Open",
            "assigned_to": assigned_to, "created_by": user["id"],
            "due_date": due_date or None, "completed_date": None,
            "remarks": row.get("remarks") or "",
            "is_deleted": False,
            "created_at": iso(now_utc()), "updated_at": iso(now_utc()),
        }
        await db.cases.insert_one(doc)
        doc.pop("_id", None)
        await log_activity("case", case_id, user, "case.created", extra={"import": True})
        created_cases.append(doc)
        name_to_id[name] = case_id

    created_tasks_count = 0
    seq_counter: Dict[str, int] = {}
    for i, row in enumerate(task_rows, start=2):
        cn = (row.get("case_name") or "").strip()
        name = (row.get("name") or "").strip()
        if not name:
            errors.append({"sheet": "Tasks", "row": i, "error": "name is required"})
            continue
        if cn not in name_to_id:
            errors.append({"sheet": "Tasks", "row": i, "error": f"case_name '{cn}' does not match any case in this file"})
            continue
        priority = (row.get("priority") or "Medium").strip()
        if priority not in valid_priorities:
            errors.append({"sheet": "Tasks", "row": i, "error": f"invalid priority '{priority}'"})
            continue
        assigned_to = None
        ae = (row.get("assigned_email") or "").strip().lower()
        if ae:
            u = users_by_email.get(ae)
            if not u:
                errors.append({"sheet": "Tasks", "row": i, "error": f"assigned_email '{ae}' not found"})
                continue
            assigned_to = u["id"]
        due_date = row.get("due_date")
        if hasattr(due_date, "isoformat"):
            due_date = due_date.date().isoformat() if hasattr(due_date, "date") else due_date.isoformat()
        sla_hours = row.get("sla_hours")
        try:
            sla_hours = float(sla_hours) if sla_hours not in (None, "") else None
        except (TypeError, ValueError):
            sla_hours = None
        case_id = name_to_id[cn]
        seq_counter[case_id] = seq_counter.get(case_id, 0) + 1
        t_id = new_id()
        await db.tasks.insert_one({
            "id": t_id, "case_id": case_id, "sequence": seq_counter[case_id],
            "name": name, "description": row.get("description") or "",
            "assigned_to": assigned_to,
            "assigned_date": iso(now_utc()) if assigned_to else None,
            "due_date": due_date or None,
            "priority": priority, "status": "Open", "sla_hours": sla_hours,
            "start_time": None, "pause_time": None, "resume_time": None,
            "stop_time": None, "duration_seconds": 0, "timer_status": "idle",
            "current_session_start": None, "remarks": "",
            "created_by": user["id"], "created_at": iso(now_utc()),
            "updated_at": iso(now_utc()), "updated_by": user["id"],
            "completed_date": None, "is_deleted": False,
        })
        await log_activity("task", t_id, user, "task.created", extra={"import": True})
        created_tasks_count += 1

    return {
        "created_cases": len(created_cases),
        "created_tasks": created_tasks_count,
        "errors": errors,
        "cases": [{"id": c["id"], "case_number": c["case_number"], "name": c["name"]} for c in created_cases],
    }


# ============================================================
#                    COMMENTS
# ============================================================
@api.get("/comments")
async def list_comments(entity_type: str, entity_id: str, user: Dict = Depends(get_current_user)):
    items = await db.comments.find({"entity_type": entity_type, "entity_id": entity_id}, {"_id": 0}) \
        .sort("created_at", 1).to_list(1000)
    return items


@api.post("/comments")
async def add_comment(req: CommentCreate, user: Dict = Depends(get_current_user)):
    doc = {
        "id": new_id(),
        "entity_type": req.entity_type,
        "entity_id": req.entity_id,
        "user_id": user["id"],
        "user_name": user["name"],
        "comment": req.comment,
        "created_at": iso(now_utc()),
    }
    await db.comments.insert_one(doc)
    await log_activity(req.entity_type, req.entity_id, user, "comment.added", new_value={"comment": req.comment[:80]})
    doc.pop("_id", None)
    return doc


# ============================================================
#                    NOTIFICATIONS
# ============================================================
@api.get("/notifications")
async def list_notifications(user: Dict = Depends(get_current_user)):
    items = await db.notifications.find({"user_id": user["id"]}, {"_id": 0}).sort("created_at", -1).to_list(200)
    unread = sum(1 for i in items if not i.get("read"))
    return {"items": items, "unread": unread}


@api.post("/notifications/{nid}/read")
async def mark_read(nid: str, user: Dict = Depends(get_current_user)):
    await db.notifications.update_one({"id": nid, "user_id": user["id"]}, {"$set": {"read": True}})
    return {"ok": True}


@api.post("/notifications/read-all")
async def mark_all_read(user: Dict = Depends(get_current_user)):
    await db.notifications.update_many({"user_id": user["id"]}, {"$set": {"read": True}})
    return {"ok": True}


# ============================================================
#                    TEMPLATES
# ============================================================
@api.get("/templates")
async def list_templates(user: Dict = Depends(get_current_user)):
    items = await db.templates.find({}, {"_id": 0}).sort("created_at", -1).to_list(500)
    return items


@api.post("/templates")
async def create_template(req: TemplateCreate, user: Dict = Depends(require_perm("template.manage"))):
    doc = {
        "id": new_id(),
        "name": req.name,
        "description": req.description,
        "case_type": req.case_type,
        "items": [i.model_dump() for i in req.items],
        "created_by": user["id"],
        "created_at": iso(now_utc()),
    }
    await db.templates.insert_one(doc)
    doc.pop("_id", None)
    return doc


@api.patch("/templates/{tpl_id}")
async def update_template(tpl_id: str, req: TemplateCreate, user: Dict = Depends(require_perm("template.manage"))):
    existing = await db.templates.find_one({"id": tpl_id})
    if not existing:
        raise HTTPException(status_code=404, detail="Template not found")
    updates = {
        "name": req.name,
        "description": req.description,
        "case_type": req.case_type,
        "items": [i.model_dump() for i in req.items],
        "updated_at": iso(now_utc()),
        "updated_by": user["id"],
    }
    await db.templates.update_one({"id": tpl_id}, {"$set": updates})
    return await db.templates.find_one({"id": tpl_id}, {"_id": 0})


@api.delete("/templates/{tpl_id}")
async def delete_template(tpl_id: str, user: Dict = Depends(require_perm("template.manage"))):
    await db.templates.delete_one({"id": tpl_id})
    return {"ok": True}


# ============================================================
#                    ACTIVITY LOG
# ============================================================
@api.get("/activity")
async def list_activity(
    entity_type: Optional[str] = None,
    entity_id: Optional[str] = None,
    limit: int = 200,
    user: Dict = Depends(get_current_user),
):
    filt: Dict[str, Any] = {}
    if entity_type:
        filt["entity_type"] = entity_type
    if entity_id:
        filt["entity_id"] = entity_id
    items = await db.activity_log.find(filt, {"_id": 0}).sort("timestamp", -1).to_list(limit)
    return items


# ============================================================
#                    DASHBOARD & REPORTS
# ============================================================
@api.get("/dashboard/kpis")
async def dashboard_kpis(user: Dict = Depends(get_current_user)):
    now = now_utc()
    day_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    week_start = day_start - timedelta(days=day_start.weekday())
    month_start = day_start.replace(day=1)

    async def count(coll, **filt):
        filt.setdefault("is_deleted", {"$ne": True})
        return await coll.count_documents(filt)

    total_cases = await count(db.cases)
    open_cases = await count(db.cases, status="Open")
    in_progress_cases = await count(db.cases, status="In Progress")
    paused_cases = await count(db.cases, status="Paused")
    completed_cases = await count(db.cases, status="Completed")
    overdue_cases = await db.cases.count_documents({
        "is_deleted": {"$ne": True},
        "status": {"$nin": ["Completed", "Cancelled"]},
        "due_date": {"$lt": iso(now), "$ne": None},
    })

    total_tasks = await count(db.tasks)
    open_tasks = await count(db.tasks, status="Open")
    in_progress_tasks = await count(db.tasks, status="In Progress")
    paused_tasks = await count(db.tasks, status="Paused")
    completed_tasks = await count(db.tasks, status="Completed")
    overdue_tasks = await db.tasks.count_documents({
        "is_deleted": {"$ne": True},
        "status": {"$nin": ["Completed", "Cancelled", "Skipped"]},
        "due_date": {"$lt": iso(now), "$ne": None},
    })
    tasks_due_today = await db.tasks.count_documents({
        "is_deleted": {"$ne": True},
        "status": {"$nin": ["Completed", "Cancelled"]},
        "due_date": {"$gte": iso(day_start), "$lt": iso(day_start + timedelta(days=1))},
    })
    my_tasks = await db.tasks.count_documents({
        "is_deleted": {"$ne": True}, "assigned_to": user["id"],
        "status": {"$nin": ["Completed", "Cancelled"]},
    })
    my_active = await db.tasks.count_documents({
        "is_deleted": {"$ne": True}, "assigned_to": user["id"], "status": "In Progress"
    })

    async def working_seconds(since: datetime) -> int:
        total = 0
        async for s in db.task_time_sessions.find({
            "user_id": user["id"],
            "session_start": {"$gte": iso(since)},
            "is_deleted": {"$ne": True},
        }):
            if s["status"] == "completed":
                total += int(s.get("duration_seconds", 0))
            elif s["status"] == "active":
                start = datetime.fromisoformat(s["session_start"])
                total += max(0, int((now - start).total_seconds()))
        return total

    today_s = await working_seconds(day_start)
    week_s = await working_seconds(week_start)
    month_s = await working_seconds(month_start)

    # Averages
    completed_task_docs = await db.tasks.find({"status": "Completed", "duration_seconds": {"$gt": 0}}).to_list(5000)
    avg_task = int(sum(t["duration_seconds"] for t in completed_task_docs) / len(completed_task_docs)) if completed_task_docs else 0

    return {
        "total_cases": total_cases, "open_cases": open_cases,
        "in_progress_cases": in_progress_cases, "paused_cases": paused_cases,
        "completed_cases": completed_cases, "overdue_cases": overdue_cases,
        "total_tasks": total_tasks, "open_tasks": open_tasks,
        "in_progress_tasks": in_progress_tasks, "paused_tasks": paused_tasks,
        "completed_tasks": completed_tasks, "overdue_tasks": overdue_tasks,
        "tasks_due_today": tasks_due_today,
        "my_tasks": my_tasks, "my_active_task": my_active,
        "today_seconds": today_s, "week_seconds": week_s, "month_seconds": month_s,
        "avg_task_seconds": avg_task,
    }


@api.get("/dashboard/charts")
async def dashboard_charts(user: Dict = Depends(get_current_user)):
    # Cases by status
    cases = await db.cases.find({"is_deleted": {"$ne": True}}).to_list(5000)
    tasks = await db.tasks.find({"is_deleted": {"$ne": True}}).to_list(10000)

    def group_count(items, key):
        counts: Dict[str, int] = {}
        for it in items:
            k = it.get(key) or "Unknown"
            counts[k] = counts.get(k, 0) + 1
        return [{"name": k, "value": v} for k, v in counts.items()]

    cases_by_status = group_count(cases, "status")
    tasks_by_status = group_count(tasks, "status")
    cases_by_priority = group_count(cases, "priority")
    tasks_by_priority = group_count(tasks, "priority")
    cases_by_type = group_count(cases, "case_type")

    # Working hours by day (last 7 days)
    now = now_utc()
    day_buckets = []
    for i in range(6, -1, -1):
        d = (now - timedelta(days=i)).replace(hour=0, minute=0, second=0, microsecond=0)
        d_end = d + timedelta(days=1)
        total = 0
        async for s in db.task_time_sessions.find({
            "session_start": {"$gte": iso(d), "$lt": iso(d_end)}, "status": "completed",
            "is_deleted": {"$ne": True},
        }):
            total += int(s.get("duration_seconds", 0))
        day_buckets.append({"name": d.strftime("%a %d"), "hours": round(total / 3600, 2)})

    # Working hours by user
    users = await db.users.find({}, {"password_hash": 0}).to_list(500)
    by_user = []
    for u in users:
        total = 0
        async for s in db.task_time_sessions.find({"user_id": u["id"], "status": "completed", "is_deleted": {"$ne": True}}):
            total += int(s.get("duration_seconds", 0))
        if total > 0:
            by_user.append({"name": u["name"], "hours": round(total / 3600, 2)})

    # Monthly case creation (last 6 months)
    monthly_created = []
    monthly_completed = []
    for i in range(5, -1, -1):
        m_start = (now.replace(day=1) - timedelta(days=30 * i)).replace(hour=0, minute=0, second=0, microsecond=0)
        # correct to month start
        m_start = m_start.replace(day=1)
        m_end = (m_start.replace(day=28) + timedelta(days=4)).replace(day=1)
        created = await db.cases.count_documents({
            "created_at": {"$gte": iso(m_start), "$lt": iso(m_end)}
        })
        completed = await db.cases.count_documents({
            "completed_date": {"$gte": iso(m_start), "$lt": iso(m_end)}
        })
        monthly_created.append({"name": m_start.strftime("%b"), "value": created})
        monthly_completed.append({"name": m_start.strftime("%b"), "value": completed})

    return {
        "cases_by_status": cases_by_status,
        "tasks_by_status": tasks_by_status,
        "cases_by_priority": cases_by_priority,
        "tasks_by_priority": tasks_by_priority,
        "cases_by_type": cases_by_type,
        "hours_by_day": day_buckets,
        "hours_by_user": by_user,
        "monthly_created": monthly_created,
        "monthly_completed": monthly_completed,
    }


@api.get("/reports/productivity")
async def report_productivity(user: Dict = Depends(require_perm("report.view"))):
    users = await db.users.find({}, {"password_hash": 0}).to_list(500)
    rows = []
    for u in users:
        completed_tasks = await db.tasks.count_documents({"assigned_to": u["id"], "status": "Completed", "is_deleted": {"$ne": True}})
        overdue = await db.tasks.count_documents({
            "assigned_to": u["id"], "status": {"$nin": ["Completed", "Cancelled"]},
            "due_date": {"$lt": iso(now_utc()), "$ne": None},
            "is_deleted": {"$ne": True},
        })
        total = 0
        async for s in db.task_time_sessions.find({"user_id": u["id"], "status": "completed", "is_deleted": {"$ne": True}}):
            total += int(s.get("duration_seconds", 0))
        rows.append({
            "user_id": u["id"], "name": u["name"], "completed_tasks": completed_tasks,
            "overdue_tasks": overdue, "working_seconds": total,
        })
    return rows


@api.get("/reports/time")
async def report_time(user: Dict = Depends(require_perm("report.view"))):
    sessions = await db.task_time_sessions.find({"status": "completed", "is_deleted": {"$ne": True}}, {"_id": 0}).sort("session_start", -1).to_list(2000)
    tasks = {t["id"]: t for t in await db.tasks.find({"is_deleted": {"$ne": True}}, {"_id": 0}).to_list(10000)}
    users = {u["id"]: u for u in await db.users.find({}, {"password_hash": 0}).to_list(500)}
    for s in sessions:
        t = tasks.get(s["task_id"], {})
        s["task_name"] = t.get("name", "-")
        s["case_id"] = t.get("case_id")
        s["user_name"] = users.get(s.get("user_id"), {}).get("name", "-")
    return sessions


@api.get("/reports/leaderboard")
async def report_leaderboard(days: int = 7, user: Dict = Depends(require_perm("report.view"))):
    now = now_utc()
    since = now - timedelta(days=days)
    users = await db.users.find({}, {"password_hash": 0}).to_list(500)
    rows = []
    for u in users:
        seconds = 0
        sessions_count = 0
        async for s in db.task_time_sessions.find({
            "user_id": u["id"], "status": "completed", "is_deleted": {"$ne": True},
            "session_start": {"$gte": iso(since)},
        }):
            seconds += int(s.get("duration_seconds", 0))
            sessions_count += 1
        completed_tasks = await db.tasks.count_documents({
            "assigned_to": u["id"], "status": "Completed", "is_deleted": {"$ne": True},
            "completed_date": {"$gte": iso(since)},
        })
        rows.append({
            "user_id": u["id"], "name": u["name"], "role": u.get("role"),
            "department": u.get("department", ""),
            "seconds": seconds, "hours": round(seconds / 3600, 2),
            "sessions": sessions_count,
            "completed_tasks": completed_tasks,
        })
    rows.sort(key=lambda x: (x["seconds"], x["completed_tasks"]), reverse=True)
    for i, r in enumerate(rows, start=1):
        r["rank"] = i
    return {"since": iso(since), "days": days, "rows": rows}


@api.get("/reports/aging")
async def report_aging(user: Dict = Depends(require_perm("report.view"))):
    buckets = {"0-3": 0, "4-7": 0, "8-15": 0, "16-30": 0, "31-60": 0, "60+": 0}
    now = now_utc()
    async for c in db.cases.find({"is_deleted": {"$ne": True}, "status": {"$nin": ["Completed", "Cancelled"]}}):
        created = datetime.fromisoformat(c["created_at"])
        days = (now - created).days
        if days <= 3:
            buckets["0-3"] += 1
        elif days <= 7:
            buckets["4-7"] += 1
        elif days <= 15:
            buckets["8-15"] += 1
        elif days <= 30:
            buckets["16-30"] += 1
        elif days <= 60:
            buckets["31-60"] += 1
        else:
            buckets["60+"] += 1
    return [{"name": k, "value": v} for k, v in buckets.items()]


# ============================================================
#                    CALENDAR
# ============================================================
@api.get("/calendar")
async def calendar_items(start: str, end: str, user: Dict = Depends(get_current_user)):
    tasks = await db.tasks.find({
        "is_deleted": {"$ne": True},
        "due_date": {"$gte": start, "$lte": end, "$ne": None},
    }, {"_id": 0}).to_list(5000)
    cases = await db.cases.find({
        "is_deleted": {"$ne": True},
        "due_date": {"$gte": start, "$lte": end, "$ne": None},
    }, {"_id": 0}).to_list(2000)
    return {"tasks": tasks, "cases": cases}


# ============================================================
#                    SETTINGS
# ============================================================
@api.get("/settings")
async def get_settings(user: Dict = Depends(get_current_user)):
    s = await db.settings.find_one({"id": "global"}, {"_id": 0})
    return s or {}


@api.put("/settings")
async def update_settings(payload: Dict[str, Any], user: Dict = Depends(require_perm("settings.manage"))):
    payload.pop("id", None)
    await db.settings.update_one({"id": "global"}, {"$set": payload}, upsert=True)
    return await db.settings.find_one({"id": "global"}, {"_id": 0})


# ============================================================
app.include_router(api)
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get("CORS_ORIGINS", "*").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("shutdown")
async def _shutdown():
    client.close()
