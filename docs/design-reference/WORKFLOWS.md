# Workflows and team communications

Use **View as** with the sample Acacia Property Services workspace to test a handoff from either side. Two tabs in the same browser profile can hold different roles while sharing sample records. A bell badge shows unread notifications for the selected role. Open an alert to mark it read and jump to the relevant record.

| Start in | Follow the handoff |
| --- | --- |
| **Messages → Team inbox** | Send a message to a colleague or the agency team. Link a property when it provides context. Switch to a recipient, open the alert, and reply. Caretakers have **Team inbox** in their field workspace. |
| **Tenant → Help → Request a repair** | Assign the repair as the property manager, then switch to the caretaker and mark the work done. The property manager can close or reopen the repair. The tenant sees status and updates written in the tenant field. |
| **Tenant → Help → Report a missing payment** | Enter `DEMO-6K-0001`, `5 June 2026` and `KSh 6,000`. Open the alert as Finance and attach the verified receipt. The tenant can open it from the outcome alert. Linking a receipt uses the existing payment allocation. |
| **Billing → Bill runs** | Prepare a July draft. If eligibility changes, refresh the draft and return it for financial approval. The approver opens the current draft from the alert. |
| **Tenants** | Record a signed renewal or review a move-out. Outstanding rent or a held deposit prompts a finance review. |
| **Work queue** | Use a property, month, category or record search to find work. **In my queue** uses the current demo role and record assignment. |

## Shared components

- `src/ui/workflow.jsx` provides `WorkflowSteps` for progress, `WorkflowNext` for actionable guidance, `WorkflowTimeline` for record history, and `WorkflowList` for record links and unread items.
- `src/ui/team-inbox.jsx` provides the bell, notification drawer and staff inbox. The inbox uses two panes on wide screens and one pane with a Conversations button on phones.
- `src/workflow-queue.mjs` builds work from permission-scoped records. `src/screen-tools.jsx` opens record links against the receiving screen's visible scope.
- `src/team.mjs` handles recipient and participant filtering. `src/domain.mjs` validates mutations, records handoffs and creates recipient notifications when workflow commands succeed.

## Production integration

The static preview stores sample threads, notices, and read markers in browser storage. Durable storage and authenticated sessions are required to share records across users and devices. Route staff reads and writes through the existing identity and transaction boundaries. Resolve recipients server-side from active staff membership or current portal access. Recheck record and property access when a recipient follows a link.

Persist thread participation, text posts and recipient notifications with stable IDs and server timestamps. Commit event records with the underlying business change, and use the existing outbox for provider delivery. Extend the repair and payment enquiry models with versioned state, separate public updates and verified receipt references. The existing delivery log previews provider outcomes. Live SMS, email and push require configured providers.
