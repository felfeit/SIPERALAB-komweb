# SIPERALAB

**SIPERALAB** (Sistem Informasi Peminjaman Peralatan Laboratorium) is a full-stack web application for managing Informatics laboratory equipment borrowing, availability calendars, passwordless Magic Link requests, QR-based physical handovers (BAST), and automated overdue penalties.

## Key Features

- **Real-Time Availability Catalog:** Search and filter lab equipment by category, status, and date range with automatic holiday and weekend due-date shifting.
- **Passwordless Borrowing (Magic Link):** Students, lecturers, and staff submit requests without accounts and verify transactions via institutional email links.
- **PIC Operational Dashboard:** Manage incoming requests, monitor active loans, track overdue items, and send quick email or WhatsApp reminders.
- **Signed QR Handover and Digital BAST:** Verify physical pickup and return with signed QR tokens, condition checklists, and immutable audit logs.
- **Automated Penalty Engine:** Enforce a 14-working-day borrowing lock on overdue returns.

## Tech Stack

| Layer      | Technology                                  |
| ---------- | ------------------------------------------- |
| Framework  | SvelteKit 3 (`3.7.x`) + Svelte 5 (`5.63.x`) |
| Language   | TypeScript (strict mode)                    |
| Styling    | Tailwind CSS                                |
| Database   | PostgreSQL 18 (`18.7`)                      |
| ORM        | Drizzle ORM (`0.45.x`)                      |
| Validation | Zod                                         |
| Testing    | Vitest                                      |

## Documentation

This repository follows a **Spec-Driven and Agent-Ready** documentation structure:

| Document                                     | Description                                                         |
| -------------------------------------------- | ------------------------------------------------------------------- |
| [AGENTS.md](AGENTS.md)                       | Rules and guardrails for AI coding agents                           |
| [docs/README.md](docs/README.md)             | Master documentation index and reading order                        |
| [docs/architecture.md](docs/architecture.md) | System architecture, route map, state machine, and shared contracts |
| [docs/prd/README.md](docs/prd/README.md)     | Product Requirements Documents (PRD-01 to PRD-05)                   |
| [docs/trd/README.md](docs/trd/README.md)     | Technical Requirements Documents (TRD-01 to TRD-05)                 |

## Developing

1. Copy `.env.example` to `.env` and set `DATABASE_URL` and security secrets.
2. Install dependencies and sync SvelteKit types:

   ```sh
   npm install
   npx svelte-kit sync
   ```

3. Push or run database migrations:

   ```sh
   npx drizzle-kit migrate
   ```

4. Start the development server:

   ```sh
   npm run dev
   ```

## Building

To create a production version of the application:

```sh
npm run build
```

You can preview the production build with:

```sh
npm run preview
```
