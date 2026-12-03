# HOUZEY interaction research

Desk research and implementation notes · 28 November 2026

HOUZEY’s primary jobs are operational. An agency employee resolves an exception, a tenant checks where to pay, a caretaker updates a job, and an owner traces a payout. Each role starts with its next decision and has a short route to its records.

| Reference | Interaction observed in the source | HOUZEY implementation |
| --- | --- | --- |
| Flighty, 2023 Apple Design Award for Interaction, United States | Key flight information is available where people need it and the design uses familiar airport conventions. | Today leads with the close status and queues. Tenant Balance leads with the amount, due date and receiving reference. Owners see the latest confirmed payout and the source statement. [Apple Developer](https://developer.apple.com/design/awards/2023/) |
| Crouton, 2024 Apple Design Award for Interaction, New Zealand | Step-by-step recipe presentation supports a person whose attention is elsewhere. | Bill runs, statement import and payment matching expose one decision at a time. On small screens dense registers read as labelled cards. [Apple](https://www.apple.com/newsroom/2024/06/apple-announces-winners-of-the-2024-apple-design-awards/) |
| Play, 2025 Apple Design Award for Innovation, United States | Apple describes a sophisticated prototyping tool made approachable by its interface and controls. | Familiar workflow names sit in the navigation. Evidence, receipt allocations and approval history open on demand in a detail drawer. [Apple Developer](https://developer.apple.com/design/awards/2025/) |
| Linear contextual menus | Searchable commands and keyboard shortcuts reduce the distance to common actions. | Ctrl or Cmd + K opens record and action search. Every action is also reachable with buttons and navigation. [Linear](https://linear.app/now/invisible-details) |
| GOV.UK Design System, United Kingdom | The check-answers pattern gives users a chance to review a submission and return to amend details. Error summaries should link to the relevant field. | Financial forms retain entries when you go back. Review screens show the amount, scope and consequence before a clear confirmation. Native required-field validation focuses the field. Workflow errors appear as a focused message. [Check answers](https://design-system.service.gov.uk/patterns/check-answers/) · [Error summary](https://design-system.service.gov.uk/components/error-summary/) |
| WCAG 2.2, W3C | Keyboard access, focus visibility, target size and status announcements are testable criteria. | Native dialogs, focus restoration, a skip link, labelled controls and text status badges support keyboard use. Mobile primary controls are generally at least 44 px tall. This build needs a formal accessibility audit and low-end Android pilot tests. [WCAG 2.2](https://www.w3.org/TR/WCAG22/) |

## Pilot usability scenarios

1. Ask a tenant to find the balance, identify the receiving operator, copy the reference, switch language and find the original receipt. Record how often help is needed and which terms cause hesitation.
2. Give a finance maker a CSV that contains a duplicate and a mistyped reference. Ask them to preview it, identify excluded rows, match an eligible payment and trace the resulting receipt. Record errors, time on task and what they do on the back step.
3. Ask an approver to explain each blocker on the close for Acacia Court and identify the amount available to remit. Test scope changes and self-approval rejection.
4. Ask an owner to explain a fee from a published statement without revealing tenant information. Observe whether they can distinguish statement publication from payout confirmation.
5. Ask a caretaker on a weak connection to draft an update, reconnect and submit it. Check the draft stays visible and the action requires an online confirmation.
6. Test keyboard-only navigation, enlarged text, English and Kiswahili terminology, a 390 px viewport, printed A4 and thermal proof, and offline recovery on an actual Android handset.

The sources explain design patterns and awards. Pilot testing is needed to measure how well those patterns work for HOUZEY’s users.
