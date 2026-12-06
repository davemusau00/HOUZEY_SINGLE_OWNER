# HOUZEY interface and navigation

This guide describes the responsive interface currently shipped in production release `0.9.5-a267cf0`. The source remains the existing React/Vite application and its server-authorized `/api/v1` data. See [implementation status](refactor-v0.9.5/IMPLEMENTATION_STATUS.md), [operator guide](OPERATOR_GUIDE.md), and [production release evidence](PRODUCTION_DEPLOYMENT.md).

## Workspace surfaces

HOUZEY has one signed-in application with role-aware navigation:

- **Management workspace:** Today, Work queue, Properties, Property books, Billing, Payments, Owner accounting, Reports, Documents, Login accounts, Settings and Help. Access depends on the authenticated account and property/book grants.
- **Tenant portal:** Rent, payment history, statements, notices, repair requests and Help. Switching a tenant's property or tenancy context uses only memberships granted by the server. A search field filters the existing authorized contexts; it does not change the selected membership until the user chooses a result.
- **Caretaker portal:** Today on site, assigned repairs, checklists, readings, spending requests, messages and local drafts. Field drafts remain non-authoritative until the server accepts them.

The mobile tenant bar keeps Rent, History, Notices and Help in view. Staff navigation uses a compact mobile bottom bar and a More sheet for secondary sections. On desktop, the workspace sidebar remains available. Primary finance tables can scroll within their region; the document itself should not scroll horizontally at supported widths.

## Interaction patterns

- The account control opens a desktop popover or phone sheet. Profile, notifications, password, sessions, support and sign-out are separate actions.
- Property and membership selectors reflect server-authorized scope. A single-property staff member sees a read-only context; a multi-property user can change the selected property.
- Dialogs support Escape, browser history, focus return and confirmation before discarding an unsaved password change.
- Forms present validation beside the relevant field; saved operations return a link to the affected record.
- Charts provide a table alternative and drill down only to the records represented by the selected metric. Chart interactions do not post finance or send messages.
- Loading, empty, error, unavailable and success states remain visible in the screen that owns the workflow.

## Verification boundary

The Edge rehearsal currently exercises 320, 360, 390, 412, 768, 1024 and 1440 CSS-pixel widths, tenant context switching, notices and support submissions. See `tests/e2e/slice01.spec.mjs`. That evidence does not replace physical Android/iOS keyboard and safe-area checks, Safari, screen-reader, 200% zoom or customer acceptance. These remain in the [acceptance tracker](refactor-v0.9.5/reference-pack/acceptance_tracker.csv).
