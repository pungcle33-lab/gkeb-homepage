> 공개 주소: https://pungcle33-lab.github.io/gkeb-homepage/

# GKEB 홈페이지 시안 v2 (gkeb-site-v2)

기존 `gkeb-site/`(2026-12-02 수집본)를 바탕으로 다시 만든 **디자인 시안**입니다.
원본 폴더는 손대지 않았고, 이 폴더만 새로 만들었습니다. 외부 배포(GitHub push)·실서비스 연결은 하지 않았습니다.

- 기준 데이터: `gkeb-site/app.js`의 운영진 배열 + `gkeb-site/courses.json`(93개) + `ANALYSIS.md`의 운영 정보
- 시안 반영: 협회 로고, 다크 에메랄드·골드 히어로, 운영진 35명(사진 29명), 교육과정 93개, 이메일·카카오·구글 로그인 UI

## 바로 보기

```bash
cd gkeb-site-v2
python3 -m http.server 8777
# 브라우저에서 http://localhost:8777
```

`data/*.json`과 `profiles/*.jpg`를 `fetch`로 읽기 때문에 `index.html`을 더블클릭(file://)해서는 동작하지 않습니다.
간단한 서버로 열어 주세요.

시안 화면 캡처(요청 4장 + 추가 자료):

| 파일 | 내용 |
|---|---|
| `preview_desktop_hero.png` | 데스크톱 첫 화면(1440×900) |
| `preview_mobile_hero.png` | 모바일 첫 화면(390×844) |
| `preview_people.png` | 조직·운영진(추가된 10명 포함 명단) |
| `preview_auth.png` | 로그인·회원가입 화면 |
| `preview_resources.png` | 자료실(회원 자료실) — 공용 안내서 3종 + 로고 13종·ZIP |
| `previews/` | 조직도·신규 지부/지회 4명·교육과정·가입 안내·FAQ·운영 자료·모달·로그인 후 계정 화면 등 |

캡처 재생성:

```bash
LD_LIBRARY_PATH=/workspace/syslibs/usr/lib/x86_64-linux-gnu python3 tools/shot.py
```

## 폴더 구조

```
gkeb-site-v2/
├─ index.html              홈·소개·교육과정·운영진·가입·FAQ·자료실·계정·관리 화면(해시 라우팅)
├─ css/style.css           디자인 시스템 전체
├─ js/config.js            Supabase URL·anonKey, 연락처, OAuth 사용 여부 (여기만 채우면 실서비스 연결)
├─ js/app.js               라우팅, 운영진·교육과정·FAQ 렌더, 모달
├─ js/auth.js              이메일/비밀번호·카카오·구글 로그인, 가입 신청, 계정 화면
├─ data/people.json        운영진 35명 (이름·직책·분야·사진 파일)
├─ data/courses.json       교육과정 93개 (title, category, instructor, text)
├─ data/assets.json        자료실 파일 목록(로고 13종·ZIP·안내 문서 3종·운영진 문서 2종)
├─ data/events.json        협회 일정 기본값(Supabase 연결 실패 시 대체 표시)
├─ downloads/logos/        로고 원본 13종 + GKEB_로고_전체패키지.zip
├─ downloads/docs/         공용 안내 자료 3종
├─ downloads/thumbs/       카드·미리보기용 썸네일
├─ assets/                 로고 원본·흰색 버전·앱 아이콘·파비콘
├─ profiles/               운영진 사진 29장 (480×600, 4:5 크롭)
├─ tools/build_profiles.py 사진 크롭·보정 스크립트(재현용)
├─ tools/build_assets.py   자료실 파일 복사·썸네일·ZIP 생성 스크립트
├─ tools/shot.py           시안 스크린샷 생성 스크립트
└─ docs/AUTH_SETUP.md      Supabase 스키마·권한·OAuth 설정 가이드
└─ docs/events-setup.sql   협회 일정(events) 테이블·RLS·기본 일정 시드 SQL
```

## 요청 사항별 반영 내용

### 1. 로고 · 히어로

- `attachments/2026-12-02/`의 가로형(H_06)·세로형(H_05) 로고를 `assets/`로 복사.
- 원본은 검은 선·글자의 투명 PNG라서, 알파는 그대로 두고 RGB만 흰색으로 바꾼 **흰색 버전**(`logo-*-white.png`)을 따로 만들어 다크 배경에서 사용했습니다(필터 반전이 아니라 알파 보정 + 여백 트림).
- 헤더: 히어로 위에서는 흰 로고, 스크롤하거나 다른 페이지에서는 아이보리 배경 + 검정 로고로 자동 전환.
- 히어로: 다크 에메랄드(≈`#0a1f19`) → 딥 차콜 그라데이션 위에 골드 글로우·미세 그리드·그레인, 오른쪽에 세로형 로고 엠블럼(골드 이중 링·궤도 점), 왼쪽에 대형 명조 타이포와 핵심 지표(교육과정 93 · 운영진 35 · 기술 분야 14 · 가입 유형 4). 하단에는 분야 띠.
- 나머지 섹션은 기존 브랜드 톤(`#e95816`, `#f6f5ef`, `#20241f`)을 유지하고, 골드·에메랄드를 포인트로만 사용해 이어지게 했습니다.
- 푸터의 "자료 기준 2026.11.14 · 홈페이지 검토용 초안" 문구는 삭제하고 공식 푸터(연락처·주소·SNS·저작권)로 정리했습니다.

### 2. 프로필 사진·명단 10명 추가

- 기존 31명 → **35명**, 프로필 사진 19명 → **29명**.
- 사진이 없던 6명: 전소래(사무총괄이사), 전세희(재무총괄이사), 정수연(마케팅총괄이사), 박진언(마케팅이사), 이다늬(PMU총괄이사), 윤안나(PMU이사).
- 새로 추가한 4명: 임주아(지부장, 검정 재킷 버전 사용), 김나영(지회장), 신유미(지부장), 박미서(지회장).
- 분야 필터에 **지부·지회(7명)** 를 두고 4명을 함께 넣었습니다(기존 지회장 3명과 같은 묶음).
- 사진 처리(`tools/build_profiles.py`):
  - 포스터 원본에서 얼굴 중심 4:5 크롭. 머리·목이 잘리지 않도록 머리끝 위 여백을 두고, 턱 아래로 어깨까지 포함.
  - 포스터 왼쪽에 남는 흰 안내문구·골드 레터링 조각은 무채색 밝은 픽셀만 골라 인페인팅으로 지우고, 카드 왼쪽·위 가장자리에 얇은 그림자를 넣어 카드 세트가 같은 톤으로 보이게 했습니다.
  - 박진언 이사는 세로 배너(IMG_5005) 안의 인물 사진만 정확히 크롭.
  - 기존 19명은 `PEOPLE.md`의 크롭 좌표를 그대로 사용하되 같은 보정을 적용.
- 결과물은 `profiles/profile-<이름>.jpg` (480×600) 29장.

### 2-1. 프로필 사진 구도 조정 (2026-12-02)

- 카드마다 얼굴이 화면을 꽉 채우던 구도를 **머리 위 여백 + 목·어깨가 보이는 흉상**으로 바꿨습니다(29장 전수).
- 크롭 좌표는 포스터 안내문구(2026 GKEB BEAUTY TECHNICAL FORUM 등)를 피해 잡았고, `tools/profile_crops.json`에 고정해 두었습니다. 재생성은 `python3 gkeb-site-v2/tools/build_profiles.py`.
- 남는 자투리 글자는 인페인팅으로 지우고 왼쪽 가장자리에 얇은 비네트를 넣었습니다. 이주은 이사(실사진)는 인페인팅을 적용하지 않습니다(`clean: false`).
- 이미지 URL에 캐시 버스터(`?v=20261202m`)를 붙여, 기존 방문자도 새 사진이 바로 보이게 했습니다.

### 3. 교육과정

- `courses.json` 93개를 그대로 유지했습니다(`count 93`, 14개 분야).
- 명백한 버그만 정리:
  - 제목이 비어 있던 47번(이다늬) → 내용(점·면 채움 수지 눈썹)에 맞춰 **"수지 눈썹 (점·면 채움)"** 으로 보완.
  - `박은주 아델라 타투아트 총괄이사`처럼 브랜드명이 끼어 치환되지 않던 직책 → **`박은주 타투아트총괄이사`** 로 통일(총 12개 과정). 나머지 옛 직책 표기도 현재 직책으로 치환해 `instructor` 필드에 저장.
  - 상세 모달에서 제목·강사와 겹치는 첫 줄("과정명 강사 : …")은 본문에서 제거.
- 화면: 분야 칩(14종 + 전체), 검색(제목·본문), 카드 93개, 상세 모달(커리큘럼 원문 + 전화/메일 문의).

#### 2026-12-02 — 분야 재편(`소묘` 신설, 박은주 왁싱 제외)

- `소묘` 분야를 새로 만들고 `PMU · 반영구`에 있던 소묘 과목 4개를 옮겼습니다: 전세희 `극사실 브로우 스케치(소묘)`, 이주은 `눈썹소묘`, 박은주 `눈썹디자인 소묘`, 박은주 `머신아트 소묘`.
- 박은주 `하드 왁싱 (빠르고 저통증)`을 삭제했습니다. 다른 강사(전혜숙)의 왁싱 3개는 그대로입니다.
- 결과: 94개 과정 / 15개 분야(PMU · 반영구 27, 소묘 4, 왁싱 3). `index.html`의 히어로·쇼케이스·통계·결과줄 숫자와 정적 자원 캐시 버전(`?v=20261202k`)을 함께 갱신했습니다.

### 4. 회원가입·로그인 구조

- 기존 `ChatGPT로 로그인` 제거 → `#account`에 **이메일·비밀번호 로그인/회원가입 + 카카오 + 구글** 화면.
- 좌측 다크 패널(협회 엠블럼·회원 권한 안내) + 우측 폼 카드. 탭으로 로그인/회원가입 전환, 비밀번호 확인·약관 동의 검증, 오류 메시지.
- 로그인 후: 내 정보 카드(역할 배지·회원 유형·신청 상태·유효기간) + **협회 회원 등록 신청 폼**(이름·연락처·소속·지역·희망 유형·개인정보 동의).
- 역할 모델: `pending`(가입 직후) → `member` · `officer` · `admin`. `#office`·`#member`·`#admin`은 권한 안내 화면으로 분기.
- 백엔드는 **Supabase Auth + Postgres** 기준. `js/config.js`의 `supabase.url`·`anonKey`, `auth.kakao.enabled`·`auth.google.enabled`만 채우면 실제 동작하도록 REST 호출을 직접 구현했습니다(SDK 의존 없음).
- 값이 비어 있으면 "시안 미리보기 모드"로 화면·검증만 동작하고, 로그인 화면에 그 사실을 한 줄로 표시합니다.
- 스키마·RLS·OAuth 설정 절차는 **`docs/AUTH_SETUP.md`** 참고.

## 5. 자료실 · 로고 다운로드 (추가 요청)

원장님이 보내 주신 로고 12종과 안내 문서 5종을 실제 다운로드되는 파일로 연결했습니다.

### 로고 (`downloads/logos/`) — 13개 파일 + ZIP

| 파일 | 내용 |
|---|---|
| `GKEB-logo-ai-black.ai` | Illustrator 원본 (검정 배경) · 1.7 MB |
| `GKEB-logo-vector-black.pdf` | 인쇄용 벡터 PDF (검정 배경) · 1.3 MB |
| `GKEB-logo-vertical-black.png` | 세로형 · 블랙 · 투명 · 468×300 |
| `GKEB-logo-vertical-white.png` | 세로형 · 화이트 · 투명 · 468×300 |
| `GKEB-logo-horizontal-black.png` | 가로형 · 블랙 · 투명 · 1066×300 |
| `GKEB-logo-emblem-black.png` | 세로형 · 블랙 · 투명(정사각) · 300×321 |
| `GKEB-logo-emblem-white.png` | 세로형 · 화이트 · 투명(정사각) · 300×321 |
| `GKEB-logo-vertical-black-on-white.jpg` | 세로형 · 블랙 · 흰배경 · 2000×2000 |
| `GKEB-logo-vertical-white-on-black.jpg` | 세로형 · 화이트 · 검정배경 · 2000×2000 |
| `GKEB-logo-vertical-white-on-black-padded.jpg` | 세로형 · 화이트 · 검정배경(여백형) |
| `GKEB-logo-horizontal-black-on-white.jpg` | 가로형 · 블랙 · 흰배경 |
| `GKEB-logo-horizontal-white-on-black.jpg` | 가로형 · 화이트 · 검정배경 |
| `GKEB-logo-emblem-black-on-white.jpg` | 세로형 · 블랙 · 흰배경(정사각) |
| `GKEB_로고_전체패키지.zip` | 위 13개 + README.txt · 2.7 MB |

> 원본 중 `_05` PNG 두 개(30e0…·50bc…)는 **바이트 단위로 같은 파일**이어서 한 개만 담았습니다. 그래서 12종이 아니라 13개(중복 1건 제외)입니다.

### 안내 문서

- `downloads/docs/` — `GKEB_협회안내서.pdf`(8쪽), `GKEB_협회_정의.pdf`(42쪽 · 39.7 MB), `GKEB_협회_1장_안내서.jpg`
- 운영진 자료 2종(`입회 상담 교육 Q&A` 16쪽, `상담 매뉴얼·운영진용 치트시트` 2장)은 **비공개 Supabase Storage `gkeb-files/office/`** 에 두고 운영진·관리자 계정만 서명 URL로 내려받습니다. 저장소의 `downloads/office/` 는 제거했습니다 (`docs/AUTH_SETUP.md` 13장).

### 화면

- `#member`(회원 자료실): ① 공용 자료 3종 → ② 브랜드 자료(로고 13종 + ZIP) → ③ 회원 전용 자료(승인 후) 순서. 각 카드는 썸네일 클릭 시 큰 미리보기, 아래 버튼으로 실제 파일 다운로드.
- `#office`(운영진 자료): ① 입회 상담·운영 자료 2종 → ② 로고 자료 → ③ 운영진 전용 자료(승인 후).
- `#resources`·`#library` 해시는 각각 `#office`·`#member`로 연결되는 별칭입니다.
- 썸네일은 PDF 첫 페이지를 렌더해 만들었고(`tools/build_assets.py`), 카드의 형식 칩(AI·PDF·PNG·JPG)으로 걸러 볼 수 있습니다.

## 디자인 토큰

| 토큰 | 값 | 쓰임 |
|---|---|---|
| `--ink` | `#20241f` | 본문 |
| `--paper` | `#f6f5ef` | 배경 |
| `--orange` | `#e95816` | 주 버튼·강조 |
| `--emerald-900` | `#0a1f19` | 히어로·푸터 배경 |
| `--emerald-700` | `#143a2e` | 그라데이션·조직도 |
| `--gold` | `#c9a25a` | 라인·라벨·숫자 |
| `--gold-soft` | `#e3c894` | 히어로 강조 텍스트 |
| 본문 서체 | `Pretendard → Apple SD Gothic Neo → Noto Sans KR` | |
| 제목 서체 | `Noto Serif KR → AppleMyeongjo → Batang` (명조) | 히어로·섹션 제목 |
| 라틴 라벨 | `Optima → Palatino → Georgia` | 영문 eyebrow·숫자 |

## 이번에 함께 정리한 것

- 파비콘·앱 아이콘·OG 메타 추가(기존 사이트는 모두 404).
- 모바일 하단 탭 유지 + 상단 메뉴를 전체 화면 메뉴로 교체.
- 700px·980px·1180px 기준 반응형 정리(태블릿 1024, 소형 360까지 확인).
- 접근성: `:focus-visible` 표시, 모달 `<dialog>`, 라벨 연결, `prefers-reduced-motion` 대응.
- 빈 카드/깨진 이미지 없음(전 페이지 콘솔 오류 0).

### 관리자 페이지 (`#admin`) — 2026-12-02 구현

- `role = 'admin'` 계정에서만 열립니다. 그 외에는 "최고 관리자만 사용할 수 있습니다" 안내 + 로그인/회원가입 버튼.
- **가입 신청 관리**: 상태 탭(승인 대기/전체/승인 완료/반려·정지) · 신청자·연락처·소속·활동 지역·희망 유형·신청일·상태 · **승인**(권한 정회원/운영진 + 유효기간 기본 다음 해 12-31) · **반려**(확인 단계).
- **전체 회원 · 권한 관리**: 이름·이메일 검색, 역할 배지, 승인 대기/정회원/운영진/최고 관리자 변경. 본인 계정은 잠금, 마지막 최고 관리자 강등 차단, admin 승격·강등은 2단계 확인.
- **변경 기록**: `audit_log` 최근 12건(한국 시간 표시).
- 승인하면 `memberships`(status/expires) → `profiles`(role) → `audit_log` 순서로 저장합니다. 모든 쓰기는 RLS(`admin profile all`, `admin membership all`, `audit admin`)를 통과해야 반영됩니다.
- `#account` 에서 관리자에게 **관리자 페이지** 버튼과 **Administration** 배너가 보입니다.
- 정적 자원에는 `?v=날짜` 쿼리를 붙여 배포 직후 이전 `auth.js`가 캐시로 남는 문제를 막았습니다(배포할 때 이 값을 올리면 됩니다).

### 협회 일정 (`#schedule`) — 2026-12-02 추가

- 상단 메뉴·모바일 메뉴·하단 탭에 **협회 일정**을 추가하고, 첫 화면 공지 아래에 **다가오는 협회 일정** 카드 3개를 넣어 바로 이동할 수 있게 했습니다.
- `#schedule` 화면: **다가오는 일정 / 지난 일정** 탭, 분류 칩(전체·세미나·포럼·박람회), 월 칩(2026년 12월 …), 월별 그룹 타임라인. 카드에 날짜·요일·시간·장소·설명과 **신청·안내 링크** 버튼(오렌지)이 표시됩니다. 날짜가 정해지지 않은 일정은 `date_label`(예: `2027.01 예정`)로 표시합니다.
- 데이터는 Supabase `public.events` 에서 읽고, 연결 실패 시 `data/events.json` 으로 대체합니다. RLS: 공개 일정은 누구나 읽기, 쓰기는 `admin` 만.
- 관리자 페이지(`#admin`)에 **협회 일정 관리** 섹션: 제목·시작일·종료일·표시 날짜 문구·시간·분류·장소·설명·링크·공개 여부를 입력해 추가하고, 목록에서 2단계 확인 후 삭제합니다. 변경은 `audit_log` 에 `event.create`·`event.delete` 로 기록됩니다.
- 스키마·기본 7건 시드: `docs/events-setup.sql` (Supabase SQL Editor에서 실행).

### 일정 포스터 갤러리 — 2026-12-02 추가

- 일정 데이터에 `image_url`(대표 포스터), `images`(`[{src, thumb, alt}]`) 필드를 둡니다. `#schedule` 카드에서 썸네일을 누르면 **라이트박스**(크게 보기)가 열리고, ‹ ›·방향키·하단 썸네일로 넘겨 볼 수 있습니다. `images`가 문자열(JSON)이어도 읽습니다.
- 포스터 파일은 `assets/events/`에 웹 최적화(긴 변 1000px JPEG + 440px 썸네일)해 둡니다. 예: `2027-01-24-lash-01.jpg` / `-thumb.jpg`.
- Supabase `public.events` 행에 이미지 정보가 없으면, 같은 `event_date`의 `data/events.json` 항목에서 `images`·`image_url`만 채워 렌더링합니다(포스터는 저장소 정적 자산이라 DB와 무관하게 배포됩니다). `docs/events-setup.sql`에는 `image_url text`, `images jsonb` 컬럼과 마이그레이션(`alter table ... add column if not exists`)이 들어 있습니다.
- 2027-01-17 광주 세미나(포스터 6장), 2027-01-24 속눈썹펌 세미나(포스터 2장)에 적용했습니다.
- 검증 스크립트: `tools/verify_event_gallery.py`(로컬), `tools/live_shots.py`(배포 화면).

## 남은 일 (다음 단계)

1. Supabase 프로젝트 생성 후 `config.js` 값 입력 → 회원가입·승인·자료실 실제 연동.
2. 카카오/구글 OAuth 앱 등록(사업자 정보, 동의항목 심사).
3. 자료실(공지·파일 업로드/다운로드) UI를 Supabase Storage + `files` 테이블에 연결.
4. 교육과정 원문 정비(문장 중간 절단·중복 명칭) — 원장님이 정리본을 주시면 교체.
5. 개인정보처리방침·이용약관 페이지, 사업자 정보 표기.
6. 자료실 파일을 Supabase Storage로 옮길 때는 `docs/AUTH_SETUP.md`의 `files` 테이블·정책을 사용(지금은 정적 파일로 동작).
7. 확인 후 GitHub push 및 배포.
