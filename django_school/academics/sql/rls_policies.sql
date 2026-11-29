-- PostgreSQL Row-Level Security (RLS) Policies for Ghana Multi-School ERP
-- Enforces strict database-level multi-tenant isolation and parent/student scoping.
-- Session variables set per transaction by TenantRLSMiddleware / Express RLS pool:
--   app.current_school_id   : integer ID of authenticated school tenant
--   app.current_portal_role : 'admin' | 'staff' | 'teacher' | 'student' | 'parent'
--   app.linked_student_ids  : comma-separated integer IDs for student/parent portals
--   app.bypass_rls          : 'on' strictly during login/registration lookup

CREATE OR REPLACE FUNCTION app_current_school_id() RETURNS integer AS $$
  SELECT NULLIF(current_setting('app.current_school_id', true), '')::integer;
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION app_is_bypass_rls() RETURNS boolean AS $$
  SELECT COALESCE(current_setting('app.bypass_rls', true), '') = 'on';
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION app_linked_student_ids() RETURNS integer[] AS $$
  SELECT COALESCE(
    string_to_array(NULLIF(current_setting('app.linked_student_ids', true), ''), ',')::integer[],
    ARRAY[]::integer[]
  );
$$ LANGUAGE sql STABLE;

-- Schools table isolation (each school sees only its own tenant record unless bypassing for auth)
ALTER TABLE IF EXISTS schools ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS schools FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_schools ON schools;
CREATE POLICY tenant_isolation_schools ON schools
  USING (app_is_bypass_rls() OR id = app_current_school_id())
  WITH CHECK (app_is_bypass_rls() OR id = app_current_school_id());

-- Standard school_id-scoped tenant tables
DO $$
DECLARE
  tbl text;
  tenant_tables text[] := ARRAY[
    'school_classes',
    'school_roles',
    'portal_accounts',
    'audit_logs',
    'teachers',
    'courses',
    'enrollments',
    'terminal_report_meta',
    'fee_structures',
    'expenses',
    'payroll_records',
    'admission_enquiries',
    'academic_deadlines',
    'notification_dismissals',
    'timetable_entries',
    'homework_assignments',
    'homework_submissions',
    'library_books',
    'library_loans',
    'transport_routes',
    'transport_assignments',
    'hostel_rooms',
    'hostel_allocations',
    'inventory_items',
    'announcements',
    'notification_logs',
    'school_documents'
  ];
BEGIN
  FOREACH tbl IN ARRAY tenant_tables LOOP
    IF to_regclass(tbl) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
      EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
      EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_%I ON %I', tbl, tbl);
      EXECUTE format(
        'CREATE POLICY tenant_isolation_%I ON %I USING (app_is_bypass_rls() OR school_id = app_current_school_id()) WITH CHECK (app_is_bypass_rls() OR school_id = app_current_school_id())',
        tbl, tbl
      );
    END IF;
  END LOOP;
END $$;

-- Fine-grained student & parent row-level isolation on students table
DO $$
BEGIN
  IF to_regclass('students') IS NOT NULL THEN
    ALTER TABLE students ENABLE ROW LEVEL SECURITY;
    ALTER TABLE students FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_students ON students;
    CREATE POLICY tenant_isolation_students ON students
      USING (
        app_is_bypass_rls()
        OR (
          school_id = app_current_school_id()
          AND (
            COALESCE(current_setting('app.current_portal_role', true), '') NOT IN ('student', 'parent')
            OR id = ANY(app_linked_student_ids())
          )
        )
      )
      WITH CHECK (
        app_is_bypass_rls()
        OR (
          school_id = app_current_school_id()
          AND COALESCE(current_setting('app.current_portal_role', true), '') NOT IN ('student', 'parent')
        )
      );
  END IF;
END $$;

-- Fine-grained student & parent row-level isolation on grades, attendance, and fee_invoices
DO $$
DECLARE
  stbl text;
  student_scoped_tables text[] := ARRAY['grades', 'attendance', 'fee_invoices'];
BEGIN
  FOREACH stbl IN ARRAY student_scoped_tables LOOP
    IF to_regclass(stbl) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', stbl);
      EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', stbl);
      EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_%I ON %I', stbl, stbl);
      EXECUTE format(
        'CREATE POLICY tenant_isolation_%I ON %I USING (
          app_is_bypass_rls()
          OR (
            school_id = app_current_school_id()
            AND (
              COALESCE(current_setting(''app.current_portal_role'', true), '''') NOT IN (''student'', ''parent'')
              OR student_id = ANY(app_linked_student_ids())
            )
          )
        ) WITH CHECK (
          app_is_bypass_rls()
          OR (
            school_id = app_current_school_id()
            AND COALESCE(current_setting(''app.current_portal_role'', true), '''') NOT IN (''student'', ''parent'')
          )
        )',
        stbl, stbl
      );
    END IF;
  END LOOP;
END $$;

-- Restrict payroll_records from student/parent access at the PostgreSQL policy level
DO $$
BEGIN
  IF to_regclass('payroll_records') IS NOT NULL THEN
    DROP POLICY IF EXISTS tenant_isolation_payroll_records ON payroll_records;
    CREATE POLICY tenant_isolation_payroll_records ON payroll_records
      USING (
        app_is_bypass_rls()
        OR (
          school_id = app_current_school_id()
          AND COALESCE(current_setting('app.current_portal_role', true), '') NOT IN ('student', 'parent')
        )
      )
      WITH CHECK (
        app_is_bypass_rls()
        OR (
          school_id = app_current_school_id()
          AND COALESCE(current_setting('app.current_portal_role', true), '') NOT IN ('student', 'parent')
        )
      );
  END IF;
END $$;
