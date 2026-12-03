# 02 | Experience: application shell and interaction contract

## Design principles and visual grammar

Preserve HOUZEY's forest green, warm cream, white cards, DM Sans body and Instrument Serif editorial headings. Use the serif for a useful page title rather than repeatedly printing the property name. Fewer borders and less nested card chrome; clear hierarchy, whitespace, consistent iconography and plain-language task labels. One primary action per form. Do not use colour alone, tiny chevrons, or invisible gestures to communicate an action. The following palette is a proposed extension; reconcile with existing CSS tokens before adoption.

| Token | Example | Use |
|---|---|---|
| brand/deep | #193F32 | Main balance card, selected context |
| brand/primary | #214B3C | Primary actions and navigation |
| surface/base | #F4F5EF | Warm page background |
| surface/card | #FFFFFF | Cards and overlays |
| surface/selected | #E3EBDD | Selected rows or tabs |
| ink | #17382B | Primary text |
| muted | #536C5E | Secondary text, test contrast |
| line | #D7DFD5 | Subtle dividers |
| semantic/success | #39765A | Settled, completed |
| semantic/warning | #D4A548 | Deadline urgency, not penalty |
| semantic/overdue | #B84F43 | Late balance; use dark readable label |
| semantic/review | #6D90A9 | Under review; never imply verified |

Use 4/8/12/16/24/32px spacing tokens; preferred touch targets 44–48 CSS px; no tiny icon-only trigger without accessible name. Text should remain readable at 200% zoom, including Kiswahili. Design for 320, 360, 390, 412, 768, 1024 and 1440 CSS px. Use responsive content breakpoints, not device-brand detection. Contrast target WCAG 2.2 AA (4.5:1 ordinary text, 3:1 large text and meaningful component boundaries); verify combinations rather than assuming every semantic hue is safe. Visible focus, screen reader labels, keyboard traversal, reduced motion, no hover-only information, adequate live status announcements. Keep charts and tables navigable and offer text equivalents. Provide sticky actions only if they do not cover the focused field, keyboard or bottom navigation.

## Shell and navigation

The shell owns identity, authorised property/tenancy scope, route, locale, resource refresh, connectivity, notification count, help and overlay lifecycle. Tenant bottom navigation retains Rent, History, Statements and Help; bell leads to notices and account avatar to settings. Desktop may display tabs/sidebar. Avoid simultaneous active desktop/mobile navigation in accessibility tree. Caretaker gets task-oriented navigation for Today, units, repairs, expenses, messages, checklists and readings as permitted. Management retains Today, queue, properties, tenants, books, billing, payments, reporting, operations and settings. Owner portal retains Overview, Statements and Activity. Mixed-role accounts require explicit context, never just a tenant-only assumption.

### Unified overlay controller

Replace independent profileOpen with a single active overlay model, e.g. `{kind, payload, origin, dirtyPolicy}`. Kinds include account, account-settings, alerts, help, search, quick, navigation, selector, filter, confirmation, form and orientation. One primary surface at a time; a confirmation is a controlled child state, not arbitrary nested dialogs. Desktop account is anchored popover; mobile account is a bottom sheet; complex forms are dedicated routes or full-screen mobile dialogs. Extend existing Modal native dialog and add a nonmodal popover where appropriate. Do not use a focus trap for a nonmodal popover; modal surfaces trap focus and make background inert. Use a stable trigger ref, meaningful initial focus and safe fallback if trigger unmounts. Do not restore focus to a stale trigger after deliberate navigation. Handle body scroll lock ownership and cleanup across replacement/unmount; backdrop pointer sequence should not dismiss when drag starts inside.

| Event | Required transition |
|---|---|
| Tap same trigger | Close clean account/popover; no page shift |
| Outside click / backdrop | Dismiss non-dirty dismissible surface |
| Escape / explicit X | Close top surface; restore sensible focus |
| Android or browser Back | Close current overlay first when history entry exists; next Back navigates |
| Another header tool | Replace clean surface; never leave profile under new modal |
| Tenant tab, workspace route, property change | Close overlay, preserve correct selected route and focus |
| Notification or search result | Resolve target with permission, close then open correct detail |
| Unsaved changes | Save permitted scoped draft or ask discard; cancel returns to form |
| Submit pending | Avoid accidental duplicate submit; safe close policy, preserve result or pending status |
| Session expiry/logout/revocation | Close, clear private view state/drafts per policy, return to auth |

