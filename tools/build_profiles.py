#!/usr/bin/env python3
"""GKEB 홈페이지 운영진 프로필 사진 생성 (v6 — 얼굴 보호 문구 제거).

포스터 원본에서 목·어깨가 보이는 4:5 흉상(480×600)을 만든다.
tools/profile_crops.json
  box        : 원본에서 잘라낼 크롭 박스
  clean_boxes: 좌상단 안내문구(협회장/교육협회 등) 제거 사각형 — 인페인팅
  dark_boxes : 왼쪽 가장자리에 걸친 큰 글자 조각 제거 사각형 —
               '배경이 어두운 곳'에서만 획을 골라 인페인팅(흰 옷·얼굴 보호)

원칙: **인물(얼굴·목·머리·손)과 밝은 옷이 있는 영역은 건드리지 않는다.**
v2에서 얼굴에 검은 얼룩이 생긴 원인은 크롭 이미지 전체(또는 x<0.32w)에
넓은 마스크를 씌워 눈·볼 하이라이트까지 cv2.inpaint 로 메운 것이었다.
이 버전은 마스크 범위를 지정 사각형 밖으로 내보내지 않고, dark_boxes 는
국소 배경이 어두운(<125) 픽셀만 대상으로 한다.

실행: python3 gkeb-site-v2/tools/build_profiles.py
결과: gkeb-site-v2/profiles/profile-<이름>.jpg (480×600)
"""
import json
import os

import cv2
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.dirname(HERE)
ROOT = os.path.dirname(SITE)
OUT = os.path.join(SITE, 'profiles')
CANVAS = (720, 900)
FINAL = (480, 600)


def _rect(b, w, h):
    return int(b[0] * w), int(b[1] * h), int(b[2] * w), int(b[3] * h)


def inpaint_boxes(img, boxes, k=61, thr=22, pad=12, slack=6, amin=40):
    """좌상단 문구 획을 주변 배경색으로 메운다."""
    h, w = img.shape[:2]
    total = 0
    for b in boxes:
        x0, y0, x1, y1 = _rect(b, w, h)
        X0, Y0 = max(0, x0 - pad), max(0, y0 - pad)
        X1, Y1 = min(w, x1 + pad), min(h, y1 + pad)
        roi = img[Y0:Y1, X0:X1]
        if roi.size == 0:
            continue
        g = cv2.cvtColor(roi, cv2.COLOR_BGR2GRAY)
        bgm = cv2.medianBlur(g, k)
        mask = (cv2.absdiff(g, bgm) > thr).astype(np.uint8)
        n, lab, stats, _ = cv2.connectedComponentsWithStats(mask, 8)
        keep = np.zeros_like(mask)
        for i in range(1, n):
            if stats[i, cv2.CC_STAT_AREA] >= amin:
                keep[lab == i] = 1
        inner = np.zeros_like(keep)
        inner[max(0, y0 - Y0 - slack):y1 - Y0 + slack, max(0, x0 - X0 - slack):x1 - X0 + slack] = 1
        keep *= inner
        if keep.sum() < 25:
            continue
        md = cv2.dilate(keep, np.ones((7, 7), np.uint8), 1)
        filled = cv2.inpaint(roi, md * 255, 10, cv2.INPAINT_TELEA)
        soft = cv2.GaussianBlur(md * 255, (0, 0), 2.0).astype(np.float32)[..., None] / 255.0
        img[Y0:Y1, X0:X1] = np.clip(filled * soft + roi * (1 - soft), 0, 255).astype(np.uint8)
        total += int(keep.sum())
    return img, total


def dark_boxes(img, boxes, amin=80, thr=20, dark_lim=125, xpad=4):
    """어두운 배경 위에 남은 큰 글자 조각만 골라 메운다(밝은 옷·얼굴 제외)."""
    h, w = img.shape[:2]
    g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    m31 = cv2.medianBlur(g, 31)
    m101 = cv2.medianBlur(g, 101)
    diff = np.maximum(cv2.absdiff(g, m31), cv2.absdiff(g, m101))
    cand = ((diff > thr) & (m101 < dark_lim)).astype(np.uint8)
    out = img.copy()
    total = 0
    for b in boxes:
        x0, y0, x1, y1 = _rect(b, w, h)
        m = np.zeros_like(cand)
        m[y0:y1, x0:x1] = cand[y0:y1, x0:x1]
        n, lab, stats, _ = cv2.connectedComponentsWithStats(m, 8)
        keep = np.zeros_like(m)
        for i in range(1, n):
            if stats[i, cv2.CC_STAT_AREA] >= amin:
                keep[lab == i] = 1
        if keep.sum() == 0:
            continue
        keep = cv2.morphologyEx(keep, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
        md = cv2.dilate(keep, np.ones((5, 5), np.uint8), 1)
        filled = cv2.inpaint(out, md * 255, 10, cv2.INPAINT_TELEA)
        soft = cv2.GaussianBlur(md * 255, (0, 0), 1.8).astype(np.float32)[..., None] / 255.0
        out = np.clip(filled * soft + out * (1 - soft), 0, 255).astype(np.uint8)
        total += int(keep.sum())
    return out, total


def main():
    crops = json.load(open(os.path.join(HERE, 'profile_crops.json')))
    os.makedirs(OUT, exist_ok=True)
    for name, spec in crops.items():
        path = os.path.join(ROOT, spec['src'].replace('../../', ''))
        img = cv2.imread(path)
        if img is None:
            raise SystemExit('원본을 찾을 수 없습니다: ' + path)
        x0, y0, x1, y1 = spec['box']
        crop = cv2.resize(img[y0:y1, x0:x1], CANVAS, interpolation=cv2.INTER_LANCZOS4)
        crop, a = inpaint_boxes(crop, spec.get('clean_boxes') or [])
        crop, c = dark_boxes(crop, spec.get('dark_boxes') or [])
        out = Image.fromarray(cv2.cvtColor(cv2.resize(crop, FINAL, interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2RGB))
        out.save(os.path.join(OUT, f'profile-{name}.jpg'), quality=90, optimize=True)
        print(f'{name}\tclean={a}\tdark={c}')
    print('profiles:', len(crops))


if __name__ == '__main__':
    main()
