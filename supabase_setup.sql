-- ============================================================
-- ONYX — Full Supabase setup (idempotent, safe to re-run)
-- Run in Supabase Dashboard → SQL Editor.
-- Creates every table Onyx uses, enables Realtime, and applies
-- permissive anon RLS policies suitable for the prototype/demo.
-- ============================================================

-- ── 1. Passive PDF/file audit log ────────────────────────────
CREATE TABLE IF NOT EXISTS public.privacy_breaches (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  timestamp timestamp with time zone NOT NULL DEFAULT now(),
  file_name text NOT NULL,
  status text NOT NULL,
  total_breaches integer NOT NULL DEFAULT 0,
  risk_score text NOT NULL,
  breaches jsonb NOT NULL DEFAULT '[]'::jsonb,
  destination text,
  CONSTRAINT privacy_breaches_pkey PRIMARY KEY (id)
);

-- ── 2. Prompt interception audit trail ───────────────────────
CREATE TABLE IF NOT EXISTS public.prompt_interceptions (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  user_id text NOT NULL DEFAULT 'demo-user@onyx.dev'::text,
  source_tool text NOT NULL DEFAULT 'Unknown'::text,
  prompt_excerpt text,
  prompt_length integer DEFAULT 0,
  file_names text[] NOT NULL DEFAULT '{}'::text[],
  detected_issues jsonb NOT NULL DEFAULT '[]'::jsonb,
  total_issues integer NOT NULL DEFAULT 0,
  risk_classification text NOT NULL DEFAULT 'LOW'::text,
  user_action text,
  is_blocked boolean NOT NULL DEFAULT false,
  decision_at timestamp with time zone,
  status text NOT NULL DEFAULT 'INTERCEPTED'::text
    CHECK (status = ANY (ARRAY['INTERCEPTED','PENDING_APPROVAL','APPROVED','REJECTED','EXPIRED'])),
  approval_status text
    CHECK (approval_status IS NULL OR approval_status = ANY (ARRAY['PENDING','APPROVED','REJECTED'])),
  approval_id uuid,
  risk_category text DEFAULT 'UNCLASSIFIED'::text
    CHECK (risk_category = ANY (ARRAY['DATA_SENSITIVITY','POLICY_VIOLATION','PERM_VIOLATION','CREDENTIAL_EXPOSURE','PII_EXPOSURE','UNCLASSIFIED'])),
  risk_reason text,
  organization_id text DEFAULT 'default-org'::text,
  admin_feedback text,
  employee_acknowledged boolean DEFAULT false,
  acknowledged_at timestamp with time zone,
  CONSTRAINT prompt_interceptions_pkey PRIMARY KEY (id)
);

-- Bring an older prompt_interceptions table up to the approval-workflow schema.
ALTER TABLE public.prompt_interceptions
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'INTERCEPTED'::text,
  ADD COLUMN IF NOT EXISTS approval_status text,
  ADD COLUMN IF NOT EXISTS approval_id uuid,
  ADD COLUMN IF NOT EXISTS risk_category text DEFAULT 'UNCLASSIFIED'::text,
  ADD COLUMN IF NOT EXISTS risk_reason text,
  ADD COLUMN IF NOT EXISTS organization_id text DEFAULT 'default-org'::text,
  ADD COLUMN IF NOT EXISTS admin_feedback text,
  ADD COLUMN IF NOT EXISTS employee_acknowledged boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS acknowledged_at timestamp with time zone;

