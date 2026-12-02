#!/usr/bin/env python3
"""배포된 GKEB 홈페이지 — 1/17·1/24 일정(장소·시간·링크·포스터 갤러리) 검증."""
import os, json
from playwright.sync_api import sync_playwright

BASE = "https://pungcle33-lab.github.io/gkeb-homepage/?v=20261202g"
OUT = "/workspace/gkeb-schedule-verify"


def main():
    os.makedirs(OUT, exist_ok=True)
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
            page.goto(BASE + "#schedule")
            page.wait_for_load_state("networkidle")
            page.wait_for_timeout(2500)

            info = {}
            info["items"] = page.locator(".sched-item").count()
            info["jan_items"] = page.locator(".sched-item").evaluate_all(
                "els=>els.filter(e=>e.innerText.includes('01.17')||e.innerText.includes('01.24'))"
                ".map(e=>e.innerText.replace(/\\n+/g,' | '))")
            info["links"] = page.locator(".sched-link").evaluate_all("els=>els.map(a=>a.href)")
            info["shot_counts"] = page.locator(".sched-item").evaluate_all(
                "els=>els.map(e=>[e.querySelector('h3')?.innerText||'', e.querySelectorAll('.sched-shot').length])")
            info["thumb_srcs"] = page.locator(".sched-shot img").evaluate_all(
                "els=>els.map(i=>[i.getAttribute('src'), i.naturalWidth])")

            page.evaluate("""() => {
              const g=[...document.querySelectorAll('.sched-group')].find(x=>x.innerText.includes('2027년 1월'));
              if(g) g.scrollIntoView({block:'start'});
            }""")
            page.wait_for_timeout(800)
            page.screenshot(path=f"{OUT}/배포-일정-포스터-{label}.png")

            lash = page.locator(".sched-item", has_text="속눈썹펌 세미나").first
            lash.locator(".sched-shot").first.click()
            page.wait_for_timeout(900)
            info["lightbox"] = [page.locator(".evlight:not([hidden])").count(),
                                page.locator(".evlight__count").inner_text(),
                                page.locator(".evlight__img").evaluate("i=>[i.getAttribute('src'), i.naturalWidth]")]
            page.screenshot(path=f"{OUT}/배포-라이트박스-{label}.png")
            page.locator(".evlight__nav--next").click()
            page.wait_for_timeout(600)
            info["lightbox_next"] = [page.locator(".evlight__count").inner_text(),
                                     page.locator(".evlight__img").get_attribute("src")]
            page.locator(".evlight__x").click()
            page.wait_for_timeout(400)
            info["lightbox_closed"] = page.locator(".evlight:not([hidden])").count()

            gw = page.locator(".sched-item", has_text="2027 뷰티트렌드 No.1 IN 광주").first
            gw.locator(".sched-shot").nth(0).click()
            page.wait_for_timeout(900)
            info["gwangju_lightbox"] = [page.locator(".evlight__count").inner_text(),
                                        page.locator(".evlight__img").evaluate("i=>i.naturalWidth")]
            page.screenshot(path=f"{OUT}/배포-라이트박스-광주-{label}.png")
            page.locator(".evlight__x").click()
            page.wait_for_timeout(300)

            info["errors"] = errors
            report[label] = info
            ctx.close()
        browser.close()
    print(json.dumps(report, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
