-- Yusentro Desktop auth needs PostgREST access as role `authenticated`
-- (anon key + user JWT). PersolHR uses Prisma with a direct DB role, so
-- these grants/policies are often missing on the shared Supabase project.
--
-- Run in: Supabase Dashboard → SQL Editor → New query → Run
-- Project: the same one as VITE_SUPABASE_URL

-- 1) Schema + table privileges (fixes: "permission denied for schema public")
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

GRANT SELECT ON TABLE public.tenant_memberships TO authenticated;
GRANT SELECT ON TABLE public.tenants TO authenticated;
GRANT SELECT ON TABLE public.profiles TO authenticated;
GRANT SELECT ON TABLE public.employees TO authenticated;
GRANT SELECT, INSERT ON TABLE public.profile_update_requests TO authenticated;
GRANT SELECT ON TABLE public.announcements TO authenticated;
GRANT INSERT, DELETE ON TABLE public.announcements TO authenticated;
GRANT SELECT ON TABLE public.departments TO authenticated;

-- 2) Row Level Security — users only see their own membership / profile,
--    tenants they belong to, employees in those tenants, their own
--    profile update requests, and tenant announcements.
ALTER TABLE public.tenant_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profile_update_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS desktop_tenant_memberships_select_own ON public.tenant_memberships;
CREATE POLICY desktop_tenant_memberships_select_own
  ON public.tenant_memberships
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS desktop_tenants_select_member ON public.tenants;
CREATE POLICY desktop_tenants_select_member
  ON public.tenants
  FOR SELECT
  TO authenticated
  USING (
    id IN (
      SELECT tm.tenant_id
      FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status IN ('ACTIVE', 'INVITED')
    )
  );

DROP POLICY IF EXISTS desktop_profiles_select_own ON public.profiles;
CREATE POLICY desktop_profiles_select_own
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS desktop_employees_select_member ON public.employees;
CREATE POLICY desktop_employees_select_member
  ON public.employees
  FOR SELECT
  TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id
      FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status IN ('ACTIVE', 'INVITED')
    )
  );

DROP POLICY IF EXISTS desktop_profile_update_requests_select_own ON public.profile_update_requests;
CREATE POLICY desktop_profile_update_requests_select_own
  ON public.profile_update_requests
  FOR SELECT
  TO authenticated
  USING (
    employee_id IN (
      SELECT e.id
      FROM public.employees e
      WHERE e.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS desktop_profile_update_requests_insert_own ON public.profile_update_requests;
CREATE POLICY desktop_profile_update_requests_insert_own
  ON public.profile_update_requests
  FOR INSERT
  TO authenticated
  WITH CHECK (
    employee_id IN (
      SELECT e.id
      FROM public.employees e
      WHERE e.user_id = auth.uid()
    )
    AND tenant_id IN (
      SELECT tm.tenant_id
      FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status IN ('ACTIVE', 'INVITED')
    )
  );

DROP POLICY IF EXISTS desktop_announcements_select_member ON public.announcements;
CREATE POLICY desktop_announcements_select_member
  ON public.announcements
  FOR SELECT
  TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id
      FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status IN ('ACTIVE', 'INVITED')
    )
  );

DROP POLICY IF EXISTS desktop_announcements_insert_hr ON public.announcements;
CREATE POLICY desktop_announcements_insert_hr
  ON public.announcements
  FOR INSERT
  TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND tenant_id IN (
      SELECT tm.tenant_id
      FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN')
    )
  );

DROP POLICY IF EXISTS desktop_announcements_delete_hr ON public.announcements;
CREATE POLICY desktop_announcements_delete_hr
  ON public.announcements
  FOR DELETE
  TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id
      FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN')
    )
  );

DROP POLICY IF EXISTS desktop_departments_select_member ON public.departments;
CREATE POLICY desktop_departments_select_member
  ON public.departments
  FOR SELECT
  TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id
      FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status IN ('ACTIVE', 'INVITED')
    )
  );

-- Allow reading author names for announcements in the same tenant.
DROP POLICY IF EXISTS desktop_profiles_select_announcement_authors ON public.profiles;
CREATE POLICY desktop_profiles_select_announcement_authors
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (
    user_id IN (
      SELECT a.created_by
      FROM public.announcements a
      WHERE a.tenant_id IN (
        SELECT tm.tenant_id
        FROM public.tenant_memberships tm
        WHERE tm.user_id = auth.uid()
          AND tm.status IN ('ACTIVE', 'INVITED')
      )
    )
  );

-- ─── Attendance + Leave (HR admin pages) ───────────────────────────────────
GRANT SELECT ON TABLE public.attendance_records TO authenticated;
GRANT UPDATE ON TABLE public.attendance_records TO authenticated;
GRANT SELECT ON TABLE public.shifts TO authenticated;
GRANT SELECT, UPDATE ON TABLE public.overtime_requests TO authenticated;
GRANT SELECT, UPDATE ON TABLE public.attendance_correction_requests TO authenticated;
GRANT SELECT, UPDATE ON TABLE public.leave_requests TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.leave_balances TO authenticated;
GRANT SELECT ON TABLE public.leave_policy_defaults TO authenticated;

ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.overtime_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_correction_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_policy_defaults ENABLE ROW LEVEL SECURITY;

-- Tenant members can read attendance/leave data for their workspace.
DROP POLICY IF EXISTS desktop_attendance_records_select_member ON public.attendance_records;
CREATE POLICY desktop_attendance_records_select_member
  ON public.attendance_records FOR SELECT TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status IN ('ACTIVE', 'INVITED')
    )
  );

DROP POLICY IF EXISTS desktop_attendance_records_update_hr ON public.attendance_records;
CREATE POLICY desktop_attendance_records_update_hr
  ON public.attendance_records FOR UPDATE TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'MANAGER')
    )
  );

DROP POLICY IF EXISTS desktop_shifts_select_member ON public.shifts;
CREATE POLICY desktop_shifts_select_member
  ON public.shifts FOR SELECT TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status IN ('ACTIVE', 'INVITED')
    )
  );

GRANT INSERT, UPDATE ON TABLE public.shifts TO authenticated;

