-- ============================================================
-- ONYX: RLS policies for approval workflow tables
-- Run in Supabase Dashboard -> SQL Editor
-- ============================================================

-- Drop ALL existing policies on each table first, then recreate.
-- This prevents "infinite recursion" from auto-generated dashboard policies.

-- ── approval_requests ────────────────────────────────────────
DO $$
DECLARE pol record;
BEGIN
  FOR pol IN SELECT policyname FROM pg_policies
             WHERE schemaname = 'public' AND tablename = 'approval_requests'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON approval_requests', pol.policyname);
  END LOOP;
END $$;

ALTER TABLE approval_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "anon all approval_requests" ON approval_requests
  FOR ALL TO anon USING (true) WITH CHECK (true);

-- ── approval_decision_log ─────────────────────────────────────
DO $$
DECLARE pol record;
BEGIN
  FOR pol IN SELECT policyname FROM pg_policies
             WHERE schemaname = 'public' AND tablename = 'approval_decision_log'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON approval_decision_log', pol.policyname);
  END LOOP;
END $$;

ALTER TABLE approval_decision_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "anon all approval_decision_log" ON approval_decision_log
  FOR ALL TO anon USING (true) WITH CHECK (true);

-- ── approval_notifications ────────────────────────────────────
DO $$
DECLARE pol record;
BEGIN
  FOR pol IN SELECT policyname FROM pg_policies
             WHERE schemaname = 'public' AND tablename = 'approval_notifications'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON approval_notifications', pol.policyname);
  END LOOP;
END $$;

ALTER TABLE approval_notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "anon all approval_notifications" ON approval_notifications
  FOR ALL TO anon USING (true) WITH CHECK (true);

-- ── feedback_patterns ─────────────────────────────────────────
DO $$
DECLARE pol record;
BEGIN
  FOR pol IN SELECT policyname FROM pg_policies
             WHERE schemaname = 'public' AND tablename = 'feedback_patterns'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON feedback_patterns', pol.policyname);
  END LOOP;
END $$;

ALTER TABLE feedback_patterns ENABLE ROW LEVEL SECURITY;
CREATE POLICY "anon all feedback_patterns" ON feedback_patterns
  FOR ALL TO anon USING (true) WITH CHECK (true);

-- ── privacy_breaches ──────────────────────────────────────────
DO $$
DECLARE pol record;
BEGIN
  FOR pol IN SELECT policyname FROM pg_policies
             WHERE schemaname = 'public' AND tablename = 'privacy_breaches'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON privacy_breaches', pol.policyname);
  END LOOP;
END $$;

ALTER TABLE privacy_breaches ENABLE ROW LEVEL SECURITY;
CREATE POLICY "anon all privacy_breaches" ON privacy_breaches
  FOR ALL TO anon USING (true) WITH CHECK (true);
