# TRD-04: QR Handover and Physical Inspection (BAST)

Status: proposed · Last verified: 2026-12-30 (checked against PRD-04, SvelteKit 3.7, and PostgreSQL 18.7) Code: `src/lib/server/services/qr-token.ts`, `src/lib/server/services/handover.ts`, `src/routes/pic/scan/+page.server.ts`, `src/routes/api/v1/bast/[code]/+server.ts` (planned) Source: PRD `../prd/04-qr-handover-and-physical-inspection.md`

## 1. Purpose and scope

This document specifies the HMAC-signed QR token format, handover inspection schema, state transitions for pickup/return, and PDF BAST generation. It covers `FR-1` through `FR-6` and `NFR-1` through `NFR-2` from PRD-04. Out of scope: automated cron jobs and penalty expiration.

## 2. How it works today

None. No QR or BAST code exists in the repository.

## 3. Requirements

| ID  | Requirement                                                                                                                          | PRD        |
| --- | ------------------------------------------------------------------------------------------------------------------------------------ | ---------- |
| F1  | Sign QR payloads (`requestId:requestCode:nonce`) with HMAC-SHA256 using `crypto.timingSafeEqual` on verification.                    | FR-1       |
| F2  | Render a Svelte 5 QR scanner page at `/pic/scan` with camera stream and manual code input fallback.                                  | FR-2       |
| F3  | Execute pickup (`APPROVED` -> `BORROWED`) inside a PostgreSQL 18 transaction inserting into `handover_inspections` and `audit_logs`. | FR-3, FR-5 |
| F4  | Execute return (`BORROWED`/`OVERDUE` -> `RETURNED`) inside a PostgreSQL 18 transaction; if `OVERDUE`, trigger penalty creation.      | FR-4, FR-5 |
| F5  | Stream a generated PDF BAST from `GET /api/v1/bast/[code]` with `Content-Type: application/pdf`.                                     | FR-6       |
| N1  | Reject invalid signatures immediately with HTTP `400` (`INVALID_QR_SIGNATURE`).                                                      | NFR-1      |
| N2  | Expose only `INSERT` and `SELECT` helpers for `audit_logs`.                                                                          | NFR-2      |

## 4. Design

![QR Handover and Physical Inspection Flow](../architecture/qr-handover-bast-flow.png)

Key decisions:

- **Constant-time HMAC verification (`crypto.timingSafeEqual`).** Prevents timing attacks when validating QR signatures. Rejected: standard string equality (`===`).
- **Server-side lightweight PDF library (`pdf-lib`).** Runs cleanly in Node.js without spawning a headless Chromium browser. Rejected: Puppeteer, because it adds heavy RAM overhead for deployment.

## 5. Interfaces

| Item                                  | Detail                                                                                                                                                     |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Endpoint `POST /api/v1/pic/qr/verify` | Owner: Handover module. Body: `{ token }`. Returns request summary, expected action (`PICKUP` or `RETURN`), and `accessories_json`.                        |
| Action `POST /pic/scan?/confirm`      | Owner: Handover module. Saves inspection checklist, updates `borrow_requests.status`, writes `audit_logs`.                                                 |
| Endpoint `GET /api/v1/bast/[code]`    | Owner: BAST service. Accessible by authenticated PIC or borrower with valid status session cookie.                                                         |
| Table `handover_inspections`          | Columns: `id`, `borrow_request_id`, `type` (`PICKUP`, `RETURN`), `pic_user_id`, `condition_rating`, `accessories_checklist_json`, `notes`, `inspected_at`. |
| Table `audit_logs`                    | Columns: `id`, `entity_type`, `entity_id`, `action`, `actor_type` (`PIC`, `BORROWER`, `SYSTEM`), `actor_id`, `metadata_json`, `created_at`.                |

Errors:

| Code                     | HTTP | Case                                                                           |
| ------------------------ | ---- | ------------------------------------------------------------------------------ |
| `INVALID_QR_SIGNATURE`   | 400  | QR payload signature does not match HMAC-SHA256.                               |
| `INVALID_STATE_FOR_SCAN` | 409  | Request is `PENDING_APPROVAL`, `REJECTED`, `CANCELLED`, or already `RETURNED`. |

## 6. Failure modes and limits

| Case                                    | Behavior                                                                                      |
| --------------------------------------- | --------------------------------------------------------------------------------------------- |
| Camera permission denied in browser     | Automatically switch UI focus to the manual token/request code input field with a clear hint. |
| PIC scans an already `RETURNED` QR code | Display read-only completion summary and link to download the PDF BAST.                       |

## 7. Security and privacy

Only authenticated PICs can call `/api/v1/pic/qr/verify` and confirm handovers. The PDF BAST endpoint must verify either a valid PIC session or a valid borrower status session before returning personal data.

## 8. Verification

- Unit: Not run yet. Planned: test HMAC signing, tampering rejection, and PDF byte buffer generation.
- Integration: Not run yet. Planned: test `APPROVED` -> `BORROWED` -> `RETURNED` transaction and audit log creation.
- Manual: Not run yet. Planned: test webcam QR scanning on desktop and mobile browsers.

## 9. Open items

| \#  | Item                                                                   | Evidence | Check by             | Who decides | Status |
| --- | ---------------------------------------------------------------------- | -------- | -------------------- | ----------- | ------ |
| 1   | Confirm if damaged on-time returns trigger a penalty lock (PRD-04 Q1). | assumed  | Before Phase 3 build | Owner       | open   |
