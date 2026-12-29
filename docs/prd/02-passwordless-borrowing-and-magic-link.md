# PRD-02: Passwordless Borrowing and Magic Link

Status: draft · Last updated: 2026-12-29 Owner: SIPERALAB Maintainer Source: UI Designs (`Formulir Peminjaman Peralatan _ SIPERALAB.jpg`, `Beranda _ SIPERALAB.jpg`) Related: TRD `../trd/02-passwordless-borrowing-and-magic-link.md`

## 1. Overview

This feature lets students, lecturers, and staff submit equipment borrowing requests without creating a password. Borrowers verify each request and track its status through a secure Magic Link sent to their institutional email.

## 2. Problem

Today, the repository has a static `peminjaman.html` form that does not save data or verify user identity. Borrowers cannot submit real requests, check approval status, or cancel a request before physical pickup.

## 3. Goals and non-goals

| Goals                                                                   | Non-goals                                                                      |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| G1. Allow borrowing requests without account registration or passwords. | NG1. Do not allow borrowing multiple different equipment types in one request. |
| G2. Verify borrower identity through institutional email Magic Links.   | NG2. Do not allow borrowers to cancel a request after physical pickup.         |
| G3. Block requests from borrowers who have an active 14-day penalty.    | NG3. Do not send WhatsApp messages automatically in this PRD.                  |

## 4. Users

| User                                | What they do                                               | What they need                                                            |
| ----------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------- |
| Borrower (Student, Lecturer, Staff) | Fills the 2-step borrowing form and tracks request status. | Simple form, clear due-date rules, and instant email verification link.   |
| Lab PIC                             | Receives only email-verified borrowing requests.           | Accurate borrower identity (NIM/NIP, email, WhatsApp) and stated purpose. |

## 5. Current and expected behavior

Today: The user opens `peminjaman.html` and sees a static form with no validation, no stock check, and no email verification.

Expected: The user opens `/requests/new` from a device detail page. The page shows a `Ringkasan Unit` card on the right and a 2-step form on the left. In Step 1 (`Data Penanggung Jawab`), the user selects `Mahasiswa`, `Dosen`, or `Staff / Asisten`, then enters full name, NIM/NIP/NIDN, institutional email, and active WhatsApp number. In Step 2 (`Detail Peminjaman & Kebutuhan`), the user sets quantity, pickup date/time, return date/time, usage purpose, and checks the `Pakta Integritas Peminjam` box. When the user clicks `Kirim Pengajuan Peminjaman`, the system creates a `PENDING_VERIFICATION` record and sends a Magic Link email. When the user clicks the Magic Link, the status changes to `PENDING_APPROVAL` and opens `/requests/[code]`, where the user can view progress or cancel before pickup.

## 6. User stories

- As a borrower, I want to submit a borrowing request without creating an account so that I can request lab equipment quickly.
- As a borrower, I want to track my request status via Magic Link so that I know when the Lab PIC approves my request.
- As a borrower, I want to cancel my request before physical pickup so that the reserved units return to the catalog.

## 7. Requirements

### Functional

| ID   | Requirement                                                                                                                                         | Priority | Acceptance criteria                                                                                                                                                                    |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FR-1 | The form must accept borrower type (`Mahasiswa`, `Dosen`, `Staff / Asisten`), full name, NIM/NIP/NIDN, institutional email, and WhatsApp number.    | Must     | Given valid inputs in Step 1, when the user proceeds to Step 2, then all fields validate without error.                                                                                |
| FR-2 | The form must enforce Single-Device Allocation, quantity within available stock, valid operating hours, and checked `Pakta Integritas Peminjam`.    | Must     | Given a user submits a quantity higher than free stock or leaves the integrity box unchecked, when the user clicks submit, then the form rejects the request with a clear field error. |
| FR-3 | The system must block submission if the borrower NIM/NIP has an active 14-working-day penalty.                                                      | Must     | Given NIM `23.11.1234` has an active penalty until next week, when that user submits a request, then the system rejects it and displays the penalty end date.                          |
| FR-4 | Submitting the form must create a `PENDING_VERIFICATION` request with a unique code (`REQ-YYYY-NNNN`) and email a signed Magic Link.                | Must     | Given a valid form submission, when the server saves the request, then an email with a verification link is queued and sent.                                                           |
| FR-5 | Opening a valid verification Magic Link must move the request to `PENDING_APPROVAL` and show the status page.                                       | Must     | Given an unexpired verification link, when the borrower opens it, then the status becomes `PENDING_APPROVAL` and the status page renders.                                              |
| FR-6 | Borrowers must be able to request a status Magic Link from the Home page (`Lacak Status via Email / Magic Link`) using their email or request code. | Must     | Given a valid email or request code, when the user clicks `Kirim Magic Link`, then the system emails a fresh read/manage link.                                                         |
| FR-7 | Borrowers must be able to cancel a request while its status is `PENDING_APPROVAL` or `APPROVED`.                                                    | Must     | Given an `APPROVED` request before pickup, when the borrower clicks `Batalkan Permohonan`, then the status becomes `CANCELLED` and stock frees immediately.                            |

### Non-functional

| ID    | Requirement                                                                                           | Priority | How we check it                                                            |
| ----- | ----------------------------------------------------------------------------------------------------- | -------- | -------------------------------------------------------------------------- |
| NFR-1 | Verification Magic Links must expire after 30 minutes.                                                | Must     | Run unit tests with simulated timestamps past 30 minutes.                  |
| NFR-2 | Magic Link request endpoints must enforce rate limiting (max 5 requests per 15 minutes per IP/email). | Must     | Run integration test sending 6 consecutive requests and assert HTTP `429`. |

## 8. Constraints and assumptions

| \#  | Constraint or assumption                                                                                                      | Evidence |
| --- | ----------------------------------------------------------------------------------------------------------------------------- | -------- |
| C1  | Institutional email domains are configurable via environment variables (for example `upj.ac.id`, `student.university.ac.id`). | assumed  |
| C2  | Email delivery uses an SMTP or transactional email API provider.                                                              | assumed  |

## 9. Success metrics

| Metric                                 | Today | Target      | How measured                                 |
| -------------------------------------- | ----- | ----------- | -------------------------------------------- |
| Form submission to email dispatch time | N/A   | < 5 seconds | Server logs and email provider metrics       |
| Unverified spam requests reaching PIC  | N/A   | 0%          | Database query on `PENDING_APPROVAL` records |

## 10. Scope and delivery

In scope:

- Route `/requests/new` with 2-step form and `Ringkasan Unit` sidebar.
- Magic Link generation, email dispatch, verification route `/requests/verify`, and status route `/requests/[code]`.
- Home page Magic Link lookup form.

Out of scope:

- PIC approval actions (covered in PRD-03).
- QR code ticket scanning (covered in PRD-04).

Target delivery: Phase 2.

## 11. Decisions

| Decision                                     | Why                                                                    | Alternatives rejected                             |
| -------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------- |
| Store hashed Magic Link tokens in PostgreSQL | Prevents token theft if database backups leak.                         | Storing plaintext tokens in database tables.      |
| Use SvelteKit 3 Form Actions                 | Supports progressive enhancement and clean server-side Zod validation. | Building separate client-only REST form handlers. |

## 12. Open questions and assumptions

| \#  | Question or assumption                                                             | Who decides | Status |
| --- | ---------------------------------------------------------------------------------- | ----------- | ------ |
| Q1  | Which exact institutional email domains must be whitelisted in production?         | Owner       | open   |
| Q2  | Should a borrower be allowed to have more than 2 active requests at the same time? | Owner       | open   |
