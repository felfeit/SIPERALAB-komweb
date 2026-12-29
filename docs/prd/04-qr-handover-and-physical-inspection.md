# PRD-04: QR Handover and Physical Inspection (BAST)

Status: draft · Last updated: 2026-12-29 Owner: SIPERALAB Maintainer Source: UI Designs (`Dashboard Operasional PIC _ SIPERALAB.png`, `Beranda _ SIPERALAB.jpg`, `Detail Peralatan - Laptop Lenovo ThinkPad E14 _ SIPERALAB.jpg`) Related: TRD `../trd/04-qr-handover-and-physical-inspection.md`

## 1. Overview

This feature enables Lab PICs to scan a borrower's signed QR ticket during physical equipment pickup and return. During each scan, the PIC completes a physical condition and accessory checklist to generate an immutable digital handover record (BAST).

## 2. Problem

Today, physical equipment handovers rely on paper logs or informal chats. There is no tamper-proof verification that the right person picked up the device, nor a recorded checklist of accessories (such as charger, bag, and mouse) to resolve damage disputes upon return.

## 3. Goals and non-goals

| Goals                                                                             | Non-goals                                                           |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| G1. Issue cryptographically signed QR tickets for approved requests.              | NG1. Do not build a native mobile app; use browser camera scanning. |
| G2. Record physical condition and accessory checklists at both pickup and return. | NG2. Do not process financial damage payments inside the app.       |
| G3. Generate an exportable PDF BAST and immutable audit trail.                    | NG3. Do not allow borrowers to self-confirm pickup or return.       |

## 4. Users

| User     | What they do                                                                                    | What they need                                                                |
| -------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Lab PIC  | Scans QR ticket via `Scan QR Pengambilan / Pengembalian` button and fills inspection checklist. | Fast camera scanner with manual token fallback and clear accessory checklist. |
| Borrower | Shows QR ticket from email or `/requests/[code]` at the lab counter.                            | Easy-to-open QR code and downloadable PDF proof of handover/return.           |

## 5. Current and expected behavior

Today: No QR generation, scanner, or BAST checklist exists.

Expected: When a request reaches `APPROVED`, the borrower sees a QR code on `/requests/[code]` and in their approval email. At the lab counter, the PIC clicks `Scan QR Pengambilan / Pengembalian` on `/pic/dashboard`. The scanner reads the QR token, validates its signature and state, and opens the `Konfirmasi Serah-Terima & Catat Kondisi Fisik` modal. The PIC checks each accessory (for example `Charger 65W USB-C`, `Tas Laptop`, `Mouse Optik`), selects physical condition, adds notes, and clicks `Konfirmasi Pengambilan`. The status moves to `BORROWED` and saves a pickup BAST. On return, the PIC scans the QR again, completes the return inspection, and moves the status to `RETURNED`. Both parties can download the PDF BAST.

## 6. User stories

- As a Lab PIC, I want to scan a borrower's QR code to open their handover checklist so that counter service is fast and accurate.
- As a Lab PIC, I want to record missing accessories or physical damage during return so that there is clear audit evidence.
- As a borrower, I want to download a PDF BAST after returning equipment so that I have proof of return.

## 7. Requirements

### Functional

| ID   | Requirement                                                                                                                                         | Priority | Acceptance criteria                                                                                                                                                     |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FR-1 | Approved requests must generate a signed QR token that encodes request ID, action scope, and HMAC signature.                                        | Must     | Given an `APPROVED` request, when the QR payload is inspected, then it contains a signed token and rejects any modified character.                                      |
| FR-2 | The PIC dashboard must provide a browser camera QR scanner with a manual code input fallback.                                                       | Must     | Given a device without a camera, when the PIC enters the signed token or request code manually, then the handover modal opens.                                          |
| FR-3 | Pickup handover must require checking the device's `accessories_json` list and physical condition before transitioning `APPROVED` to `BORROWED`.    | Must     | Given an `APPROVED` request, when the PIC submits the pickup checklist, then status becomes `BORROWED` and a `PICKUP` inspection record is saved.                       |
| FR-4 | Return handover must record return condition, missing accessories, and diagnostic notes before transitioning `BORROWED` or `OVERDUE` to `RETURNED`. | Must     | Given a `BORROWED` request, when the PIC submits the return checklist, then status becomes `RETURNED` and stock frees immediately.                                      |
| FR-5 | Every handover action must write an immutable entry to `audit_logs`.                                                                                | Must     | Given a completed pickup or return, when `/pic/audit` loads, then the event appears with timestamp, PIC name, and condition summary.                                    |
| FR-6 | The system must generate a downloadable PDF BAST for any `BORROWED` or `RETURNED` request.                                                          | Should   | Given a `RETURNED` request, when the user clicks `Unduh BAST (PDF)`, then a valid PDF containing borrower data, device specs, and both inspection checklists downloads. |

### Non-functional

| ID    | Requirement                                                                   | Priority | How we check it                              |
| ----- | ----------------------------------------------------------------------------- | -------- | -------------------------------------------- |
| NFR-1 | Tampered or forged QR tokens must be rejected in under 50 ms with HTTP `400`. | Must     | Run unit tests with altered HMAC signatures. |
| NFR-2 | Audit log rows must be append-only (no `UPDATE` or `DELETE` endpoints).       | Must     | Code review of database repository layer.    |

## 8. Constraints and assumptions

| \#  | Constraint or assumption                                                              | Evidence                     |
| --- | ------------------------------------------------------------------------------------- | ---------------------------- |
| C1  | Browser camera scanning requires HTTPS in production (or `localhost` in development). | browser security requirement |
| C2  | QR signing secret is stored in `QR_SIGNING_SECRET` environment variable.              | confirmed                    |

## 9. Success metrics

| Metric                                     | Today | Target       | How measured                             |
| ------------------------------------------ | ----- | ------------ | ---------------------------------------- |
| Average counter handover time              | N/A   | < 45 seconds | Manual usability test                    |
| Handovers with recorded physical checklist | 0%    | 100%         | Database query on `handover_inspections` |

## 10. Scope and delivery

In scope:

- Signed QR token generator and verifier.
- Browser QR scanner modal (`html5-qrcode` or equivalent) + manual fallback.
- `handover_inspections` and `audit_logs` tables.
- PDF BAST export endpoint.

Out of scope:

- Automated overdue penalty calculation (covered in PRD-05).

Target delivery: Phase 3.

## 11. Decisions

| Decision                                        | Why                                                                       | Alternatives rejected                              |
| ----------------------------------------------- | ------------------------------------------------------------------------- | -------------------------------------------------- |
| Use HMAC-SHA256 signed tokens for QR codes      | Prevents forgery without requiring heavy asymmetric key management.       | Plaintext `REQ-2025-0412` strings in QR codes.     |
| Generate PDF BAST on demand via server endpoint | Avoids storing binary PDF blobs in PostgreSQL or external object storage. | Pre-rendering and saving PDFs to S3 on every scan. |

## 12. Open questions and assumptions

| \#  | Question or assumption                                                                           | Who decides | Status |
| --- | ------------------------------------------------------------------------------------------------ | ----------- | ------ |
| Q1  | Should returning a damaged device automatically trigger a penalty lock even if returned on time? | Owner       | open   |
