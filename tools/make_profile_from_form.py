#!/usr/bin/env python3
"""운영진 등록 폼에서 받은 원본 사진을 홈페이지 규격(480×600 JPEG)으로 자른다.

- 4:5 흉상(머리~목·어깨) 구도. 얼굴 확대·인페인팅 없음.
- 크롭 박스는 원본 픽셀 좌표로 지정한다(자동 얼굴검출 라이브러리가 없는 환경).
"""
import argparse

from PIL import Image

FINAL = (480, 600)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('src')
    ap.add_argument('out')
    ap.add_argument('--box', required=True, help='left,top,right,bottom (원본 픽셀)')
    ap.add_argument('--sharp', type=float, default=1.0)
    a = ap.parse_args()

    im = Image.open(a.src).convert('RGB')
    l, t, r, b = [int(v) for v in a.box.split(',')]
    w, h = im.size
    l, t = max(0, l), max(0, t)
    r, b = min(w, r), min(h, b)
    crop = im.crop((l, t, r, b))
    # 4:5 비율 강제
    cw, ch = crop.size
    if abs(cw / ch - 0.8) > 0.002:
        if cw / ch > 0.8:
            nw = int(round(ch * 0.8))
            off = (cw - nw) // 2
            crop = crop.crop((off, 0, off + nw, ch))
        else:
            nh = int(round(cw / 0.8))
            off = (ch - nh) // 2
            crop = crop.crop((0, off, cw, off + nh))
    crop = crop.resize(FINAL, Image.LANCZOS)
    crop.save(a.out, 'JPEG', quality=92, optimize=True, progressive=False)
    print('saved', a.out, crop.size)


if __name__ == '__main__':
    main()
