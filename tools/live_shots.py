#!/usr/bin/env python3
"""배포된 GKEB 홈페이지 협회 일정 화면 캡처 (데스크톱·모바일)."""
import os
from playwright.sync_api import sync_playwright

BASE = "https://pungcle33-lab.github.io/gkeb-homepage/?v=20261202e"
OUT = "/workspace/gkeb-schedule-verify"
os.makedirs(OUT, exist_ok=True)


def run():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        shots = [
            ("배포-일정-데스크톱.png", "#schedule", (1440, 1050), False, False),
            ("배포-일정-2027-데스크톱.png", "#schedule", (1440, 1050), False, True),
            ("배포-일정-모바일.png", "#schedule", (390, 844), True, False),
            ("배포-일정-모바일-전체.png", "#schedule", (390, 844), True, True),
            ("배포-홈-다가오는일정.png", "#home", (1440, 1000), False, False),
            ("배포-홈-다가오는일정-모바일.png", "#home", (390, 844), True, False),
            ("배포-일정-지난일정-탭.png", "#schedule", (1440, 900), False, False),
        ]
        for name, hash_, size, mobile, scroll in shots:
            ctx = browser.new_context(
                viewport={"width": size[0], "height": size[1]},
                device_scale_factor=2, is_mobile=mobile, has_touch=mobile,
                locale="ko-KR",
                user_agent=("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 "
                            "(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1") if mobile else None,
            )
            page = ctx.new_page()
            page.goto(BASE + hash_)
            page.wait_for_load_state("networkidle")
            page.wait_for_timeout(1500)
            if hash_ == "#schedule" and scroll:
                page.evaluate("window.scrollTo(0, document.querySelectorAll('.sched-group')[1].getBoundingClientRect().top + scrollY - 90)")
                page.wait_for_timeout(500)
            if hash_ == "#home":
                page.evaluate("window.scrollTo(0, document.querySelector('.hschedule').getBoundingClientRect().top + scrollY - 70)")
                page.wait_for_timeout(500)
            if name.endswith("지난일정-탭.png"):
                page.locator('[data-sched-tab="past"]').click()
                page.wait_for_timeout(600)
            page.screenshot(path=os.path.join(OUT, name), full_page=name.endswith("전체.png"))
            print("saved", name, "| items:", page.locator(".sched-item").count(),
                  "| count:", page.locator("#schedCount").inner_text() if page.locator("#schedCount").count() else "-")
            ctx.close()
        browser.close()


if __name__ == "__main__":
    run()
