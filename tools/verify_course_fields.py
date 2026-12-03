#!/usr/bin/env python3
"""교육과정 분야 재편 검증 — 소묘 분야 신설 / 박은주 왁싱 제외.

로컬 서버로 띄운 사이트(또는 배포 URL)에서 필터 칩·카드·숫자를 확인한다.
실행:
  python3 gkeb-site-v2/tools/verify_course_fields.py            # 로컬
  python3 gkeb-site-v2/tools/verify_course_fields.py --live     # 배포
"""
import functools
import http.server
import json
import os
import socketserver
import sys
import threading

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8791
LIVE = "https://pungcle33-lab.github.io/gkeb-homepage/"
OUT = "/workspace/gkeb-course-fields-verify"
CACHE = "20261203c"


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    handler = functools.partial(Quiet, directory=ROOT)
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def check_live(data):
    assert len(data) == 96, f"과정 수 {len(data)}"
    cats = {}
    for c in data:
        cats[c["category"]] = cats.get(c["category"], 0) + 1
    assert cats.get("소묘") == 5, f"소묘 {cats.get('소묘')}"
    assert cats.get("PMU · 반영구") == 27, f"PMU {cats.get('PMU · 반영구')}"
    assert cats.get("왁싱") == 3, f"왁싱 {cats.get('왁싱')}"
    assert cats.get("마케팅 · 경영") == 5, f"마케팅 {cats.get('마케팅 · 경영')}"
    assert not any(c["instructor"] == "박은주" and c["category"] == "왁싱" for c in data), "박은주 왁싱 남음"
    titles = [c["title"] for c in data if c["category"] == "소묘"]
    assert "고무판 머신 소묘" in titles, "고무판 머신 소묘 없음"
    print("소묘 과정:", titles)
    mk = [c for c in data if c["category"] == "마케팅 · 경영"]
    new = [c for c in mk if c["title"] == "시술자에서 강사로 · 강의 마스터 클래스"]
    assert new, "강의 마스터 클래스 없음"
    assert new[0]["instructor"] == "이주은", f"강사 {new[0]['instructor']}"
    assert new[0]["image"] == "assets/courses/c97.jpg", f"이미지 {new[0]['image']}"
    assert "주 1회 · 4시간 / 3주 과정" in new[0]["curriculum"], "3주 과정 표기 없음"
    assert "스피치 · 교재 제작 · 강의 홍보 올인원" in new[0]["goal"], "부제 없음"
    print("마케팅 과정:", [c["title"] for c in mk])