DROP POLICY IF EXISTS desktop_shifts_insert_hr ON public.shifts;
CREATE POLICY desktop_shifts_insert_hr
  ON public.shifts FOR INSERT TO authenticated
  WITH CHECK (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN')
    )
  );

DROP POLICY IF EXISTS desktop_shifts_update_hr ON public.shifts;
CREATE POLICY desktop_shifts_update_hr
  ON public.shifts FOR UPDATE TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN')
    )
  )
  WITH CHECK (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN')
    )
  );

DROP POLICY IF EXISTS desktop_overtime_select_member ON public.overtime_requests;
CREATE POLICY desktop_overtime_select_member
  ON public.overtime_requests FOR SELECT TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status IN ('ACTIVE', 'INVITED')
    )
  );

DROP POLICY IF EXISTS desktop_overtime_update_hr ON public.overtime_requests;
CREATE POLICY desktop_overtime_update_hr
  ON public.overtime_requests FOR UPDATE TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'MANAGER')
    )
  );

DROP POLICY IF EXISTS desktop_corrections_select_member ON public.attendance_correction_requests;
CREATE POLICY desktop_corrections_select_member
  ON public.attendance_correction_requests FOR SELECT TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status IN ('ACTIVE', 'INVITED')
    )
  );

DROP POLICY IF EXISTS desktop_corrections_update_hr ON public.attendance_correction_requests;
CREATE POLICY desktop_corrections_update_hr
  ON public.attendance_correction_requests FOR UPDATE TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'MANAGER')
    )
  );

DROP POLICY IF EXISTS desktop_leave_requests_select_member ON public.leave_requests;
CREATE POLICY desktop_leave_requests_select_member
  ON public.leave_requests FOR SELECT TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status IN ('ACTIVE', 'INVITED')
    )
  );

DROP POLICY IF EXISTS desktop_leave_requests_update_hr ON public.leave_requests;
CREATE POLICY desktop_leave_requests_update_hr
  ON public.leave_requests FOR UPDATE TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'MANAGER')
    )
  );

DROP POLICY IF EXISTS desktop_leave_balances_select_member ON public.leave_balances;
CREATE POLICY desktop_leave_balances_select_member
  ON public.leave_balances FOR SELECT TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status IN ('ACTIVE', 'INVITED')
    )
  );

DROP POLICY IF EXISTS desktop_leave_balances_write_hr ON public.leave_balances;
CREATE POLICY desktop_leave_balances_write_hr
  ON public.leave_balances FOR ALL TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'MANAGER')
    )
  )
  WITH CHECK (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'MANAGER')
    )
  );

DROP POLICY IF EXISTS desktop_leave_policy_select_member ON public.leave_policy_defaults;
CREATE POLICY desktop_leave_policy_select_member
  ON public.leave_policy_defaults FOR SELECT TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status IN ('ACTIVE', 'INVITED')
    )
  );

GRANT UPDATE ON TABLE public.leave_policy_defaults TO authenticated;

DROP POLICY IF EXISTS desktop_leave_policy_update_hr ON public.leave_policy_defaults;
CREATE POLICY desktop_leave_policy_update_hr
  ON public.leave_policy_defaults FOR UPDATE TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN')
    )
  )
  WITH CHECK (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN')
    )
  );

-- ─── Payslips + Document Library (ESS + HR shared pages) ───────────────────
GRANT SELECT ON TABLE public.payslips TO authenticated;
GRANT SELECT ON TABLE public.payroll_periods TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.company_documents TO authenticated;

ALTER TABLE public.payslips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payroll_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_documents ENABLE ROW LEVEL SECURITY;

-- Employees see their own released payslips; HR can see all in tenant.
DROP POLICY IF EXISTS desktop_payslips_select_own_or_hr ON public.payslips;
CREATE POLICY desktop_payslips_select_own_or_hr
  ON public.payslips FOR SELECT TO authenticated
  USING (
    (
      employee_id IN (
        SELECT e.id FROM public.employees e WHERE e.user_id = auth.uid()
      )
      AND (status = 'RELEASED' OR is_released = true)
    )
    OR tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'MANAGER')
    )
  );

DROP POLICY IF EXISTS desktop_payroll_periods_select_member ON public.payroll_periods;
CREATE POLICY desktop_payroll_periods_select_member
  ON public.payroll_periods FOR SELECT TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status IN ('ACTIVE', 'INVITED')
    )
  );

-- Published docs for members; drafts + writes for HR.
DROP POLICY IF EXISTS desktop_company_documents_select_member ON public.company_documents;
CREATE POLICY desktop_company_documents_select_member
  ON public.company_documents FOR SELECT TO authenticated
  USING (
    (
      is_published = true
      AND tenant_id IN (
        SELECT tm.tenant_id FROM public.tenant_memberships tm
        WHERE tm.user_id = auth.uid() AND tm.status IN ('ACTIVE', 'INVITED')
      )
    )
    OR tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN')
    )
  );

DROP POLICY IF EXISTS desktop_company_documents_write_hr ON public.company_documents;
DROP POLICY IF EXISTS desktop_company_documents_insert_hr ON public.company_documents;
CREATE POLICY desktop_company_documents_insert_hr
  ON public.company_documents FOR INSERT TO authenticated
  WITH CHECK (
    uploaded_by = auth.uid()
    AND tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN')
    )
  );

DROP POLICY IF EXISTS desktop_company_documents_update_hr ON public.company_documents;
CREATE POLICY desktop_company_documents_update_hr
  ON public.company_documents FOR UPDATE TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN')
    )
  )
  WITH CHECK (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN')
    )
  );

DROP POLICY IF EXISTS desktop_company_documents_delete_hr ON public.company_documents;
CREATE POLICY desktop_company_documents_delete_hr
  ON public.company_documents FOR DELETE TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN')
    )
  );

-- Allow reading uploader names for company documents in the same tenant.
DROP POLICY IF EXISTS desktop_profiles_select_document_uploaders ON public.profiles;
CREATE POLICY desktop_profiles_select_document_uploaders
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (
    user_id IN (
      SELECT d.uploaded_by
      FROM public.company_documents d
      WHERE d.tenant_id IN (
        SELECT tm.tenant_id
        FROM public.tenant_memberships tm
        WHERE tm.user_id = auth.uid()
          AND tm.status IN ('ACTIVE', 'INVITED')
      )
    )
  );

