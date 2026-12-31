#!/usr/bin/env python3
"""
Gate 5 — Full Browser E2E GAS Bridge Verification (Playwright Chromium).

Launches the live Node GAS Bridge Server (`qa_gas_deployability.mjs --bridge-server`),
which injects a real `window.google.script.run` RPC proxy wired straight into real
`Code.gs` running inside Node `vm` + in-memory `SpreadsheetApp` (NOT local demo mode!),
and drives real browser interactions end-to-end with zero console/page/serialization errors.

Usage:
  python3 scripts/qa_e2e_bridge.py --app APP-2027-01
  python3 scripts/qa_e2e_bridge.py --app APP-2027-01 --json
"""

import argparse
import json
import os
import socket
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT_DIR = Path(__file__).resolve().parent.parent
QA_ENGINE_SCRIPT = ROOT_DIR / "scripts" / "qa_gas_deployability.mjs"


def pick_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def http_get_json(url: str, timeout: float = 5.0) -> dict:
    with urllib.request.urlopen(url, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def wait_for_bridge(base_url: str, proc: subprocess.Popen, timeout_sec: float = 12.0):
    deadline = time.time() + timeout_sec
    last_err = None
    while time.time() < deadline:
        if proc.poll() is not None:
            stderr_text = proc.stderr.read() if proc.stderr else ""
            raise RuntimeError(f"Bridge server exited prematurely (code {proc.returncode}): {stderr_text}")
        try:
            health = http_get_json(f"{base_url}/__health", timeout=1.0)
            if health.get("ok"):
                return
        except Exception as exc:
            last_err = exc
        time.sleep(0.15)
    raise TimeoutError(f"GAS Bridge Server did not become ready within {timeout_sec}s: {last_err}")


def run_w01_e2e(page, base_url: str, steps: list, errors: list):
    def check(condition: bool, ok_msg: str, err_msg: str):
        if condition:
            steps.append(ok_msg)
        else:
            errors.append(err_msg)

    # Open Index.html served through live GAS bridge
    page.goto(f"{base_url}/Index.html", wait_until="networkidle", timeout=30000)
    page.wait_for_selector("#appMain:not(.hidden)", timeout=10000)

    # (a) Confirm window.appState.isGasEnv === true (REAL GAS bridge, NOT demo mode)
    env_info = page.evaluate(
        """() => ({
            hasWindowAppState: typeof window.appState === 'object' && window.appState !== null,
            isGasEnvStrictTrue: !!(window.appState && window.appState.isGasEnv === true),
            isGasEnvType: window.appState ? typeof window.appState.isGasEnv : 'undefined',
            hasGoogleScriptRun: !!(window.google && window.google.script && window.google.script.run)
        })"""
    )
    check(
        env_info["hasWindowAppState"] and env_info["isGasEnvStrictTrue"],
        "Step (a): Confirmed window.appState.isGasEnv === true (real GAS RPC bridge active, NOT demo mode)",
        f"Step (a) FAILED: Expected window.appState.isGasEnv === true, got {env_info}",
    )

    # (c) Confirm initial 6 students loaded via real apiGetBootstrapData()
    student_cards = page.locator("#checkinList > div").count()
    state_init = http_get_json(f"{base_url}/__qa_state")
    rpc_fns_init = [c["fn"] for c in state_init.get("rpcCalls", [])]
    check(
        student_cards == 6 and "apiGetBootstrapData" in rpc_fns_init,
        f"Step (c): Loaded {student_cards} initial students from mock Google Sheets via real apiGetBootstrapData()",
        f"Step (c) FAILED: Expected 6 student cards & apiGetBootstrapData RPC, got cards={student_cards}, rpcs={rpc_fns_init}",
    )

    # Verify LATE_CUTOFF_TIME rendered cleanly as HH:MM (not corrupted Date string)
    footer_meta = page.locator("#footerMeta").inner_text()
    check(
        "08:15" in footer_meta and "1899" not in footer_meta,
        f"Step (c+): Footer metadata clean ({footer_meta})",
        f"Step (c+) FAILED: Footer metadata corrupted: {footer_meta}",
    )

    # (d) Click "มาเรียนทั้งหมด" and "บันทึกการเช็คชื่อ" -> verify toast & 6 rows persisted in "บันทึกเช็คชื่อ"
    page.get_by_role("button", name="มาเรียนทั้งหมด").click()
    page.wait_for_timeout(150)
    page.locator("#btnSaveAttendance").click()
    page.wait_for_function(
        """() => {
            const t = document.getElementById('toast');
            return t && !t.classList.contains('hidden') && t.textContent.includes('บันทึกการเช็คชื่อ');
        }""",
        timeout=10000,
    )
    toast_text = page.locator("#toast").inner_text()
    state_after_save = http_get_json(f"{base_url}/__qa_state")
    att_rows = state_after_save.get("sheets", {}).get("บันทึกเช็คชื่อ", {}).get("rows", [])
    all_present = len(att_rows) == 6 and all(len(r) >= 6 and r[5] == "มาเรียน" for r in att_rows)
    check(
        all_present,
        f"Step (d): Saved attendance batch via real Code.gs (toast: \"{toast_text}\") -> verified 6 rows written to \"บันทึกเช็คชื่อ\"",
        f"Step (d) FAILED: Expected 6 'มาเรียน' rows in 'บันทึกเช็คชื่อ', got {len(att_rows)} rows: {att_rows}",
    )

    # (e) Switch to "สถิติและรายงาน" -> verify 100% attendance rate renders from real Code.gs
    page.locator("#tabBtn-stats").click()
    page.wait_for_selector("#panel-stats:not(.hidden)", timeout=5000)
    page.wait_for_timeout(200)
    kpi_rate = page.locator("#kpiRate").inner_text().strip()
    kpi_students = page.locator("#kpiStudents").inner_text().strip()
    check(
        kpi_rate == "100%" and kpi_students == "6",
        f"Step (e): Stats tab displays 100% attendance rate (kpiRate={kpi_rate}, kpiStudents={kpi_students}) from real Code.gs",
        f"Step (e) FAILED: Expected kpiRate='100%' & kpiStudents='6', got rate='{kpi_rate}', students='{kpi_students}'",
    )

    # (f) Switch to "จัดการรายชื่อนักเรียน" -> Add 7th student -> verify DOM + row 7 in "รายชื่อนักเรียน"
    page.locator("#tabBtn-students").click()
    page.wait_for_selector("#panel-students:not(.hidden)", timeout=5000)
    page.get_by_role("button", name="เพิ่มนักเรียนใหม่").click()
    page.wait_for_selector("#addStudentModal:not(.hidden)", timeout=5000)

    page.fill("#newStudentId", "67007")
    page.select_option("#newStudentPrefix", "ด.ช.")
    page.fill("#newStudentName", "ทดสอบ คิวเอ")
    page.fill("#newStudentClass", "ม.1/1")
    page.locator("#btnSubmitStudent").click()

    page.wait_for_selector("#addStudentModal.hidden", state="attached", timeout=10000)
    page.wait_for_function(
        """() => {
            const tbody = document.getElementById('studentsTbody');
            return tbody && tbody.textContent.includes('67007') && tbody.textContent.includes('ทดสอบ คิวเอ');
        }""",
        timeout=10000,
    )
    state_after_add = http_get_json(f"{base_url}/__qa_state")
    student_rows = state_after_add.get("sheets", {}).get("รายชื่อนักเรียน", {}).get("rows", [])
    row7_ok = (
        len(student_rows) == 7
        and str(student_rows[6][0]) == "67007"
        and str(student_rows[6][1]) == "ด.ช."
        and str(student_rows[6][2]) == "ทดสอบ คิวเอ"
        and str(student_rows[6][3]) == "ม.1/1"
    )
    check(
        row7_ok,
        "Step (f): Added 7th student (67007 ด.ช.ทดสอบ คิวเอ ม.1/1) -> verified in DOM and persisted as row 7 in \"รายชื่อนักเรียน\"",
        f"Step (f) FAILED: Expected 7 rows with 67007 at row 7, got {len(student_rows)} rows: {student_rows[-1] if student_rows else []}",
    )

    # (g) Switch to "ตั้งค่าระบบ" -> change SCHOOL_NAME -> Save -> Reload -> verify persistence in headerSubtitle
    page.locator("#tabBtn-settings").click()
    page.wait_for_selector("#panel-settings:not(.hidden)", timeout=5000)
    school_input = page.locator('input[data-setting-key="SCHOOL_NAME"]')
    school_input.wait_for(state="visible", timeout=5000)
    new_school_name = "โรงเรียนทดสอบ QA วิทยาคม"
    school_input.fill(new_school_name)
    page.locator("#btnSaveSettings").click()

    page.wait_for_function(
        f"""() => {{
            const sub = document.getElementById('headerSubtitle');
            return sub && sub.textContent.includes({json.dumps(new_school_name)});
        }}""",
        timeout=10000,
    )

    # Full page reload to prove persistence from mock Google Sheets "ตั้งค่า"
    page.reload(wait_until="networkidle", timeout=30000)
    page.wait_for_selector("#appMain:not(.hidden)", timeout=10000)
    subtitle_after_reload = page.locator("#headerSubtitle").inner_text().strip()
    state_final = http_get_json(f"{base_url}/__qa_state")
    settings_rows = state_final.get("sheets", {}).get("ตั้งค่า", {}).get("rows", [])
    school_row = next((r for r in settings_rows if len(r) >= 3 and r[0] == "SCHOOL_NAME"), None)

    check(
        new_school_name in subtitle_after_reload and school_row is not None and school_row[2] == new_school_name,
        f"Step (g): Updated SCHOOL_NAME -> persisted in \"ตั้งค่า\" sheet & verified after full page reload (\"{subtitle_after_reload}\")",
        f"Step (g) FAILED: After reload headerSubtitle=\"{subtitle_after_reload}\", sheet row={school_row}",
    )

    # Verify GAS bridge recorded zero serialization violations across all RPCs
    ser_violations = state_final.get("serializationViolations", [])
    rpc_count = len(state_final.get("rpcCalls", []))
    check(
        len(ser_violations) == 0 and rpc_count >= 5,
        f"Step (h): Verified {rpc_count} live GAS RPC call(s) with 0 serialization violations",
        f"Step (h) FAILED: Found {len(ser_violations)} GAS serialization violation(s): {ser_violations}",
    )


def run_w01b_e2e(page, base_url: str, steps: list, errors: list):
    def check(condition: bool, ok_msg: str, err_msg: str):
        if condition:
            steps.append(ok_msg)
        else:
            errors.append(err_msg)

    # Open Index.html served through live GAS bridge
    page.goto(f"{base_url}/Index.html", wait_until="networkidle", timeout=30000)
    page.wait_for_selector("#appMain:not(.hidden)", timeout=10000)

    # (a) Confirm window.appState.isGasEnv === true (REAL GAS bridge, NOT demo mode)
    env_info = page.evaluate(
        """() => ({
            hasWindowAppState: typeof window.appState === 'object' && window.appState !== null,
            isGasEnvStrictTrue: !!(window.appState && window.appState.isGasEnv === true),
            isGasEnvType: window.appState ? typeof window.appState.isGasEnv : 'undefined',
            hasGoogleScriptRun: !!(window.google && window.google.script && window.google.script.run)
        })"""
    )
    check(
        env_info["hasWindowAppState"] and env_info["isGasEnvStrictTrue"],
        "Step (a): Confirmed window.appState.isGasEnv === true (real GAS RPC bridge active, NOT demo mode)",
        f"Step (a) FAILED: Expected window.appState.isGasEnv === true, got {env_info}",
    )

    # (b) Confirm initial 6 students & 3 assignments load via real apiGetBootstrapData()
    grading_cards = page.locator("#gradingList > div").count()
    assignment_options = page.locator("#gradingAssignmentSelect option").count()
    state_init = http_get_json(f"{base_url}/__qa_state")
    rpc_fns_init = [c["fn"] for c in state_init.get("rpcCalls", [])]
    meta_text = page.locator("#activeAssignmentMeta").inner_text()
    check(
        grading_cards == 6 and assignment_options == 3 and "apiGetBootstrapData" in rpc_fns_init and "2027-01-12" in meta_text,
        f"Step (b): Loaded {grading_cards} initial students & {assignment_options} assignments via real apiGetBootstrapData() (due_date clean)",
        f"Step (b) FAILED: Expected 6 cards, 3 assignments, clean due_date, got cards={grading_cards}, opts={assignment_options}, rpcs={rpc_fns_init}, meta='{meta_text}'",
    )

    # (c) Click bulk "ส่งครบทั้งหมด" and #btnSaveScores -> verify rows persisted in "บันทึกการส่งงานและคะแนน"
    page.get_by_role("button", name="ส่งครบทั้งหมด").click()
    page.wait_for_timeout(150)
    page.locator("#btnSaveScores").click()
    page.wait_for_function(
        """() => {
            const t = document.getElementById('toast');
            return t && !t.classList.contains('hidden') && t.textContent.includes('บันทึกคะแนนเก็บ');
        }""",
        timeout=10000,
    )
    toast_text = page.locator("#toast").inner_text()
    state_after_save = http_get_json(f"{base_url}/__qa_state")
    sub_rows = state_after_save.get("sheets", {}).get("บันทึกการส่งงานและคะแนน", {}).get("rows", [])
    hw01_rows = [r for r in sub_rows if len(r) >= 7 and r[1] == "HW01"]
    row_67003 = next((r for r in hw01_rows if str(r[2]) == "67003"), None)
    check(
        len(hw01_rows) == 6 and row_67003 is not None and row_67003[5] == "ส่งแล้ว" and float(row_67003[6]) == 10.0,
        f"Step (c): Saved score batch via real Code.gs (toast: \"{toast_text}\") -> verified 6 upserted HW01 rows in \"บันทึกการส่งงานและคะแนน\" (67003='ส่งแล้ว', score=10)",
        f"Step (c) FAILED: Expected 6 HW01 rows with 67003='ส่งแล้ว' score=10, got count={len(hw01_rows)}, row_67003={row_67003}",
    )

    # (d) Switch to #tabBtn-assignments -> #btnOpenAddAssignment -> create 4th assignment (HW04)
    page.locator("#tabBtn-assignments").click()
    page.wait_for_selector("#panel-assignments:not(.hidden)", timeout=5000)
    page.locator("#btnOpenAddAssignment").click()
    page.wait_for_selector("#addAssignmentModal:not(.hidden)", timeout=5000)

    page.fill("#newAssignId", "HW04")
    page.fill("#newAssignClass", "ม.1/1")
    page.fill("#newAssignTitle", "ใบงานทดสอบ QA อัตโนมัติ")
    page.fill("#newAssignDue", "2027-02-05")
    page.fill("#newAssignMax", "15")
    page.fill("#newAssignDesc", "ทดสอบสร้างชิ้นงานผ่าน live GAS bridge")
    page.locator("#btnSubmitAssignment").click()

    page.wait_for_selector("#addAssignmentModal.hidden", state="attached", timeout=10000)
    page.wait_for_function(
        """() => {
            const grid = document.getElementById('assignmentsGrid');
            return grid && grid.textContent.includes('HW04') && grid.textContent.includes('ใบงานทดสอบ QA อัตโนมัติ');
        }""",
        timeout=10000,
    )
    state_after_assign = http_get_json(f"{base_url}/__qa_state")
    assign_rows = state_after_assign.get("sheets", {}).get("รายการชิ้นงาน", {}).get("rows", [])
    row4_ok = (
        len(assign_rows) == 4
        and str(assign_rows[3][0]) == "HW04"
        and str(assign_rows[3][1]) == "ใบงานทดสอบ QA อัตโนมัติ"
        and float(assign_rows[3][4]) == 15.0
    )
    check(
        row4_ok,
        "Step (d): Created 4th assignment (HW04) -> verified in DOM and persisted as row 4 in \"รายการชิ้นงาน\"",
        f"Step (d) FAILED: Expected 4 assignment rows with HW04 at row 4, got {len(assign_rows)} rows: {assign_rows[-1] if assign_rows else []}",
    )

    # (e) Switch to #tabBtn-scoreboard -> trigger live apiGetScoreboard() & confirm rendering
    page.locator("#tabBtn-scoreboard").click()
    page.wait_for_selector("#panel-scoreboard:not(.hidden)", timeout=5000)
    page.select_option("#scoreboardClassFilter", "")
    page.wait_for_timeout(300)
    page.select_option("#scoreboardClassFilter", "ม.1/1")
    page.wait_for_function(
        """() => {
            const el = document.getElementById('kpiSbAssignments');
            return el && el.textContent.includes('4 งาน');
        }""",
        timeout=10000,
    )
    sb_students = page.locator("#kpiSbStudents").inner_text().strip()
    sb_assignments = page.locator("#kpiSbAssignments").inner_text().strip()
    sb_rows_count = page.locator("#scoreboardTbody tr").count()
    check(
        sb_students == "6" and "4 งาน" in sb_assignments and sb_rows_count == 6,
        f"Step (e): Scoreboard rendered cleanly from real apiGetScoreboard() (students={sb_students}, {sb_assignments}, tableRows={sb_rows_count})",
        f"Step (e) FAILED: Expected 6 students & 4 assignments in scoreboard, got students='{sb_students}', assign='{sb_assignments}', rows={sb_rows_count}",
    )

    # (f) Switch to #tabBtn-settings -> change SCHOOL_NAME -> save -> reload -> verify persistence
    page.locator("#tabBtn-settings").click()
    page.wait_for_selector("#panel-settings:not(.hidden)", timeout=5000)
    school_input = page.locator('input[data-setting-key="SCHOOL_NAME"]')
    school_input.wait_for(state="visible", timeout=5000)
    new_school_name = "โรงเรียนทดสอบ QA ส่งงาน"
    school_input.fill(new_school_name)
    page.locator("#btnSaveSettings").click()

    page.wait_for_function(
        f"""() => {{
            const sub = document.getElementById('headerSubtitle');
            return sub && sub.textContent.includes({json.dumps(new_school_name)});
        }}""",
        timeout=10000,
    )

    page.reload(wait_until="networkidle", timeout=30000)
    page.wait_for_selector("#appMain:not(.hidden)", timeout=10000)
    subtitle_after_reload = page.locator("#headerSubtitle").inner_text().strip()
    state_final = http_get_json(f"{base_url}/__qa_state")
    settings_rows = state_final.get("sheets", {}).get("ตั้งค่า", {}).get("rows", [])
    school_row = next((r for r in settings_rows if len(r) >= 3 and r[0] == "SCHOOL_NAME"), None)

    check(
        new_school_name in subtitle_after_reload and school_row is not None and school_row[2] == new_school_name,
        f"Step (f): Updated SCHOOL_NAME -> persisted in \"ตั้งค่า\" sheet & verified after full page reload (\"{subtitle_after_reload}\")",
        f"Step (f) FAILED: After reload headerSubtitle=\"{subtitle_after_reload}\", sheet row={school_row}",
    )

    # (g) Verify live GAS RPC calls & 0 serialization violations
    ser_violations = state_final.get("serializationViolations", [])
    rpc_names = [c["fn"] for c in state_final.get("rpcCalls", [])]
    expected_rpcs = {"apiGetBootstrapData", "apiSaveScoreBatch", "apiCreateAssignment", "apiGetScoreboard", "apiUpdateSettings"}
    missing_rpcs = sorted(expected_rpcs - set(rpc_names))
    check(
        len(ser_violations) == 0 and len(missing_rpcs) == 0,
        f"Step (g): Verified {len(rpc_names)} live GAS RPC call(s) ({', '.join(sorted(set(rpc_names)))}) with 0 serialization violations",
        f"Step (g) FAILED: violations={ser_violations}, missing_rpcs={missing_rpcs}, recorded={rpc_names}",
    )


def run_w02a_e2e(page, base_url: str, steps: list, errors: list):
    def check(condition: bool, ok_msg: str, err_msg: str):
        if condition:
            steps.append(ok_msg)
        else:
            errors.append(err_msg)

    # Open Index.html served through live GAS bridge
    page.goto(f"{base_url}/Index.html", wait_until="networkidle", timeout=30000)
    page.wait_for_selector("#appMain:not(.hidden)", timeout=10000)

    # (a) Confirm window.appState.isGasEnv === true (REAL GAS bridge, NOT demo mode)
    env_info = page.evaluate(
        """() => ({
            hasWindowAppState: typeof window.appState === 'object' && window.appState !== null,
            isGasEnvStrictTrue: !!(window.appState && window.appState.isGasEnv === true),
            studentCount: window.appState && Array.isArray(window.appState.students) ? window.appState.students.length : 0,
            lbRankingCount: window.appState && window.appState.leaderboard && Array.isArray(window.appState.leaderboard.rankings)
                ? window.appState.leaderboard.rankings.length : 0
        })"""
    )
    check(
        env_info["hasWindowAppState"] and env_info["isGasEnvStrictTrue"],
        "Step (a): Confirmed window.appState.isGasEnv === true (real GAS RPC bridge active, NOT demo mode)",
        f"Step (a) FAILED: Expected window.appState.isGasEnv === true, got {env_info}",
    )

    # (b) Confirm 8 initial students & leaderboard load via real apiGetBootstrapData()
    drawn_text = page.locator("#drawnCounter").inner_text().strip()
    state_init = http_get_json(f"{base_url}/__qa_state")
    rpc_fns_init = [c["fn"] for c in state_init.get("rpcCalls", [])]
    check(
        env_info["studentCount"] == 8 and env_info["lbRankingCount"] == 8 and "/ 8 คน" in drawn_text and "apiGetBootstrapData" in rpc_fns_init,
        f"Step (b): Loaded 8 initial students & 8-row leaderboard via real apiGetBootstrapData() ({drawn_text})",
        f"Step (b) FAILED: Expected 8 students & leaderboard via apiGetBootstrapData, got env={env_info}, drawn='{drawn_text}', rpcs={rpc_fns_init}",
    )

    # (c) Balanced Group Splitter (#btnGenerateGroups + #btnSaveGroups) -> verify group_name persisted in "รายชื่อนักเรียน"
    page.fill("#groupSplitValue", "3")
    page.locator("#btnGenerateGroups").click()
    page.wait_for_timeout(150)
    page.locator("#btnSaveGroups").click()
    page.wait_for_function(
        """() => {
            const t = document.getElementById('toast');
            return t && !t.classList.contains('hidden') && t.textContent.includes('บันทึกกลุ่มลงชีต');
        }""",
        timeout=10000,
    )
    state_after_groups = http_get_json(f"{base_url}/__qa_state")
    st_rows = state_after_groups.get("sheets", {}).get("รายชื่อนักเรียน", {}).get("rows", [])
    group_names = [str(r[5]) for r in st_rows if len(r) >= 6]
    check(
        len(st_rows) == 8 and all(g.startswith("กลุ่ม ") for g in group_names) and "กลุ่ม 3" in group_names,
        f"Step (c): Balanced Group Splitter saved 3 balanced groups -> verified group_name persisted for all 8 students in \"รายชื่อนักเรียน\"",
        f"Step (c) FAILED: Expected 8 students with 'กลุ่ม 1..3', got group_names={group_names}",
    )

    # (d) Switch to #tabBtn-points -> click +2 quick-point button -> verify new row persisted in "ประวัติแต้มความดี"
    page.locator("#tabBtn-points").click()
    page.wait_for_selector("#panel-points:not(.hidden)", timeout=5000)
    page.locator('#pointsStudentGrid [data-student-id="67001"] button:has-text("+2")').click()
    page.wait_for_function(
        """() => {
            const t = document.getElementById('toast');
            return t && !t.classList.contains('hidden') && t.textContent.includes('+2 แต้ม');
        }""",
        timeout=10000,
    )
    state_after_pts = http_get_json(f"{base_url}/__qa_state")
    pts_rows = state_after_pts.get("sheets", {}).get("ประวัติแต้มความดี", {}).get("rows", [])
    last_pts_row = pts_rows[-1] if pts_rows else []
    check(
        len(pts_rows) == 7 and len(last_pts_row) >= 6 and str(last_pts_row[3]) == "67001" and float(last_pts_row[5]) == 2.0,
        "Step (d): Clicked +2 quick-point for 67001 -> verified row 7 persisted in \"ประวัติแต้มความดี\" (points=+2)",
        f"Step (d) FAILED: Expected 7 rows with 67001 +2 at row 7, got {len(pts_rows)} rows, last={last_pts_row}",
    )

    # (e) Switch to #tabBtn-leaderboard -> confirm podium & ranked leaderboard render cleanly from real Code.gs
    page.locator("#tabBtn-leaderboard").click()
    page.wait_for_selector("#panel-leaderboard:not(.hidden)", timeout=5000)
    page.wait_for_timeout(150)
    podium_slots = page.locator("#topThreePodium > div").count()
    lb_rows_count = page.locator("#leaderboardTbody tr").count()
    lb_total_pts = page.locator("#lbTotalPoints").inner_text().strip()
    check(
        podium_slots == 3 and lb_rows_count == 8 and "82 แต้ม" in lb_total_pts,
        f"Step (e): Leaderboard rendered Top 3 podium ({podium_slots} slots), {lb_rows_count} ranked students, and updated class total ({lb_total_pts})",
        f"Step (e) FAILED: Expected 3 podium slots, 8 rows, '82 แต้ม', got podium={podium_slots}, rows={lb_rows_count}, total='{lb_total_pts}'",
    )

    # (f) Switch to #tabBtn-settings -> update SCHOOL_NAME -> save -> reload -> verify persistence
    page.locator("#tabBtn-settings").click()
    page.wait_for_selector("#panel-settings:not(.hidden)", timeout=5000)
    school_input = page.locator('input[data-setting-key="SCHOOL_NAME"]')
    school_input.wait_for(state="visible", timeout=5000)
    new_school_name = "โรงเรียนทดสอบ QA กิจกรรม"
    school_input.fill(new_school_name)
    page.locator("#btnSaveSettings").click()

    page.wait_for_function(
        f"""() => {{
            const sub = document.getElementById('headerSubtitle');
            return sub && sub.textContent.includes({json.dumps(new_school_name)});
        }}""",
        timeout=10000,
    )

    page.reload(wait_until="networkidle", timeout=30000)
    page.wait_for_selector("#appMain:not(.hidden)", timeout=10000)
    subtitle_after_reload = page.locator("#headerSubtitle").inner_text().strip()
    state_final = http_get_json(f"{base_url}/__qa_state")
    settings_rows = state_final.get("sheets", {}).get("ตั้งค่า", {}).get("rows", [])
    school_row = next((r for r in settings_rows if len(r) >= 3 and r[0] == "SCHOOL_NAME"), None)

    check(
        new_school_name in subtitle_after_reload and school_row is not None and school_row[2] == new_school_name,
        f"Step (f): Updated SCHOOL_NAME -> persisted in \"ตั้งค่า\" sheet & verified after full page reload (\"{subtitle_after_reload}\")",
        f"Step (f) FAILED: After reload headerSubtitle=\"{subtitle_after_reload}\", sheet row={school_row}",
    )

    # (g) Verify live GAS RPC calls & 0 serialization violations
    ser_violations = state_final.get("serializationViolations", [])
    rpc_names = [c["fn"] for c in state_final.get("rpcCalls", [])]
    expected_rpcs = {"apiGetBootstrapData", "apiSaveGroups", "apiAddPoints", "apiUpdateSettings"}
    missing_rpcs = sorted(expected_rpcs - set(rpc_names))
    check(
        len(ser_violations) == 0 and len(missing_rpcs) == 0,
        f"Step (g): Verified {len(rpc_names)} live GAS RPC call(s) ({', '.join(sorted(set(rpc_names)))}) with 0 serialization violations",
        f"Step (g) FAILED: violations={ser_violations}, missing_rpcs={missing_rpcs}, recorded={rpc_names}",
    )


def resolve_app_dir(app_id: str) -> Path | None:
    effective_root = (
        Path(os.environ["KRUHUB_ROOT_DIR"]).resolve()
        if os.environ.get("KRUHUB_ROOT_DIR")
        else ROOT_DIR
    )
    catalog_path = (
        Path(os.environ["KRUHUB_CATALOG_PATH"]).resolve()
        if os.environ.get("KRUHUB_CATALOG_PATH")
        else effective_root / "data" / "catalog.json"
    )
    if not catalog_path.exists():
        return None
    try:
        catalog = json.loads(catalog_path.read_text(encoding="utf-8"))
        for app in catalog.get("apps", []):
            if app.get("id") == app_id and app.get("localPath"):
                return effective_root / app["localPath"]
    except Exception:
        return None
    return None


def run_generic_e2e(page, base_url: str, app_id: str, app_dir: Path | None, steps: list, errors: list):
    def check(condition: bool, ok_msg: str, err_msg: str):
        if condition:
            steps.append(ok_msg)
        else:
            errors.append(err_msg)

    # Open Index.html served through live GAS bridge
    page.goto(f"{base_url}/Index.html", wait_until="networkidle", timeout=30000)

    # (b1) Confirm #appMain renders cleanly (no stuck loading spinner)
    has_app_main = page.locator("#appMain").count() > 0
    if has_app_main:
        page.wait_for_selector("#appMain:not(.hidden)", timeout=10000)
        main_visible = page.locator("#appMain").is_visible()
    else:
        page.wait_for_timeout(1200)
        main_visible = page.locator("main, body").first.is_visible()

    # (a) Confirm GAS bridge active (window.appState.isGasEnv === true or google.script.run present)
    env_info = page.evaluate(
        """() => ({
            hasWindowAppState: typeof window.appState === 'object' && window.appState !== null,
            isGasEnvStrictTrue: !!(window.appState && window.appState.isGasEnv === true),
            hasGoogleScriptRun: !!(window.google && window.google.script && window.google.script.run)
        })"""
    )
    gas_active = env_info["isGasEnvStrictTrue"] or (not env_info["hasWindowAppState"] and env_info["hasGoogleScriptRun"])
    check(
        gas_active,
        f"Step (a): Confirmed live GAS RPC bridge active (isGasEnvStrictTrue={env_info['isGasEnvStrictTrue']}, hasGoogleScriptRun={env_info['hasGoogleScriptRun']})",
        f"Step (a) FAILED: Expected live GAS bridge active, got {env_info}",
    )

    # (b2) Confirm at least 1 live GAS RPC call succeeded & 0 serialization violations
    state_init = http_get_json(f"{base_url}/__qa_state")
    rpc_calls = state_init.get("rpcCalls", [])
    ok_rpcs = [c["fn"] for c in rpc_calls if c.get("ok")]
    ser_violations = state_init.get("serializationViolations", [])
    check(
        main_visible and len(ok_rpcs) >= 1 and len(ser_violations) == 0,
        f"Step (b): Main UI rendered cleanly & {len(ok_rpcs)} live GAS RPC(s) succeeded ({', '.join(sorted(set(ok_rpcs)))}) with 0 serialization violations",
        f"Step (b) FAILED: main_visible={main_visible}, ok_rpcs={ok_rpcs}, violations={ser_violations}",
    )

    # (c) Click through EVERY tab selector defined in schema.json previewTabs (or discovered #tabBtn-*)
    tab_selectors = []
    if app_dir and (app_dir / "schema.json").exists():
        try:
            schema = json.loads((app_dir / "schema.json").read_text(encoding="utf-8"))
            for tab in schema.get("previewTabs", []):
                sel = tab.get("selector")
                if sel and sel not in tab_selectors:
                    tab_selectors.append(sel)
        except Exception:
            pass
    if not tab_selectors:
        discovered = page.evaluate(
            """() => Array.from(document.querySelectorAll('button[id^="tabBtn-"]')).map(el => '#' + el.id)"""
        )
        tab_selectors = discovered

    clicked_tabs = []
    for sel in tab_selectors:
        loc = page.locator(sel)
        if loc.count() == 0:
            errors.append(f"Step (c) FAILED: previewTabs selector '{sel}' not found in DOM")
            continue
        loc.first.click()
        page.wait_for_timeout(250)
        clicked_tabs.append(sel)

    if tab_selectors:
        check(
            len(clicked_tabs) == len(tab_selectors),
            f"Step (c): Clicked through all {len(clicked_tabs)} navigation tab(s) cleanly: {', '.join(clicked_tabs)}",
            f"Step (c) FAILED: Only clicked {len(clicked_tabs)}/{len(tab_selectors)} tab(s)",
        )

    # (d) If settings tab + SCHOOL_NAME input exist, verify settings save & persistence across reload
    settings_btn = page.locator("#tabBtn-settings")
    if settings_btn.count() > 0:
        settings_btn.first.click()
        page.wait_for_timeout(300)
        school_input = page.locator('input[data-setting-key="SCHOOL_NAME"], #settingInput-SCHOOL_NAME')
        save_btn = page.locator("#btnSaveSettings")
        if school_input.count() > 0 and save_btn.count() > 0:
            new_school_name = f"โรงเรียนทดสอบ QA อัตโนมัติ ({app_id})"
            school_input.first.wait_for(state="visible", timeout=5000)
            school_input.first.fill(new_school_name)
            save_btn.first.click()
            page.wait_for_timeout(600)

            page.reload(wait_until="networkidle", timeout=30000)
            if has_app_main:
                page.wait_for_selector("#appMain:not(.hidden)", timeout=10000)
            else:
                page.wait_for_timeout(1000)

            state_after_reload = http_get_json(f"{base_url}/__qa_state")
            settings_rows = state_after_reload.get("sheets", {}).get("ตั้งค่า", {}).get("rows", [])
            school_row = next((r for r in settings_rows if len(r) >= 3 and r[0] == "SCHOOL_NAME"), None)
            page_text = page.locator("body").inner_text()
            check(
                school_row is not None and school_row[2] == new_school_name and new_school_name in page_text,
                f"Step (d): Updated SCHOOL_NAME -> persisted in \"ตั้งค่า\" sheet & confirmed in UI after full page reload",
                f"Step (d) FAILED: Expected '{new_school_name}' persisted after reload, sheet_row={school_row}",
            )

    # (e) Final GAS serialization violation check across all RPCs
    state_final = http_get_json(f"{base_url}/__qa_state")
    final_violations = state_final.get("serializationViolations", [])
    final_rpcs = [c["fn"] for c in state_final.get("rpcCalls", [])]
    check(
        len(final_violations) == 0,
        f"Step (e): Verified {len(final_rpcs)} total live GAS RPC call(s) ({', '.join(sorted(set(final_rpcs)))}) with 0 serialization violations",
        f"Step (e) FAILED: Found {len(final_violations)} serialization violation(s): {final_violations}",
    )


def run_gate5(app_id: str, port: int = 0, force_generic: bool = False) -> dict:
    chosen_port = port if port > 0 else pick_free_port()
    base_url = f"http://127.0.0.1:{chosen_port}"
    app_dir = resolve_app_dir(app_id)

    proc = subprocess.Popen(
        ["node", str(QA_ENGINE_SCRIPT), "--bridge-server", app_id, str(chosen_port)],
        cwd=str(ROOT_DIR),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )

    steps = []
    errors = []
    console_errors = []
    page_errors = []

    try:
        wait_for_bridge(base_url, proc)

        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            try:
                context = browser.new_context(
                    viewport={"width": 1280, "height": 800},
                    locale="th-TH",
                )
                page = context.new_page()
                page.on(
                    "console",
                    lambda msg: console_errors.append(msg.text) if msg.type == "error" else None,
                )
                page.on("pageerror", lambda exc: page_errors.append(str(exc)))

                if not force_generic and app_id == "APP-2027-01":
                    run_w01_e2e(page, base_url, steps, errors)
                elif not force_generic and app_id == "APP-2027-02":
                    run_w01b_e2e(page, base_url, steps, errors)
                elif not force_generic and app_id == "APP-2027-03":
                    run_w02a_e2e(page, base_url, steps, errors)
                else:
                    run_generic_e2e(page, base_url, app_id, app_dir, steps, errors)

                context.close()
            finally:
                browser.close()

        # Verify zero console errors & zero uncaught page errors
        if console_errors:
            errors.append(f"Console Errors FAILED: {len(console_errors)} console error(s): {console_errors}")
        else:
            steps.append("Step (b1): Zero browser console errors across entire E2E flow")

        if page_errors:
            errors.append(f"Page Errors FAILED: {len(page_errors)} uncaught page error(s): {page_errors}")
        else:
            steps.append("Step (b2): Zero uncaught page errors across entire E2E flow")

    except Exception as exc:
        errors.append(f"Gate 5 E2E crashed: {exc}")
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=4)
        except subprocess.TimeoutExpired:
            proc.kill()

    return {
        "gate": 5,
        "id": "gate_5_browser_e2e_gas_bridge",
        "name": "Full Browser E2E GAS Bridge (Playwright Chromium ↔ Live Code.gs VM)",
        "appId": app_id,
        "passed": len(errors) == 0,
        "details": steps,
        "errors": errors,
        "consoleErrors": console_errors,
        "pageErrors": page_errors,
    }


def main():
    parser = argparse.ArgumentParser(description="Gate 5 — Full Browser E2E GAS Bridge QA")
    parser.add_argument("--app", default="APP-2027-01", help="Target app ID (default: APP-2027-01)")
    parser.add_argument("--port", type=int, default=0, help="Local bridge port (0 = ephemeral)")
    parser.add_argument("--force-generic", action="store_true", help="Force generic schema-driven E2E runner")
    parser.add_argument("--json", action="store_true", help="Output JSON report")
    args = parser.parse_args()

    result = run_gate5(args.app, args.port, force_generic=args.force_generic)

    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        icon = "✅ PASS" if result["passed"] else "❌ FAIL"
        print(f"\n[Gate 5] {icon} — {result['name']} ({args.app})")
        for d in result["details"]:
            print(f"    • {d}")
        for e in result["errors"]:
            print(f"    ❌ {e}")

    sys.exit(0 if result["passed"] else 1)


if __name__ == "__main__":
    main()
