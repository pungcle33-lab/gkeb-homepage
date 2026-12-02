/* ==========================================================================
   GKEB 홈페이지 — 환경 설정 (config.js)
   ──────────────────────────────────────────────────────────────────────────
   실제 서비스에 연결할 때 이 파일의 값만 채우면 됩니다.
   백엔드는 Supabase(Auth + Postgres)를 기준으로 설계했습니다.

   1) supabase.url / supabase.anonKey
      - Supabase 프로젝트 → Settings → API 에서 Project URL 과 anon public key 를 복사.
      - anon key 는 공개되어도 되는 키입니다(권한은 RLS 로 통제). service_role 키는
        절대 이 파일에 넣지 마세요.

   2) auth.kakao / auth.google
      - Supabase → Authentication → Providers 에서 Kakao / Google 을 켜고
        각 콘솔의 Client ID·Secret 을 입력한 뒤 enabled 를 true 로 바꿉니다.
      - Redirect URL 은 https://<프로젝트>.supabase.co/auth/v1/callback 입니다.

   3) 값이 비어 있으면 사이트는 '시안 미리보기 모드'로 동작합니다.
      화면·폼 검증은 그대로 되지만 실제 계정은 만들어지지 않습니다.

   자세한 스키마와 RLS 예시는 docs/AUTH_SETUP.md 를 참고하세요.
   ========================================================================== */
window.GKEB_CONFIG = {
  siteName: 'GKEB · 글로벌대한뷰티기술교육협회',
  contact: {
    phone: '010-7682-6287',
    phoneHref: 'tel:01076826287',
    email: 'ppooa79@naver.com',
    address: '대구 동구 반야월로28길 63, 2층'
  },
  links: {
    instagram: 'https://www.instagram.com/gkeb_2025/',
    youtube: 'https://m.youtube.com/@gkeb.2025'
  },
  supabase: {
    url: 'https://pzigzmchbiphwiehruil.supabase.co',
    anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InB6aWd6bWNoYmlwaHdpZWhydWlsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYxMzc1ODgsImV4cCI6MjExMTcxMzU4OH0.kecq68Elxb1Q1D_oOhItLXxeM85_9zco0tVJlWkq7xM'
  },
  auth: {
    kakao:  { enabled: true },
    google: { enabled: false },
    /** 가입 직후 기본 역할. 관리자가 승인하면 'member' 로 바뀝니다. */
    defaultRole: 'pending',
    /** 회원 유형 선택지 (이사·총괄이사·전무는 임원 등급) */
    memberTypes: ['정회원', '지부', '지회', '지사', '이사', '총괄이사', '전무'],
    /** 승인 시 기본 권한을 운영진(officer)으로 주는 임원 등급 */
    officerTypes: ['이사', '총괄이사', '전무']
  }
};
