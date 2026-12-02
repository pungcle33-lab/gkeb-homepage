#!/usr/bin/env python3
"""'협회 정의' 자료의 운영진 전용 전환 검증 (로컬 정적 서버 + Playwright).

- 비회원 / 승인 대기(pending) / 정회원(member) 화면에서 '협회 정의'가
  #office·#member 어디에도 보이지 않고 잠금 안내만 나오는지 확인한다.
- 운영진(officer)·관리자(admin) 화면에서는 카드가 보이고 다운로드 버튼이 있는지 확인한다.
- 기존 정적 경로(downloads/docs/GKEB_협회_정의.pdf)가 로컬에서도 404인지 확인한다.
"""
import json
import os
import threading
import urllib.request
import urllib.error
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = "/workspace/gkeb-def-access-verify"
PORT = 3141
BASE = f"http://localhost:{PORT}"
OLD_STATIC = "/downloads/docs/GKEB_%ED%98%91%ED%9A%8C_%EC%A0%95%EC%9D%98.pdf"


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    handler = partial(Quiet, directory=ROOT)
    httpd = ThreadingHTTPServer(("127.0.0.1", PORT), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


SET_ROLE = """role => {
  window.GKEB_AUTH.currentUser = () => (%s);
  window.dispatchEvent(new CustomEvent('gkeb:authchange', {detail:{role}}));
}"""


def snapshot(page):
    return page.evaluate("""() => {
      const office = document.querySelector('[data-doc-grid="officer"]');
      const pub = document.querySelector('[data-doc-grid="member"]');
      const only = document.querySelector('[data-doc-grid="member-only"]');
      const txt = el => el ? el.innerText.replace(/\\s+/g,' ').trim() : '';
      return {
        officeCards: office ? office.querySelectorAll('.asset').length : 0,
        officeTitles: office ? [...office.querySelectorAll('h3')].map(h=>h.textContent.trim()) : [],
        officeDownloadButtons: office ? office.querySelectorAll('[data-doc-download]').length : 0,
        officeText: txt(office).slice(0, 120),
        publicCards: pub ? [...pub.querySelectorAll('h3')].map(h=>h.textContent.trim()) : [],
        memberOnlyText: txt(only).slice(0, 80),
        memberOnlyCards: only ? only.querySelectorAll('.asset').length : 0,
        bodyHasDefinition: document.body.innerText.includes('협회 정의'),
        badges: [...document.querySelectorAll('[data-perm-badge]')].map(b=>b.textContent.trim()),
        officeLockedHidden: !!document.querySelector('[data-office-locked]')?.hidden
      };
    }""")


def main():
    os.makedirs(OUT, exist_ok=True)
    httpd = serve()
    report = {}
    try:
        try:
            urllib.request.urlopen(f"http://127.0.0.1:{PORT}" + OLD_STATIC, timeout=10)
            report["oldStaticStatus"] = 200
        except urllib.error.HTTPError as e:
            report["oldStaticStatus"] = e.code
        except Exception as e:
            report["oldStaticStatus"] = str(e)

        with sync_playwright() as p:
            browser = p.chromium.launch()
            ctx = browser.new_context(viewport={"width": 1440, "height": 1000},
                                      device_scale_factor=2, locale="ko-KR")
            page = ctx.new_page()
            errors = []
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
            page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))

            page.goto(BASE + "/index.html?v=20261202s#office")
            page.wait_for_load_state("networkidle")
            page.wait_for_timeout(1500)
            report["guest"] = snapshot(page)
            page.screenshot(path=f"{OUT}/01-비회원-운영자료.png")
            page.goto(BASE + "/index.html?v=20261202s#member")
            page.wait_for_load_state("networkidle")
            page.wait_for_timeout(1000)
            report["guest"]["memberPage"] = snapshot(page)
            page.screenshot(path=f"{OUT}/02-비회원-회원자료실.png")

            for role in ("pending", "member", "officer"):
                page.goto(BASE + "/index.html?v=20261202s#office")
                page.wait_for_load_state("networkidle")
                page.evaluate(SET_ROLE % json.dumps({"email": f"{role}@test.local", "name": role, "role": role}))
                page.wait_for_timeout(600)
                report[role] = snapshot(page)
                page.screenshot(path=f"{OUT}/03-{role}-운영자료.png")
                page.goto(BASE + "/index.html?v=20261202s#member")
                page.wait_for_load_state("networkidle")
                page.evaluate(SET_ROLE % json.dumps({"email": f"{role}@test.local", "name": role, "role": role}))
                page.wait_for_timeout(600)
                report[role]["memberPage"] = snapshot(page)
                page.screenshot(path=f"{OUT}/04-{role}-회원자료실.png")

            report["consoleErrors"] = errors
            ctx.close()
            browser.close()
    finally:
        httpd.shutdown()
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
