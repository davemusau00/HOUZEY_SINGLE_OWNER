import { apiBase } from '../../../shared/api.mjs';
import { CommandForm, Field, Reveal } from './forms.jsx';

const fileLimit = 700 * 1024;

async function prepareFile(file, kind) {
  if (!file?.size || file.size > 20 * 1024 * 1024) throw new Error('Choose a file below 20 MB.');
  let payload = file;
  if (file.size > fileLimit && ['image/jpeg', 'image/png'].includes(file.type)) {
    const image = await createImageBitmap(file);
    try {
      const scale = Math.min(1, 1280 / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext('2d', { alpha: false });
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      payload = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.75));
    } finally { image.close(); }
  }
  if (!payload?.size || payload.size > fileLimit) throw new Error('Choose an evidence file up to 700 KB.');
  if (!['image/jpeg', 'image/png', ...(kind === 'repair' ? [] : ['application/pdf'])].includes(payload.type)) {
    throw new Error('Choose one of the supported file formats.');
  }
  const bytes = new Uint8Array(await payload.arrayBuffer());
  const chunks = [];
  for (let offset = 0; offset < bytes.length; offset += 8192) chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 8192)));
  return { name: file.name, type: payload.type, contents: btoa(chunks.join('')) };
}

export function EvidenceFiles({ model, kind, recordId, send, busy, offline, t = value => value }) {
  const files = (model.files ?? []).filter(row => row.kind === kind && row.recordId === recordId);
  const repair = kind === 'repair';
  return <Reveal label={t(repair ? 'Repair photos' : 'Evidence files') + (files.length ? ' · ' + files.length : '')}>
    {files.length > 0 && <ul>{files.map(file => <li key={file.id}>
      <a href={apiBase + '/properties/' + model.id + '/files/' + file.id}>{file.filename}</a> · {Math.ceil(file.size / 1024)} KB
    </li>)}</ul>}
    {files.length < 6 && <CommandForm label={t('Attach file')} busy={busy} submitDisabled={offline}
      read={async (_input, form) => ({ ...await prepareFile(form.get('evidence'), kind), kind, recordId })} run={input => send('attach-evidence', input)}>
      <Field name="evidence" type="file" label={t(repair ? 'JPEG or PNG photo' : 'JPEG, PNG or PDF evidence')}
        accept={repair ? 'image/jpeg,image/png' : 'image/jpeg,image/png,application/pdf'} />
      <small className="muted">{t(repair ? 'People with access to this repair can download its photos.' : 'People with access to this expense can download its files.')}</small>
    </CommandForm>}
  </Reveal>;
}
