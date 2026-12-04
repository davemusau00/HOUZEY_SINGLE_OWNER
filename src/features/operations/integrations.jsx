import { useState } from 'react';
import { Button } from '../../components.jsx';
import { dayLabel } from '../../lib/format.mjs';
import { CommandForm, Field, Panel, Reveal, Select, Status } from './forms.jsx';

const modes = [['manual', 'Manual statements'], ['pending', 'BUNI onboarding pending']];

function KcbChannel({ channel, busy, save }) {
  const [mode, setMode] = useState(channel.mode);
  const title = channel.label + ' · PayBill ' + channel.paybill;
  return <div className="ops-note stack-tight">
    <div className="pilot-between">
      <strong>{title}</strong>
      <Status state={channel.mode} label={modes.find(([id]) => id === channel.mode)?.[1]} />
    </div>
    {channel.updatedAt && <small className="muted">Updated {dayLabel(channel.updatedAt)}</small>}
    <Reveal label={'Change onboarding status for ' + channel.label}>
      <CommandForm label="Save onboarding status" busy={busy} submitDisabled={mode === channel.mode}
        run={({ currentPassword }) => save({ currentPassword, channelId: channel.id, mode })}>
        <Select label="Collection integration" items={modes} value={mode} placeholder={null} onChange={event => setMode(event.target.value)} />
        <Field name="currentPassword" label="Your current password" type="password" autoComplete="current-password" maxLength={256} />
      </CommandForm>
    </Reveal>
  </div>;
}

export function IntegrationSettings({ model, save, busy, help }) {
  return <section className="stack" id="pilot-ops-integrations" tabIndex={-1} aria-label="Integrations">
    <Panel title="Bulk SMS">
      <div className="pilot-between">
        <strong>{model.sms.providers.length ? 'Approved provider driver available' : 'No approved SMS provider configured'}</strong>
        <Status state={model.sms.status} label="Unavailable" />
      </div>
      <p className="muted">No SMS is sent and no charges are incurred. Provider setup stays unavailable until the provider contract, sender approval, credentials and delivery callback can be verified. Portal notices and subscribed device push remain available.</p>
    </Panel>
    <Panel title={model.kcb.label}
      action={<Button tone="ghost" icon="help" onClick={() => help('provider-integrations', 'ops-integrations')}>Integration guide</Button>}>
      <p>Review payments against official statements while KCB BUNI access is pending.</p>
      {model.kcb.channels.length ? model.kcb.channels.map(channel =>
        <KcbChannel key={channel.id + ':' + channel.mode} channel={channel} save={save} busy={busy} />) :
        <p className="muted">Approve a PayBill channel in Collection channels to track it here.</p>}
    </Panel>
  </section>;
}
