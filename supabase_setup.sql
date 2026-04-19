-- ══════════════════════════════════════════════════════════════
--  근무표 앱 v2 — Supabase SQL 전체 설정
--  ※ 실행 전: 기존에 생성한 테이블이 있으면 아래 DROP 블록을 먼저 실행하세요
--  ※ Supabase SQL Editor → 아래 전체 복사 → Run
-- ══════════════════════════════════════════════════════════════

-- ── 0. 기존 테이블 초기화 (재설치 시에만 사용) ───────────────
-- 주의: 데이터가 모두 삭제됩니다. 처음 설치라면 이 블록은 건너뛰세요.
/*
DROP TABLE IF EXISTS public.comment_likes    CASCADE;
DROP TABLE IF EXISTS public.shift_comments   CASCADE;
DROP TABLE IF EXISTS public.feed_posts       CASCADE;
DROP TABLE IF EXISTS public.notice_reads     CASCADE;
DROP TABLE IF EXISTS public.notices          CASCADE;
DROP TABLE IF EXISTS public.schedules        CASCADE;
DROP TABLE IF EXISTS public.app_users        CASCADE;
*/

-- ── 1. 회원 테이블 (app_users — 예약어 충돌 방지) ─────────────
CREATE TABLE IF NOT EXISTS public.app_users (
  id         BIGSERIAL    PRIMARY KEY,
  name       TEXT         NOT NULL,
  phone      TEXT         NOT NULL,
  birth      TEXT         NOT NULL,
  role       TEXT         NOT NULL DEFAULT 'employee'
             CHECK (role IN ('employee', 'admin', 'superadmin')),
  status     TEXT         NOT NULL DEFAULT 'pending'
             CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at TIMESTAMPTZ  DEFAULT now()
);

-- 같은 이름+연락처 중복 방지
CREATE UNIQUE INDEX IF NOT EXISTS app_users_name_phone_uidx
  ON public.app_users (name, phone);

-- ── 2. 근무표 테이블 ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.schedules (
  id          BIGSERIAL   PRIMARY KEY,
  user_id     BIGINT      NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
  year        INT         NOT NULL,
  month       INT         NOT NULL,   -- 1~12
  work_days   JSONB       NOT NULL DEFAULT '[]',  -- 예: [1,5,10,15]
  updated_at  TIMESTAMPTZ DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS schedules_user_ym_uidx
  ON public.schedules (user_id, year, month);

-- ── 3. 공지 테이블 ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.notices (
  id          BIGSERIAL   PRIMARY KEY,
  title       TEXT        NOT NULL,
  body        TEXT        NOT NULL,
  created_by  BIGINT      REFERENCES public.app_users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ DEFAULT now()
);

-- 공지 읽음 처리
CREATE TABLE IF NOT EXISTS public.notice_reads (
  notice_id   BIGINT  NOT NULL REFERENCES public.notices(id)   ON DELETE CASCADE,
  user_id     BIGINT  NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
  read_at     TIMESTAMPTZ DEFAULT now(),
  PRIMARY KEY (notice_id, user_id)
);

-- ── 4. 피드(소통) 테이블 — 직원 → 관리자 전달 ────────────────
CREATE TABLE IF NOT EXISTS public.feed_posts (
  id          BIGSERIAL   PRIMARY KEY,
  user_id     BIGINT      NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
  content     TEXT        NOT NULL,
  is_private  BOOLEAN     NOT NULL DEFAULT true,   -- true: 관리자만 열람
  admin_reply TEXT,                                -- 관리자 답변
  replied_at  TIMESTAMPTZ,
  created_at  TIMESTAMPTZ DEFAULT now()
);

-- ── 5. 근무표 댓글 테이블 ────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.shift_comments (
  id          BIGSERIAL   PRIMARY KEY,
  schedule_id BIGINT      REFERENCES public.schedules(id) ON DELETE CASCADE,
  -- schedule_id 없이 연월+일로 달 수도 있도록 허용
  year        INT         NOT NULL,
  month       INT         NOT NULL,
  day         INT         NOT NULL,
  user_id     BIGINT      NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
  content     TEXT        NOT NULL,
  created_at  TIMESTAMPTZ DEFAULT now()
);

-- ── 6. 댓글 좋아요/체크 테이블 ──────────────────────────────
CREATE TABLE IF NOT EXISTS public.comment_likes (
  comment_id  BIGINT  NOT NULL REFERENCES public.shift_comments(id) ON DELETE CASCADE,
  user_id     BIGINT  NOT NULL REFERENCES public.app_users(id)      ON DELETE CASCADE,
  created_at  TIMESTAMPTZ DEFAULT now(),
  PRIMARY KEY (comment_id, user_id)
);

-- ══════════════════════════════════════════════════════════════
--  Row Level Security — anon 키 전체 허용
--  (앱 레이어에서 role/status 로 권한을 제어합니다)
-- ══════════════════════════════════════════════════════════════

ALTER TABLE public.app_users       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.schedules       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notices         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notice_reads    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feed_posts      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shift_comments  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comment_likes   ENABLE ROW LEVEL SECURITY;

-- 기존 정책 삭제 후 재생성 (중복 오류 방지)
DO $$ BEGIN
  DROP POLICY IF EXISTS "anon_all" ON public.app_users;
  DROP POLICY IF EXISTS "anon_all" ON public.schedules;
  DROP POLICY IF EXISTS "anon_all" ON public.notices;
  DROP POLICY IF EXISTS "anon_all" ON public.notice_reads;
  DROP POLICY IF EXISTS "anon_all" ON public.feed_posts;
  DROP POLICY IF EXISTS "anon_all" ON public.shift_comments;
  DROP POLICY IF EXISTS "anon_all" ON public.comment_likes;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

CREATE POLICY "anon_all" ON public.app_users      FOR ALL TO anon USING (true) WITH CHECK (true);
CREATE POLICY "anon_all" ON public.schedules      FOR ALL TO anon USING (true) WITH CHECK (true);
CREATE POLICY "anon_all" ON public.notices        FOR ALL TO anon USING (true) WITH CHECK (true);
CREATE POLICY "anon_all" ON public.notice_reads   FOR ALL TO anon USING (true) WITH CHECK (true);
CREATE POLICY "anon_all" ON public.feed_posts     FOR ALL TO anon USING (true) WITH CHECK (true);
CREATE POLICY "anon_all" ON public.shift_comments FOR ALL TO anon USING (true) WITH CHECK (true);
CREATE POLICY "anon_all" ON public.comment_likes  FOR ALL TO anon USING (true) WITH CHECK (true);

-- ══════════════════════════════════════════════════════════════
--  초기 관리자 계정 삽입
-- ══════════════════════════════════════════════════════════════
INSERT INTO public.app_users (name, phone, birth, role, status)
VALUES ('김동권', '0932', '890726', 'admin', 'approved')
ON CONFLICT (name, phone) DO UPDATE SET role = 'admin', status = 'approved';

-- ══════════════════════════════════════════════════════════════
--  확인 쿼리 (실행 후 아래를 따로 실행해서 결과 확인)
-- ══════════════════════════════════════════════════════════════
-- SELECT id, name, phone, role, status FROM public.app_users;