def shoot(page, base, mobile=False, tag=""):
    page.goto(base + "#education")
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1200)
    chips = page.locator("#courseChips .chip")
    chip_texts = [chips.nth(i).inner_text().replace("\n", " ") for i in range(chips.count())]
    print(f"[{tag}] 결과줄:", page.locator("#courseCount").inner_text(), "| 칩:", " / ".join(chip_texts))
    assert page.locator("#courseCount").inner_text().strip() == "96", "결과줄 96 아님"
    assert any(t.startswith("소묘") for t in chip_texts), "소묘 칩 없음"
    # 왁싱 필터 → 박은주 하드 왁싱 없어야 함
    page.locator('#courseChips .chip', has_text="왁싱").first.click()
    page.wait_for_timeout(500)
    wa = page.locator("#courseGrid .course").all_inner_texts()
    print(f"[{tag}] 왁싱 카드:", [w.split("\n")[1] if "\n" in w else w for w in wa])
    assert len(wa) == 3, f"왁싱 카드 {len(wa)}개"
    assert not any("하드 왁싱" in w for w in wa), "하드 왁싱 카드 남음"
    page.screenshot(path=os.path.join(OUT, f"{tag}-왁싱.png"))
    # 소묘 필터
    page.locator('#courseChips .chip', has_text="소묘").first.click()
    page.wait_for_timeout(500)
    so = page.locator("#courseGrid .course")
    assert so.count() == 5, f"소묘 카드 {so.count()}개"
    print(f"[{tag}] 소묘 카드:", [t.replace("\n", " / ")[:80] for t in so.all_inner_texts()])
    assert page.locator("#courseFilterLabel").inner_text().strip() == "· 소묘"
    so.first.scroll_into_view_if_needed()
    page.wait_for_timeout(400)
    page.screenshot(path=os.path.join(OUT, f"{tag}-소묘.png"))
    # 상세 모달 (첫 소묘 과정)
    so.first.click()
    page.wait_for_timeout(700)
    modal = page.locator(".modal-course").inner_text()
    print(f"[{tag}] 모달:", modal.replace("\n", " / ")[:120])
    assert "소묘" in page.locator(".modal-course .cat").inner_text(), "모달 분야 표기"
    page.screenshot(path=os.path.join(OUT, f"{tag}-소묘-모달.png"))
    page.keyboard.press("Escape")
    page.wait_for_timeout(400)
    # 마케팅 · 경영 필터 → 새 강의 마스터 클래스 카드
    page.locator('#courseChips .chip', has_text="마케팅 · 경영").first.click()
    page.wait_for_timeout(500)
    mk = page.locator('#courseGrid .course')
    mk_texts = [t.replace("\n", " / ") for t in mk.all_inner_texts()]
    print(f"[{tag}] 마케팅 카드:", [t[:70] for t in mk_texts])
    assert mk.count() == 5, f"마케팅 카드 {mk.count()}개"
    assert any("시술자에서 강사로" in t for t in mk_texts), "강의 마스터 클래스 카드 없음"
    card = page.locator("#courseGrid .course", has_text="시술자에서 강사로").first
    card.scroll_into_view_if_needed()
    page.wait_for_timeout(400)
    page.screenshot(path=os.path.join(OUT, f"{tag}-마케팅-카드.png"))
    card.click()
    page.wait_for_timeout(700)
    modal = page.locator(".modal-course").inner_text()
    print(f"[{tag}] 강의 모달:", modal.replace("\n", " / ")[:160])
    assert "강의 마스터 클래스" in modal, "모달 제목"
    assert "주 1회 · 4시간 / 3주 과정" in modal, "모달 3주 과정 표기"
    assert "3주차 — 강의 홍보·모객" in modal, "모달 3주차 항목"
    page.screenshot(path=os.path.join(OUT, f"{tag}-강의-모달.png"))
    page.keyboard.press("Escape")
    page.wait_for_timeout(400)
    # 홈 분야 목록에 소묘
    page.goto(base + "#home")
    page.wait_for_timeout(1500)
    fields = page.locator("#homeFields .field-row__name").all_inner_texts()
    print(f"[{tag}] 홈 분야:", fields)
    assert "소묘" in fields, "홈 분야 목록에 소묘 없음"
    assert len(fields) == 15, f"홈 분야 {len(fields)}개"
    page.locator("#homeFields").scroll_into_view_if_needed()
    page.wait_for_timeout(400)
    page.screenshot(path=os.path.join(OUT, f"{tag}-홈-분야.png"))


def run():
    os.makedirs(OUT, exist_ok=True)
    data = json.load(open(os.path.join(ROOT, "data/courses.json")))
    check_live(data)
    base = LIVE + f"?v={CACHE}" if "--live" in sys.argv else f"http://127.0.0.1:{PORT}/"
    tag = "배포" if "--live" in sys.argv else "로컬"
    if "--live" not in sys.argv:
        serve()
    with sync_playwright() as p:
        b = p.chromium.launch()
        for label, size, mobile in [("데스크톱", (1440, 1100), False), ("모바일", (390, 844), True)]:
            ctx = b.new_context(
                viewport={"width": size[0], "height": size[1]},
                device_scale_factor=2, is_mobile=mobile, has_touch=mobile, locale="ko-KR",
                user_agent=("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 "
                            "(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1") if mobile else None,
            )
            page = ctx.new_page()
            shoot(page, base, mobile, f"{tag}-{label}")
            ctx.close()
        b.close()
    print("OK")


if __name__ == "__main__":
    run()
