# AGENTS.md

This file defines mandatory rules for AI coding agents working on SIPERALAB. Read this file and `docs/architecture.md` before you edit any code or document.

## 1. Project Overview

SIPERALAB is a Laboratory Equipment Borrowing System for Informatics Engineering. It runs as a single full-stack SvelteKit 3 application with TypeScript, Svelte 5, Tailwind CSS, Drizzle ORM, and PostgreSQL 18.

## 2. Language Policy

- **System (English Only):** Use English for all URL routes, API endpoints, database tables, column names, status enums, file names, TypeScript symbols, error codes, commit messages, and technical documents.
- **UI Copywriting (Indonesian):** Use Indonesian only for user-facing labels, page headings, email templates, and PDF BAST text shown to campus users.
- **Documentation Standard:** Write all documents in `docs/` in English following **ASD-STE100** (active voice, short sentences, no contractions).

## 3. Documentation-First Workflow

1. Check `docs/prd/` for product rules and permanent requirement IDs (`FR-n`, `NFR-n`).
2. Check `docs/trd/` for technical contracts, database tables, and API interfaces.
3. Follow `docs/design/DESIGN.md` and the corresponding screen mockup in `docs/design/screens/` for all UI implementations.
4. Do not invent business rules that conflict with the PRDs.
5. Never mark a test or verification item as complete before you run it.

## 4. Tech Stack Rules

- **SvelteKit 3 (`3.7.x`):**
  - Use `refreshAll()` instead of `invalidateAll()`.
  - Call `error(status, message, details)` with an explicit message string.
  - Use `goto(url, { state })` for shallow routing instead of `pushState` or `replaceState`.
  - Colocate `.test.ts` or `.spec.ts` files next to route files when appropriate.
- **Svelte 5 (`5.63.x`):**
  - Use runes (`$state`, `$derived`, `$effect`, `$props`). Do not use legacy `$:` statements or `export let`.
- **PostgreSQL 18 (`18.7`) and Drizzle ORM (`0.45.x`):**
  - Use Drizzle ORM stable `0.45.x` syntax. Do not use `1.0.0-rc` APIs.
  - Wrap stock-sensitive mutations (borrowing approval and reservation) in database transactions with row-level locking (`SELECT ... FOR UPDATE`).
  - Normalize all date calculations to `Asia/Jakarta` (WIB).
- **TypeScript:**
  - Keep `strict: true` enabled. Do not use `any`.
  - Validate all external inputs (query strings, form actions, API payloads) with Zod.

## 5. Domain Guardrails

- **Single-Device Allocation:** Reject any request that attempts to borrow multiple different equipment types in one transaction.
- **State Machine Integrity:** Enforce valid state transitions defined in `docs/architecture.md`. Return HTTP `409` on invalid transitions.
- **Privacy:** Never return borrower personal data (NIM, NIP, email, WhatsApp number) on public catalog or calendar endpoints.
- **Security:** Never place raw request codes (such as `REQ-2025-0412`) inside QR codes without HMAC-SHA256 signatures.

## Zero-Warning & Modern API Gate

- Never use deprecated Svelte 4, SvelteKit, Tailwind, or library syntax/APIs (e.g., use Svelte 5 runes `$props()`, `$state()`, `$derived()`, `$effect()`, `{@render children()}`, `{@attach enhance(...)}`, `resolve()` from `$app/paths`, and standard `onclick` attributes instead of `export let`, `$:`, `<slot>`, `{@const}`, `use:enhance`, or `on:click`).
- Before finishing any task, inspect the full output of `npm run check`, `npm run lint`, and `npm run build` (including Vite/Svelte compiler warnings, a11y warnings, and deprecation notices).
- Fix all warnings and deprecations immediately without suppressing them with `// @ts-ignore`, `eslint-disable`, or `svelte-ignore` unless strictly unavoidable and documented.
