# TRD-02: Passwordless Borrowing and Magic Link

Status: proposed · Last verified: 2026-12-30 (checked against PRD-02, SvelteKit 3.7, and PostgreSQL 18.7) Code: `src/routes/requests/new/+page.server.ts`, `src/routes/requests/verify/+page.server.ts`, `src/routes/requests/[code]/+page.server.ts`, `src/lib/server/services/magic-link.ts` (planned) Source: PRD `../prd/02-passwordless-borrowing-and-magic-link.md`

## 1. Purpose and scope

This document specifies the database tables, SvelteKit 3 form actions, and cryptographic Magic Link flow for passwordless borrowing. It covers `FR-1` through `FR-7` and `NFR-1` through `NFR-2` from PRD-02. Out of scope: PIC approval workflows and QR ticket scanning.

## 2. How it works today

None. No borrowing form backend or Magic Link service exists yet.

## 3. Requirements

| ID  | Requirement                                                                                                          | PRD        |
| --- | -------------------------------------------------------------------------------------------------------------------- | ---------- |
| F1  | Validate Step 1 and Step 2 form fields with Zod inside SvelteKit 3 Form Actions.                                     | FR-1, FR-2 |
| F2  | Query `borrower_penalties` by normalized NIM/NIP before creating a request.                                          | FR-3       |
| F3  | Insert `borrow_requests` with status `PENDING_VERIFICATION` and a generated `REQ-YYYY-NNNN` code.                    | FR-4       |
| F4  | Generate a 32-byte random token, store its SHA-256 hash in `magic_links`, and email the raw token URL.               | FR-4, FR-5 |
| F5  | Provide a lookup form action on `/` to issue a fresh `STATUS_ACCESS` Magic Link.                                     | FR-6       |
| F6  | Provide a cancel form action on `/requests/[code]` that transitions `PENDING_APPROVAL` or `APPROVED` to `CANCELLED`. | FR-7       |
| N1  | Enforce a 30-minute TTL on `VERIFY_REQUEST` tokens and 24-hour TTL on `STATUS_ACCESS` tokens.                        | NFR-1      |
| N2  | Apply a sliding-window rate limiter on form submission and Magic Link resend actions.                                | NFR-2      |

## 4. Design

![Magic Link Flow](../architecture/magic-link-borrowing-flow.png)

Key decisions:

- **Opaque 32-byte random tokens stored as SHA-256 hashes.** Allows instant revocation after one-time verification or cancellation. Rejected: stateless JWTs, because revoking single-use links requires a denylist anyway.
- **PostgreSQL 18 transaction for request creation.** Checks active penalty and current stock inside one transaction to avoid inconsistent inserts. Rejected: separate non-transactional queries.

## 5. Interfaces

| Item                                   | Detail                                                                                                                                                                                                                                          |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Action `POST /requests/new?/submit`    | Owner: Borrowing module. Validates payload, checks penalty, creates `borrow_requests`, dispatches email.                                                                                                                                        |
| Route `GET /requests/verify`           | Owner: Magic Link service. Reads `token` query param, verifies hash and expiry, updates status to `PENDING_APPROVAL`, marks token used, sets HTTP-only access cookie, redirects to `/requests/[code]`.                                          |
| Route `GET /requests/[code]`           | Owner: Borrowing module. Displays request timeline, details, and QR ticket (when `APPROVED`).                                                                                                                                                   |
| Action `POST /requests/[code]?/cancel` | Owner: Borrowing module. Cancels request if status is `PENDING_APPROVAL` or `APPROVED`.                                                                                                                                                         |
| Table `borrow_requests`                | Columns: `id`, `request_code` (unique), `equipment_id`, `borrower_role`, `borrower_name`, `borrower_id_number`, `borrower_email`, `borrower_whatsapp`, `quantity`, `start_at`, `end_at`, `effective_due_at`, `purpose`, `status`, `created_at`. |
| Table `magic_links`                    | Columns: `id`, `borrow_request_id`, `token_hash` (unique), `purpose` (`VERIFY_REQUEST`, `STATUS_ACCESS`), `expires_at`, `used_at`.                                                                                                              |

Errors:

| Code                       | HTTP | Case                                                                       |
| -------------------------- | ---- | -------------------------------------------------------------------------- |
| `BORROWER_PENALIZED`       | 403  | Borrower NIM/NIP has an active 14-day penalty.                             |
| `INSUFFICIENT_STOCK`       | 409  | Requested quantity exceeds available units for the date range.             |
| `TOKEN_EXPIRED_OR_INVALID` | 410  | Magic Link token does not exist, is already used, or is past `expires_at`. |
| `RATE_LIMITED`             | 429  | Too many Magic Link requests from the same IP or email.                    |

## 6. Failure modes and limits

| Case                                | Behavior                                                                                                     |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Email provider fails during submit  | Keep request in `PENDING_VERIFICATION`, log error, and show a retry button for resending verification email. |
| User clicks verification link twice | If already `PENDING_APPROVAL`, redirect safely to status lookup notice instead of throwing HTTP 500.         |
| Request code sequence collision     | Use a PostgreSQL sequence (`borrow_request_code_seq`) to guarantee unique `REQ-YYYY-NNNN` codes.             |

## 7. Security and privacy

Personal data (`borrower_name`, `borrower_id_number`, `borrower_email`, `borrower_whatsapp`) lives in `borrow_requests`. Never log raw Magic Link tokens or email addresses in plain server console output. Mask email addresses in public lookup confirmations (for example `a***@student.university.ac.id`).

## 8. Verification

- Unit: Not run yet. Planned: test Zod schema, token hashing, and expiry validation.
- Integration: Not run yet. Planned: test full submit -> verify -> cancel flow against PostgreSQL 18.
- Manual: Not run yet. Planned: test email delivery via local Mailpit/SMTP sandbox.

## 9. Open items

| \#  | Item                                                                               | Evidence | Check by              | Who decides | Status |
| --- | ---------------------------------------------------------------------------------- | -------- | --------------------- | ----------- | ------ |
| 1   | Finalize allowed institutional email domain list (PRD-02 Q1).                      | assumed  | Before Phase 2 build  | Owner       | open   |
| 2   | Select production transactional email provider (Resend, Postmark, or campus SMTP). | assumed  | Before Phase 4 deploy | Owner       | open   |
