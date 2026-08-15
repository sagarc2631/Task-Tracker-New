"""Task Tracker - Backend end-to-end pytest suite.

Covers: auth, users, cases, tasks, timer state-machine + acceptance test,
comments, notifications, templates, activity log, dashboard, reports.
"""
import os
import time
import uuid
import pytest
import requests

BASE_URL = os.environ["REACT_APP_BACKEND_URL"].rstrip("/") if os.environ.get("REACT_APP_BACKEND_URL") else None
if not BASE_URL:
    # Fall back to reading frontend env directly
    with open("/app/frontend/.env") as f:
        for line in f:
            if line.startswith("REACT_APP_BACKEND_URL="):
                BASE_URL = line.split("=", 1)[1].strip().rstrip("/")
                break

API = f"{BASE_URL}/api"

ADMIN_EMAIL = "sagar.developer2631@gmail.com"
ADMIN_PASSWORD = "Admin@123"


# ------------- Fixtures -------------
@pytest.fixture(scope="session")
def admin_session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    r = s.post(f"{API}/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
    assert r.status_code == 200, f"admin login failed: {r.status_code} {r.text}"
    tok = r.json()["token"]
    s.headers.update({"Authorization": f"Bearer {tok}"})
    # Cleanup any leftover running timer from prior runs
    cur = s.get(f"{API}/timer/current")
    if cur.status_code == 200 and cur.json().get("active"):
        tid = cur.json()["task"]["id"]
        s.post(f"{API}/timer/stop/{tid}")
    return s


@pytest.fixture(scope="session")
def state():
    """Cross-test shared state."""
    return {}


# ------------- Auth -------------
class TestAuth:
    def test_login_wrong_password(self):
        r = requests.post(f"{API}/auth/login", json={"email": ADMIN_EMAIL, "password": "wrong"})
        assert r.status_code == 401

    def test_login_success_sets_cookie_and_token(self):
        r = requests.post(f"{API}/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
        assert r.status_code == 200
        body = r.json()
        assert "token" in body and body["token"]
        assert body["user"]["email"] == ADMIN_EMAIL
        assert body["user"]["role"] == "super_admin"
        assert "access_token" in r.cookies

    def test_me(self, admin_session):
        r = admin_session.get(f"{API}/auth/me")
        assert r.status_code == 200
        data = r.json()
        assert data["user"]["email"] == ADMIN_EMAIL
        assert isinstance(data["permissions"], list)


# ------------- Users -------------
class TestUsers:
    def test_register_and_list(self, admin_session, state):
        email = f"TEST_user_{uuid.uuid4().hex[:8]}@example.com"
        r = admin_session.post(f"{API}/auth/register", json={
            "email": email, "password": "Test@1234", "name": "TEST User", "role": "user"
        })
        assert r.status_code == 200, r.text
        u = r.json()
        assert u["email"] == email.lower()
        assert u["role"] == "user"
        state["user_id"] = u["id"]
        state["user_email"] = email.lower()

        r = admin_session.get(f"{API}/users")
        assert r.status_code == 200
        emails = [x["email"] for x in r.json()]
        assert email.lower() in emails and ADMIN_EMAIL in emails

    def test_update_user_role(self, admin_session, state):
        uid = state["user_id"]
        r = admin_session.patch(f"{API}/users/{uid}", json={"role": "manager"})
        assert r.status_code == 200
        assert r.json()["role"] == "manager"


# ------------- Cases -------------
class TestCases:
    def test_create_case(self, admin_session, state):
        r = admin_session.post(f"{API}/cases", json={
            "name": "TEST_Case_1", "case_type": "General", "priority": "High"
        })
        assert r.status_code == 200, r.text
        c = r.json()
        assert c["case_number"].startswith("CASE-")
        assert c["progress"] == 0
        assert c["total_tasks"] == 0
        state["case_id"] = c["id"]
        state["case_number"] = c["case_number"]

    def test_list_cases(self, admin_session, state):
        r = admin_session.get(f"{API}/cases")
        assert r.status_code == 200
        ids = [x["id"] for x in r.json()]
        assert state["case_id"] in ids

    def test_get_case_progress_fields(self, admin_session, state):
        r = admin_session.get(f"{API}/cases/{state['case_id']}")
        assert r.status_code == 200
        c = r.json()
        for k in ("total_tasks", "completed_tasks", "progress"):
            assert k in c

    def test_edit_case_no_duplicate(self, admin_session, state):
        cid = state["case_id"]
        r = admin_session.patch(f"{API}/cases/{cid}", json={"description": "edited"})
        assert r.status_code == 200
        # verify same id, no duplicate created
        r2 = admin_session.get(f"{API}/cases")
        matches = [c for c in r2.json() if c["id"] == cid]
        assert len(matches) == 1
        assert matches[0]["description"] == "edited"

    def test_soft_delete_case(self, admin_session):
        # create a throwaway case
        r = admin_session.post(f"{API}/cases", json={"name": "TEST_ToDelete"})
        cid = r.json()["id"]
        r = admin_session.delete(f"{API}/cases/{cid}")
        assert r.status_code == 200
        # not in list by default
        r2 = admin_session.get(f"{API}/cases")
        assert cid not in [c["id"] for c in r2.json()]
        # visible with include_deleted
        r3 = admin_session.get(f"{API}/cases", params={"include_deleted": "true"})
        assert cid in [c["id"] for c in r3.json()]


# ------------- Tasks -------------
class TestTasks:
    def test_create_multiple_tasks_sequence(self, admin_session, state):
        cid = state["case_id"]
        ids = []
        for i in range(3):
            r = admin_session.post(f"{API}/tasks", json={
                "case_id": cid, "name": f"TEST_Task_{i+1}", "priority": "Medium"
            })
            assert r.status_code == 200, r.text
            ids.append(r.json()["id"])
        state["task_ids"] = ids

        r = admin_session.get(f"{API}/tasks", params={"case_id": cid})
        tasks = sorted(r.json(), key=lambda t: t["sequence"])
        seqs = [t["sequence"] for t in tasks]
        assert seqs == [1, 2, 3]

    def test_update_task_status(self, admin_session, state):
        tid = state["task_ids"][0]
        r = admin_session.patch(f"{API}/tasks/{tid}", json={"status": "Blocked"})
        assert r.status_code == 200
        assert r.json()["status"] == "Blocked"
        # revert
        admin_session.patch(f"{API}/tasks/{tid}", json={"status": "Open"})

    def test_reorder_tasks(self, admin_session, state):
        ids = state["task_ids"]
        reversed_ids = list(reversed(ids))
        r = admin_session.post(f"{API}/tasks/reorder", json={"task_ids": reversed_ids})
        assert r.status_code == 200
        r2 = admin_session.get(f"{API}/tasks", params={"case_id": state["case_id"]})
        tasks_by_id = {t["id"]: t for t in r2.json()}
        for i, tid in enumerate(reversed_ids, start=1):
            assert tasks_by_id[tid]["sequence"] == i

    def test_edit_task_no_duplicate(self, admin_session, state):
        tid = state["task_ids"][0]
        r = admin_session.patch(f"{API}/tasks/{tid}", json={"description": "edited"})
        assert r.status_code == 200
        r2 = admin_session.get(f"{API}/tasks", params={"case_id": state["case_id"]})
        assert len([t for t in r2.json() if t["id"] == tid]) == 1

    def test_soft_delete_task(self, admin_session, state):
        # create+delete a throwaway task
        r = admin_session.post(f"{API}/tasks", json={
            "case_id": state["case_id"], "name": "TEST_TaskDel"
        })
        tid = r.json()["id"]
        r2 = admin_session.delete(f"{API}/tasks/{tid}")
        assert r2.status_code == 200
        r3 = admin_session.get(f"{API}/tasks", params={"case_id": state["case_id"]})
        assert tid not in [t["id"] for t in r3.json()]


# ------------- Timer acceptance -------------
class TestTimerAcceptance:
    """CRITICAL Timer test: start-pause-resume-pause-resume-stop => ~28s total, 3 sessions."""

    @pytest.fixture(scope="class")
    def fresh_timer_case_task(self, admin_session):
        # separate case so we don't pollute others
        rc = admin_session.post(f"{API}/cases", json={"name": "TEST_Timer_Case"})
        cid = rc.json()["id"]
        rt = admin_session.post(f"{API}/tasks", json={"case_id": cid, "name": "TEST_TimerTask"})
        tid = rt.json()["id"]
        return {"case_id": cid, "task_id": tid}

    def test_start_pause_resume_pause_resume_stop(self, admin_session, fresh_timer_case_task):
        tid = fresh_timer_case_task["task_id"]

        # Start
        r = admin_session.post(f"{API}/timer/start/{tid}")
        assert r.status_code == 200, r.text
        orig_start = admin_session.get(f"{API}/tasks/{tid}").json()["start_time"]
        assert orig_start

        time.sleep(5)
        r = admin_session.post(f"{API}/timer/pause/{tid}")
        assert r.status_code == 200
        s1 = r.json()["session_duration"]
        assert 3 <= s1 <= 8, f"session1 duration={s1}"

        # verify start_time preserved and status paused
        t = admin_session.get(f"{API}/tasks/{tid}").json()
        assert t["status"] == "Paused"
        assert t["start_time"] == orig_start

        # Resume
        r = admin_session.post(f"{API}/timer/resume/{tid}")
        assert r.status_code == 200
        t2 = admin_session.get(f"{API}/tasks/{tid}").json()
        assert t2["status"] == "In Progress"
        assert t2["start_time"] == orig_start  # not overwritten

        time.sleep(8)
        r = admin_session.post(f"{API}/timer/pause/{tid}")
        s2 = r.json()["session_duration"]
        assert 6 <= s2 <= 11, f"session2 duration={s2}"

        # Resume + stop
        r = admin_session.post(f"{API}/timer/resume/{tid}")
        assert r.status_code == 200
        time.sleep(15)
        r = admin_session.post(f"{API}/timer/stop/{tid}")
        assert r.status_code == 200
        total = r.json()["duration_seconds"]
        assert 25 <= total <= 31, f"total={total}"

        # 3 sessions
        r = admin_session.get(f"{API}/timer/sessions/{tid}")
        sessions = r.json()
        assert len(sessions) == 3, f"expected 3 sessions, got {len(sessions)}"

        t_final = admin_session.get(f"{API}/tasks/{tid}").json()
        assert t_final["status"] == "Completed"

        # Case auto-completed?
        c = admin_session.get(f"{API}/cases/{fresh_timer_case_task['case_id']}").json()
        assert c["status"] == "Completed"
        assert c.get("completed_date")


# ------------- Timer state machine + recovery -------------
class TestTimerStateMachine:
    @pytest.fixture(scope="class")
    def case_and_tasks(self, admin_session):
        rc = admin_session.post(f"{API}/cases", json={"name": "TEST_SM_Case"})
        cid = rc.json()["id"]
        tids = []
        for i in range(2):
            r = admin_session.post(f"{API}/tasks", json={"case_id": cid, "name": f"TEST_SM_Task_{i}"})
            tids.append(r.json()["id"])
        return {"case_id": cid, "task_ids": tids}

    def test_cannot_pause_open_task(self, admin_session, case_and_tasks):
        r = admin_session.post(f"{API}/timer/pause/{case_and_tasks['task_ids'][0]}")
        assert r.status_code == 400

    def test_cannot_resume_running_task(self, admin_session, case_and_tasks):
        t0 = case_and_tasks["task_ids"][0]
        admin_session.post(f"{API}/timer/start/{t0}")
        r = admin_session.post(f"{API}/timer/resume/{t0}")
        assert r.status_code == 400

    def test_cannot_start_second_task_while_active(self, admin_session, case_and_tasks):
        t1 = case_and_tasks["task_ids"][1]
        r = admin_session.post(f"{API}/timer/start/{t1}")
        assert r.status_code == 409

    def test_timer_current_active(self, admin_session):
        r = admin_session.get(f"{API}/timer/current")
        assert r.status_code == 200
        data = r.json()
        assert data["active"] is True
        for k in ("session", "task", "case", "current_session_seconds", "accumulated_seconds"):
            assert k in data

    def test_stop_from_paused_no_extra_seconds(self, admin_session, case_and_tasks):
        t0 = case_and_tasks["task_ids"][0]
        # currently running: pause it
        time.sleep(2)
        admin_session.post(f"{API}/timer/pause/{t0}")
        paused_total = admin_session.get(f"{API}/tasks/{t0}").json()["duration_seconds"]
        time.sleep(3)  # wait while paused
        r = admin_session.post(f"{API}/timer/stop/{t0}")
        assert r.status_code == 200
        final = r.json()["duration_seconds"]
        assert final == paused_total, f"paused_total={paused_total}, after stop={final}"
        # task completed
        t = admin_session.get(f"{API}/tasks/{t0}").json()
        assert t["status"] == "Completed"

    def test_cannot_start_completed_task(self, admin_session, case_and_tasks):
        t0 = case_and_tasks["task_ids"][0]
        r = admin_session.post(f"{API}/timer/start/{t0}")
        assert r.status_code == 400


# ------------- Templates -------------
class TestTemplates:
    def test_create_template_and_apply_to_case(self, admin_session, state):
        r = admin_session.post(f"{API}/templates", json={
            "name": "TEST_Tpl", "case_type": "General",
            "items": [
                {"name": "Step 1", "sequence": 1, "default_priority": "High"},
                {"name": "Step 2", "sequence": 2, "default_priority": "Medium"},
                {"name": "Step 3", "sequence": 3, "default_priority": "Low"},
            ],
        })
        assert r.status_code == 200
        tpl = r.json()
        assert len(tpl["items"]) == 3
        state["template_id"] = tpl["id"]

        rc = admin_session.post(f"{API}/cases", json={
            "name": "TEST_FromTpl", "template_id": tpl["id"]
        })
        assert rc.status_code == 200
        cid = rc.json()["id"]
        rt = admin_session.get(f"{API}/tasks", params={"case_id": cid})
        tasks = sorted(rt.json(), key=lambda t: t["sequence"])
        assert len(tasks) == 3
        assert [t["name"] for t in tasks] == ["Step 1", "Step 2", "Step 3"]
        assert tasks[0]["priority"] == "High"


# ------------- Comments -------------
class TestComments:
    def test_case_and_task_comments(self, admin_session, state):
        r = admin_session.post(f"{API}/comments", json={
            "entity_type": "case", "entity_id": state["case_id"], "comment": "TEST case comment"
        })
        assert r.status_code == 200
        tid = state["task_ids"][0]
        r2 = admin_session.post(f"{API}/comments", json={
            "entity_type": "task", "entity_id": tid, "comment": "TEST task comment"
        })
        assert r2.status_code == 200
        rc = admin_session.get(f"{API}/comments", params={"entity_type": "case", "entity_id": state["case_id"]})
        assert any(c["comment"] == "TEST case comment" for c in rc.json())


# ------------- Notifications -------------
class TestNotifications:
    def test_notification_created_on_task_assign(self, admin_session, state):
        # Assign a task to the TEST user we created
        uid = state["user_id"]
        r = admin_session.post(f"{API}/tasks", json={
            "case_id": state["case_id"], "name": "TEST_AssignedTask", "assigned_to": uid
        })
        assert r.status_code == 200

        # Login as that user and check notifications
        # We changed role to manager earlier. But manager doesn't have user.manage but we don't need it.
        s2 = requests.Session()
        s2.headers.update({"Content-Type": "application/json"})
        rl = s2.post(f"{API}/auth/login", json={"email": state["user_email"], "password": "Test@1234"})
        assert rl.status_code == 200
        s2.headers.update({"Authorization": f"Bearer {rl.json()['token']}"})
        rn = s2.get(f"{API}/notifications")
        assert rn.status_code == 200
        data = rn.json()
        assert data["unread"] >= 1
        assert any("task" in i["kind"] for i in data["items"])

        # mark all read
        rr = s2.post(f"{API}/notifications/read-all")
        assert rr.status_code == 200
        rn2 = s2.get(f"{API}/notifications")
        assert rn2.json()["unread"] == 0


# ------------- Activity Log -------------
class TestActivity:
    def test_activity_log_entries(self, admin_session, state):
        r = admin_session.get(f"{API}/activity", params={"entity_type": "case", "entity_id": state["case_id"]})
        assert r.status_code == 200
        actions = [a["action"] for a in r.json()]
        assert "case.created" in actions


# ------------- Dashboard + Reports -------------
class TestDashboardAndReports:
    def test_kpis(self, admin_session):
        r = admin_session.get(f"{API}/dashboard/kpis")
        assert r.status_code == 200
        data = r.json()
        expected = {
            "total_cases", "open_cases", "in_progress_cases", "paused_cases", "completed_cases",
            "overdue_cases", "total_tasks", "open_tasks", "in_progress_tasks", "paused_tasks",
            "completed_tasks", "overdue_tasks", "tasks_due_today", "my_tasks", "my_active_task",
            "today_seconds", "week_seconds", "month_seconds", "avg_task_seconds",
        }
        missing = expected - set(data.keys())
        assert not missing, f"missing keys: {missing}"

    def test_charts(self, admin_session):
        r = admin_session.get(f"{API}/dashboard/charts")
        assert r.status_code == 200
        c = r.json()
        for key in ("cases_by_status", "tasks_by_status", "hours_by_day", "hours_by_user",
                    "monthly_created", "monthly_completed"):
            assert key in c
        assert len(c["hours_by_day"]) == 7

    def test_reports(self, admin_session):
        for path in ("productivity", "time", "aging"):
            r = admin_session.get(f"{API}/reports/{path}")
            assert r.status_code == 200, f"{path}: {r.text}"
            assert isinstance(r.json(), list)
