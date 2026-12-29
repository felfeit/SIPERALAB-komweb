# System Architecture and Shared Contracts

Status: proposed · Last verified: 2026-12-30 (verified against SvelteKit 3.7, PostgreSQL 18.7, and UI designs) Code: `src/lib/server/db/schema.ts`, `src/hooks.server.ts` (planned)

## 1. Tech Stack

SIPERALAB runs as a single full-stack SvelteKit 3 application with TypeScript.

| Layer      | Technology                  | Version         | Purpose                                     |
| ---------- | --------------------------- | --------------- | ------------------------------------------- |
| Framework  | SvelteKit (`@sveltejs/kit`) | `3.7.x`         | Full-stack routing, SSR, and form actions   |
| UI Runtime | Svelte (`svelte`)           | `5.63.x`        | Reactive UI components with runes           |
| Language   | TypeScript                  | Strict mode     | End-to-end type safety                      |
| Styling    | Tailwind CSS                | Latest stable   | Responsive UI matching the design system    |
| Database   | PostgreSQL                  | `18.x` (`18.7`) | Relational storage and concurrency locking  |
| ORM        | Drizzle ORM (`drizzle-orm`) | `0.45.x`        | Type-safe SQL queries and schema migrations |
| Validation | Zod                         | Latest stable   | Input validation for API and form actions   |
| Adapter    | `@sveltejs/adapter-node`    | `6.0.x`         | Production Node.js server deployment        |

## 2. English Route Map

All URL routes use English paths. User-facing text on these pages uses Indonesian.

| Route               | Access     | Purpose                                                             |
| ------------------- | ---------- | ------------------------------------------------------------------- |
| `/`                 | Public     | Home page, quick search, popular equipment, Magic Link lookup       |
| `/equipment`        | Public     | Equipment catalog with keyword, category, status, and date filters  |
| `/equipment/[slug]` | Public     | Equipment specifications, daily availability calendar, date planner |
| `/guide`            | Public     | Borrowing rules and laboratory SOP                                  |
| `/requests/new`     | Public     | 2-step passwordless borrowing form                                  |
| `/requests/verify`  | Public     | One-time Magic Link email verification handler                      |
| `/requests/[code]`  | Magic Link | Request status timeline, cancellation, and QR ticket                |
| `/pic/login`        | Public     | Lab PIC login page (with optional demo shortcut)                    |
| `/pic/dashboard`    | PIC Auth   | Operational KPIs, approval triage queue, and overdue alerts         |
| `/pic/requests`     | PIC Auth   | Full list of incoming and active borrowing requests                 |
| `/pic/scan`         | PIC Auth   | QR scanner and physical handover checklist (BAST)                   |
| `/pic/inventory`    | PIC Auth   | Equipment and lab holiday CRUD                                      |
| `/pic/penalties`    | PIC Auth   | Active borrower penalties and manual lift action                    |
| `/pic/audit`        | PIC Auth   | Immutable handover and approval audit log                           |
| `/api/v1/*`         | Mixed      | JSON endpoints for calendar, QR verification, BAST PDF, and cron    |

## 3. Borrowing State Machine

Every borrowing request follows a strict state lifecycle. Invalid state changes must fail with HTTP `409 Conflict`.

![SIPERALAB System Context](./architecture/system-context.png)

## 4. Core Business Rules

- **Single-Device Allocation:** One borrowing request covers only one equipment type.
- **Operating Hours:** Monday to Thursday `07:30-21:00 WIB`, Friday `07:30-16:30 WIB`. The lab closes on Saturday, Sunday, and national holidays.
- **Due Date Auto-Shift:** If a return date falls on a weekend or holiday, the system moves the due date to the next working day.
- **Penalty Lock:** An overdue return blocks the borrower NIM/NIP for 14 working days.

## 5. Authentication Model

| Actor                               | Method                                 | Storage                                            |
| ----------------------------------- | -------------------------------------- | -------------------------------------------------- |
| Borrower (Student, Lecturer, Staff) | Passwordless Magic Link (signed token) | Short-lived HTTP-only session cookie or signed URL |
| Lab PIC (Admin)                     | Email + Password login                 | HTTP-only session cookie backed by PostgreSQL 18   |

## 6. Standard Error Format

All JSON API endpoints under `/api/v1/*` return errors in this structure:

```json
{
	"error": {
		"code": "INSUFFICIENT_STOCK",
		"message": "The requested quantity is not available for the selected dates."
	}
}
```