Browser history design: record overlay history only when necessary for Back; opening/replacing/closing must not create back-button traps or extra phantom entries. Test direct URL loads, repeated trigger taps, popstate, history replacement, refresh, deep links and OS Back. Do not change document scroll position when opening account; restore on dismissal. When route changes, focus destination heading and scroll to target. Existing routeURL/locationRoute and go() are migration points; integrate navigation without adding a competing router unless necessary.

## Account menu and settings

Menu header shows avatar, display name, masked phone where appropriate, role and current property or workspace. Rows: Personal information (read-only verified phone, account ID copy and safe fallback; phone changes remain authorised workflow), Language (English/Kiswahili), Notifications (device state, existing MessagePushSettings), Security (change password, active sessions, revoke other sessions if supported), Install HOUZEY (only when available/relevant), Help & support, Sign out. Show release metadata unobtrusively. Move install instructions to contextual help when not installed or unsupported. Use existing authentication endpoint and password policy; changing password revokes sessions and requires sign-in again. Preserve actual session revocation and shared-device policy. Never persist raw passwords in drafts or browser storage. On copy failure show selectable authorised identifier, not misleading success. Do not confuse account ID with tenancy reference.

### Notification centre

Use list or drawer/full-screen inbox, newest-first, All/Unread with category filtering (payments, property notices, support, operations, access). Show title, safe excerpt where authorised, property, timestamp and explicit read state. Mark one or all scoped records read with server-backed endpoint or validated command; announce failure, reconcile unread badge. Separate notice delivery, device push and read states. No raw financial content in push previews. Selecting notification resolves authorised bill, receipt, repair, notice or team thread; route handling should work from cold PWA start and signed-out redirect. If unavailable show safe explanation and return to inbox, not a blank page. Group related notifications visually only, without deleting records or hiding legitimate repeated messages. Migrate old notices routed into History to dedicated detail destinations; preserve old links.

## Selector rules and form lifecycle

| Choice type | Default pattern | Interaction notes |
|---|---|---|
| Single authorised context | Read-only context label | No redundant picker; do not guess among multiple tenancies |
| 2–4 short states | Segmented buttons | Filter without scrolling; aria-pressed or appropriate tab pattern |
| Mutually exclusive explained choices | Native radio/radio cards | Entire card clickable; selected icon + text |
| Long record list | Searchable list/sheet | Search name/reference/unit, selected row, empty and retry; server search for large datasets |
| Multi-record audience | Multi-select sheet/list | Selected count, select visible vs all matching, clear, confirm |
| Date or month | Month picker/native date | Previous/next, exact period label, date validation |
| Advanced filters | Filter sheet | Apply, clear, active count, removable filter chips |
| Small conventional forms | Native select may remain | Accessibility, familiar keyboard and native mobile support |

Operational actions (request repair, record payment, dispute bill, submit readings, create tenant, approve expense) must use visible action buttons, dedicated screens or form dialogs; details/summary remains for optional read-only explanation, not primary workflow discovery. Avoid a stack of several empty sections before actions. Form state: idle -> editing/dirty -> validating -> submitting -> confirmed or recoverable error; discard explicitly, offline save only permitted data. Input labels and helper text persistent; use appropriate inputMode/autocomplete. Show field-specific errors and top summary, focus first invalid field; retain values and selected record on failures. Disable duplicate submission with synchronous guard; server idempotency still required. Reset controlled and uncontrolled fields only after authoritative success. Respect FormData names, required, defaultValue/value, onChange event contracts, submitter and repeated fields via getAll; no Object.fromEntries loss of multi-select values. Maintain minor-unit conversion and validation. Attachment picker uses existing scoped evidence APIs, limits and accepted formats; no fake upload success. Provide draft last-saved time, queue/sync/failure distinction; never store sensitive finance or auth forms offline by default.

### Shared state and locale

Create account-level interface locale, migrated from existing per-subject/property local preferences with deterministic precedence (explicit new account setting > existing stored preference for current context > tenancy default > English). Handle blocked storage; prefer authenticated preference persistence if supported, otherwise transparently device-local setting until a backend change is approved. Communication language remains per recipient/tenancy, not operator UI. Update account shell, forms, status labels, chart legends, date/number formatting, errors and help. Keep source keys stable; add translation tests. Do not translate identifiers or financial references. Handle mixed/long text without clipping.

Property scope: resolve authorised records first; display one as text, many as compact switcher with search. Never infer another tenancy based on name or first item. Verify whether current API exposes multiple tenancies for one subject; introduce explicit scoped tenancy choice if needed. On switch, cancel obsolete requests, clear selected targets/form state safely, and do not display old property data while loading. Preserve permission restrictions at every backend call. Read-only historical access follows actual grants, not new UI filters.