-- ─── Engagement: Social Feed + Recognition ─────────────────────────────────
GRANT SELECT, INSERT ON TABLE public.feed_posts TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.feed_reactions TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.feed_comments TO authenticated;
GRANT SELECT, INSERT ON TABLE public.recognitions TO authenticated;
GRANT SELECT, INSERT ON TABLE public.points_ledger TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.employee_tiers TO authenticated;

ALTER TABLE public.feed_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feed_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feed_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recognitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.points_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_tiers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS desktop_feed_posts_select_member ON public.feed_posts;
CREATE POLICY desktop_feed_posts_select_member
  ON public.feed_posts FOR SELECT TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status IN ('ACTIVE', 'INVITED')
    )
  );

DROP POLICY IF EXISTS desktop_feed_posts_insert_member ON public.feed_posts;
CREATE POLICY desktop_feed_posts_insert_member
  ON public.feed_posts FOR INSERT TO authenticated
  WITH CHECK (
    author_id IN (
      SELECT e.id FROM public.employees e WHERE e.user_id = auth.uid()
    )
    AND tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status = 'ACTIVE'
    )
  );

DROP POLICY IF EXISTS desktop_feed_reactions_select_member ON public.feed_reactions;
CREATE POLICY desktop_feed_reactions_select_member
  ON public.feed_reactions FOR SELECT TO authenticated
  USING (
    post_id IN (
      SELECT p.id FROM public.feed_posts p
      WHERE p.tenant_id IN (
        SELECT tm.tenant_id FROM public.tenant_memberships tm
        WHERE tm.user_id = auth.uid() AND tm.status IN ('ACTIVE', 'INVITED')
      )
    )
  );

DROP POLICY IF EXISTS desktop_feed_reactions_write_own ON public.feed_reactions;
CREATE POLICY desktop_feed_reactions_write_own
  ON public.feed_reactions FOR ALL TO authenticated
  USING (
    employee_id IN (
      SELECT e.id FROM public.employees e WHERE e.user_id = auth.uid()
    )
  )
  WITH CHECK (
    employee_id IN (
      SELECT e.id FROM public.employees e WHERE e.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS desktop_feed_comments_select_member ON public.feed_comments;
CREATE POLICY desktop_feed_comments_select_member
  ON public.feed_comments FOR SELECT TO authenticated
  USING (
    post_id IN (
      SELECT p.id FROM public.feed_posts p
      WHERE p.tenant_id IN (
        SELECT tm.tenant_id FROM public.tenant_memberships tm
        WHERE tm.user_id = auth.uid() AND tm.status IN ('ACTIVE', 'INVITED')
      )
    )
  );

DROP POLICY IF EXISTS desktop_feed_comments_insert_own ON public.feed_comments;
CREATE POLICY desktop_feed_comments_insert_own
  ON public.feed_comments FOR INSERT TO authenticated
  WITH CHECK (
    author_id IN (
      SELECT e.id FROM public.employees e WHERE e.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS desktop_feed_comments_delete_own ON public.feed_comments;
CREATE POLICY desktop_feed_comments_delete_own
  ON public.feed_comments FOR DELETE TO authenticated
  USING (
    author_id IN (
      SELECT e.id FROM public.employees e WHERE e.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS desktop_recognitions_select_member ON public.recognitions;
CREATE POLICY desktop_recognitions_select_member
  ON public.recognitions FOR SELECT TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status IN ('ACTIVE', 'INVITED')
    )
  );

DROP POLICY IF EXISTS desktop_recognitions_insert_member ON public.recognitions;
CREATE POLICY desktop_recognitions_insert_member
  ON public.recognitions FOR INSERT TO authenticated
  WITH CHECK (
    giver_id IN (
      SELECT e.id FROM public.employees e WHERE e.user_id = auth.uid()
    )
    AND tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status = 'ACTIVE'
    )
  );

-- Ledger/tier writes for awarding recognition points (giver + receiver).
DROP POLICY IF EXISTS desktop_points_ledger_select_member ON public.points_ledger;
CREATE POLICY desktop_points_ledger_select_member
  ON public.points_ledger FOR SELECT TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status IN ('ACTIVE', 'INVITED')
    )
  );

DROP POLICY IF EXISTS desktop_points_ledger_insert_member ON public.points_ledger;
CREATE POLICY desktop_points_ledger_insert_member
  ON public.points_ledger FOR INSERT TO authenticated
  WITH CHECK (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status = 'ACTIVE'
    )
    AND employee_id IN (
      SELECT e.id FROM public.employees e
      WHERE e.tenant_id IN (
        SELECT tm.tenant_id FROM public.tenant_memberships tm
        WHERE tm.user_id = auth.uid() AND tm.status = 'ACTIVE'
      )
    )
  );

DROP POLICY IF EXISTS desktop_employee_tiers_select_member ON public.employee_tiers;
CREATE POLICY desktop_employee_tiers_select_member
  ON public.employee_tiers FOR SELECT TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status IN ('ACTIVE', 'INVITED')
    )
  );

DROP POLICY IF EXISTS desktop_employee_tiers_write_member ON public.employee_tiers;
CREATE POLICY desktop_employee_tiers_write_member
  ON public.employee_tiers FOR ALL TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status = 'ACTIVE'
    )
  )
  WITH CHECK (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status = 'ACTIVE'
    )
  );

-- ─── Points leaderboard helpers + Badges ───────────────────────────────────
GRANT SELECT ON TABLE public.tier_configs TO authenticated;
GRANT SELECT ON TABLE public.badges TO authenticated;
GRANT SELECT ON TABLE public.employee_badges TO authenticated;

ALTER TABLE public.tier_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.badges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_badges ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS desktop_tier_configs_select_member ON public.tier_configs;
CREATE POLICY desktop_tier_configs_select_member
  ON public.tier_configs FOR SELECT TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status IN ('ACTIVE', 'INVITED')
    )
  );

