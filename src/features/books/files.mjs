import { downloadCSV } from '../../lib/download.mjs';

export function minor(input) {
  const value = String(input).trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(value)) throw new Error('Enter an amount in shillings with up to two decimal places.');
  const [whole, cents = ''] = value.split('.');
  const amount = Number(whole) * 100 + Number(cents.padEnd(2, '0'));
  if (!Number.isSafeInteger(amount)) throw new Error('Enter a supported amount.');
  return amount;
}

export async function readCSVFile(file) {
  if (file.size > 64_000) throw new Error('Choose a CSV file up to 64 KB.');
  try {
    return { name: file.name, csv: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer()) };
  } catch {
    throw new Error('Save the file as UTF-8 CSV and choose it again.');
  }
}

export function exportJournal(book) {
  const filename = book.close.statementId + '-journal.csv';
  const journal = book.proof.journal;
  downloadCSV(filename, ['Value date', 'Posting', 'Debit account', 'Credit account', 'Amount (KES minor units)', 'Source book and event IDs, transaction references and approval digests'],
    journal.map(row => [row.date, row.label, row.debit, row.credit, row.amount,
      row.references.map(reference => [reference.bookId, reference.id, reference.line, reference.key, reference.digest].filter(Boolean).join('/')).join(' | ')]));
}
