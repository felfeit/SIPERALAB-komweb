# SIPERALAB

**SIPERALAB** (Sistem Informasi Peminjaman Peralatan Laboratorium) is a full-stack web application for managing Informatics laboratory equipment borrowing, availability calendars, passwordless Magic Link requests, QR-based physical handovers (BAST), and automated overdue penalties.

## Key Features

- **Real-Time Availability Catalog:** Search and filter lab equipment by category, status, and date range with automatic holiday and weekend due-date shifting.
- **Passwordless Borrowing (Magic Link):** Students, lecturers, and staff submit requests without accounts and verify transactions via institutional email links.
- **PIC Operational Dashboard:** Manage incoming requests, monitor active loans, track overdue items, and send quick email or WhatsApp reminders.
- **Signed QR Handover and Digital BAST:** Verify physical pickup and return with signed QR tokens, condition checklists, downloadable BAST PDFs, and immutable audit logs.
- **Automated Penalty Engine:** Enforce a 14-working-day borrowing lock on overdue returns.

## Tech Stack

| Layer         | Technology                                  |
| ------------- | ------------------------------------------- |
| Framework     | SvelteKit 3 (`3.7.x`) + Svelte 5 (`5.63.x`) |
| Language      | TypeScript (strict mode)                    |
| Styling       | Tailwind CSS v4                             |
| Database      | PostgreSQL 18 (`18.7`) via Docker           |
| ORM           | Drizzle ORM (`0.45.x`) + `postgres.js`      |
| Email (Local) | Nodemailer + Mailpit (Docker SMTP)          |
| PDF & QR      | `pdf-lib` (BAST PDF) + `html5-qrcode`       |
| Validation    | Zod                                         |
| Testing       | Vitest                                      |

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

### Prerequisites

- **Node.js** (v20+ recommended)
- **Docker** & **Docker Compose** (for PostgreSQL 18 and Mailpit)

### Local Setup

1. Copy `.env.example` to `.env` (default values already match the local Docker setup):

   ```sh
   cp .env.example .env
   ```

2. Start PostgreSQL 18 and Mailpit containers:

   ```sh
   docker compose up -d
   ```

3. Install dependencies and sync SvelteKit types:

   ```sh
   npm install
   npx svelte-kit sync
   ```

4. Push the Drizzle schema and seed initial lab data (equipment, holidays, sample loans, and Demo PIC account):

   ```sh
   npx drizzle-kit push
   npm run db:seed
   ```

5. Start the development server:

   ```sh
   npm run dev
   ```

### Local Services & Demo Access

- **Web App:** `http://localhost:5173`
- **Mailpit Inbox (Magic Links & Notifications):** `http://localhost:8025`
- **PIC Portal:** `http://localhost:5173/pic/login` (supports **1-Click Demo PIC Login**, or manual login with `demo.pic@informatika.kampus.ac.id` / `DemoPic#2026`)
- **Database GUI (optional):** `npx drizzle-kit studio`

> **Note:** Use `docker compose stop` when finishing a session to keep your database data intact. Only run `docker compose down -v` if you intentionally want to wipe the PostgreSQL volume.

## Testing & Quality Checks

```sh
npx vitest run
npm run check
npm run lint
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
