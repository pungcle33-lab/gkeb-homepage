#!/usr/bin/env python3
"""배포된 GKEB #people 화면을 데스크톱·모바일로 캡처해 육안 검수용으로 남긴다."""
import os

from playwright.sync_api import sync_playwright

BASE = "https://pungcle33-lab.github.io/gkeb-homepage/?v=20261202p"
OUT = "/workspace/gkeb-profile-verify"
os.makedirs(OUT, exist_ok=True)


def run():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        # 데스크톱: 그리드를 세 화면에 나눠 캡처
        ctx = browser.new_context(viewport={"width": 1440, "height": 1050}, device_scale_factor=2, locale="ko-KR")
        page = ctx.new_page()
        page.goto(BASE + "#people")
        page.wait_for_load_state("networkidle")
        page.wait_for_timeout(2500)
        top = page.evaluate("document.querySelector('#peopleGrid').getBoundingClientRect().top + scrollY - 140")
        for i, off in enumerate([0, 900, 1800]):
            page.evaluate(f"window.scrollTo(0, {top + off})")
            page.wait_for_timeout(900)
            name = f"clean_desktop_rows{i + 1}.png"
            page.screenshot(path=os.path.join(OUT, name))
            print("saved", name)
        print("cards:", page.locator("#peopleGrid .person-card").count())
        ctx.close()

        # 모바일
        ctx = browser.new_context(
            viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
            locale="ko-KR",
            user_agent=("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 "
                        "(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"),
        )
        page = ctx.new_page()
        page.goto(BASE + "#people")
        page.wait_for_load_state("networkidle")
        page.wait_for_timeout(2500)
        top = page.evaluate("document.querySelector('#peopleGrid').getBoundingClientRect().top + scrollY - 110")
        for i, off in enumerate([0, 1500]):
            page.evaluate(f"window.scrollTo(0, {top + off})")
            page.wait_for_timeout(900)
            name = f"clean_mobile_people{'' if i == 0 else '_2'}.png"
            page.screenshot(path=os.path.join(OUT, name))
            print("saved", name)
        ctx.close()
        browser.close()


if __name__ == "__main__":
    run()