-- System badges (tenant_id IS NULL) + tenant custom badges.
DROP POLICY IF EXISTS desktop_badges_select_member ON public.badges;
CREATE POLICY desktop_badges_select_member
  ON public.badges FOR SELECT TO authenticated
  USING (
    tenant_id IS NULL
    OR tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status IN ('ACTIVE', 'INVITED')
    )
  );

DROP POLICY IF EXISTS desktop_employee_badges_select_member ON public.employee_badges;
CREATE POLICY desktop_employee_badges_select_member
  ON public.employee_badges FOR SELECT TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status IN ('ACTIVE', 'INVITED')
    )
  );

-- ─── People: org lookups (teams / positions) ───────────────────────────────
GRANT SELECT ON TABLE public.teams TO authenticated;
GRANT SELECT ON TABLE public.positions TO authenticated;

ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.positions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS desktop_teams_select_member ON public.teams;
CREATE POLICY desktop_teams_select_member
  ON public.teams FOR SELECT TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status IN ('ACTIVE', 'INVITED')
    )
  );

DROP POLICY IF EXISTS desktop_positions_select_member ON public.positions;
CREATE POLICY desktop_positions_select_member
  ON public.positions FOR SELECT TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status IN ('ACTIVE', 'INVITED')
    )
  );

-- ─── Rewards, EOTM, Quizzes, Surveys ───────────────────────────────────────
GRANT SELECT, UPDATE ON TABLE public.rewards TO authenticated;
GRANT SELECT, INSERT ON TABLE public.reward_redemptions TO authenticated;
GRANT SELECT ON TABLE public.eotm_winners TO authenticated;
GRANT SELECT, INSERT ON TABLE public.eotm_nominations TO authenticated;
GRANT SELECT ON TABLE public.quizzes TO authenticated;
GRANT SELECT ON TABLE public.quiz_questions TO authenticated;
GRANT SELECT ON TABLE public.quiz_options TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.quiz_attempts TO authenticated;
GRANT SELECT, INSERT ON TABLE public.quiz_responses TO authenticated;
GRANT SELECT ON TABLE public.surveys TO authenticated;
GRANT SELECT ON TABLE public.survey_questions TO authenticated;
GRANT SELECT ON TABLE public.survey_options TO authenticated;
GRANT SELECT, INSERT ON TABLE public.survey_responses TO authenticated;
GRANT SELECT, INSERT ON TABLE public.survey_answers TO authenticated;

ALTER TABLE public.rewards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reward_redemptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eotm_winners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eotm_nominations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quizzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.surveys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.survey_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.survey_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.survey_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.survey_answers ENABLE ROW LEVEL SECURITY;

-- Rewards
DROP POLICY IF EXISTS desktop_rewards_select_member ON public.rewards;
CREATE POLICY desktop_rewards_select_member
  ON public.rewards FOR SELECT TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status IN ('ACTIVE', 'INVITED')
    )
  );

DROP POLICY IF EXISTS desktop_rewards_update_member ON public.rewards;
CREATE POLICY desktop_rewards_update_member
  ON public.rewards FOR UPDATE TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status = 'ACTIVE'
    )
  );

DROP POLICY IF EXISTS desktop_reward_redemptions_select_own ON public.reward_redemptions;
CREATE POLICY desktop_reward_redemptions_select_own
  ON public.reward_redemptions FOR SELECT TO authenticated
  USING (
    employee_id IN (
      SELECT e.id FROM public.employees e WHERE e.user_id = auth.uid()
    )
    OR tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN')
    )
  );

DROP POLICY IF EXISTS desktop_reward_redemptions_insert_own ON public.reward_redemptions;
CREATE POLICY desktop_reward_redemptions_insert_own
  ON public.reward_redemptions FOR INSERT TO authenticated
  WITH CHECK (
    employee_id IN (
      SELECT e.id FROM public.employees e WHERE e.user_id = auth.uid()
    )
    AND tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status = 'ACTIVE'
    )
  );

-- EOTM
DROP POLICY IF EXISTS desktop_eotm_winners_select_member ON public.eotm_winners;
CREATE POLICY desktop_eotm_winners_select_member
  ON public.eotm_winners FOR SELECT TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status IN ('ACTIVE', 'INVITED')
    )
  );

DROP POLICY IF EXISTS desktop_eotm_nominations_select_member ON public.eotm_nominations;
CREATE POLICY desktop_eotm_nominations_select_member
  ON public.eotm_nominations FOR SELECT TO authenticated
  USING (
    nominator_id IN (
      SELECT e.id FROM public.employees e WHERE e.user_id = auth.uid()
    )
    OR tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'MANAGER')
    )
  );

DROP POLICY IF EXISTS desktop_eotm_nominations_insert_own ON public.eotm_nominations;
CREATE POLICY desktop_eotm_nominations_insert_own
  ON public.eotm_nominations FOR INSERT TO authenticated
  WITH CHECK (
    nominator_id IN (
      SELECT e.id FROM public.employees e WHERE e.user_id = auth.uid()
    )
    AND tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status = 'ACTIVE'
    )
  );

-- Quizzes
DROP POLICY IF EXISTS desktop_quizzes_select_member ON public.quizzes;
CREATE POLICY desktop_quizzes_select_member
  ON public.quizzes FOR SELECT TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status IN ('ACTIVE', 'INVITED')
    )
  );

DROP POLICY IF EXISTS desktop_quiz_questions_select_member ON public.quiz_questions;
CREATE POLICY desktop_quiz_questions_select_member
  ON public.quiz_questions FOR SELECT TO authenticated
  USING (
    quiz_id IN (
      SELECT q.id FROM public.quizzes q
      WHERE q.tenant_id IN (
        SELECT tm.tenant_id FROM public.tenant_memberships tm
        WHERE tm.user_id = auth.uid() AND tm.status IN ('ACTIVE', 'INVITED')
      )
    )
  );

DROP POLICY IF EXISTS desktop_quiz_options_select_member ON public.quiz_options;
CREATE POLICY desktop_quiz_options_select_member
  ON public.quiz_options FOR SELECT TO authenticated
  USING (
    question_id IN (
      SELECT qq.id FROM public.quiz_questions qq
      JOIN public.quizzes q ON q.id = qq.quiz_id
      WHERE q.tenant_id IN (
        SELECT tm.tenant_id FROM public.tenant_memberships tm
        WHERE tm.user_id = auth.uid() AND tm.status IN ('ACTIVE', 'INVITED')
      )
    )
  );

