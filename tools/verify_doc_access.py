#!/usr/bin/env python3
"""자료실 접근 권한 검증 (로컬 정적 서버 + Playwright).

- 비회원 / 승인 대기(pending) / 정회원(member) / 운영진(officer) 화면에서
  운영진 자료 카드·다운로드 링크가 노출되는지 확인한다.
- 신청 폼의 희망 회원 유형 선택지에 이사·총괄이사·전무가 있는지 확인한다.
"""
import json
import os
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = "/workspace/gkeb-doc-access-verify"
PORT = 3123
BASE = f"http://localhost:{PORT}"


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    handler = partial(Quiet, directory=ROOT)
    httpd = ThreadingHTTPServer(("127.0.0.1", PORT), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


SET_ROLE = """role => {
  const base = window.GKEB_AUTH.currentUser() || {};
  window.GKEB_AUTH.currentUser = () => (%s);
  window.dispatchEvent(new CustomEvent('gkeb:authchange', {detail:{role}}));
}"""


def snapshot(page):
    return page.evaluate("""() => {
      const officeGrid = document.querySelector('[data-doc-grid="officer"]');
      const memberGrid = document.querySelector('[data-doc-grid="member"]');
      const memberOnly = document.querySelector('[data-doc-grid="member-only"]');
      const txt = el => el ? el.innerText.replace(/\\s+/g,' ').trim() : '';
      return {
        officeText: txt(officeGrid),
        officeCards: officeGrid ? officeGrid.querySelectorAll('.asset').length : 0,
        officeDownloadButtons: officeGrid ? officeGrid.querySelectorAll('[data-doc-download]').length : 0,
        officeStaticLinks: officeGrid ? [...officeGrid.querySelectorAll('a')].map(a=>a.getAttribute('href')).filter(h=>h && h.includes('downloads/office')) : [],
        memberCards: memberGrid ? memberGrid.querySelectorAll('.asset').length : 0,
        memberOnlyText: txt(memberOnly),
        memberOnlyCards: memberOnly ? memberOnly.querySelectorAll('.asset').length : 0,
        bodyHasOfficerDocTitle: document.body.innerText.includes('입회 상담 교육 Q&A'),
        officeLockedSectionHidden: !!document.querySelector('[data-office-locked]')?.hidden,
        badges: [...document.querySelectorAll('[data-perm-badge]')].map(b=>b.textContent.trim())
      };
    }""")


def main():
    os.makedirs(OUT, exist_ok=True)
    httpd = serve()
    report = {}
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            ctx = browser.new_context(viewport={"width": 1440, "height": 1000}, device_scale_factor=2, locale="ko-KR")
            page = ctx.new_page()
            errors = []
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
            page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))

            page.goto(BASE + "/index.html#office")
            page.wait_for_load_state("networkidle")
            page.wait_for_timeout(1200)
            report["guest"] = snapshot(page)
            page.screenshot(path=f"{OUT}/01-비회원-운영자료.png", full_page=False)

            for role in ("pending", "member", "officer", "admin"):
                page.evaluate(SET_ROLE % json.dumps({"email": f"{role}@test.local", "name": role, "role": role}))
                page.wait_for_timeout(400)
                report[role] = snapshot(page)
                page.screenshot(path=f"{OUT}/02-{role}-운영자료.png")

            # 신청 폼 선택지 (로그인 상태 대시보드)
            page.goto(BASE + "/index.html#account")
            page.wait_for_load_state("networkidle")
            page.evaluate(SET_ROLE % json.dumps({"email": "member@test.local", "name": "테스트", "role": "member"}))
            page.evaluate("window.GKEB_AUTH.render()")
            page.wait_for_timeout(600)
            report["memberTypes"] = page.evaluate("""() => {
              const sel = document.querySelector('#ap-type');
              return sel ? [...sel.options].map(o => o.textContent) : null;
            }""")
            page.screenshot(path=f"{OUT}/03-신청폼-회원유형.png")

            report["consoleErrors"] = errors
            ctx.close()
            browser.close()
    finally:
        httpd.shutdown()
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
