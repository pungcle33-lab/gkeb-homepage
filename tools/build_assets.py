#!/usr/bin/env python3
"""GKEB 자료실 파일 정리 스크립트.

- 로고 원본(12종, 중복 1건 제외 11개 이미지 + AI·PDF)을 downloads/logos/ 로 복사
- 협회 안내 문서 2종을 downloads/docs/ 로 복사
- 운영진용 문서 3종(입회 상담 Q&A·상담 매뉴얼 치트시트·협회 정의)은 Supabase Storage(gkeb-files/office/)에 업로드하고 저장소에는 두지 않는다
- 카드 미리보기용 썸네일(downloads/thumbs/) 생성, PDF는 첫 페이지를 이미지로 렌더
- 로고 전체 패키지 ZIP 생성
- 화면에서 쓰는 data/assets.json 생성

실행: python3 gkeb-site-v2/tools/build_assets.py
"""
import os
import json
import shutil
import unicodedata
import zipfile
import hashlib

import pymupdf
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, 'attachments', '2026-12-02')
OUT = os.path.join(ROOT, 'gkeb-site-v2', 'downloads')
THUMBS = os.path.join(OUT, 'thumbs')

# 원본 파일명(해시 앞 4자리로 식별) → 저장 이름, 제목, 설명, 배경
LOGOS = [
    ('블랙-45b4', 'GKEB-logo-ai-black.ai', '로고 AI 원본 (검정 배경)', 'Illustrator 편집·인쇄용', 'dark', False),
    ('블랙-ad90', 'GKEB-logo-vector-black.pdf', '로고 PDF 벡터 (검정 배경)', '인쇄·출력용 벡터 PDF', 'dark', False),
    ('_05-30e0', 'GKEB-logo-vertical-black.png', '세로형 · 블랙 · 투명', '468×300 PNG', 'light', True),
    ('_02-8f54', 'GKEB-logo-vertical-white.png', '세로형 · 화이트 · 투명', '468×300 PNG', 'dark', True),
    ('_06-03e2', 'GKEB-logo-horizontal-black.png', '가로형 · 블랙 · 투명', '1066×300 PNG', 'light', True),
    ('_04-2cb3', 'GKEB-logo-emblem-black.png', '세로형 · 블랙 · 투명 (정사각)', '300×321 PNG', 'light', True),
    ('_01-eb48', 'GKEB-logo-emblem-white.png', '세로형 · 화이트 · 투명 (정사각)', '300×321 PNG', 'dark', True),
    ('_05-7b8f', 'GKEB-logo-vertical-black-on-white.jpg', '세로형 · 블랙 · 흰배경', '2000×2000 JPG', 'light', True),
    ('_02-ac6e', 'GKEB-logo-vertical-white-on-black.jpg', '세로형 · 화이트 · 검정배경', '2000×2000 JPG', 'dark', True),
    ('_01-a169', 'GKEB-logo-vertical-white-on-black-padded.jpg', '세로형 · 화이트 · 검정배경 (여백형)', '2000×2000 JPG', 'dark', True),
    ('_06-5d23', 'GKEB-logo-horizontal-black-on-white.jpg', '가로형 · 블랙 · 흰배경', '2000×2000 JPG', 'light', True),
    ('_03-e950', 'GKEB-logo-horizontal-white-on-black.jpg', '가로형 · 화이트 · 검정배경', '2000×2000 JPG', 'dark', True),
    ('_04-5707', 'GKEB-logo-emblem-black-on-white.jpg', '세로형 · 블랙 · 흰배경 (정사각)', '2000×2000 JPG', 'light', True),
]

