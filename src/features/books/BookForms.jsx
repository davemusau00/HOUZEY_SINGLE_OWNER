import { useId, useState } from 'react';
import { apiBase } from '../../../shared/api.mjs';
import { Button, Icon } from '../../components.jsx';
import { kes } from '../../lib/format.mjs';
import { minor, readCSVFile } from './files.mjs';

export function Field({ name, label, ...props }) {
  return <label className="pilot-field"><span>{label}</span><input name={name} required {...props} /></label>;
}

export function EvidenceLink({ book, file, children }) {
  if (!file?.id) return null;
  return <a className="text-link" href={apiBase + '/books/' + encodeURIComponent(book.id) + '/evidence/' + encodeURIComponent(file.id)}>
    <Icon name="download" size={15} />{children ?? file.name ?? 'Download source CSV'}
  </a>;
}

export function UploadForm({ book, rail, file, busy, send }) {
  const [selected, setSelected] = useState(null);
  const [external, setExternal] = useState(file?.source ?? '');
  const [opening, setOpening] = useState(String((file?.opening ?? book.opening?.cash[rail] ?? 0) / 100));
  const [closing, setClosing] = useState(file?.closing == null ? '' : String(file.closing / 100));
  const [error, setError] = useState('');
  const roll = rail === 'rent-roll';
  const title = roll ? 'Rent roll' : rail === 'bank' ? 'Bank statement' : 'PayBill statement';
  const id = useId();
  const submit = async event => {
    event.preventDefault();
    if (!selected) { setError('Choose a CSV file.'); return; }
    try {
      const amounts = roll ? {} : { opening: minor(opening), closing: minor(closing) };
      setError('');
      if (await send(rail, { ...selected, source: external, ...amounts })) setSelected(null);
    } catch (failure) { setError(failure.message); }
  };
  const pickFile = async event => {
    const next = event.target.files?.[0];
    if (!next) return;
    const input = event.currentTarget;
    try { setSelected(await readCSVFile(next)); setError(''); }
    catch (failure) { input.value = ''; setSelected(null); setError(failure.message); }
  };
  return <form className="pilot-upload stack-tight" onSubmit={submit}>
    <h3>{title}</h3>
    {file && <div className="pilot-file-summary">
      <EvidenceLink book={book} file={file} />
      <span>{file.rows.length} {roll ? 'units' : 'movements'}{file.duplicates?.length ? ' · ' + file.duplicates.length + ' duplicate rows' : ''}</span>
    </div>}
    {!roll && <p className="muted">{rail === 'bank' ? book.config.bankAlias : book.config.paybillAlias} · {book.config.cutoff}</p>}
    <label className="pilot-field" htmlFor={id}><span>Choose {title.toLowerCase()} CSV</span>
      <input id={id} key={selected ? 'selected' : 'empty'} type="file" accept=".csv,text/csv" onChange={pickFile} />
    </label>
    {selected && <p className="pilot-file-name"><Icon name="document" size={16} />{selected.name}</p>}
    <Field label="Source reference" value={external} maxLength={128} onChange={event => setExternal(event.target.value)} />
    {!roll && <div className="pilot-form-grid">
      <Field label="Opening per statement (KSh)" inputMode="decimal" value={opening} onChange={event => setOpening(event.target.value)} />
      <Field label="Closing per statement (KSh)" inputMode="decimal" value={closing} onChange={event => setClosing(event.target.value)} />
    </div>}
    {error && <p role="alert" className="pilot-error">{error}</p>}
    <Button icon="upload" type="submit" disabled={busy || !selected}>{file ? 'Stage replacement' : 'Stage ' + title.toLowerCase()}</Button>
  </form>;
}

export function ConfirmAction({ label, detail, icon, busy, run }) {
  const [checked, setChecked] = useState(false);
  return <form className="pilot-confirm stack-tight" onSubmit={async event => {
    event.preventDefault();
    if (await run()) setChecked(false);
  }}>
    <label className="pilot-check"><input type="checkbox" required checked={checked} onChange={event => setChecked(event.target.checked)} />
      <span>{detail}</span>
    </label>
    <Button tone="primary" type="submit" icon={icon} disabled={!checked || busy}>{label}</Button>
  </form>;
}

export function AssignmentForm({ book, issue, busy, send }) {
  const targets = book.paymentTargets ?? book.issued.bills;
  return <form className="pilot-upload stack-tight" onSubmit={event => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const target = targets.find(row => row.tenancy === data.tenancy);
    if (target) send('assign-payment', { rail: issue.rail, key: issue.key, reference: target.reference, ...data });
  }}>
    <h3>{issue.key} · {kes(issue.amount)}</h3>
    <p className="muted">{issue.rail === 'bank' ? 'Bank' : 'PayBill'} · {issue.date} · <EvidenceLink book={book} file={issue.evidence}>Row {issue.evidence.line}</EvidenceLink></p>
    <label className="pilot-field"><span>Verified tenancy</span><select name="tenancy" defaultValue="" required>
      <option value="">Choose a tenancy</option>{targets.map(row => <option key={row.tenancy} value={row.tenancy}>{row.reference} · {row.code} · {row.name} · {row.tenancy}</option>)}
    </select></label>
    <Field name="reason" label="Reason and evidence reference" maxLength={220} />
    <Button icon="check" disabled={busy} type="submit">Assign payment</Button>
  </form>;
}

export function RemittanceForm({ book, busy, send }) {
  const [choice, setChoice] = useState('');
  const [upload, setUpload] = useState(null);
  const [error, setError] = useState('');
  const options = book.statements.bank.rows.filter(row => row.type === 'owner_payout_debit' && row.date > book.config.cutoff);
  return <form className="stack-tight pilot-upload" onSubmit={async event => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const file = upload ? { ...upload, source: data.source } : undefined;
    await send('confirm-payout', { key: upload ? data.key : choice, upload: file, confirm: data.confirm === 'yes' });
  }}>
    {options.length > 0 && !upload && <label className="pilot-field"><span>Post-cutoff bank movement</span>
      <select value={choice} required onChange={event => setChoice(event.target.value)}><option value="">Select a bank transaction</option>
        {options.map(row => <option key={row.key} value={row.key}>{row.date} · {row.key} · {kes(-row.amount)}</option>)}</select>
    </label>}
    <label className="pilot-field"><span>{options.length ? 'Or upload a later payout CSV' : 'Upload the bank payout CSV'}</span>
      <input type="file" accept=".csv,text/csv" onChange={async event => {
        const file = event.target.files?.[0];
        if (!file) { setUpload(null); return; }
        const input = event.currentTarget;
        try { setUpload(await readCSVFile(file)); setError(''); }
        catch (failure) { input.value = ''; setUpload(null); setError(failure.message); }
      }} />
    </label>
    {upload && <div className="pilot-form-grid"><Field name="key" label="External transaction key" /><Field name="source" label="Source reference" /></div>}
    {error && <p role="alert" className="pilot-error">{error}</p>}
    <label className="pilot-check"><input type="checkbox" value="yes" name="confirm" required /><span>I verified the externally executed debit against the approved payable.</span></label>
    <Button type="submit" tone="primary" icon="check" disabled={busy || !upload && !choice}>Confirm external payout</Button>
  </form>;
}
