# HOUZEY messages, notices and notifications

The shipped communication model and state definitions are documented in [Slice 04 Connect](refactor-v0.9.5/CONNECT.md). This guide summarizes what operators can use and what is still unavailable.

## Available workflows

- Internal property threads remain scoped to their participants and property.
- Tenant notices and broadcasts are persisted as recipient-specific portal deliveries. The sender previews the audience, reviews exclusions and confirms delivery explicitly.
- Tenant notice read state is stored per account and tenancy. Notifications link to an authorized record or show a safe unavailable state.
- Browser push is optional and per device. Provider acceptance, portal read state and actual display are distinct states. Push content contains generic copy and an opaque record identifier.
- Financial reminders recheck current eligible balances, claims and disputes before dispatch. No policy is automatically enabled by an upgrade.

## Limits

No approved SMS provider or scheduled external message delivery is configured for this installation. The UI identifies SMS as unavailable and does not report fabricated delivery or costs. Production push has one device subscription as of the 6 December 2026 deployment check; no push job or queued delivery was pending. Real device opt-in, background delivery and cold-start notification navigation still need acceptance.

See [Collections follow-up](COLLECTIONS_FOLLOWUP.md), [operator guide](OPERATOR_GUIDE.md) and the [acceptance tracker](refactor-v0.9.5/reference-pack/acceptance_tracker.csv).
