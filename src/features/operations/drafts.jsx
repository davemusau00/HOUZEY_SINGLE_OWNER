import { Button } from '../../components.jsx';
import { Panel } from './forms.jsx';

const names = {
  'repair-create': 'Repair request', 'repair-update': 'Work update', 'field-note': 'Field note',
  'checklist-save': 'Checklist progress', 'spend-request': 'Expense request', 'meter-submit': 'Meter reading',
};

export function DraftTray({ drafts, send, busy, t = value => value, version }) {
  return <>
    {drafts.notice && <p role="status">{t(drafts.notice)}</p>}
    {drafts.rows.length > 0 && <Panel title={t('Saved on this device')} subtitle={t('Drafts expire after 24 hours.')}>
      {drafts.rows.map(row => <div className="ops-note stack-tight" key={row.id}>
        <strong>{row.input.title || (row.action === 'field-note' && row.input.kind) || t(names[row.action])}</strong>
        {(row.input.detail || row.input.note) && <p>{row.input.detail || row.input.note}</p>}
        {row.input.responses && <p>{row.input.due} · {row.input.responses.filter(response => response.result).length} items answered</p>}
        {row.action === 'meter-submit' && <p>{row.input.code} · {row.input.observed} · {row.input.previous} → {row.input.current}</p>}
        {row.conflict && <p className="pilot-info">The server could not apply this revision. Refresh and check the latest record before retrying.</p>}
        <div className="inline">
          {row.conflict ? <Button icon="retry" disabled={busy || !drafts.online || version === row.version}
            onClick={() => drafts.recheck(row.id)}>Use the latest revision</Button> :
            <Button icon="upload" disabled={busy || !drafts.online} onClick={() => drafts.send(row, send)}>{t('Submit draft')}</Button>}
          <Button tone="ghost" onClick={() => drafts.remove(row.id)}>{t('Discard')}</Button>
        </div>
      </div>)}
    </Panel>}
  </>;
}
