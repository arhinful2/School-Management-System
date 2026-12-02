# Implementation & Verification Walkthrough

## Summary of Features Implemented

1. **Home Portal & Dedicated Campus Portal Services (`HomePortalView` & `PortalServicesViews`)**
   - Fixed `allowedSections` in `src/App.tsx` so `'home'` and all new portal services remain active without bouncing back to `'overview'`.
   - Added three spotlight action cards (**Add Quick Actions**, **Optimize Home Layout**, **Automate report scheduling**) with persistent customization controls (`theme`, `home_layout`, and `pinned_actions` saved via `/api/user/preferences`).
   - Built dedicated SQLite-backed service pages for `Status Checker`, `UHS e-Health Services`, `Transcript Request`, `Assess Lecturer`, `Automated Report Scheduling`, `Matriculation Oath`, and `Students' Guide`.

2. **Global Back Button, Session Persistence, & Theme Modes (`App.tsx`, `index.css`, `server.ts`)**
   - Added a Global **Back** button in the top header backed by a 25-step navigation history stack (`navHistory`).
   - Added `HttpOnly` session cookie issuance (`/api/auth/login`, `/api/auth/demo-session`, `/api/auth/register-school`), `POST /api/auth/logout`, and mount-time `api.getMe()` session restoration so page reloads keep the logged-in user without storing tokens in `localStorage` or `sessionStorage`.
   - Configured Professional **Cream** (`#faf8f3`), Clean **Light** (`light`), and **Dark** (`dark`) modes with Tailwind v4 `@custom-variant dark (&:where(.dark, .dark *));`.

3. **Admin School Crest vs. User Profile Image & Zoom Modal (`Sidebar.tsx`, `App.tsx`, `StudentsView.tsx`, `StaffPayrollView.tsx`, `ReferenceModulesViews.tsx`, `Modal.tsx`)**
   - Displays the school crest (`school.logo_url || school.crest_url`) in the sidebar and top header when logged in as `admin`, and displays the user's profile avatar (`user.avatar_url`) for staff, student, and parent roles.
   - Added `ImageZoomModal` across Student rosters/drawers, Staff rosters/drawers, and My Profile, plus profile photo upload via `PUT /api/auth/profile`.

4. **Reports & Analytics Hub (`AnalyticsView`, `/api/analytics/student-census`)**
   - Added a **Compare Previous Term** period-over-period toggle across all 27 analytics modules with percentage growth badge and dual-series charts.
   - When **Student Management** is selected, renders live database figures for **Total Students**, **Total Boys**, **Total Girls**, **Gender Parity Ratio**, a visual gender split bar, level filters, and a **Class-by-Class Census** breakdown table and chart (exportable to CSV and Print/PDF).

---

# Security Summary

| Security Category | Control Applied | Verified Status |
| :--- | :--- | :--- |
| **Session & Cookie Security** | HMAC-SHA256 signed session tokens stored in `HttpOnly; Path=/; Max-Age=604800` cookies (`SameSite=None; Secure; Partitioned` over HTTPS iframe, `SameSite=Lax` on local HTTP) with explicit `POST /api/auth/logout` cookie clearing. No auth tokens in `localStorage` or `sessionStorage`. | Verified |
| **CSRF Protection** | Cookie-authenticated state-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`) require explicit `X-Requested-With: XMLHttpRequest` or valid same-origin `Origin` header via `requireAuth`, blocking cross-site form/fetch forged mutations with HTTP `403`. | Verified |
| **Role-Based Access Control (RBAC)** | Admin-only mutations (report scheduling CRUD, transcript status approvals, clinic treatment triage updates, and school-wide analytics) are enforced server-side via `requirePermission(...)` and role checks, returning HTTP `403` for student/parent accounts. | Verified |
| **Tenant Isolation (`school_id`)** | Every new SQLite table (`user_preferences`, `health_records`, `transcript_requests`, `staff_evaluations`, `scheduled_reports`, `matriculation_oaths`) and `/api/analytics/student-census` filters strictly on `school_id = req.auth.schoolId` and scopes private student/parent transcript & preference queries to `user_id = req.auth.userId`. | Verified |
| **Input & Image URI Validation** | `PUT /api/auth/profile` validates uploaded `avatar_url` via `isValidAvatarInput()`, accepting only empty values or well-formed HTTPS paths and Base64 PNG/JPEG/WEBP/GIF data URIs while rejecting `javascript:` / malformed URIs with HTTP `400`. | Verified |

---

## PoC Verification

All regression, build, lint, and security verification checks were executed against the compiled application and live Express/Vite server on `http://127.0.0.1:3000`:

1. **Build & TypeScript Verification (`compile_applet` & `lint_applet`)**
   - `vite build`: **Passed** (`Build succeeded - the applet is compiled`).
   - `tsc --noEmit`: **Passed** (`Linting completed successfully`, exit code 0).