-- ── 3. Admin approval queue ──────────────────────────────────
CREATE TABLE IF NOT EXISTS public.approval_requests (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  prompt_interception_id uuid NOT NULL,
  user_id text NOT NULL,
  organization_id text NOT NULL DEFAULT 'default-org'::text,
  flagged_prompt_excerpt text NOT NULL,
  risk_score integer NOT NULL CHECK (risk_score >= 0 AND risk_score <= 100),
  risk_category text NOT NULL,
  risk_reason text NOT NULL,
  status text NOT NULL DEFAULT 'PENDING'::text
    CHECK (status = ANY (ARRAY['PENDING','APPROVED','REJECTED','EXPIRED'])),
  admin_id text,
  admin_decision text
    CHECK (admin_decision IS NULL OR admin_decision = ANY (ARRAY['APPROVED','REJECTED'])),
  admin_feedback text,
  admin_reasoning text,
  decision_made_at timestamp with time zone,
  user_acknowledged boolean DEFAULT false,
  user_acknowledged_at timestamp with time zone,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  expires_at timestamp with time zone NOT NULL DEFAULT (now() + '7 days'::interval),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT approval_requests_pkey PRIMARY KEY (id),
  CONSTRAINT approval_requests_prompt_interception_id_fkey
    FOREIGN KEY (prompt_interception_id) REFERENCES public.prompt_interceptions(id)
);

-- ── 4. Immutable decision log (audit) ────────────────────────
CREATE TABLE IF NOT EXISTS public.approval_decision_log (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  approval_request_id uuid NOT NULL,
  organization_id text NOT NULL,
  decision text NOT NULL CHECK (decision = ANY (ARRAY['APPROVED','REJECTED'])),
  admin_id text NOT NULL,
  admin_feedback text,
  reasoning text,
  policy_reference text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT approval_decision_log_pkey PRIMARY KEY (id),
  CONSTRAINT approval_decision_log_approval_request_id_fkey
    FOREIGN KEY (approval_request_id) REFERENCES public.approval_requests(id)
);

-- ── 5. Aggregated feedback patterns (systematic learning) ────
CREATE TABLE IF NOT EXISTS public.feedback_patterns (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  organization_id text NOT NULL,
  risk_category text NOT NULL,
  rejection_reason text,
  total_flagged integer NOT NULL DEFAULT 0,
  total_approved integer NOT NULL DEFAULT 0,
  total_rejected integer NOT NULL DEFAULT 0,
  approval_rate numeric DEFAULT 0,
  top_affected_users text[] DEFAULT ARRAY[]::text[],
  top_affected_teams text[] DEFAULT ARRAY[]::text[],
  recommended_training boolean DEFAULT false,
  training_topic text,
  calculated_at timestamp with time zone NOT NULL DEFAULT now(),
  period_start date NOT NULL DEFAULT current_date,
  period_end date NOT NULL DEFAULT current_date,
  CONSTRAINT feedback_patterns_pkey PRIMARY KEY (id)
);

-- ── 6. User-facing approval notifications ────────────────────
CREATE TABLE IF NOT EXISTS public.approval_notifications (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  approval_request_id uuid NOT NULL,
  user_id text NOT NULL,
  notification_type text NOT NULL
    CHECK (notification_type = ANY (ARRAY['APPROVED','REJECTED','PENDING_REMINDER'])),
  message_sent text,
  user_read boolean DEFAULT false,
  user_read_at timestamp with time zone,
  sent_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT approval_notifications_pkey PRIMARY KEY (id),
  CONSTRAINT approval_notifications_approval_request_id_fkey
    FOREIGN KEY (approval_request_id) REFERENCES public.approval_requests(id)
);

-- ============================================================
-- REALTIME — add every table the dashboard/extension subscribe to.
-- (ALTER PUBLICATION errors if a table is already a member, so guard it.)
-- ============================================================
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'privacy_breaches','prompt_interceptions','approval_requests',
    'approval_decision_log','feedback_patterns','approval_notifications'
  ] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    END IF;
  END LOOP;
END $$;

-- ============================================================
-- ROW LEVEL SECURITY — permissive anon access for the prototype.
-- Replace with authenticated, org-scoped policies before production.
-- Drops any pre-existing policies first to avoid conflicts.
-- ============================================================
DO $$
DECLARE tbl text; pol record;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'privacy_breaches','prompt_interceptions','approval_requests',
    'approval_decision_log','feedback_patterns','approval_notifications'
  ] LOOP
    FOR pol IN SELECT policyname FROM pg_policies
               WHERE schemaname = 'public' AND tablename = tbl LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, tbl);
    END LOOP;
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO anon USING (true) WITH CHECK (true)',
      'anon all ' || tbl, tbl
    );
  END LOOP;
END $$;
