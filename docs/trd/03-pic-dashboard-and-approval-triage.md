# TRD-03: PIC Dashboard and Approval Triage

Status: proposed · Last verified: 2026-12-30 (checked against PRD-03, SvelteKit 3.7, and PostgreSQL 18.7) Code: `src/hooks.server.ts`, `src/lib/server/auth.ts`, `src/lib/server/services/approval.ts`, `src/routes/pic/+layout.server.ts`, `src/routes/pic/dashboard/+page.server.ts` (planned) Source: PRD `../prd/03-pic-dashboard-and-approval-triage.md`

## 1. Purpose and scope

This document defines PIC session authentication, dashboard KPI queries, concurrency-safe request approval, and equipment CRUD in SvelteKit 3 and PostgreSQL 18. It covers `FR-1` through `FR-6` and `NFR-1` through `NFR-2` from PRD-03. Out of scope: QR scanning and scheduled background jobs.

## 2. How it works today

None. No admin routes, session tables, or approval handlers exist in the repository.

## 3. Requirements

| ID  | Requirement                                                                                                                                    | PRD   |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| F1  | Validate PIC session cookies in `src/hooks.server.ts` and guard all `/pic/*` routes except `/pic/login`.                                       | FR-1  |
| F2  | Aggregate dashboard KPIs in a single SQL query using PostgreSQL `FILTER (WHERE ...)` clauses.                                                  | FR-2  |
| F3  | Implement `approveRequest()` and `rejectRequest()` form actions with required rejection reason.                                                | FR-3  |
| F4  | Lock the target `equipment` row with `FOR UPDATE` inside a PostgreSQL 18 transaction before checking overlapping stock and setting `APPROVED`. | FR-4  |
| F5  | Generate `https://wa.me/<phone>?text=<encoded>` deep links and a manual reminder email action.                                                 | FR-5  |
| F6  | Implement `/pic/inventory` CRUD actions validated with Zod.                                                                                    | FR-6  |
| N1  | Provide a Vitest concurrency test that proves only 1 of 5 parallel approvals succeeds for 1 remaining unit.                                    | NFR-1 |
| N2  | Hash PIC passwords using Argon2id or bcryptjs.                                                                                                 | NFR-2 |

## 4. Design

![PIC Dashboard and Approval Triage Flow](../architecture/pic-approval-triage.png)

Key decisions:

- **Database-backed sessions in `pic_sessions`.** Allows immediate logout and session invalidation without JWT blacklists. Rejected: stateless JWT cookies.
- **Row lock on `equipment` table.** Locking the parent equipment row serializes concurrent approvals for the same device without locking unrelated devices. Rejected: table-level locks, which hurt throughput.

## 5. Interfaces

| Item                                 | Detail                                                                                       |
| ------------------------------------ | -------------------------------------------------------------------------------------------- |
| Hook `src/hooks.server.ts`           | Owner: Auth module. Populates `event.locals.pic` from `siperalab_session` cookie.            |
| Route `GET /pic/dashboard`           | Owner: PIC module. Returns KPI counts, top pending requests, and due/overdue alerts.         |
| Action `POST /pic/requests?/approve` | Owner: Approval service. Approves request atomically and triggers QR ticket generation.      |
| Action `POST /pic/requests?/reject`  | Owner: Approval service. Requires `reason` string (min 10 chars) and sets status `REJECTED`. |
| Route `GET /pic/inventory`           | Owner: Inventory module. Lists equipment and handles create, update, and archive actions.    |
| Table `pic_users`                    | Columns: `id`, `name`, `nip`, `email` (unique), `password_hash`, `lab_name`, `role`.         |
| Table `pic_sessions`                 | Columns: `id` (hashed token), `pic_user_id`, `expires_at`, `created_at`.                     |

Errors:

| Code                       | HTTP | Case                                                          |
| -------------------------- | ---- | ------------------------------------------------------------- |
| `UNAUTHORIZED`             | 401  | Missing or expired PIC session cookie.                        |
| `INVALID_STATE_TRANSITION` | 409  | Request is not in `PENDING_APPROVAL` state.                   |
| `INSUFFICIENT_STOCK`       | 409  | Overlapping approved/borrowed units leave insufficient stock. |

## 6. Failure modes and limits

| Case                                             | Behavior                                                                                                            |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| Two PICs approve the same request simultaneously | First transaction commits; second sees status is no longer `PENDING_APPROVAL` and returns HTTP `409`.               |
| PIC archives equipment with active loans         | Allow archiving (`is_active = false`) to hide from new catalog searches while keeping existing loan records intact. |

## 7. Security and privacy

Protect all `/pic/*` routes and `/api/v1/pic/*` endpoints via server-side session checks in `src/hooks.server.ts` and `+layout.server.ts`. Never expose `password_hash` in any query response. Record every approval, rejection, and inventory edit in `audit_logs` with `actor_pic_id`.

## 8. Verification

- Unit: Not run yet. Planned: test password verification and WhatsApp deep-link formatting.
- Integration: Not run yet. Planned: run 5-way parallel `Promise.all` approval test against PostgreSQL 18.
- Manual: Not run yet. Planned: verify login, dashboard KPI updates, and `refreshAll()` behavior in browser.

## 9. Open items

| \#  | Item                                                             | Evidence | Check by             | Who decides | Status |
| --- | ---------------------------------------------------------------- | -------- | -------------------- | ----------- | ------ |
| 1   | Confirm cross-lab approval permissions between PICs (PRD-03 Q1). | assumed  | Before Phase 3 build | Owner       | open   |
