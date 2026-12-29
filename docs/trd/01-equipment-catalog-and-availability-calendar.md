# TRD-01: Equipment Catalog and Availability Calendar

Status: proposed · Last verified: 2026-12-30 (checked against PRD-01, SvelteKit 3.7, and PostgreSQL 18.7) Code: `src/lib/server/db/schema.ts`, `src/lib/server/services/availability.ts`, `src/routes/equipment/+page.server.ts`, `src/routes/equipment/[slug]/+page.server.ts` (planned) Source: PRD `../prd/01-equipment-catalog-and-availability-calendar.md`

## 1. Purpose and scope

This document specifies the database schema, availability calculation engine, and SvelteKit 3 server load functions for the equipment catalog and detail calendar. It covers `FR-1` through `FR-6` and `NFR-1` through `NFR-2` from PRD-01. Out of scope: borrowing submission, Magic Link tokens, and PIC inventory management.

## 2. How it works today

None. No catalog backend or database tables exist yet.

## 3. Requirements

| ID  | Requirement                                                                                                 | PRD   |
| --- | ----------------------------------------------------------------------------------------------------------- | ----- |
| F1  | Serve paginated equipment lists (6 per page) via SvelteKit 3 `+page.server.ts`.                             | FR-1  |
| F2  | Parse URL query parameters (`q`, `category`, `status`, `start`, `end`, `page`) to filter catalog results.   | FR-2  |
| F3  | Compute minimum free units across a date range using PostgreSQL 18 date-range overlap queries.              | FR-3  |
| F4  | Provide a monthly availability endpoint that returns daily free unit counts and holiday flags.              | FR-4  |
| F5  | Shift return dates that land on weekends or `lab_holidays` to the next working day.                         | FR-5  |
| F6  | Build a validated query string to redirect the user to `/requests/new`.                                     | FR-6  |
| N1  | Index `equipment_id`, `status`, `start_at`, and `end_at` on `borrow_requests` to keep queries under 200 ms. | NFR-1 |
| N2  | Normalize all date boundaries to `Asia/Jakarta` (`UTC+7`) before SQL comparison.                            | NFR-2 |

## 4. Design

![Equipment Catalog and Availability Calendar Flow](../architecture/availability-calculation-flow.png)

Key decisions:

- **PostgreSQL 18 `generate_series` for daily calendar slots.** Compute daily remaining units in one SQL query per month instead of running 30 separate queries in a loop. Rejected: looping per day in TypeScript, because it causes N+1 database round-trips.
- **SvelteKit 3 Server Load (`+page.server.ts`) for initial render.** Render the catalog and detail page on the server for fast first paint and clean URLs. Rejected: client-only `fetch` on mount, because it adds loading flicker.
- **Colocated route tests.** Place `.test.ts` files next to `+page.server.ts` files because SvelteKit 3 ignores test files during routing.

## 5. Interfaces

| Item                                                 | Detail                                                                                                                                                                |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Route `GET /equipment`                               | Owner: Catalog module. Query params: `q`, `category`, `status` (`all`, `available`, `limited`, `full`), `start` (`YYYY-MM-DD`), `end` (`YYYY-MM-DD`), `page` (int).   |
| Route `GET /equipment/[slug]`                        | Owner: Catalog module. Loads equipment specs, accessories JSON, PIC profile, and current month availability.                                                          |
| Endpoint `GET /api/v1/equipment/[slug]/availability` | Owner: Availability service. Query params: `year` (int), `month` (1-12). Returns JSON array of `{ date, availableUnits, isHoliday, holidayName }`.                    |
| Table `equipment`                                    | Columns: `id`, `slug` (unique), `name`, `category_id`, `pic_id`, `total_units`, `condition`, `specs_json`, `accessories_json`, `location`, `image_urls`, `is_active`. |
| Table `lab_holidays`                                 | Columns: `id`, `holiday_date` (unique `DATE`), `description`.                                                                                                         |

Errors (using SvelteKit 3 `error(status, message, { code })` format):

| Code                  | HTTP | Case                                                                |
| --------------------- | ---- | ------------------------------------------------------------------- |
| `INVALID_DATE_RANGE`  | 400  | `end` date is earlier than `start` date, or date format is invalid. |
| `EQUIPMENT_NOT_FOUND` | 404  | The requested `slug` does not exist or `is_active` is false.        |

## 6. Failure modes and limits

| Case                                         | Behavior                                                                        |
| -------------------------------------------- | ------------------------------------------------------------------------------- |
| `start` or `end` date is in the past         | Return HTTP 400 `INVALID_DATE_RANGE` and reset picker to today in WIB.          |
| Database connection fails                    | Return SvelteKit 500 error page and log the error without exposing SQL details. |
| Requested month is more than 12 months ahead | Clamp or reject with HTTP 400 to prevent unbounded calendar queries.            |

## 7. Security and privacy

All routes in TRD-01 are public and read-only. Do not expose borrower personal data (names, NIM, email, phone) in any catalog or calendar response. Only expose aggregate integer counts (`availableUnits`) and public PIC names/office contacts.

## 8. Verification

- Unit: Not run yet. Planned: colocated tests for `shiftToWorkingDay()` with Saturday, Sunday, and consecutive national holidays in `Asia/Jakarta`.
- Integration: Not run yet. Planned: test `getAvailabilityForRange()` against a seeded PostgreSQL 18 test container with overlapping reservations.
- Manual: Not run yet. Planned: verify filter combinations and calendar navigation in desktop and mobile viewports.

## 9. Open items

| \#  | Item                                                                           | Evidence | Check by             | Who decides | Status |
| --- | ------------------------------------------------------------------------------ | -------- | -------------------- | ----------- | ------ |
| 1   | Confirm if `PENDING_APPROVAL` reservations reduce displayed stock (PRD-01 Q1). | assumed  | Before Phase 1 build | Owner       | open   |
| 2   | Define maximum calendar lookahead window (PRD-01 Q2).                          | assumed  | Before Phase 1 build | Owner       | open   |
