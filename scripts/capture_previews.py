#!/usr/bin/env python3
"""
Automated Real Screenshot Capture for Teacher Web App Hub ("คลังเว็บแอพแจกครู").

Renders each built web app's real Index.html in headless Chromium via Playwright,
clicks through its interactive tabs, saves crisp PNG previews into:
  - <app.localPath>/previews/
  - dashboard/public/previews/
and copies a self-contained demo copy to dashboard/public/demos/<APP_ID>.html,
then updates previewImage, previewGallery, and demoUrl in data/catalog.json
and dashboard/public/catalog.json.
"""

import argparse
import functools
import http.server
import json
import os
import shutil
import socketserver
import sys
import threading
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT_DIR = Path(__file__).resolve().parent.parent
CATALOG_PATH = ROOT_DIR / "data" / "catalog.json"
DASHBOARD_PUBLIC = ROOT_DIR / "dashboard" / "public"
DASHBOARD_CATALOG_PATH = DASHBOARD_PUBLIC / "catalog.json"
DASHBOARD_PREVIEWS_DIR = DASHBOARD_PUBLIC / "previews"
DASHBOARD_DEMOS_DIR = DASHBOARD_PUBLIC / "demos"

DEFAULT_TAB_CONFIGS = {
    "APP-2027-01": [
        {
            "key": "main",
            "selector": None,
            "caption": "หน้าเช็คชื่อนักเรียนรายวัน — แตะเลือกสถานะ มา/สาย/ลา/ขาด พร้อมปุ่มเช็คมาทั้งหมด",
            "label": "เช็คชื่อรายวัน",
        },
        {
            "key": "stats",
            "selector": "#tabBtn-stats",
            "caption": "หน้าสถิติและรายงานการมาเรียน — กราฟสรุปและแจ้งเตือนนักเรียนกลุ่มเสี่ยง",
            "label": "สถิติและรายงาน",
        },
        {
            "key": "students",
            "selector": "#tabBtn-students",
            "caption": "หน้าจัดการรายชื่อนักเรียน — กรองตามห้องเรียน เพิ่ม/ลบรายชื่อซิงค์กับ Google Sheets",
            "label": "รายชื่อนักเรียน",
        },
        {
            "key": "settings",
            "selector": "#tabBtn-settings",
            "caption": "หน้าตั้งค่าระบบ — แก้ไขชื่อโรงเรียน สีธีม ปีการศึกษา เชื่อมตรงกับชีต 'ตั้งค่า'",
            "label": "ตั้งค่าระบบ",
        },
    ]
}


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def start_static_server(directory: Path):
    handler = functools.partial(QuietHandler, directory=str(directory))
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    return httpd, port


def get_tab_configs(app: dict, app_dir: Path) -> list[dict]:
    schema_path = app_dir / "schema.json"
    if schema_path.exists():
        try:
            schema = json.loads(schema_path.read_text(encoding="utf-8"))
            if isinstance(schema.get("previewTabs"), list) and schema["previewTabs"]:
                return schema["previewTabs"]
        except Exception:
            pass
    if app["id"] in DEFAULT_TAB_CONFIGS:
        return DEFAULT_TAB_CONFIGS[app["id"]]
    return [
        {
            "key": "main",
            "selector": None,
            "caption": f"ภาพหน้าจอหลักของ {app['title']}",
            "label": "หน้าหลัก",
        }
    ]


def capture_app_previews(app: dict, browser) -> dict:
    local_path = app.get("localPath")
    if not local_path:
        return {"skipped": True, "reason": "no localPath"}

    app_dir = ROOT_DIR / local_path
    index_html = app_dir / "Index.html"
    if not index_html.exists():
        return {"skipped": True, "reason": "Index.html not found"}

    app_previews_dir = app_dir / "previews"
    app_previews_dir.mkdir(parents=True, exist_ok=True)
    DASHBOARD_PREVIEWS_DIR.mkdir(parents=True, exist_ok=True)
    DASHBOARD_DEMOS_DIR.mkdir(parents=True, exist_ok=True)

    # Copy interactive demo HTML for live try-out from dashboard
    demo_filename = f"{app['id']}.html"
    shutil.copy2(index_html, DASHBOARD_DEMOS_DIR / demo_filename)

    tabs = get_tab_configs(app, app_dir)
    httpd, port = start_static_server(app_dir)
    gallery = []

    try:
        context = browser.new_context(
            viewport={"width": 1280, "height": 800},
            device_scale_factor=1.5,
            locale="th-TH",
        )
        page = context.new_page()
        page.goto(f"http://127.0.0.1:{port}/Index.html", wait_until="networkidle", timeout=30000)

        # Wait until loading banner disappears and main content is visible
        try:
            page.wait_for_selector("#appMain:not(.hidden)", timeout=8000)
        except Exception:
            page.wait_for_timeout(1500)

        # Let Tailwind CDN & Thai fonts settle cleanly
        page.evaluate("document.fonts ? document.fonts.ready : Promise.resolve()")
        page.wait_for_timeout(800)

        for tab in tabs:
            selector = tab.get("selector")
            if selector:
                page.click(selector)
                page.wait_for_timeout(500)
            page.evaluate("window.scrollTo(0, 0)")
            page.wait_for_timeout(200)

            filename = f"{app['id']}-{tab['key']}.png"
            out_app = app_previews_dir / filename
            out_dash = DASHBOARD_PREVIEWS_DIR / filename

            page.screenshot(path=str(out_dash), full_page=False)
            shutil.copy2(out_dash, out_app)

            gallery.append(
                {
                    "url": f"./previews/{filename}",
                    "label": tab.get("label", tab["key"]),
                    "caption": tab.get("caption", app["title"]),
                }
            )
            print(f"  📸 Captured {filename} ({tab.get('label', tab['key'])})")

        context.close()
    finally:
        httpd.shutdown()
        httpd.server_close()

    return {
        "skipped": False,
        "previewImage": gallery[0]["url"] if gallery else "",
        "previewGallery": gallery,
        "demoUrl": f"./demos/{demo_filename}",
    }


def main():
    parser = argparse.ArgumentParser(description="Capture real screenshots of built teacher web apps")
    parser.add_argument("--app", help="Capture only a specific app ID (e.g. APP-2027-01)")
    args = parser.parse_args()

    catalog = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    captured_count = 0

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        try:
            for app in catalog.get("apps", []):
                if args.app and app["id"] != args.app:
                    continue
                result = capture_app_previews(app, browser)
                if not result.get("skipped"):
                    app["previewImage"] = result["previewImage"]
                    app["previewGallery"] = result["previewGallery"]
                    app["demoUrl"] = result["demoUrl"]
                    captured_count += 1
                    print(f"✅ Updated previews for {app['id']} ({len(result['previewGallery'])} screenshots)")
                else:
                    # Ensure consistent fields exist on unbuilt apps
                    app.setdefault("previewImage", "")
                    app.setdefault("previewGallery", [])
                    app.setdefault("demoUrl", "")
        finally:
            browser.close()

    catalog_text = json.dumps(catalog, ensure_ascii=False, indent=2) + "\n"
    CATALOG_PATH.write_text(catalog_text, encoding="utf-8")
    if DASHBOARD_PUBLIC.exists():
        DASHBOARD_CATALOG_PATH.write_text(catalog_text, encoding="utf-8")

    print(f"\n🎉 Done! Captured real previews for {captured_count} app(s) and updated catalog.json.")


if __name__ == "__main__":
    main()
