# TRD-05: Overdue Reminders and 14-Day Penalty Engine

Status: proposed · Last verified: 2026-12-30 (checked against PRD-05, SvelteKit 3.7, and PostgreSQL 18.7) Code: `src/lib/server/services/penalty.ts`, `src/lib/server/services/cron-overdue.ts`, `src/routes/api/v1/internal/cron/overdue/+server.ts`, `src/routes/pic/penalties/+page.server.ts` (planned) Source: PRD `../prd/05-overdue-reminders-and-penalty-engine.md`

## 1. Purpose and scope

This document specifies the idempotent overdue cron worker, 14-working-day penalty calculation, notification deduplication, and PIC penalty-lift action. It covers `FR-1` through `FR-4` and `NFR-1` through `NFR-2` from PRD-05. Out of scope: paid WhatsApp integrations and monetary fines.

## 2. How it works today

None. No cron endpoints, penalty tables, or notification logs exist.

## 3. Requirements

| ID  | Requirement                                                                                                                        | PRD   |
| --- | ---------------------------------------------------------------------------------------------------------------------------------- | ----- |
| F1  | Query `borrow_requests` where `status = 'BORROWED'` and `effective_due_at < NOW()` and update them to `OVERDUE`.                   | FR-1  |
| F2  | Insert into `notification_logs` with `ON CONFLICT DO NOTHING` before sending H-0 or overdue emails.                                | FR-2  |
| F3  | Compute `penalty_ends_at` using `addWorkingDays(returnDate, 14, holidays)` in `Asia/Jakarta` and insert into `borrower_penalties`. | FR-3  |
| F4  | Provide `POST /pic/penalties?/lift` form action that sets `lifted_at`, `lifted_by_pic_id`, and `lift_reason`, plus an audit log.   | FR-4  |
| N1  | Protect `POST /api/v1/internal/cron/overdue` with a bearer `CRON_SECRET` header and guarantee idempotency on retries.              | NFR-1 |
| N2  | Convert all dates to `Asia/Jakarta` before checking working days and `lab_holidays`.                                               | NFR-2 |

## 4. Design

![Overdue Penalty Cron Flow](../architecture/overdue-penalty-cron.png)

Key decisions:

- **Database unique constraint for notification deduplication.** Using `UNIQUE (borrow_request_id, notification_type, sent_date_wib)` prevents duplicate emails even under concurrent cron triggers. Rejected: in-memory deduplication sets.
- **Shared working-day helper with TRD-01.** Reuse the `lab_holidays` table and timezone helper so due-date shifting and 14-day penalty counting follow identical calendar rules.

## 5. Interfaces

| Item                                          | Detail                                                                                                                                                                                          |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Endpoint `POST /api/v1/internal/cron/overdue` | Owner: Cron service. Requires `Authorization: Bearer <CRON_SECRET>`. Returns `{ markedOverdue, remindersSent, overdueEmailsSent }`.                                                             |
| Action `POST /pic/penalties?/lift`            | Owner: Penalty module. Requires authenticated PIC and `reason` (min 10 chars).                                                                                                                  |
| Table `borrower_penalties`                    | Columns: `id`, `borrower_id_number` (indexed), `borrow_request_id` (unique), `starts_at`, `ends_at`, `lifted_at`, `lifted_by_pic_id`, `lift_reason`.                                            |
| Table `notification_logs`                     | Columns: `id`, `borrow_request_id`, `notification_type` (`DUE_TODAY`, `OVERDUE`), `sent_date_wib` (`DATE`), `sent_at`. Unique index on `(borrow_request_id, notification_type, sent_date_wib)`. |

Errors:

| Code                     | HTTP | Case                                                             |
| ------------------------ | ---- | ---------------------------------------------------------------- |
| `UNAUTHORIZED_CRON`      | 401  | Missing or invalid `CRON_SECRET` header.                         |
| `PENALTY_ALREADY_LIFTED` | 409  | PIC attempts to lift a penalty that already has `lifted_at` set. |

## 6. Failure modes and limits

| Case                                        | Behavior                                                                                                                |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Email service times out mid-batch           | Commit status updates first; process emails individually so one failed email does not roll back overdue status updates. |
| Cron trigger fires twice in the same minute | `ON CONFLICT DO NOTHING` on `borrower_penalties` and `notification_logs` ensures zero duplicates.                       |

## 7. Security and privacy

Reject any call to `/api/v1/internal/cron/overdue` without a constant-time match against `CRON_SECRET`. Do not expose `borrower_penalties` to unauthenticated endpoints except as a generic rejection message during the borrower's own form submission.

## 8. Verification

- Unit: Not run yet. Planned: test `addWorkingDays(date, 14)` across weekends and multi-day national holidays in `Asia/Jakarta`.
- Integration: Not run yet. Planned: invoke cron handler twice against PostgreSQL 18 and verify idempotent counts.
- Manual: Not run yet. Planned: trigger cron endpoint in staging and verify email inbox and PIC dashboard alerts.

## 9. Open items

| \#  | Item                                                              | Evidence | Check by             | Who decides | Status |
| --- | ----------------------------------------------------------------- | -------- | -------------------- | ----------- | ------ |
| 1   | Confirm grace period duration after lab closing time (PRD-05 Q1). | assumed  | Before Phase 4 build | Owner       | open   |