DOCS = [
    ('협회안내서-fa65', 'docs', 'GKEB_협회안내서.pdf', '협회 안내서',
     '협회 소개·가입 안내 · 8쪽', 'public'),
    ('정의-7470', 'office', 'GKEB_협회_정의.pdf', '협회 정의',
     '협회 정의·비전 자료 · 42쪽', 'officer'),
    ('63BBAD67', 'docs', 'GKEB_협회_1장_안내서.jpg', '협회 1장 안내서',
     '한 장 요약 안내서 · JPG', 'public'),
    ('QnA추가-227b', 'office', 'GKEB_입회상담교육_QnA추가.pdf', '입회 상담 교육 Q&A',
     '입회 상담 교육 Q&A 추가 · 16쪽', 'officer'),
    ('치트시트_A4-d2d5', 'office', 'GKEB_상담매뉴얼_운영진용_QnA_치트시트_A4.pdf', '상담 매뉴얼 · 운영진용 치트시트',
     '운영진용 Q&A 치트시트 A4 · 2장', 'officer'),
]

ZIP_NAME = 'GKEB_로고_전체패키지.zip'

# 운영진 문서는 저장소에 두지 않고 Supabase Storage 비공개 버킷(gkeb-files/office/)에 올린다.
# Storage 키는 ASCII만 허용되므로 업로드용 이름을 따로 둔다.
STORAGE_NAMES = {
    'GKEB_입회상담교육_QnA추가.pdf': 'GKEB_admission_QnA_16p.pdf',
    'GKEB_상담매뉴얼_운영진용_QnA_치트시트_A4.pdf': 'GKEB_officer_cheatsheet_A4.pdf',
    'GKEB_협회_정의.pdf': 'GKEB_association_definition_42p.pdf',
}

# 내려받을 때 저장되는 파일명 (제목 기반 기본값을 덮어쓸 때만 적는다)
DOWNLOAD_NAMES = {
    'GKEB_협회_정의.pdf': 'GKEB_협회_정의.pdf',
}


def nfc(s):
    return unicodedata.normalize('NFC', s)


def find(key):
    for f in os.listdir(SRC):
        n = nfc(f)
        if key in n:
            return os.path.join(SRC, f), n
    raise FileNotFoundError(key)


def human(n):
    if n < 1024:
        return f'{n} B'
    if n < 1024 * 1024:
        return f'{n / 1024:.0f} KB'
    return f'{n / 1024 / 1024:.1f} MB'


def make_thumb(src, dest, max_w=640):
    ext = os.path.splitext(src)[1].lower()
    if ext == '.pdf':
        doc = pymupdf.open(src)
        page = doc[0]
        zoom = max_w / page.rect.width
        pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False)
        pix.save(dest)
        thumb = Image.open(dest)
        if thumb.height > 900:
            thumb.thumbnail((max_w, 900), Image.LANCZOS)
            thumb.save(dest, quality=88, optimize=True)
    else:
        img = Image.open(src)
        if img.mode in ('RGBA', 'LA') or (img.mode == 'P' and 'transparency' in img.info):
            img = img.convert('RGBA')
            img.thumbnail((max_w, max_w), Image.LANCZOS)
            img.save(dest)
        else:
            img = img.convert('RGB')
            img.thumbnail((max_w, max_w), Image.LANCZOS)
            img.save(dest, quality=88, optimize=True)


