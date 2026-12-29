# PRD-01: Equipment Catalog and Availability Calendar

Status: draft · Last updated: 2026-12-29 Owner: SIPERALAB Maintainer Source: UI Designs (`Beranda _ SIPERALAB.jpg`, `Katalog Peralatan _ SIPERALAB.jpg`, `Detail Peralatan - Laptop Lenovo ThinkPad E14 _ SIPERALAB.jpg`) Related: TRD `../trd/01-equipment-catalog-and-availability-calendar.md`

## 1. Overview

This feature lets students, lecturers, and staff browse laboratory equipment and check real-time unit availability across specific dates. It replaces static equipment lists with a live catalog and a daily availability calendar.

## 2. Problem

Today, the repository only contains static HTML pages with hardcoded equipment cards. Borrowers cannot see how many units are free on future dates, cannot filter by date range, and do not know when lab holidays shift their return dates.

## 3. Goals and non-goals

| Goals                                                                 | Non-goals                                                       |
| --------------------------------------------------------------------- | --------------------------------------------------------------- |
| G1. Show accurate unit availability for any selected date range.      | NG1. Do not allow multi-device cart checkout in one request.    |
| G2. Filter equipment by keyword, category, status, and date range.    | NG2. Do not require user login to browse or check availability. |
| G3. Display daily unit quotas and lab holidays on a monthly calendar. | NG3. Do not process borrowing form submission in this PRD.      |

## 4. Users

| User                                | What they do                                          | What they need                                                         |
| ----------------------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------- |
| Borrower (Student, Lecturer, Staff) | Searches for lab devices and selects borrowing dates. | Fast search, clear specifications, and accurate stock counts per date. |
| Lab PIC                             | Shares catalog links with students.                   | Confidence that borrowers see real stock and operating hours.          |

## 5. Current and expected behavior

Today: The user opens `peralatan.html` and sees static cards with no search, no date filter, and no detail calendar.

Expected: The user opens `/equipment`, enters a keyword, selects a category, and chooses a date range. The page shows matching devices with status badges: `Tersedia (>3 Unit)`, `Terbatas (<=2 Unit)`, or `Penuh Dipinjam`. When the user clicks `Lihat Detail`, the system opens `/equipment/[slug]`. This page shows technical specifications, included accessories, PIC details, a monthly `Kalender Ketersediaan Unit`, and a `Rencana Peminjaman` panel. If the selected return date falls on Saturday, Sunday, or a holiday, the panel automatically shifts the due date to the next working day.

## 6. User stories

- As a borrower, I want to filter the equipment catalog by date range so that I only see devices available during my practicum.
- As a borrower, I want to inspect technical specifications and included accessories so that I know the device fits my research needs.
- As a borrower, I want to see a monthly availability calendar so that I can pick dates with sufficient stock.

## 7. Requirements

### Functional

| ID   | Requirement                                                                                                                | Priority | Acceptance criteria                                                                                                                                                                             |
| ---- | -------------------------------------------------------------------------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FR-1 | The catalog page must list active equipment with pagination (6 items per page).                                            | Must     | Given 18 equipment items exist, when the user opens `/equipment`, then the page displays items 1 to 6 and pagination controls.                                                                  |
| FR-2 | The catalog must filter items by keyword (name, specification, or PIC), category, availability status, and date range.     | Must     | Given a user selects category `Kamera & Multimedia` and a 4-day range, when the user clicks `Cek Periode`, then the list shows only matching devices with calculated free units for that range. |
| FR-3 | The system must calculate available units for a date range as `total_physical_units - max_concurrent_reserved_units`.      | Must     | Given a device has 10 physical units and 4 units are reserved on April 17, when the user checks April 16 to April 18, then the system shows 6 units available.                                  |
| FR-4 | The detail page must display a monthly calendar with daily remaining unit counts and highlighted lab holidays.             | Must     | Given the user opens `/equipment/lenovo-thinkpad-e14-gen-4`, when the calendar renders April 2025, then each working day shows remaining units and Saturday/Sunday show `Libur`.                |
| FR-5 | The `Rencana Peminjaman` widget must auto-shift return dates that fall on weekends or holidays to the next working day.    | Must     | Given the user picks a return date on Saturday, when the widget calculates the schedule, then the effective return date shifts to Monday `07:30–21:00 WIB` with a clear notice.                 |
| FR-6 | The `Lanjutkan ke Formulir Peminjaman` button must pass the selected equipment, dates, and quantity to the borrowing form. | Must     | Given valid dates and quantity within stock, when the user clicks `Lanjutkan ke Formulir Peminjaman`, then the browser navigates to `/requests/new` with those parameters prefilled.            |

### Non-functional

| ID    | Requirement                                                                               | Priority | How we check it                                                             |
| ----- | ----------------------------------------------------------------------------------------- | -------- | --------------------------------------------------------------------------- |
| NFR-1 | Catalog and calendar queries must respond in under 200 ms at p95 for 500 equipment items. | Should   | Run load test with seeded PostgreSQL database and check server timing logs. |
| NFR-2 | Availability calculation must use `Asia/Jakarta` (WIB) timezone consistently.             | Must     | Run unit tests across UTC and WIB server environments.                      |

## 8. Constraints and assumptions

| \#  | Constraint or assumption                                                              | Evidence           |
| --- | ------------------------------------------------------------------------------------- | ------------------ |
| C1  | The application uses SvelteKit with TypeScript and PostgreSQL.                        | confirmed by owner |
| C2  | National holiday dates are stored in a `lab_holidays` database table.                 | assumed            |
| C3  | Only requests in `APPROVED`, `BORROWED`, and `OVERDUE` states reduce available stock. | assumed            |

## 9. Success metrics

| Metric                                  | Today             | Target   | How measured                     |
| --------------------------------------- | ----------------- | -------- | -------------------------------- |
| Catalog filter response time (p95)      | N/A (static HTML) | < 200 ms | Server performance logs          |
| Accuracy of displayed stock vs database | 0% (hardcoded)    | 100%     | Automated integration test suite |

## 10. Scope and delivery

In scope:

- Database tables for `equipment`, `categories`, `pic_profiles`, and `lab_holidays`.
- Public routes `/` (Home popular equipment), `/equipment`, and `/equipment/[slug]`.
- Availability calculation service and holiday auto-shift helper.

Out of scope:

- Borrowing form submission and Magic Link verification (covered in PRD-02).
- Admin CRUD for equipment (covered in PRD-03).

Target delivery: Phase 1.

## 11. Decisions

| Decision                                             | Why                                                               | Alternatives rejected                                              |
| ---------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------ |
| Calculate availability dynamically from reservations | Prevents stale stock counters when reservations expire or finish. | Storing a mutable `available_stock` column on the equipment table. |
| Use URL query parameters for catalog filters         | Lets users bookmark and share filtered catalog links.             | Storing filter state only in client-side memory.                   |

## 12. Open questions and assumptions

| \#  | Question or assumption                                                                | Who decides | Status |
| --- | ------------------------------------------------------------------------------------- | ----------- | ------ |
| Q1  | Should `PENDING_APPROVAL` requests hold stock temporarily or only after PIC approval? | Owner       | open   |
| Q2  | How many months ahead can a borrower view on the availability calendar?               | Owner       | open   |
