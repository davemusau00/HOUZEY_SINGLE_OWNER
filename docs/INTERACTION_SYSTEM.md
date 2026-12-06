# HOUZEY interaction system

The interaction system extends the current application shell; it does not introduce a second component library or a replacement frontend. Shared operations forms, dialogs, charts, state labels and navigation use the existing React components and semantic tokens in `src/` and `src/styles.css`.

## Contracts

| Pattern | User contract | Data contract |
| --- | --- | --- |
| Account overlay | Desktop popover and mobile sheet expose the same account actions; Escape, outside click and browser history close the current overlay. | Existing account, password, session and push handlers remain authoritative. |
| Property context | A single grant is presented as context; multiple grants allow an explicit switch. | Reads and writes carry the selected property/membership; the server revalidates it for every request. |
| Form | Labels, required state, validation and pending/success/error feedback remain visible. | Submitted values use existing API DTOs and reviewed record revisions. |
| Confirmation | Irreversible or consequential actions show the target and consequence before submission. | Mutations include the server version and idempotency key; the server records the audit event. |
| Chart | Keyboard users can reach each data point and open the equivalent table. | Aggregates are projections of scoped server records; selection is a read-only filter. |
| Local field draft | Sync state and retry/conflict state are visible. | A draft is not an approved record or financial posting until server acceptance. |

## Accessibility and responsive behavior

Use programmatic labels, visible keyboard focus, semantic headings and status regions. Status is not encoded by color alone. Use the shared focus/overlay behavior and preserve scroll when opening account settings. Honor `prefers-reduced-motion`; keep narrow layouts within the viewport while allowing data grids to scroll locally.

The current automated width matrix is listed in [the interface guide](UI_UX_REFACTOR.md). Keyboard, assistive technology, 200% zoom, orientation, real mobile keyboards and WebKit acceptance remain incomplete and are explicitly tracked.

## Maintenance

Before adding a control, check `src/components`, `src/features/operations/forms.jsx`, the current feature module and the [reference contracts](refactor-v0.9.5/reference-pack/docs/02_INTERACTION_SYSTEM.md). Preserve existing API values and finance behavior. Run `npm run verify` and `npx playwright test` for changes that affect shared navigation or overlay behavior.
