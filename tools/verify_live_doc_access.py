#!/usr/bin/env python3
"""배포된 GKEB 홈페이지 — 비회원 자료실 잠금 검증."""
import json
import os
import urllib.request

from playwright.sync_api import sync_playwright

BASE = "https://pungcle33-lab.github.io/gkeb-homepage/?v=20261202i"
OUT = "/workspace/gkeb-doc-access-verify"


def head(url):
    try:
        req = urllib.request.Request(url, method="HEAD")
        with urllib.request.urlopen(req, timeout=15) as r:
            return r.status
    except urllib.error.HTTPError as e:
        return e.code
    except Exception as e:
        return str(e)


def main():
    os.makedirs(OUT, exist_ok=True)
    static = {
        "office pdf 1": "https://pungcle33-lab.github.io/gkeb-homepage/downloads/office/GKEB_%EC%9E%85%ED%9A%8C%EC%83%81%EB%8B%B4%EA%B5%90%EC%9C%A1_QnA%EC%B6%94%EA%B0%80.pdf",
        "office pdf 2": "https://pungcle33-lab.github.io/gkeb-homepage/downloads/office/GKEB_%EC%83%81%EB%8B%B4%EB%A7%A4%EB%89%B4%EC%96%BC_%EC%9A%B4%EC%98%81%EC%A7%84%EC%9A%A9_QnA_%EC%B9%98%ED%8A%B8%EC%8B%9C%ED%8A%B8_A4.pdf",
        "public doc": "https://pungcle33-lab.github.io/gkeb-homepage/downloads/docs/GKEB_%ED%98%91%ED%9A%8C_1%EC%9E%A5_%EC%95%88%EB%82%B4%EC%84%9C.jpg",
    }
    report = {"staticStatus": {k: head(u) for k, u in static.items()}}

    with sync_playwright() as p:
        browser = p.chromium.launch()
        for label, size, mobile in [("desktop", (1440, 1000), False), ("mobile", (390, 844), True)]:
            ctx = browser.new_context(viewport={"width": size[0], "height": size[1]}, device_scale_factor=2,
                                      is_mobile=mobile, has_touch=mobile, locale="ko-KR")
            page = ctx.new_page()
            errors = []
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
            page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
            page.goto(BASE + "#office")
            page.wait_for_load_state("networkidle")
            page.wait_for_timeout(2000)
            report[label] = page.evaluate("""() => {
              const g = document.querySelector('[data-doc-grid="officer"]');
              return {
                text: g ? g.innerText.replace(/\\s+/g,' ').trim() : null,
                cards: g ? g.querySelectorAll('.asset').length : 0,
                downloadButtons: g ? g.querySelectorAll('[data-doc-download]').length : 0,
                links: g ? [...g.querySelectorAll('a')].map(a=>a.getAttribute('href')) : [],
                docTitleVisible: document.body.innerText.includes('입회 상담 교육 Q&A'),
                bodyHasDownload: document.body.innerText.includes('다운로드')
              };
            }""")
            page.screenshot(path=f"{OUT}/배포-비회원-운영자료-{label}.png")
            page.goto(BASE + "#member")
            page.wait_for_load_state("networkidle")
            page.wait_for_timeout(1200)
            report[label]["member"] = page.evaluate("""() => {
              const p = document.querySelector('[data-doc-grid="member"]');
              const m = document.querySelector('[data-doc-grid="member-only"]');
              return {
                publicCards: p ? p.querySelectorAll('.asset').length : 0,
                memberOnlyText: m ? m.innerText.replace(/\\s+/g,' ').trim().slice(0,60) : null,
                memberOnlyCards: m ? m.querySelectorAll('.asset').length : 0
              };
            }""")
            page.screenshot(path=f"{OUT}/배포-비회원-회원자료실-{label}.png")
            report[label]["errors"] = errors
            ctx.close()
        browser.close()
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
