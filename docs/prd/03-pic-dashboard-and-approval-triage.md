# PRD-03: PIC Dashboard and Approval Triage

Status: draft · Last updated: 2026-12-29 Owner: SIPERALAB Maintainer Source: UI Design (`Dashboard Operasional PIC _ SIPERALAB.png`) Related: TRD `../trd/03-pic-dashboard-and-approval-triage.md`

## 1. Overview

This feature provides an authenticated operational dashboard for Laboratory PICs (Persons in Charge). PICs can monitor active loans, review incoming borrowing requests, approve or reject requests safely without double-booking, and manage lab equipment inventory.

## 2. Problem

Today, SIPERALAB has no admin interface or authentication. Lab PICs cannot review requests, prevent overlapping approvals for the last unit, or track overdue loans in one place.

## 3. Goals and non-goals

| Goals                                                                               | Non-goals                                                                    |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| G1. Give PICs a real-time summary of pending, active, due-today, and overdue loans. | NG1. Do not allow borrowers to access `/pic/dashboard` or any `/pic` routes. |
| G2. Prevent double-booking when approving requests for limited stock.               | NG2. Do not implement multi-tenant university billing or procurement.        |
| G3. Provide full inventory management (create, edit, deactivate equipment).         | NG3. Do not perform QR camera scanning inside this PRD (covered in PRD-04).  |

## 4. Users

| User               | What they do                                                              | What they need                                                                     |
| ------------------ | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Lab PIC            | Logs in, triages requests, manages inventory, and monitors overdue items. | Fast KPI overview, conflict-free approval actions, and one-click borrower contact. |
| Portfolio Reviewer | Tests the admin workflow during demo evaluation.                          | A 1-click Demo PIC Login button on the login screen.                               |

## 5. Current and expected behavior

Today: No PIC dashboard or login route exists in the codebase.

Expected: The PIC logs in at `/pic/login` (with an optional demo credential shortcut in demo mode) and lands on `/pic/dashboard`. The left sidebar shows `Dashboard PIC`, `Permohonan Masuk` (with badge count), `Peminjaman Aktif` (with badge count), `Inventaris Lab`, and `Riwayat & Audit`. The main area displays 4 KPI cards (`Peminjaman Menunggu Persetujuan`, `Sedang Dalam Peminjaman`, `Peminjaman Jatuh Tempo Hari Ini`, `Pengembalian Peminjaman Terlambat`), a `Daftar Pengajuan` queue, and a `Peringatan dan Jatuh Tempo` panel with `Kirim Email Pengingat` and `Hubungi via WA` links. When the PIC approves a request, the system locks stock atomically and emails the borrower a signed QR pickup ticket.

## 6. User stories

- As a Lab PIC, I want to see pending, due-today, and overdue loans on one dashboard so that I can prioritize daily lab operations.
- As a Lab PIC, I want the system to block an approval if stock is no longer sufficient so that two students never get promised the same device.
- As a Lab PIC, I want to add or update equipment specifications and stock counts so that the public catalog stays accurate.

## 7. Requirements

### Functional

| ID   | Requirement                                                                                                                                             | Priority | Acceptance criteria                                                                                                                                                 |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FR-1 | PICs must authenticate via email and password at `/pic/login` to access all `/pic/*` routes.                                                            | Must     | Given an unauthenticated browser, when it opens `/pic/dashboard`, then the server redirects to `/pic/login`.                                                        |
| FR-2 | The dashboard must display live counts for pending approval, active borrowed units, due-today loans, and overdue loans.                                 | Must     | Given 3 pending requests and 1 overdue loan in the database, when `/pic/dashboard` loads, then the KPI cards show `3 Permohonan` and `1 Peminjaman`.                |
| FR-3 | PICs must be able to approve or reject `PENDING_APPROVAL` requests with an optional note (required on rejection).                                       | Must     | Given a `PENDING_APPROVAL` request, when the PIC clicks `Setujui`, then the status becomes `APPROVED` and an approval email with QR ticket is dispatched.           |
| FR-4 | Approval must execute inside a concurrency-safe transaction that re-verifies available stock for the date range.                                        | Must     | Given 1 unit remains and two PICs approve overlapping requests simultaneously, when both execute, then one succeeds and the second fails with `INSUFFICIENT_STOCK`. |
| FR-5 | The `Peringatan dan Jatuh Tempo` panel must list overdue and due-today loans with a `Hubungi via WA` (`wa.me`) link and `Kirim Email Pengingat` action. | Must     | Given an overdue loan, when the PIC clicks `Hubungi via WA`, then a prefilled WhatsApp message opens in a new tab.                                                  |
| FR-6 | PICs must be able to create, edit, and archive equipment items under `/pic/inventory`.                                                                  | Must     | Given a PIC updates `total_units` from 10 to 8, when saved, then the public catalog reflects 8 physical units immediately.                                          |

### Non-functional

| ID    | Requirement                                                                                                        | Priority | How we check it                                                                     |
| ----- | ------------------------------------------------------------------------------------------------------------------ | -------- | ----------------------------------------------------------------------------------- |
| NFR-1 | Concurrent approval race-condition protection must pass an automated parallel request test with 0 double-bookings. | Must     | Run Vitest integration test firing 5 concurrent approve calls for 1 remaining unit. |
| NFR-2 | PIC passwords must be hashed with Argon2id.                                                                        | Must     | Inspect auth helper implementation and unit tests.                                  |

## 8. Constraints and assumptions

| \#  | Constraint or assumption                                                           | Evidence                                |
| --- | ---------------------------------------------------------------------------------- | --------------------------------------- |
| C1  | Session cookies must use `HttpOnly`, `SameSite=Lax`, and `Secure` (in production). | confirmed by standard security practice |
| C2  | A demo login helper is enabled only when `PUBLIC_DEMO_MODE=true`.                  | assumed                                 |

## 9. Success metrics

| Metric                                           | Today | Target   | How measured                     |
| ------------------------------------------------ | ----- | -------- | -------------------------------- |
| Double-booking incidents on concurrent approvals | N/A   | 0        | Automated concurrency test suite |
| Dashboard initial load time (p95)                | N/A   | < 300 ms | Server timing logs               |

## 10. Scope and delivery

In scope:

- PIC authentication (`/pic/login`, `/pic/logout`) and session middleware in `src/hooks.server.ts`.
- Routes `/pic/dashboard`, `/pic/requests`, `/pic/inventory`, and `/pic/audit`.
- Concurrency-safe approval service and equipment CRUD.

Out of scope:

- QR camera scanning and BAST checklist (covered in PRD-04).
- Automated daily cron reminders (covered in PRD-05).

Target delivery: Phase 3.

## 11. Decisions

| Decision                                                                                  | Why                                                                                  | Alternatives rejected                                           |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | --------------------------------------------------------------- |
| Use PostgreSQL row-level locking (`SELECT ... FOR UPDATE`) on `equipment` during approval | Guarantees strict serialization per equipment item with zero external lock services. | Optimistic locking only, which requires complex client retries. |
| Build custom PIC UI matching the design                                                   | Preserves the exact visual hierarchy of `Dashboard Operasional PIC`.                 | Using a generic off-the-shelf admin template.                   |

## 12. Open questions and assumptions

| \#  | Question or assumption                                                                     | Who decides | Status |
| --- | ------------------------------------------------------------------------------------------ | ----------- | ------ |
| Q1  | Can one PIC approve requests for equipment assigned to another PIC, or only their own lab? | Owner       | open   |
