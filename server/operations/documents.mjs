import { bookAccessJoin, bookPropertyId, hasBookAccess, one } from '../db/queries.mjs';
import { identifier, requireInput } from '../books/inputs.mjs';
import { propertyContext } from './access.mjs';
import { laterReceiptCorrections, proofFor, propertyBooks, receiptSummary, receiptTenancy } from './book-data.mjs';

const uuid = /^[a-f0-9-]{36}$/;

export async function requestReceiptPrint(db, propertyId, subject, input, key) {
  const bookId = typeof input.bookId === 'string' && uuid.test(input.bookId) ? input.bookId : '';
  const receiptNumber = identifier(input.receipt, 'the receipt number');
  const format = input.format;
  requireInput(['a4', 'thermal'].includes(format), 'Choose A4 or 80 mm.');
  const ctx = await propertyContext(db, propertyId, subject).catch(error => {
    if (error.status === 404) return null;
    throw error;
  });
  const role = ctx?.member.role;
  if (!['operator', 'finance', 'desk', 'tenant'].includes(role)) {
    const grant = await one(db, 'select b.id from pilot_book b ' + bookAccessJoin +
      ' where b.id=? and ' + bookPropertyId + '=? and ' + hasBookAccess, subject, bookId, propertyId, subject);
    requireInput(grant, 'This receipt is unavailable.', 404);
  }
  const books = (await propertyBooks(db, propertyId)).map(book => ({ ...book, proof: proofFor(book.state) }));
  const book = books.find(row => row.id === bookId);
  requireInput(book, 'This receipt is unavailable.', 404);
  const { proof } = book;
  const receipt = proof?.receipts.find(row => row.id === receiptNumber && (role !== 'tenant' || receiptTenancy(row, book.state, proof) === ctx.member.scope));
  requireInput(receipt, 'This receipt is unavailable.', 404);
  const stored = () => one(db, 'select * from erp_receipt_print where actor=? and client_key=?', subject, key);
  let issued = await stored();
  if (!issued) {
    await db.prepare('insert into erp_receipt_print(id,property_id,book_id,receipt_number,print_number,format,actor,client_key,requested_at) select ?,?,?,?,coalesce(max(print_number),0)+1,?,?,?,? from erp_receipt_print where book_id=? and receipt_number=? on conflict(actor,client_key) do nothing')
      .bind(crypto.randomUUID(), propertyId, bookId, receiptNumber, format, subject, key, new Date().toISOString(), bookId, receiptNumber).run();
    issued = await stored();
  }
  requireInput(issued && issued.property_id === propertyId && issued.book_id === bookId && issued.receipt_number === receiptNumber && issued.format === format,
    'This print key belongs to another document or format.', 409);
  return { ...receiptSummary(book, receipt, laterReceiptCorrections(book, receipt, books)), format, copy: issued.print_number > 1, printNumber: issued.print_number };
}
