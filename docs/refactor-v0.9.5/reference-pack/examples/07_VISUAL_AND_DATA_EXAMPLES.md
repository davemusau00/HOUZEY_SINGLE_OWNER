# 07 | Visual reference and implementation examples

All values and tenant identities in this chapter are fictional. These are layout and data contracts, not application screenshots, live data or completed features.

## Mobile account and support concepts

![Mobile layout studies: tenant rent, account sheet and support actions](examples/mobile-concepts.svg)

The account overlay is a genuine sheet or popover in implementation, not a card that inserts itself into document flow. The tenant home retains bottom navigation. Support opens dedicated workflow screens. Use the real HOUZEY icon, fonts and existing assets in production.

## Collection and property intelligence

![Dashboard study: monthly collections, due pipeline and unit status heatmap](examples/insights-concept.svg)

In this example, issued rent KSh 480,000 and net verified rent KSh 372,000 give 77.5% collection and KSh 108,000 remaining on the same basis. Due pipeline totals 18,000 + 35,000 + 15,000 + 40,000 = 108,000. For real reports, distinct disputed/held amounts and credits must follow the authoritative definitions. Unit matrix is schematic, not a floor plan. Select a cell to inspect scoped records; selecting a bar filters the record list, never sends a message.

## Messaging design

![Bulk composer and campaign results study](examples/connect-concept.svg)

A campaign with 42 eligible recipients, 38 portal delivered and four failed may have 29 read and nine unread among the delivered. Those categories sum to 42. Push acceptance and portal read are separate. Preview recipients before committing; revalidate eligibility at dispatch.

## Example data contracts (pseudocode, not existing endpoints)

```js
// Shared derived view. Monetary amounts are minor units.
const bill = {
  id: 'fixture-bill-101', issued: '2026-12-01',
  due: '2026-12-08', asOf: '2026-12-03',
  issuedMinor: 1500000, verifiedAppliedMinor: 1000000,
  outstandingMinor: 500000, disputedMinor: 0,
  pendingClaimMinor: 0, source: 'verified',
  stale: false
};
// daysUntilDue = 5, paymentProgress = 2/3
// timeProgress = 2/7, not the payment progress.
```

```js
// Preview contract to be adapted to existing server commands.
const preview = {
  scope: ['fixture-property-a'],
  category: 'financial-reminder',
  selectedTenancyCount: 6,
  eligibleTenancyCount: 3,
  excluded: [
    { tenancyId: '102', reason: 'settled' },
    { tenancyId: '202', reason: 'claim-hold' },
    { tenancyId: '203', reason: 'no-active-portal' }
  ],
  token: 'server-generated-preview-token',
  asOf: '2026-12-03'
};
// Dispatch references the token plus an idempotency key.
// The server recomputes access, amounts and eligibility.
```

Example visual acceptance: at 360px width, open the account menu from a scrolled History page; the content remains fixed beneath backdrop. Tap outside, focus returns to profile. Open repair form, type text, press Back; dirty confirmation appears. Cancel confirmation restores exact draft. Open a due chart, choose “1–3 days”, review real scoped records, select eligible recipients, preview and confirm; if one has paid since preview, no demand goes to that tenant. The actual response explains exclusion and remaining delivery status.
