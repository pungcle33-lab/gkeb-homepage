#!/usr/bin/env python3
"""GKEB 홈페이지 시안용 인물 사진 크롭 생성 스크립트.

- 새로 받은 포스터 이미지 9장: 얼굴 중심(4:5)으로 잘라내고, 포스터의 흰색 안내문구가
  카드 왼쪽에 남지 않도록 흰색/무채색 글자만 골라 인페인팅으로 지운다.
- 박진언 이사: 세로 배너(IMG_5005)에서 인물 얼굴 부분만 잘라낸다.
- 기존 프로필 19장: PEOPLE.md 의 크롭 좌표를 그대로 사용한다.

실행: python3 gkeb-site-v2/tools/build_profiles.py   (워크스페이스 루트에서)
결과: gkeb-site-v2/profiles/profile-<이름>.jpg  (480x600, 4:5)
"""
import os
import numpy as np
import cv2
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, 'attachments', '2026-12-02')
OLD = os.path.join(ROOT, 'gkeb-site', 'profiles')
OUT = os.path.join(ROOT, 'gkeb-site-v2', 'profiles')
os.makedirs(OUT, exist_ok=True)

# 이름, 파일, 얼굴중심 x(비율), 머리끝 y(비율), 턱 y(비율)
POSTERS = [
    ('박미서', 'IMG_4997-c6f7eacb544b4597b0bb371323719c44.jpg', 0.705, 0.045, 0.185),
    ('신유미', 'IMG_4999-b47093e40d6b443caeabc25bd1d57937.jpg', 0.705, 0.040, 0.185),
    ('김나영', 'IMG_5001-13142d0b8f034ddb81a4c46443320729.jpg', 0.715, 0.045, 0.185),
    ('임주아', 'IMG_5002-c6b1e1584ecd45bc815d26cb53ad17df.jpg', 0.760, 0.040, 0.175),
    ('전세희', 'IMG_5003-d8f7681eb4054c7ba38f877c9f487862.jpg', 0.700, 0.045, 0.190),
    ('전소래', 'IMG_5004-ce4ef78b08ba435eb74fe8ab7b6bccab.jpg', 0.705, 0.040, 0.190),
    ('윤안나', 'IMG_5006-7d4c880a85074db9b0e3abcb4ed36ad6.jpg', 0.720, 0.040, 0.190),
    ('이다늬', 'IMG_5007-2181cf92a056474f927f5b53f1f72856.jpg', 0.735, 0.045, 0.190),
    ('정수연', 'IMG_5008-0ae488c7d47b4701bd70875d705fcae5.jpg', 0.700, 0.045, 0.190),
]

# PEOPLE.md 의 기존 프로필 크롭 좌표 (x, y, w, h)
EXISTING = {
    '박은주': ('4984.jpeg', (620, 150, 400, 500)), '임성희': ('4985.jpeg', (670, 140, 400, 500)),
    '김현주': ('4986.jpeg', (650, 130, 400, 500)), '이연우': ('4987.jpeg', (670, 150, 400, 500)),
    '이숙경': ('4991.jpeg', (680, 100, 400, 500)), '전혜숙': ('4992.jpeg', (650, 130, 400, 500)),
    '이민희': ('4993.jpeg', (650, 140, 400, 500)), '신진영': ('4994.jpeg', (680, 70, 440, 550)),
    '원미경': ('4995.jpeg', (680, 70, 440, 550)), '임시아': ('4996.jpeg', (690, 70, 440, 550)),
    '이옥경': ('4971.jpeg', (650, 130, 400, 500)), '이윤나': ('4972.jpeg', (670, 120, 400, 500)),
    '조은영': ('4973.jpeg', (670, 120, 400, 500)), '최윤창': ('4974.jpeg', (670, 120, 400, 500)),
    '곽서진': ('4975.jpeg', (650, 120, 400, 500)), '안지영': ('4977.jpeg', (690, 120, 420, 525)),
    '이화용': ('4978.jpeg', (730, 130, 440, 550)), '이도경': ('4979.jpeg', (650, 120, 400, 500)),
    '배지윤': ('4980.jpeg', (650, 100, 420, 525)),
}