DROP POLICY IF EXISTS desktop_quiz_attempts_select_own ON public.quiz_attempts;
CREATE POLICY desktop_quiz_attempts_select_own
  ON public.quiz_attempts FOR SELECT TO authenticated
  USING (
    employee_id IN (
      SELECT e.id FROM public.employees e WHERE e.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS desktop_quiz_attempts_write_own ON public.quiz_attempts;
CREATE POLICY desktop_quiz_attempts_write_own
  ON public.quiz_attempts FOR ALL TO authenticated
  USING (
    employee_id IN (
      SELECT e.id FROM public.employees e WHERE e.user_id = auth.uid()
    )
  )
  WITH CHECK (
    employee_id IN (
      SELECT e.id FROM public.employees e WHERE e.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS desktop_quiz_responses_select_own ON public.quiz_responses;
CREATE POLICY desktop_quiz_responses_select_own
  ON public.quiz_responses FOR SELECT TO authenticated
  USING (
    attempt_id IN (
      SELECT a.id FROM public.quiz_attempts a
      WHERE a.employee_id IN (
        SELECT e.id FROM public.employees e WHERE e.user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS desktop_quiz_responses_insert_own ON public.quiz_responses;
CREATE POLICY desktop_quiz_responses_insert_own
  ON public.quiz_responses FOR INSERT TO authenticated
  WITH CHECK (
    attempt_id IN (
      SELECT a.id FROM public.quiz_attempts a
      WHERE a.employee_id IN (
        SELECT e.id FROM public.employees e WHERE e.user_id = auth.uid()
      )
    )
  );

-- Surveys
DROP POLICY IF EXISTS desktop_surveys_select_member ON public.surveys;
CREATE POLICY desktop_surveys_select_member
  ON public.surveys FOR SELECT TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status IN ('ACTIVE', 'INVITED')
    )
  );

DROP POLICY IF EXISTS desktop_survey_questions_select_member ON public.survey_questions;
CREATE POLICY desktop_survey_questions_select_member
  ON public.survey_questions FOR SELECT TO authenticated
  USING (
    survey_id IN (
      SELECT s.id FROM public.surveys s
      WHERE s.tenant_id IN (
        SELECT tm.tenant_id FROM public.tenant_memberships tm
        WHERE tm.user_id = auth.uid() AND tm.status IN ('ACTIVE', 'INVITED')
      )
    )
  );

DROP POLICY IF EXISTS desktop_survey_options_select_member ON public.survey_options;
CREATE POLICY desktop_survey_options_select_member
  ON public.survey_options FOR SELECT TO authenticated
  USING (
    question_id IN (
      SELECT sq.id FROM public.survey_questions sq
      JOIN public.surveys s ON s.id = sq.survey_id
      WHERE s.tenant_id IN (
        SELECT tm.tenant_id FROM public.tenant_memberships tm
        WHERE tm.user_id = auth.uid() AND tm.status IN ('ACTIVE', 'INVITED')
      )
    )
  );

DROP POLICY IF EXISTS desktop_survey_responses_select_own ON public.survey_responses;
CREATE POLICY desktop_survey_responses_select_own
  ON public.survey_responses FOR SELECT TO authenticated
  USING (
    employee_id IN (
      SELECT e.id FROM public.employees e WHERE e.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS desktop_survey_responses_insert_own ON public.survey_responses;
CREATE POLICY desktop_survey_responses_insert_own
  ON public.survey_responses FOR INSERT TO authenticated
  WITH CHECK (
    employee_id IN (
      SELECT e.id FROM public.employees e WHERE e.user_id = auth.uid()
    )
    AND tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid() AND tm.status = 'ACTIVE'
    )
  );

DROP POLICY IF EXISTS desktop_survey_answers_select_own ON public.survey_answers;
CREATE POLICY desktop_survey_answers_select_own
  ON public.survey_answers FOR SELECT TO authenticated
  USING (
    response_id IN (
      SELECT r.id FROM public.survey_responses r
      WHERE r.employee_id IN (
        SELECT e.id FROM public.employees e WHERE e.user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS desktop_survey_answers_insert_own ON public.survey_answers;
CREATE POLICY desktop_survey_answers_insert_own
  ON public.survey_answers FOR INSERT TO authenticated
  WITH CHECK (
    response_id IN (
      SELECT r.id FROM public.survey_responses r
      WHERE r.employee_id IN (
        SELECT e.id FROM public.employees e WHERE e.user_id = auth.uid()
      )
    )
  );

-- ─── Organization: manage depts / teams / positions + head names ───────────
GRANT INSERT, UPDATE ON TABLE public.departments TO authenticated;
GRANT INSERT, UPDATE ON TABLE public.teams TO authenticated;
GRANT INSERT, UPDATE ON TABLE public.positions TO authenticated;

ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS desktop_departments_insert_hr ON public.departments;
CREATE POLICY desktop_departments_insert_hr
  ON public.departments FOR INSERT TO authenticated
  WITH CHECK (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN')
    )
  );

DROP POLICY IF EXISTS desktop_departments_update_hr ON public.departments;
CREATE POLICY desktop_departments_update_hr
  ON public.departments FOR UPDATE TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN')
    )
  )
  WITH CHECK (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN')
    )
  );

DROP POLICY IF EXISTS desktop_teams_insert_hr ON public.teams;
CREATE POLICY desktop_teams_insert_hr
  ON public.teams FOR INSERT TO authenticated
  WITH CHECK (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN')
    )
  );

DROP POLICY IF EXISTS desktop_teams_update_hr ON public.teams;
CREATE POLICY desktop_teams_update_hr
  ON public.teams FOR UPDATE TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN')
    )
  )
  WITH CHECK (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN')
    )
  );

DROP POLICY IF EXISTS desktop_positions_insert_hr ON public.positions;
CREATE POLICY desktop_positions_insert_hr
  ON public.positions FOR INSERT TO authenticated
  WITH CHECK (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN')
    )
  );

