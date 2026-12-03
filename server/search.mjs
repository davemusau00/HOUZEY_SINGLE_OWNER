import { requireInput } from './books/inputs.mjs';
import { bookAccessJoin, hasBookAccess } from './db/queries.mjs';
import { searchOperations } from './operations/search.mjs';

export async function searchBooks(db, subject, value) {
  const query = value?.trim();
  requireInput(query && query.length >= 2 && query.length <= 80 && !/[\u0000-\u001f\u007f]/.test(query), 'Enter between 2 and 80 characters to search.', 400);
  const cap = 30;
  const [books, operations] = await Promise.all([db.prepare(`
    with scoped as (
      select b.id, b.state_json,
        json_extract(b.state_json, '$.config.property') as property,
        json_extract(b.state_json, '$.config.period') as period
      from pilot_book b ${bookAccessJoin} where ${hasBookAccess}
    ), matches(bookId, property, period, kind, id, title, detail, section, rank) as (
      select b.id, b.property, b.period, 'book', b.id, b.property,
        json_extract(b.state_json, '$.config.propertyCode'), 'book-header', 0 from scoped b
      union all
      select b.id, b.property, b.period, 'bill', json_extract(item.value, '$.id'), json_extract(item.value, '$.id'),
        trim(coalesce(json_extract(item.value, '$.block'), '') || ' ' || json_extract(item.value, '$.code')) ||
          ' · ' || json_extract(item.value, '$.reference') || ' · ' || json_extract(item.value, '$.name'), 'documents', 1
      from scoped b join json_each(b.state_json, '$.issued.bills') item
      union all
      select b.id, b.property, b.period, 'receipt', json_extract(item.value, '$.id'), json_extract(item.value, '$.id'),
        trim(coalesce(json_extract(item.value, '$.block'), '') || ' ' || json_extract(item.value, '$.unit')) ||
          ' · ' || json_extract(item.value, '$.key') || ' · ' || json_extract(item.value, '$.date'), 'documents', 2
      from scoped b join json_each(b.state_json, '$.close.snapshot.proof.receipts') item
      union all
      select b.id, b.property, b.period, 'receipt', json_extract(part.value, '$.snapshot.id'), json_extract(part.value, '$.snapshot.id'),
        json_extract(part.value, '$.snapshot.externalKey') || ' · ' || json_extract(part.value, '$.snapshot.date'), 'documents', 2
      from scoped b join json_each(b.state_json, '$.daily') payment join json_each(payment.value,'$.parts') part
      where json_type(b.state_json, '$.close') is null and json_type(part.value, '$.snapshot')='object'
      union all
      select b.id, b.property, b.period, 'evidence', e.id, e.file_name, e.file_source, 'evidence', 3
      from scoped b join pilot_event e on e.book_id=b.id where e.file_name is not null
    )
    select bookId, property, period, kind, id, title, detail, section from matches
    where instr(lower(title || ' ' || coalesce(detail, '') || ' ' || period), lower(?)) > 0
    order by rank, period desc, title, bookId, id limit ?
  `).bind(subject, subject, query, cap + 1).all(), searchOperations(db, subject, query, cap + 1)]);
  const results = [...books.results, ...operations];
  return { results: results.slice(0, cap), more: results.length > cap };
}
