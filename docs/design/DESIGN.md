# SIPERALAB Design System (DESIGN.md)

## 1. Product Identity

SIPERALAB is an Informatics Laboratory Equipment Borrowing System for university students, lecturers, and laboratory staff. The visual style combines a clean, open rental layout with high-contrast industrial colors. All visible interface labels, headings, buttons, and sample data must use Indonesian (Bahasa Indonesia).

## 2. Color System

Use these exact hex values across all screens:

- Brand Primary (Vibrant Orange): `#F37021` — Use for primary action buttons, active filters, search submit buttons, and key highlights.
- Brand Primary Hover: `#D95D14` — Use for primary button hover states.
- Brand Soft Surface: `#FFF3EB` — Use for selected calendar ranges and light accent callouts.
- Dark Contrast Surface (Charcoal Slate): `#1E222B` — Use for hero containers, dark pill buttons, and high-contrast headers.
- Dark Elevated Surface: `#2C313E` — Use for secondary translucent buttons on dark surfaces.
- Page Background: `#FFFFFF` — Use for the main canvas on public pages.
- Muted Card Surface: `#F4F5F7` — Use for equipment cards, category cards, policy bento cards, and the PIC dashboard background.
- Border Subtle: `#E5E7EB` — Use for 1px card outlines, table dividers, and form inputs.
- Text Primary: `#18181B` — Use for headings and primary body copy.
- Text Muted: `#6B7280` — Use for secondary descriptions, metadata labels, and placeholders.

Use these semantic status colors for badges and alerts:

- Available / Approved / Returned: Text `#15803D` on Background `#DCFCE7`.
- Limited Stock / Pending / Due Today: Text `#B45309` on Background `#FEF3C7`.
- Overdue / Out of Stock / Holiday / Penalty: Text `#B91C1C` on Background `#FEE2E2`.
- Active Borrowed: Text `#1D4ED8` on Background `#DBEAFE`.

## 3. Typography

- Display and Headings: `Epilogue` (SemiBold 600, Bold 700). Apply tight letter spacing (`-0.02em`). Use two-tone headings on public sections: primary phrase in `#18181B` and secondary phrase in `#6B7280`.
- Body and UI Controls: `Public Sans` (Regular 400, Medium 500, SemiBold 600).
- Numbers and Codes: Enable tabular numerals (`tabular-nums`) for KPI counts, stock numbers, dates, and transaction codes such as `#REQ-2026-0412`.

## 4. Iconography

- Icon Library: `Lucide Icons`.
- Style: Outline only with `1.75px` stroke width. Do not mix filled and outline icons.
- Sizes: `16px` inside buttons and badges, `20px` in navigation and form inputs, `24px` in feature cards.

## 5. Layout, Spacing, and Components

- Desktop Grid: `1280px` max width container with `24px` gutter on public pages. Use a fixed `260px` left sidebar on PIC operational pages.
- Border Radius: `24px` for hero containers, `16px` for cards and panels, `12px` for inputs and inner tiles, and `9999px` (pill shape) for primary buttons and status badges.
- Elevation: Keep the interface mostly flat with `1px solid #E5E7EB` borders. Use soft drop shadows only on floating search bars, sticky booking panels, and modals.
- Photography: Use clean studio-style photos of laboratory equipment (laptops, cameras, projectors, microcontrollers, microphones) on light neutral backgrounds.
