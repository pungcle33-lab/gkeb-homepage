#!/usr/bin/env python3
"""협회 일정 포스터 갤러리 검증 — 로컬(#schedule)에서 데이터·썸네일·라이트박스 확인."""
import os, functools, http.server, socketserver, threading, json

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = "/workspace/gkeb-event-gallery-verify"
PORT = 8793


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
            page.wait_for_timeout(1500)

            info = {}
            info["items"] = page.locator(".sched-item").count()
            info["gallery_items"] = page.locator(".sched-gallery").count()
            info["shot_counts"] = page.locator(".sched-item").evaluate_all(
                "els=>els.map(e=>[e.querySelector('h3')?.innerText||'', e.querySelectorAll('.sched-shot').length])")
            info["texts"] = page.locator(".sched-item").evaluate_all(
                "els=>els.map(e=>e.innerText.replace(/\\n+/g,' | '))")
            # 썸네일이 실제로 로드됐는지
            info["thumb_loaded"] = page.locator(".sched-shot img").evaluate_all(
                "els=>els.map(i=>[i.getAttribute('src'), i.naturalWidth])")

            # 1월 그룹으로 스크롤
            page.evaluate("""() => {
              const g=[...document.querySelectorAll('.sched-group')].find(x=>x.innerText.includes('2027년 1월'));
              if(g) g.scrollIntoView({block:'start'});
            }""")
            page.wait_for_timeout(600)
            page.screenshot(path=f"{OUT}/local-schedule-gallery-{label}.png")

            # 1/24 라이트박스 열기
            lash = page.locator(".sched-item", has_text="속눈썹펌 세미나").first
            lash.locator(".sched-shot").first.click()
            page.wait_for_timeout(800)
            info["lightbox_open"] = page.locator(".evlight:not([hidden])").count()
            info["lightbox_img"] = page.locator(".evlight__img").evaluate("i=>[i.getAttribute('src'), i.naturalWidth]")
            info["lightbox_count"] = page.locator(".evlight__count").inner_text()
            info["lightbox_thumbs"] = page.locator(".evlight__thumb").count()
            page.screenshot(path=f"{OUT}/local-lightbox-{label}.png")
            page.locator(".evlight__nav--next").click()
            page.wait_for_timeout(500)
            info["lightbox_after_next"] = [page.locator(".evlight__count").inner_text(),
                                           page.locator(".evlight__img").get_attribute("src")]
            page.screenshot(path=f"{OUT}/local-lightbox-next-{label}.png")
            page.locator(".evlight__x").click()
            page.wait_for_timeout(400)
            info["lightbox_closed"] = page.locator(".evlight:not([hidden])").count()

            # 광주 6장 확인
            gw = page.locator(".sched-item", has_text="2027 뷰티트렌드 No.1 IN 광주").first
            gw.locator(".sched-shot").nth(5).click()
            page.wait_for_timeout(700)
            info["gwangju_lightbox"] = [page.locator(".evlight__count").inner_text(),
                                        page.locator(".evlight__img").get_attribute("src"),
                                        page.locator(".evlight__img").evaluate("i=>i.naturalWidth")]
            page.screenshot(path=f"{OUT}/local-lightbox-gwangju-{label}.png")
            page.locator(".evlight__x").click()
            page.wait_for_timeout(300)

            info["errors"] = errors
            report[label] = info
            ctx.close()
        browser.close()
    httpd.shutdown()
    print(json.dumps(report, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
