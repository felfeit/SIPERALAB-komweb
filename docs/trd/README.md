# Technical Requirements Documents (TRD)

This folder contains the engineering specifications for SIPERALAB. Each TRD explains how the system implements its matching PRD.

## Document List

| ID     | Document                                                                                         | Status   | Source PRD                                                         |
| ------ | ------------------------------------------------------------------------------------------------ | -------- | ------------------------------------------------------------------ |
| System | [System Architecture and Contracts](../architecture.md)                                          | proposed | All PRDs                                                           |
| TRD-01 | [Equipment Catalog and Availability Calendar](01-equipment-catalog-and-availability-calendar.md) | proposed | [PRD-01](../prd/01-equipment-catalog-and-availability-calendar.md) |
| TRD-02 | [Passwordless Borrowing and Magic Link](02-passwordless-borrowing-and-magic-link.md)             | proposed | [PRD-02](../prd/02-passwordless-borrowing-and-magic-link.md)       |
| TRD-03 | [PIC Dashboard and Approval Triage](03-pic-dashboard-and-approval-triage.md)                     | proposed | [PRD-03](../prd/03-pic-dashboard-and-approval-triage.md)           |
| TRD-04 | [QR Handover and Physical Inspection (BAST)](04-qr-handover-and-physical-inspection.md)          | proposed | [PRD-04](../prd/04-qr-handover-and-physical-inspection.md)         |
| TRD-05 | [Overdue Reminders and 14-Day Penalty Engine](05-overdue-reminders-and-penalty-engine.md)        | proposed | [PRD-05](../prd/05-overdue-reminders-and-penalty-engine.md)        |

## Rules

- Every `F` and `N` row in a TRD must cite a permanent PRD ID.
- Never mark a verification item as done before the test runs.
- Keep unconfirmed facts in Section 9 (Open items).