2. **Live HTTP API & Security PoC Results (`http://127.0.0.1:3000`)**
   - **Unauthenticated Access Block (`GET /api/analytics/student-census`)**: Returned `401 Unauthorized` — **PASS**.
   - **HttpOnly Session Cookie Issuance (`POST /api/auth/demo-session`)**: Issued `sirbus_session=...; HttpOnly; Path=/` — **PASS**.
   - **Reload Session Persistence (`GET /api/auth/me` with Cookie header only)**: Returned `200 OK` (`admin@northbridge.edu`) — **PASS**.
   - **CSRF Protection (`PUT /api/user/preferences` with cookie but omitting `X-Requested-With` & `Origin`)**: Blocked with `403 Forbidden` — **PASS**.
   - **Theme & Layout Preferences Persistence (`PUT`/`GET /api/user/preferences` with `X-Requested-With`)**: Saved `theme: "dark"`, `home_layout: "compact"`, and `pinned_actions` cleanly — **PASS**.
   - **Student Census SQL Breakdown (`GET /api/analytics/student-census`)**: Returned exact reconciled SQL counts (`totalStudents: 8`, `totalBoys: 5`, `totalGirls: 3`, `genderRatio: "1.67 : 1"`, `totalClasses: 11`) matching per-class sums — **PASS**.
   - **XSS Avatar URI Rejection vs. Valid Base64 Upload (`PUT /api/auth/profile`)**: Rejected `javascript:alert(1)` with `400 Bad Request`; accepted valid Base64 PNG with `200 OK` — **PASS**.
   - **Campus Services Admin CRUD (`/api/campus-services/health`, `/status`, `/report-schedules`)**: Listed seeded records (`healthCount: 2`), created and deleted scheduled report with `201 Created` / `200 OK` — **PASS**.
   - **Student RBAC Enforcement**: Student demo session allowed `GET /api/campus-services/status` (`200 OK`) and `POST /api/campus-services/oath` (`201 Created`), and was blocked from creating `report-schedules` (`403 Forbidden`) — **PASS**.
   - **Session Logout (`POST /api/auth/logout`)**: Cleared `sirbus_session` (`Max-Age=0`) — **PASS**.
   - **Home Portal Single-Click Navigation & AI Features**: Refactored `navigateTo` and `handleGoBack` in `src/App.tsx` with refs (`sectionRef`, `navHistoryRef`) to eliminate nested `setState` batching glitches and added a 1-click **Home** header shortcut alongside the **AI Features** spotlight card and sidebar link.
   - **Gemini Multi-Turn AI Assistant (`POST /api/ai/chat`, `GET/DELETE /api/ai/sessions`)**:
     - Unauthenticated requests blocked (`401`), CSRF missing header blocked (`403`), empty message rejected (`400`) — **PASS**.
     - Live `gemini-3.1-flash-lite` (Fast) & `gemini-4-hydrogen` (Balanced / Deep Reasoning) multi-turn chat verified (`turn1Status: 200`, `turn2Status: 200`, `historyCount: 4`, context recalled `"ORION-7"` across turns) — **PASS**.

---

## Timetable Drag-and-Drop, Staff Attendance, Google Forms + SEB Assessments, & 30/70 Auto-Reports

### Features Implemented
- **Weekly Drag-and-Drop Timetable (`TimetableView`)**: Added a Monday–Friday (plus optional Saturday) grid displaying course period cards across standard and custom time slots. Authorized staff can drag-and-drop periods between days and time slots (`PATCH /api/timetables/:id`) with live overlap/conflict warnings for teachers and classes, plus click-to-assign and click-to-edit dialogs.
- **Staff & Non-Teaching Workers Attendance (`StaffAttendanceView`, `/api/staff-attendance/*`)**: Added a dedicated attendance workspace where Teaching and Non-Teaching employees can 1-click self Sign-In / Clock-Out, while supervisors and admins can mark bulk roll calls (`Present`, `Late`, `Absent`, `On Leave`, `Excused`), run a live Staff QR Badge scanner desk (`POST /api/staff-attendance/scan`), and export branded PDF / CSV period summary reports.
- **Google Forms-Style Assessment Builder & Safe Exam Browser Lockdown (`HomeworkView`, `/api/homework/*`)**: Teachers can create structured Assignments, Class Tests, Quizzes, Midterms, and Final Exams with `mcq`, `true_false`, `short_answer`, and `theory` questions, answer keys, model answers, timers, Safe Exam Browser `.seb` launcher files (`GET /api/homework/:id/seb-config`), pre-start confirmation lock (`POST /api/homework/:id/start`), fullscreen/focus lockdown auto-submission, server-side auto-grading for objective questions, and per-question theory marking.
- **30/70 Subject Assessment Sheet & Auto-Report Generation (`MarksEntryView`, `/api/assessment-sheet/*`)**: Compiles graded Assignments, Quizzes, and Class Tests into suggested **30% Class Score** alongside editable **70% End-of-Term Exam** inputs, and lets teachers confirm and sync the entire class directly into Terminal Report Cards and Ranked Broadsheets (`POST /api/assessment-sheet/confirm`).

### Security Audit & Remediations
- **XSS / Template Injection in Print Overlay (`src/components/PrintReportOverlay.tsx`)**: Escaped title text and replaced raw HTML `innerHTML` string interpolation into the print iframe with `document.importNode` DOM cloning.
- **Exam Answer-Key & Duplicate Attempt Hardening (`/api/homework`, `/api/homework/:id/start`, `/api/homework/:id/submissions`)**: Stripped `correct_answer` and `model_answer` fields from student responses until an assessment is genuinely finalized (preventing `'In Progress'` locked sessions from exposing keys), and enforced server-side one-shot re-entry locking after confirmation/exit.
- **Tenant & Cross-Student Access Controls**: Restricted `/api/campus-services/health` student/parent queries strictly to the caller's own or linked students' records, verified school ownership on timetable/homework foreign keys (`course_id`, `teacher_id`, `student_id`), and enforced strict `school-${schoolId}/` key prefix + MIME allowlist validation on `/api/storage/object`.
- **Dependency Vulnerability Audit**: Executed `bun audit` across 378 resolved dependencies with 0 known vulnerabilities.