DROP POLICY IF EXISTS desktop_positions_update_hr ON public.positions;
CREATE POLICY desktop_positions_update_hr
  ON public.positions FOR UPDATE TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN')
    )
  )
  WITH CHECK (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN')
    )
  );

-- Department heads + team leaders (for org chart / directory labels)
DROP POLICY IF EXISTS desktop_profiles_select_org_heads ON public.profiles;
CREATE POLICY desktop_profiles_select_org_heads
  ON public.profiles FOR SELECT TO authenticated
  USING (
    user_id IN (
      SELECT d.department_head_user_id
      FROM public.departments d
      WHERE d.department_head_user_id IS NOT NULL
        AND d.tenant_id IN (
          SELECT tm.tenant_id FROM public.tenant_memberships tm
          WHERE tm.user_id = auth.uid() AND tm.status IN ('ACTIVE', 'INVITED')
        )
      UNION
      SELECT t.team_leader_user_id
      FROM public.teams t
      WHERE t.team_leader_user_id IS NOT NULL
        AND t.tenant_id IN (
          SELECT tm.tenant_id FROM public.tenant_memberships tm
          WHERE tm.user_id = auth.uid() AND tm.status IN ('ACTIVE', 'INVITED')
        )
    )
  );

-- ─── HR Requests: profile updates + document certificates ─────────────────
GRANT UPDATE ON TABLE public.profile_update_requests TO authenticated;
GRANT UPDATE ON TABLE public.employees TO authenticated;
GRANT SELECT, UPDATE ON TABLE public.document_requests TO authenticated;

ALTER TABLE public.document_requests ENABLE ROW LEVEL SECURITY;

-- HR can list all profile update requests in their tenant (employees still have own SELECT).
DROP POLICY IF EXISTS desktop_profile_update_requests_select_hr ON public.profile_update_requests;
CREATE POLICY desktop_profile_update_requests_select_hr
  ON public.profile_update_requests FOR SELECT TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status IN ('ACTIVE', 'INVITED')
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'MANAGER', 'AUDITOR', 'PAYROLL_ADMIN')
    )
  );

DROP POLICY IF EXISTS desktop_profile_update_requests_update_hr ON public.profile_update_requests;
CREATE POLICY desktop_profile_update_requests_update_hr
  ON public.profile_update_requests FOR UPDATE TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN')
    )
  )
  WITH CHECK (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN')
    )
  );

-- Apply approved profile fields onto employees
DROP POLICY IF EXISTS desktop_employees_update_hr ON public.employees;
CREATE POLICY desktop_employees_update_hr
  ON public.employees FOR UPDATE TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN')
    )
  )
  WITH CHECK (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN')
    )
  );

DROP POLICY IF EXISTS desktop_document_requests_select_member ON public.document_requests;
CREATE POLICY desktop_document_requests_select_member
  ON public.document_requests FOR SELECT TO authenticated
  USING (
    employee_id IN (
      SELECT e.id FROM public.employees e WHERE e.user_id = auth.uid()
    )
    OR tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status IN ('ACTIVE', 'INVITED')
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'MANAGER', 'AUDITOR', 'PAYROLL_ADMIN')
    )
  );

DROP POLICY IF EXISTS desktop_document_requests_update_hr ON public.document_requests;
CREATE POLICY desktop_document_requests_update_hr
  ON public.document_requests FOR UPDATE TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN')
    )
  )
  WITH CHECK (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN')
    )
  );

-- ─── Payroll: periods, contributions, loans ───────────────────────────────
GRANT SELECT, INSERT, UPDATE ON TABLE public.payroll_periods TO authenticated;
GRANT SELECT, INSERT ON TABLE public.payroll_period_employees TO authenticated;
GRANT SELECT, UPDATE ON TABLE public.payslips TO authenticated;
GRANT SELECT ON TABLE public.government_contributions TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.employee_loans TO authenticated;
GRANT SELECT ON TABLE public.loan_payments TO authenticated;

ALTER TABLE public.payroll_period_employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.government_contributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_loans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loan_payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS desktop_payroll_periods_insert_hr ON public.payroll_periods;
CREATE POLICY desktop_payroll_periods_insert_hr
  ON public.payroll_periods FOR INSERT TO authenticated
  WITH CHECK (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'PAYROLL_ADMIN')
    )
  );

DROP POLICY IF EXISTS desktop_payroll_periods_update_hr ON public.payroll_periods;
CREATE POLICY desktop_payroll_periods_update_hr
  ON public.payroll_periods FOR UPDATE TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'PAYROLL_ADMIN')
    )
  )
  WITH CHECK (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'PAYROLL_ADMIN')
    )
  );

DROP POLICY IF EXISTS desktop_payroll_period_employees_select_hr ON public.payroll_period_employees;
CREATE POLICY desktop_payroll_period_employees_select_hr
  ON public.payroll_period_employees FOR SELECT TO authenticated
  USING (
    payroll_period_id IN (
      SELECT p.id FROM public.payroll_periods p
      WHERE p.tenant_id IN (
        SELECT tm.tenant_id FROM public.tenant_memberships tm
        WHERE tm.user_id = auth.uid() AND tm.status IN ('ACTIVE', 'INVITED')
      )
    )
  );

DROP POLICY IF EXISTS desktop_payroll_period_employees_insert_hr ON public.payroll_period_employees;
CREATE POLICY desktop_payroll_period_employees_insert_hr
  ON public.payroll_period_employees FOR INSERT TO authenticated
  WITH CHECK (
    payroll_period_id IN (
      SELECT p.id FROM public.payroll_periods p
      WHERE p.tenant_id IN (
        SELECT tm.tenant_id FROM public.tenant_memberships tm
        WHERE tm.user_id = auth.uid()
          AND tm.status = 'ACTIVE'
          AND tm.role IN ('OWNER', 'HR_ADMIN', 'PAYROLL_ADMIN')
      )
    )
  );

DROP POLICY IF EXISTS desktop_payslips_update_hr ON public.payslips;
CREATE POLICY desktop_payslips_update_hr
  ON public.payslips FOR UPDATE TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'PAYROLL_ADMIN')
    )
  )
  WITH CHECK (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'PAYROLL_ADMIN')
    )
  );

