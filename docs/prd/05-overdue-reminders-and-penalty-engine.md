# PRD-05: Overdue Reminders and 14-Day Penalty Engine

Status: draft · Last updated: 2026-12-29 Owner: SIPERALAB Maintainer Source: UI Designs (`Formulir Peminjaman Peralatan _ SIPERALAB.jpg`, `Dashboard Operasional PIC _ SIPERALAB.png`) Related: TRD `../trd/05-overdue-reminders-and-penalty-engine.md`

## 1. Overview

This feature automates overdue loan detection, sends scheduled email reminders to borrowers, and enforces a 14-working-day borrowing penalty for late returns. It ensures fair equipment circulation without manual spreadsheet tracking by Lab PICs.

## 2. Problem

Today, Lab PICs must manually check which loans are due today or overdue and remember which students returned equipment late. Without automated enforcement, late borrowers can immediately submit new requests.

## 3. Goals and non-goals

| Goals                                                                           | Non-goals                                                                              |
| ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| G1. Automatically mark past-due `BORROWED` loans as `OVERDUE`.                  | NG1. Do not charge monetary late fees.                                                 |
| G2. Send automated email reminders on due date (H-0) and when overdue.          | NG2. Do not integrate paid WhatsApp Business APIs (manual `wa.me` link is sufficient). |
| G3. Enforce a 14-working-day borrowing lock on NIM/NIP after an overdue return. | NG3. Do not delete historical penalty records after expiration.                        |

## 4. Users

| User     | What they do                                                                | What they need                                                |
| -------- | --------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Lab PIC  | Reviews overdue alerts and optionally lifts a penalty in exceptional cases. | Automatic overdue detection and reliable penalty enforcement. |
| Borrower | Receives timely reminder emails before due time.                            | Clear warning of due time and any active penalty end date.    |

## 5. Current and expected behavior

Today: No scheduled jobs, reminder emails, or penalty tables exist.

Expected: Every day during lab operating hours, a scheduled job checks active `BORROWED` loans. For loans due today, the system sends one H-0 reminder email. For loans past `effective_due_at`, the system updates their status to `OVERDUE`, logs a system audit entry, and sends an overdue notice email. When an `OVERDUE` loan is finally returned (or while it remains overdue), the borrower's NIM/NIP receives a penalty lock lasting 14 working days (skipping weekends and `lab_holidays`). During this period, `/requests/new` rejects new requests from that NIM/NIP. A Lab PIC can manually lift a penalty with a recorded reason.

## 6. User stories

- As a borrower, I want to receive a reminder email on my due date so that I return the equipment before the lab closes.
- As a Lab PIC, I want overdue loans to be flagged automatically so that I do not have to check dates manually every evening.
- As a Lab PIC, I want late borrowers to be blocked for 14 working days automatically so that lab rules apply fairly to everyone.

## 7. Requirements

### Functional

| ID   | Requirement                                                                                                                                        | Priority | Acceptance criteria                                                                                                                                                       |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FR-1 | A scheduled job must transition `BORROWED` requests past `effective_due_at` to `OVERDUE`.                                                          | Must     | Given a `BORROWED` request with `effective_due_at` 1 hour ago, when the job runs, then status becomes `OVERDUE` and an audit log is recorded.                             |
| FR-2 | The scheduled job must send at most one H-0 reminder email on the due date and one daily overdue email per overdue loan.                           | Must     | Given the job runs twice on the same day, when it checks a loan already reminded today, then it does not send a duplicate email.                                          |
| FR-3 | Overdue loans must create a `borrower_penalties` record blocking the borrower NIM/NIP for 14 working days (excluding weekends and `lab_holidays`). | Must     | Given a loan becomes overdue and is returned on Monday, when the penalty end date is calculated, then it spans 14 working days excluding weekends and holidays.           |
| FR-4 | Lab PICs must be able to view active penalties and manually lift a penalty with a mandatory reason.                                                | Should   | Given an active penalty, when the PIC clicks `Cabut Penalti` with a reason, then `lifted_at` is set, an audit log is written, and the borrower can submit requests again. |

### Non-functional

| ID    | Requirement                                                                                                 | Priority | How we check it                                                                         |
| ----- | ----------------------------------------------------------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------- |
| NFR-1 | The scheduled job must be idempotent so repeated runs never create duplicate penalties or duplicate emails. | Must     | Run the job handler twice in an integration test and assert exact row and email counts. |
| NFR-2 | All due-date and 14-working-day calculations must use `Asia/Jakarta` (WIB).                                 | Must     | Run unit tests with UTC server clock and WIB timestamps.                                |

## 8. Constraints and assumptions

| \#  | Constraint or assumption                                                                                          | Evidence  |
| --- | ----------------------------------------------------------------------------------------------------------------- | --------- |
| C1  | Cron execution is triggered via a secured internal endpoint (`POST /api/internal/cron/daily`) or Node scheduler.  | confirmed |
| C2  | A borrower with an unreturned `OVERDUE` loan is also blocked from new requests until return plus 14 working days. | assumed   |

## 9. Success metrics

| Metric                                 | Today | Target | How measured                    |
| -------------------------------------- | ----- | ------ | ------------------------------- |
| Duplicate reminder emails sent per day | N/A   | 0      | `notification_logs` table query |
| Overdue detection accuracy             | N/A   | 100%   | Integration test suite          |

## 10. Scope and delivery

In scope:

- `borrower_penalties` and `notification_logs` database tables.
- Working-day calculator (`addWorkingDays(date, 14)`).
- Idempotent cron endpoint/worker and PIC penalty lift action.

Out of scope:

- SMS or automated WhatsApp API notifications.

Target delivery: Phase 4.

## 11. Decisions

| Decision                                                                                             | Why                                                                       | Alternatives rejected                                        |
| ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Track sent reminders in `notification_logs` with a unique `(borrow_request_id, type, sent_date)` key | Guarantees idempotency even if the cron job retries.                      | Storing only a single `last_reminded_at` timestamp.          |
| Expose cron logic as a secret-protected HTTP endpoint + CLI script                                   | Works on both managed platforms (cron triggers) and VPS (system crontab). | Hardcoding an in-memory `setInterval` inside the web server. |

## 12. Open questions and assumptions

| \#  | Question or assumption                                                                               | Who decides | Status |
| --- | ---------------------------------------------------------------------------------------------------- | ----------- | ------ |
| Q1  | Should there be a grace period (for example 30 minutes after closing time) before marking `OVERDUE`? | Owner       | open   |
