#!/usr/bin/env python3
"""GKEB v2 시안 스크린샷 생성.

로컬 HTTP 서버를 띄우고 Playwright(Chromium)로 데스크톱·모바일 화면을 캡처한다.
실행:
  LD_LIBRARY_PATH=/workspace/syslibs/usr/lib/x86_64-linux-gnu \
  python3 gkeb-site-v2/tools/shot.py
"""
import os
import functools
import http.server
import socketserver
import threading

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8778


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    handler = functools.partial(Quiet, directory=ROOT)
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


# 파일명, 해시, 뷰포트, 전체페이지, 대기(ms), 실행할 JS
SHOTS = [
    ("preview_desktop_hero.png", "#home", (1440, 900), False, 1400, ""),
    ("previews/desktop_home_full.png", "#home", (1440, 900), True, 1400, ""),
    ("preview_mobile_hero.png", "#home", (390, 844), False, 1400, ""),
    ("preview_people.png", "#people", (1440, 1500), False, 1500,
     "window.scrollTo(0, document.querySelector('#peopleGrid').getBoundingClientRect().top + scrollY - 150)"),
    ("previews/people_org.png", "#people", (1440, 1300), False, 1500, ""),
    ("previews/people_grid.png", "#people", (1440, 1180), False, 1500,
     "window.scrollTo(0, document.querySelector('.org').getBoundingClientRect().top + scrollY - 110)"),
    ("previews/people_new_members.png", "#people", (1440, 1180), False, 1600,
     "[...document.querySelectorAll('#personChips .chip')].find(b=>b.textContent.includes('지부·지회')).click();"
     "window.scrollTo(0, document.querySelector('#personChips').getBoundingClientRect().top + scrollY - 120)"),
    ("previews/mobile_people.png", "#people", (390, 844), False, 1600,
     "window.scrollTo(0, document.querySelector('#peopleGrid').getBoundingClientRect().top + scrollY - 120)"),
    ("previews/mobile_people_full.png", "#people", (390, 844), True, 1600, ""),
    ("preview_auth.png", "#account", (1440, 1000), False, 1200, ""),
    ("previews/mobile_auth.png", "#account", (390, 844), False, 1200, ""),
    ("previews/desktop_education.png", "#education", (1440, 1000), False, 1400, ""),
    ("previews/desktop_join.png", "#join", (1440, 1000), False, 1000, ""),
    ("previews/desktop_about.png", "#about", (1440, 1000), False, 1000, ""),
    ("previews/mobile_home_full.png", "#home", (390, 844), True, 1400, ""),
    ("preview_resources.png", "#member", (1440, 1920), False, 1600, ""),
    ("previews/resources_logos.png", "#member", (1440, 1100), False, 1600,
     "window.scrollTo(0, document.querySelector('#brand').getBoundingClientRect().top + scrollY - 90)"),
    ("previews/resources_office.png", "#office", (1440, 1400), False, 1400, ""),
    ("previews/resources_logo_modal.png", "#member", (1440, 1000), False, 1600,
     "document.querySelector('#member [data-logo-grid] .logo-card:nth-child(4) .logo-card__preview').click()"),
    ("previews/desktop_office.png", "#office", (1440, 1000), False, 1000, ""),
    ("previews/desktop_faq.png", "#faq", (1440, 1000), False, 1000, ""),
    ("previews/people_modal.png", "#people", (1440, 1000), False, 1400,
     "document.querySelector('[data-person=\"신진영\"]').click()"),
    ("previews/course_modal.png", "#education", (1440, 1000), False, 1600,
     "document.querySelector('[data-course]').click()"),
    ("previews/account_member.png", "#account", (1440, 1100), False, 1200,
     "(async()=>{const f=document.querySelector('#authForm');f.email.value='jueun@example.com';f.password.value='gkeb2026';f.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));})()"),
    ("previews/mobile_education.png", "#education", (390, 844), False, 1400, ""),
    ("previews/mobile_resources.png", "#member", (390, 844), False, 1600,
     "window.scrollTo(0, document.querySelector('#brand').getBoundingClientRect().top + scrollY - 80)"),
]


def main():
    from playwright.sync_api import sync_playwright
    httpd = serve()
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for name, hash_, size, full, wait, js in SHOTS:
            mobile = size[0] < 600
            ctx = browser.new_context(
                viewport={"width": size[0], "height": size[1]},
                device_scale_factor=2 if not full else 1,
                is_mobile=mobile, has_touch=mobile,
                user_agent=("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 "
                            "(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1") if mobile else None,
                locale="ko-KR",
            )
            page = ctx.new_page()
            page.goto(f"http://127.0.0.1:{PORT}/index.html{hash_}")
            page.wait_for_load_state("networkidle")
            page.wait_for_timeout(wait)
            if js:
                page.evaluate(js)
                page.wait_for_timeout(500)
            path = os.path.join(ROOT, name)
            os.makedirs(os.path.dirname(path), exist_ok=True)
            page.screenshot(path=path, full_page=full)
            print("saved", name)
            ctx.close()
        browser.close()
    httpd.shutdown()


if __name__ == "__main__":
    main()