def main():
    for d in ['logos', 'docs', 'office', 'thumbs']:
        os.makedirs(os.path.join(OUT, d), exist_ok=True)

    logos = []
    copied = []
    for key, name, title, note, bg, preview in LOGOS:
        src, orig = find(key)
        dst = os.path.join(OUT, 'logos', name)
        shutil.copy2(src, dst)
        copied.append(dst)
        item = {
            'id': os.path.splitext(name)[0],
            'title': title,
            'note': note,
            'file': f'downloads/logos/{name}',
            'size': os.path.getsize(dst),
            'sizeText': human(os.path.getsize(dst)),
            'ext': os.path.splitext(name)[1].lstrip('.').upper(),
            'bg': bg,
            'preview': preview,
            'source': orig,
        }
        if preview:
            tname = os.path.splitext(name)[0] + '.png'
            make_thumb(dst, os.path.join(THUMBS, tname))
            item['thumb'] = f'downloads/thumbs/{tname}'
        elif key.startswith('블랙-ad90'):
            make_thumb(dst, os.path.join(THUMBS, 'GKEB-logo-vector-black.png'))
            item['thumb'] = 'downloads/thumbs/GKEB-logo-vector-black.png'
        else:  # AI 파일은 같은 아트워크의 PDF 썸네일을 빌려 쓴다
            item['thumb'] = 'downloads/thumbs/GKEB-logo-vector-black.png'
        logos.append(item)

    # ZIP 패키지
    zip_path = os.path.join(OUT, 'logos', ZIP_NAME)
    readme = os.path.join(OUT, 'logos', 'README.txt')
    with open(readme, 'w', encoding='utf-8') as f:
        f.write('GKEB 글로벌대한뷰티기술교육협회 — 공식 로고 파일\n')
        f.write('=' * 52 + '\n\n')
        f.write('* 인쇄·현수막·간판에는 AI 또는 PDF 벡터 파일을 사용해 주세요.\n')
        f.write('* 화면·SNS에는 투명 PNG를 권장합니다(배경색에 따라 블랙/화이트 선택).\n')
        f.write('* 로고의 비율·자간·여백은 임의로 변형하지 마세요.\n')
        f.write('* 로고 최소 여백은 엠블럼 높이의 1/4 이상을 권장합니다.\n\n')
        f.write('[파일 목록]\n')
        for item in logos:
            f.write(f"- {item['title']} · {os.path.basename(item['file'])} · {item['note']} · {item['sizeText']}\n")
    with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED) as z:
        for p in copied:
            z.write(p, arcname=os.path.basename(p))
        z.write(readme, arcname='README.txt')
    os.remove(readme)

    docs = []
    for key, folder, name, title, note, audience in DOCS:
        src, orig = find(key)
        dst = os.path.join(OUT, folder, name)
        shutil.copy2(src, dst)
        ext = os.path.splitext(name)[1].lstrip('.').upper()
        thumb_name = os.path.splitext(name)[0] + '.png'
        make_thumb(dst, os.path.join(THUMBS, thumb_name))
        doc = {
            'id': os.path.splitext(name)[0],
            'title': title,
            'note': note,
            'file': f'downloads/{folder}/{name}',
            'thumb': f'downloads/thumbs/{thumb_name}',
            'size': os.path.getsize(dst),
            'sizeText': human(os.path.getsize(dst)),
            'ext': ext,
            'audience': audience,
            'preview': ext == 'PDF',
            'source': orig,
        }
        if audience == 'officer':
            # 정적 URL 대신 서명 URL로만 내려받는다 (docs/AUTH_SETUP.md 13장).
            doc.pop('file', None)
            doc['storageBucket'] = 'gkeb-files'
            doc['storagePath'] = 'office/' + STORAGE_NAMES.get(name, name)
            doc['downloadName'] = DOWNLOAD_NAMES.get(
                name, title.replace(' · ', '_').replace(' ', '_') + '.' + ext.lower())
        docs.append(doc)

    data = {
        'logos': logos,
        'zip': {
            'file': f'downloads/logos/{ZIP_NAME}',
            'title': '로고 전체 패키지',
            'size': os.path.getsize(zip_path),
            'sizeText': human(os.path.getsize(zip_path)),
            'count': len(copied),
        },
        'memberDocs': [d for d in docs if d['audience'] in ('public', 'member')],
        'officerDocs': [d for d in docs if d['audience'] == 'officer'],
    }
    with open(os.path.join(ROOT, 'gkeb-site-v2', 'data', 'assets.json'), 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=1)

    print('logos', len(logos), 'zip', human(data['zip']['size']),
          'memberDocs', len(data['memberDocs']), 'officerDocs', len(data['officerDocs']))


if __name__ == '__main__':
    main()