DROP POLICY IF EXISTS desktop_gov_contributions_select_hr ON public.government_contributions;
CREATE POLICY desktop_gov_contributions_select_hr
  ON public.government_contributions FOR SELECT TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status IN ('ACTIVE', 'INVITED')
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'PAYROLL_ADMIN', 'MANAGER', 'AUDITOR')
    )
  );

DROP POLICY IF EXISTS desktop_employee_loans_select_hr ON public.employee_loans;
CREATE POLICY desktop_employee_loans_select_hr
  ON public.employee_loans FOR SELECT TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status IN ('ACTIVE', 'INVITED')
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'PAYROLL_ADMIN', 'MANAGER', 'AUDITOR')
    )
    OR employee_id IN (
      SELECT e.id FROM public.employees e WHERE e.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS desktop_employee_loans_insert_hr ON public.employee_loans;
CREATE POLICY desktop_employee_loans_insert_hr
  ON public.employee_loans FOR INSERT TO authenticated
  WITH CHECK (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'PAYROLL_ADMIN')
    )
  );

DROP POLICY IF EXISTS desktop_employee_loans_update_hr ON public.employee_loans;
CREATE POLICY desktop_employee_loans_update_hr
  ON public.employee_loans FOR UPDATE TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'PAYROLL_ADMIN')
    )
  )
  WITH CHECK (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'PAYROLL_ADMIN')
    )
  );

DROP POLICY IF EXISTS desktop_loan_payments_select_hr ON public.loan_payments;
CREATE POLICY desktop_loan_payments_select_hr
  ON public.loan_payments FOR SELECT TO authenticated
  USING (
    loan_id IN (
      SELECT l.id FROM public.employee_loans l
      WHERE l.tenant_id IN (
        SELECT tm.tenant_id FROM public.tenant_memberships tm
        WHERE tm.user_id = auth.uid()
          AND tm.status IN ('ACTIVE', 'INVITED')
          AND tm.role IN ('OWNER', 'HR_ADMIN', 'PAYROLL_ADMIN', 'MANAGER', 'AUDITOR')
      )
    )
  );

-- Ensure PAYROLL_ADMIN can read payslips (existing policy is OWNER/HR_ADMIN/MANAGER).
DROP POLICY IF EXISTS desktop_payslips_select_payroll_admin ON public.payslips;
CREATE POLICY desktop_payslips_select_payroll_admin
  ON public.payslips FOR SELECT TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role = 'PAYROLL_ADMIN'
    )
  );

-- ─── Payroll outsourcing, settings, pay templates ─────────────────────────
GRANT SELECT, INSERT, UPDATE ON TABLE public.payroll_outsourcing TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.tenant_payroll_settings TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.pay_templates TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.pay_template_allowances TO authenticated;

ALTER TABLE public.payroll_outsourcing ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_payroll_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pay_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pay_template_allowances ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS desktop_payroll_outsourcing_select_hr ON public.payroll_outsourcing;
CREATE POLICY desktop_payroll_outsourcing_select_hr
  ON public.payroll_outsourcing FOR SELECT TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status IN ('ACTIVE', 'INVITED')
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'PAYROLL_ADMIN', 'MANAGER', 'AUDITOR')
    )
  );

DROP POLICY IF EXISTS desktop_payroll_outsourcing_insert_hr ON public.payroll_outsourcing;
CREATE POLICY desktop_payroll_outsourcing_insert_hr
  ON public.payroll_outsourcing FOR INSERT TO authenticated
  WITH CHECK (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'PAYROLL_ADMIN')
    )
  );

DROP POLICY IF EXISTS desktop_payroll_outsourcing_update_hr ON public.payroll_outsourcing;
CREATE POLICY desktop_payroll_outsourcing_update_hr
  ON public.payroll_outsourcing FOR UPDATE TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'PAYROLL_ADMIN')
    )
  )
  WITH CHECK (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'PAYROLL_ADMIN')
    )
  );

DROP POLICY IF EXISTS desktop_tenant_payroll_settings_select_hr ON public.tenant_payroll_settings;
CREATE POLICY desktop_tenant_payroll_settings_select_hr
  ON public.tenant_payroll_settings FOR SELECT TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status IN ('ACTIVE', 'INVITED')
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'PAYROLL_ADMIN', 'MANAGER', 'AUDITOR')
    )
  );

DROP POLICY IF EXISTS desktop_tenant_payroll_settings_insert_hr ON public.tenant_payroll_settings;
CREATE POLICY desktop_tenant_payroll_settings_insert_hr
  ON public.tenant_payroll_settings FOR INSERT TO authenticated
  WITH CHECK (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'PAYROLL_ADMIN')
    )
  );

DROP POLICY IF EXISTS desktop_tenant_payroll_settings_update_hr ON public.tenant_payroll_settings;
CREATE POLICY desktop_tenant_payroll_settings_update_hr
  ON public.tenant_payroll_settings FOR UPDATE TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'PAYROLL_ADMIN')
    )
  )
  WITH CHECK (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'PAYROLL_ADMIN')
    )
  );

DROP POLICY IF EXISTS desktop_pay_templates_select_hr ON public.pay_templates;
CREATE POLICY desktop_pay_templates_select_hr
  ON public.pay_templates FOR SELECT TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status IN ('ACTIVE', 'INVITED')
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'PAYROLL_ADMIN', 'MANAGER', 'AUDITOR')
    )
  );

DROP POLICY IF EXISTS desktop_pay_templates_insert_hr ON public.pay_templates;
CREATE POLICY desktop_pay_templates_insert_hr
  ON public.pay_templates FOR INSERT TO authenticated
  WITH CHECK (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'PAYROLL_ADMIN')
    )
  );

DROP POLICY IF EXISTS desktop_pay_templates_update_hr ON public.pay_templates;
CREATE POLICY desktop_pay_templates_update_hr
  ON public.pay_templates FOR UPDATE TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'PAYROLL_ADMIN')
    )
  )
  WITH CHECK (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'PAYROLL_ADMIN')
    )
  );

