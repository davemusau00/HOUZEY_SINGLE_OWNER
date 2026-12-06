# HOUZEY usability and functionality review

The product has distinct users paying, reconciling, managing and reviewing. Each should see what to do next, which property is in scope and what financial or access change will result.

## Addressed in v0.9

| Issue | Current behavior |
| --- | --- |
| Staff and tenants needed an external identity or a copyable account ID | The standalone app uses a verified Kenyan phone number and password. The owner can choose a registered login account when assigning property access. |
| New users could sign in and see an empty work area | A tenant or staff member who has signed in without a grant sees the access-pending screen. Portal users with an active grant land in the relevant portal. |
| Users needed a way to recover a password without sharing it with support | The request goes to the owner and qualified tech administrator’s bell. Approval requires confirmation and the approver’s own password. The user sets their new password using the one-time link. |
| A reset, phone replacement or handover could leave a session open on another device | Credential changes revoke sessions. Users can review existing sessions, sign out everywhere or use the short shared-device session. |
| Proof of access and login authority were easy to confuse | Login administration and property/book permissions are separate. The owner portal retains property-specific access. Scope and account status update on subsequent authenticated requests. |

## Current acceptance priorities

| Priority | Gap | Acceptance check |
| --- | --- | --- |
| Accepted current deferral | Privileged MFA | The product owner deferred MFA for the current manual-first deployment. MFA is not implemented and is not a blocker for this scoped release; revisit before broader v1.0 acceptance or enabling higher-risk automation. |
| Before tenant onboarding | Account support and households sharing a phone | Verify the chosen identity by tenancy, document separate owner and family access, rehearse a recycled number, and confirm former tenants can reach only authorized historical records. Use the actual domain and private invitation links. |
| Before real collections | Wrong PayBill and ambiguous matching handoff | Test representative bank entries for both receiving accounts. Let Finance see who must review ambiguous credits and how old they are. Keep the claim separate from verified payment and receipt issue. |
| Before field rollout | Low-connectivity and shared-device checks | Reopen the installed app on the intended Android device, lose connectivity while working, reconnect, and test conflict and receipt-print fallback. Verify sign-out leaves no stale tenant view on the desk tablet. |
| Before report handover | Phone-sized reports, Kiswahili and user assistance | Have a tenant find their last receipt and request a repair on a low-width phone. Have an owner find a payment, switch property and reconcile from a filtered report. Review inconsistent terminology and Kiswahili labels with real users. |
| During the pilot | Collections follow-through and delivery visibility | Give payment promises and repeated follow-ups an owner and due date. Confirm the record when a promise is missed or fulfilled. Add real external delivery status only after the provider workflow is approved. |
| During the pilot | Restore and monitored operations | Restore the v0.9 database and evidence into an isolated environment. Verify account setup, notification routing, reconciliation and prior approvals. Require reauthentication after restore before reopening client traffic. |

## Suggested walkthrough

1. An owner creates the property and invites one manager, one tenant and the technical administrator. Each uses their own number and role.
2. The tenant signs in on a phone, finds their bill and receipt, and starts a repair request. The manager finds the same case from the property workspace.
3. The tenant starts a password reset. The technical administrator follows the bell link, checks the caller’s identity and issues the link. After use, the old session and password fail.
4. The manager checks an actual deposit or rent transfer against the source account. The owner checks the resulting month report, saves a PDF and prints the 80 mm receipt.
5. Record where each person hesitated or needed help. Verify the next change against the task that failed, using the same device and role.
