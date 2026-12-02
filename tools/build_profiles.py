#!/usr/bin/env python3
"""GKEB 홈페이지 운영진 프로필 사진 생성 (v2 — 흉상 크롭).

포스터 원본에서 머리 위 여백과 목·어깨가 보이는 4:5 흉상(480×600)을 만든다.
- 좌표는 tools/profile_crops.json 에 고정 (한 번 잡아 둔 크롭 박스).
- 포스터 왼쪽 안내문구(2026 GKEB BEAUTY TECHNICAL FORUM 등)가 크롭에 남는
  경우에는 인페인팅으로 지우고, 왼쪽 가장자리에 얇은 비네트를 준다.
- 이전 버전(얼굴 클로즈업)은 tools/build_profiles_v1.py 참고.

실행: python3 gkeb-site-v2/tools/build_profiles.py   (워크스페이스 루트에서)
결과: gkeb-site-v2/profiles/profile-<이름>.jpg (480×600)
"""
import json
import os

import numpy as np
import cv2
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.dirname(HERE)
ROOT = os.path.dirname(SITE)
OUT = os.path.join(SITE, 'profiles')
CANVAS = (720, 900)
FINAL = (480, 600)


def inpaint_text(img, x_frac=0.66, y_frac=0.85):
    """안내문구(밝은 글자) 흔적을 인페인팅으로 지운다."""
    h, w = img.shape[:2]
    g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    bg = cv2.medianBlur(g, 51)
    diff = cv2.absdiff(g, bg)
    mask = ((diff > 13) & (g > 90)).astype(np.uint8)
    mask[:, int(w * x_frac):] = 0
    mask[int(h * y_frac):, :] = 0
    n, lab, stats, _ = cv2.connectedComponentsWithStats(mask, 8)
    keep = np.zeros_like(mask)
    for i in range(1, n):
        x, y, bw, bh, area = stats[i]
        if area > 15000 or (x + bw) > int(w * (x_frac - 0.02)):
            continue
        keep[lab == i] = 1
    if keep.sum() == 0:
        return img
    keep = cv2.dilate(keep, np.ones((7, 7), np.uint8), iterations=2)
    out = cv2.inpaint(img, keep * 255, 8, cv2.INPAINT_TELEA)
    soft = cv2.GaussianBlur(keep * 255, (0, 0), 6).astype(np.float32)[..., None] / 255
    return np.clip(out * soft + img * (1 - soft), 0, 255).astype(np.uint8)


def edge_vignette(img, width=0.10, color=(10, 14, 13), power=1.5):
    """왼쪽 가장자리를 살짝 어둡게 해 자투리 글자가 눈에 띄지 않게 한다."""
    arr = img.astype(np.float32)
    h, w = arr.shape[:2]
    xs = np.arange(w) / float(w)
    a = np.clip((width - xs) / max(width, 1e-6), 0, 1) ** power
    out = arr * (1 - a[None, :, None]) + np.array(color, np.float32)[None, None, :] * a[None, :, None]
    return np.clip(out, 0, 255).astype(np.uint8)


def main():
    crops = json.load(open(os.path.join(HERE, 'profile_crops.json')))
    os.makedirs(OUT, exist_ok=True)
    for name, spec in crops.items():
        path = os.path.join(ROOT, spec['src'].replace('../../', ''))
        img = cv2.imread(path)
        if img is None:
            raise SystemExit('원본을 찾을 수 없습니다: ' + path)
        x0, y0, x1, y1 = spec['box']
        if spec.get('clean', True):
            img = inpaint_text(img)
        crop = img[y0:y1, x0:x1]
        crop = cv2.resize(crop, CANVAS, interpolation=cv2.INTER_LANCZOS4)
        if spec.get('clean', True):
            crop = inpaint_text(crop, x_frac=0.32, y_frac=0.92)
            crop = edge_vignette(crop)
        out = Image.fromarray(cv2.cvtColor(cv2.resize(crop, FINAL, interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2RGB))
        out.save(os.path.join(OUT, f'profile-{name}.jpg'), quality=90, optimize=True)
    print('profiles:', len(crops))


if __name__ == '__main__':
    main()
