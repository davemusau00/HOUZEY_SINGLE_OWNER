import { Button } from '../../components.jsx';
import { dayLabel, kes } from '../../lib/format.mjs';
import { minorFromInput } from '../../../shared/operations.mjs';
import { Amount, CommandForm, Note, Panel, Reveal, Select } from './forms.jsx';

function Rates({ policy }) {
  return <dl className="pilot-amounts">
    <div><dt>Mid-month rent</dt><dd>{policy?.prorate ? 'Calendar-day proration' : 'Full month only'}</dd></div>
    <div><dt>Water</dt><dd>{policy?.water == null ? 'Lease amount' : kes(policy.water) + ' per unit'}</dd></div>
    <div><dt>Electricity</dt><dd>{policy?.electricity == null ? 'Unbilled' : kes(policy.electricity) + ' per unit'}</dd></div>
  </dl>;
}

export function BillingSettings({ model, send, busy, help }) {
  if (!model.billing) return null;
  const { active, pending } = model.billing;
  return <Panel title="Billing policy" id="billing-policy"
    subtitle={active ? 'Approved ' + dayLabel(active.approvedAt) : 'Default lease charges apply'}
    action={<Button tone="ghost" icon="help" onClick={() => help('billing-policy', 'ops-settings')}>Billing guide</Button>}>
    <Rates policy={active} />
    {pending ? <Reveal label="Policy awaiting review" id={pending.id}>
      <Rates policy={pending.policy} />
      <p className="wrap-anywhere">{pending.note}</p>
      {pending.mine ? <p className="muted">A separate authorised account reviews your proposal.</p> :
        <CommandForm label="Save policy decision" busy={busy} run={input => send('billing-review', { ...input, id: pending.id })}>
          <Select name="decision" label="Decision" items={[[ 'approve', 'Approve for future drafts' ], [ 'return', 'Return for correction' ]]} />
          <Note label="Decision and evidence" maxLength={320} />
        </CommandForm>}
    </Reveal> : <Reveal label="Propose billing terms">
      <CommandForm label="Send policy for review" busy={busy} run={input => send('billing-propose', input)}
        read={input => ({ ...input, prorate: input.prorate === 'yes', water: minorFromInput(input.water), electricity: minorFromInput(input.electricity) })}>
        <label className="inline"><input type="checkbox" name="prorate" value="yes" defaultChecked={active?.prorate} />Prorate mid-month leases and rent changes</label>
        <div className="pilot-form-grid">
          <Amount name="water" label="Metered water rate (KSh per unit)" value={active?.water} required={false} />
          <Amount name="electricity" label="Metered electricity rate (KSh per unit)" value={active?.electricity} required={false} />
        </div>
        <p className="muted">Leave an unused rate blank. For a metered charge, file and approve the previous month’s reading for each occupied unit.</p>
        <Note label="Approved tariff or lease evidence" maxLength={320} />
      </CommandForm>
    </Reveal>}
  </Panel>;
}