def erase_poster_text(arr):
    """카드 왼쪽에 남는 흰색 안내문구만 골라 지운다(살색은 건드리지 않도록 무채색 조건)."""
    h, w = arr.shape[:2]
    gray = cv2.cvtColor(arr, cv2.COLOR_RGB2GRAY)
    mx = arr.max(2).astype(np.int16)
    mn = arr.min(2).astype(np.int16)
    mask = ((gray > 148) & ((mx - mn) < 32)).astype(np.uint8) * 255
    zone = np.zeros((h, w), np.uint8)
    zone[:int(h * 0.95), :int(w * 0.34)] = 255          # 왼쪽 띠에서만
    mask = cv2.bitwise_and(mask, zone)
    if mask.sum() == 0:
        return arr
    binm = cv2.dilate(mask, np.ones((7, 7), np.uint8), iterations=2)
    inp = cv2.inpaint(arr, binm, 6, cv2.INPAINT_TELEA)
    alpha = cv2.GaussianBlur(binm.astype(np.float32) / 255, (0, 0), 6)
    alpha = np.clip(alpha * 1.7, 0, 1)[..., None]
    return np.clip(inp * alpha + arr * (1 - alpha), 0, 255).astype(np.uint8)


def clean_corner(img, x_frac=0.22, y_frac=0.30, thresh=125, chroma=36, dilate=7, blur=5, mix=1.7):
    """카드 좌상단에 남은 포스터 흰색 글자(예: 'uty', '다.')를 인페인팅으로 지운다.

    무채색이면서 밝은 픽셀만 대상으로 하므로 살색·머리카락은 건드리지 않는다.
    """
    arr = np.array(img)
    h, w = arr.shape[:2]
    roi = arr[0:int(h * y_frac), 0:int(w * x_frac)].copy()
    gray = cv2.cvtColor(roi, cv2.COLOR_RGB2GRAY)
    mx = roi.max(2).astype(np.int16)
    mn = roi.min(2).astype(np.int16)
    mask = ((gray > thresh) & ((mx - mn) < chroma)).astype(np.uint8) * 255
    if mask.sum() == 0:
        return img
    binm = cv2.dilate(mask, np.ones((dilate, dilate), np.uint8), iterations=2)
    inp = cv2.inpaint(roi, binm, 5, cv2.INPAINT_TELEA)
    alpha = cv2.GaussianBlur(binm.astype(np.float32) / 255, (0, 0), blur)
    alpha = np.clip(alpha * mix, 0, 1)[..., None]
    arr[0:int(h * y_frac), 0:int(w * x_frac)] = np.clip(inp * alpha + roi * (1 - alpha), 0, 255)
    return Image.fromarray(arr)


def edge_scrim(img, width=0.17, color=(7, 16, 12), power=1.25):
    """카드 왼쪽 가장자리에 얇은 그림자를 넣는다.

    포스터 원본에서 지워지지 않은 골드 레터링 조각을 카드 크기에서 보이지 않게 하고,
    인물 카드 전체에 같은 톤의 여백을 만든다.
    """
    arr = np.array(img).astype(np.float32)
    h, w = arr.shape[:2]
    xs = np.arange(w) / w
    left = np.clip((width - xs) / width, 0, 1) ** power
    top_h = 0.06
    ys = np.arange(h) / h
    top = np.clip((top_h - ys) / top_h, 0, 1) ** 1.4 * 0.85
    a = np.maximum(left[None, :], top[:, None])[..., None]
    c = np.array(color, dtype=np.float32)[None, None, :]
    out = arr * (1 - a) + c * a
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))


def save(img, name, clean=True):
    img = img.resize((480, 600), Image.LANCZOS)
    if clean:
        img = clean_corner(img)
        img = edge_scrim(img)
    img.save(os.path.join(OUT, f'profile-{name}.jpg'), quality=90, optimize=True)


def poster_crop(name, fname, cx, top_pct, chin_pct, zoom=2.45, headroom=0.22):
    im = Image.open(os.path.join(SRC, fname)).convert('RGB')
    W, H = im.size
    head = (chin_pct - top_pct) * H
    ch = int(head * zoom)
    cw = int(ch * 0.8)
    top = int(top_pct * H - headroom * head)
    left = int(cx * W - cw / 2)
    left = max(0, min(left, W - cw))
    top = max(0, min(top, H - ch))
    crop = im.crop((left, top, left + cw, top + ch)).resize((640, 800), Image.LANCZOS)
    return Image.fromarray(erase_poster_text(np.array(crop)))


def main():
    for name, fname, cx, t, c in POSTERS:
        save(poster_crop(name, fname, cx, t, c), name)

    # 박진언 — 세로 배너 안의 작은 인물 사진만 크롭
    im = Image.open(os.path.join(SRC, 'IMG_5005-58636d84ee824e4d820a701d93ce423f.jpg')).convert('RGB')
    save(im.crop((27, 571, 262, 865)), '박진언')

    for name, (fname, (x, y, w, h)) in EXISTING.items():
        im = Image.open(os.path.join(OLD, fname)).convert('RGB')
        save(im.crop((x, y, x + w, y + h)), name)

    print('profiles:', len(os.listdir(OUT)))


if __name__ == '__main__':
    main()
