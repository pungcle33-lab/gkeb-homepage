#!/usr/bin/env python3
"""협회 일정(#schedule) 로컬 검증 — 렌더 수, 필터 동작, 콘솔 오류, 스크린샷."""
import os, functools, http.server, socketserver, threading, json

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = "/workspace/gkeb-schedule-verify"
PORT = 8791


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    handler = functools.partial(Quiet, directory=ROOT)
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def main():
    from playwright.sync_api import sync_playwright
    os.makedirs(OUT, exist_ok=True)
    httpd = serve()
    report = {}
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for label, size, mobile in [("desktop", (1440, 1000), False), ("mobile", (390, 844), True)]:
            ctx = browser.new_context(viewport={"width": size[0], "height": size[1]},
                                      device_scale_factor=2, is_mobile=mobile, has_touch=mobile,
                                      locale="ko-KR")
            page = ctx.new_page()
            errors = []
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
            page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))

            page.goto(f"http://127.0.0.1:{PORT}/index.html#schedule")
            page.wait_for_load_state("networkidle")
            page.wait_for_timeout(1200)

            info = {}
            info["items"] = page.locator(".sched-item").count()
            info["groups"] = page.locator(".sched-group").count()
            info["count_text"] = page.locator("#schedCount").inner_text()
            info["cat_chips"] = page.locator("#schedCats .chip").all_inner_texts()
            info["month_chips"] = page.locator("#schedMonths .chip").all_inner_texts()
            info["tabs"] = page.locator("#schedTabs .sched-tab").all_inner_texts()
            info["links"] = page.locator(".sched-link").evaluate_all("els=>els.map(a=>a.href)")
            info["first_item"] = page.locator(".sched-item").first.inner_text()

            page.screenshot(path=f"{OUT}/schedule-{label}-top.png")

            # 분류 필터: 포럼
            page.locator('#schedCats .chip', has_text="포럼").first.click()
            page.wait_for_timeout(400)
            info["after_forum"] = (page.locator(".sched-item").count(), page.locator("#schedCount").inner_text())
            page.screenshot(path=f"{OUT}/schedule-{label}-filter-forum.png")

            # 전체 복귀 후 월 필터
            page.locator('#schedCats .chip', has_text="전체").first.click()
            page.wait_for_timeout(300)
            page.locator('#schedMonths .chip', has_text="2027년 1월").first.click()
            page.wait_for_timeout(400)
            info["after_month_2027_01"] = (page.locator(".sched-item").count(), page.locator("#schedCount").inner_text())

            # 지난 일정 탭
            page.locator('#schedMonths .chip', has_text="전체 기간").first.click()
            page.wait_for_timeout(200)
            page.locator('[data-sched-tab="past"]').click()
            page.wait_for_timeout(400)
            info["past"] = (page.locator(".sched-item").count(), page.locator("#schedEmpty").is_visible(),
                            page.locator("#schedEmpty").inner_text())
            page.locator('[data-sched-tab="upcoming"]').click()
            page.wait_for_timeout(300)

            # 홈 일정 카드
            page.goto(f"http://127.0.0.1:{PORT}/index.html#home")
            page.wait_for_load_state("networkidle")
            page.wait_for_timeout(1200)
            info["home_cards"] = page.locator(".hschedule__card").count()
            info["home_first"] = page.locator(".hschedule__card").first.inner_text() if info["home_cards"] else ""
            page.screenshot(path=f"{OUT}/home-{label}-schedule.png", full_page=False)

            info["console_errors"] = errors
            report[label] = info
            ctx.close()
        browser.close()
    httpd.shutdown()
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