DROP POLICY IF EXISTS desktop_pay_template_allowances_select_hr ON public.pay_template_allowances;
CREATE POLICY desktop_pay_template_allowances_select_hr
  ON public.pay_template_allowances FOR SELECT TO authenticated
  USING (
    pay_template_id IN (
      SELECT t.id FROM public.pay_templates t
      WHERE t.tenant_id IN (
        SELECT tm.tenant_id FROM public.tenant_memberships tm
        WHERE tm.user_id = auth.uid() AND tm.status IN ('ACTIVE', 'INVITED')
      )
    )
  );

DROP POLICY IF EXISTS desktop_pay_template_allowances_insert_hr ON public.pay_template_allowances;
CREATE POLICY desktop_pay_template_allowances_insert_hr
  ON public.pay_template_allowances FOR INSERT TO authenticated
  WITH CHECK (
    pay_template_id IN (
      SELECT t.id FROM public.pay_templates t
      WHERE t.tenant_id IN (
        SELECT tm.tenant_id FROM public.tenant_memberships tm
        WHERE tm.user_id = auth.uid()
          AND tm.status = 'ACTIVE'
          AND tm.role IN ('OWNER', 'HR_ADMIN', 'PAYROLL_ADMIN')
      )
    )
  );

DROP POLICY IF EXISTS desktop_pay_template_allowances_delete_hr ON public.pay_template_allowances;
CREATE POLICY desktop_pay_template_allowances_delete_hr
  ON public.pay_template_allowances FOR DELETE TO authenticated
  USING (
    pay_template_id IN (
      SELECT t.id FROM public.pay_templates t
      WHERE t.tenant_id IN (
        SELECT tm.tenant_id FROM public.tenant_memberships tm
        WHERE tm.user_id = auth.uid()
          AND tm.status = 'ACTIVE'
          AND tm.role IN ('OWNER', 'HR_ADMIN', 'PAYROLL_ADMIN')
      )
    )
  );

-- ─── Recruitment: requisitions, postings, candidates, referrals ───────────
GRANT SELECT, INSERT, UPDATE ON TABLE public.job_requisitions TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.job_postings TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.candidates TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.referrals TO authenticated;

ALTER TABLE public.job_requisitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.job_postings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.candidates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;

-- Job requisitions
DROP POLICY IF EXISTS desktop_job_requisitions_select_hr ON public.job_requisitions;
CREATE POLICY desktop_job_requisitions_select_hr
  ON public.job_requisitions FOR SELECT TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status IN ('ACTIVE', 'INVITED')
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'RECRUITER', 'MANAGER', 'AUDITOR')
    )
  );

DROP POLICY IF EXISTS desktop_job_requisitions_insert_hr ON public.job_requisitions;
CREATE POLICY desktop_job_requisitions_insert_hr
  ON public.job_requisitions FOR INSERT TO authenticated
  WITH CHECK (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'RECRUITER')
    )
  );

DROP POLICY IF EXISTS desktop_job_requisitions_update_hr ON public.job_requisitions;
CREATE POLICY desktop_job_requisitions_update_hr
  ON public.job_requisitions FOR UPDATE TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'RECRUITER')
    )
  )
  WITH CHECK (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'RECRUITER')
    )
  );

-- Job postings
DROP POLICY IF EXISTS desktop_job_postings_select_hr ON public.job_postings;
CREATE POLICY desktop_job_postings_select_hr
  ON public.job_postings FOR SELECT TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status IN ('ACTIVE', 'INVITED')
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'RECRUITER', 'MANAGER', 'AUDITOR')
    )
  );

DROP POLICY IF EXISTS desktop_job_postings_insert_hr ON public.job_postings;
CREATE POLICY desktop_job_postings_insert_hr
  ON public.job_postings FOR INSERT TO authenticated
  WITH CHECK (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'RECRUITER')
    )
  );

DROP POLICY IF EXISTS desktop_job_postings_update_hr ON public.job_postings;
CREATE POLICY desktop_job_postings_update_hr
  ON public.job_postings FOR UPDATE TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'RECRUITER')
    )
  )
  WITH CHECK (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'RECRUITER')
    )
  );

-- Candidates
DROP POLICY IF EXISTS desktop_candidates_select_hr ON public.candidates;
CREATE POLICY desktop_candidates_select_hr
  ON public.candidates FOR SELECT TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status IN ('ACTIVE', 'INVITED')
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'RECRUITER', 'MANAGER', 'AUDITOR')
    )
  );

DROP POLICY IF EXISTS desktop_candidates_insert_hr ON public.candidates;
CREATE POLICY desktop_candidates_insert_hr
  ON public.candidates FOR INSERT TO authenticated
  WITH CHECK (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'RECRUITER')
    )
  );

DROP POLICY IF EXISTS desktop_candidates_update_hr ON public.candidates;
CREATE POLICY desktop_candidates_update_hr
  ON public.candidates FOR UPDATE TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'RECRUITER')
    )
  )
  WITH CHECK (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'RECRUITER')
    )
  );

-- Referrals
DROP POLICY IF EXISTS desktop_referrals_select_hr ON public.referrals;
CREATE POLICY desktop_referrals_select_hr
  ON public.referrals FOR SELECT TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status IN ('ACTIVE', 'INVITED')
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'RECRUITER', 'MANAGER', 'AUDITOR')
    )
  );

DROP POLICY IF EXISTS desktop_referrals_insert_hr ON public.referrals;
CREATE POLICY desktop_referrals_insert_hr
  ON public.referrals FOR INSERT TO authenticated
  WITH CHECK (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'RECRUITER')
    )
  );

DROP POLICY IF EXISTS desktop_referrals_update_hr ON public.referrals;
CREATE POLICY desktop_referrals_update_hr
  ON public.referrals FOR UPDATE TO authenticated
  USING (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'RECRUITER')
    )
  )
  WITH CHECK (
    tenant_id IN (
      SELECT tm.tenant_id FROM public.tenant_memberships tm
      WHERE tm.user_id = auth.uid()
        AND tm.status = 'ACTIVE'
        AND tm.role IN ('OWNER', 'HR_ADMIN', 'RECRUITER')
    )
  );
