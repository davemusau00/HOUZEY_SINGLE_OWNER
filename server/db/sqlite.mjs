import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

const migrations = ['0000_pilot_books.sql', '0001_pilot_help.sql', '0002_properties.sql', '0003_operations.sql', '0004_owner_operations.sql',
  '0005_finance_documents.sql', '0006_account_access.sql', '0007_message_push.sql', '0008_connect_campaigns.sql'];

export function openLocalDatabase(filename = ':memory:') {
  const connection = new DatabaseSync(filename);
  connection.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
  if (filename !== ':memory:') connection.exec('PRAGMA journal_mode=WAL;');
  const version = () => connection.prepare('PRAGMA user_version').get().user_version;
  if (version() < migrations.length) {
    connection.exec('BEGIN IMMEDIATE');
    try {
      for (let index = version(); index < migrations.length; index++) {
        connection.exec(readFileSync(new URL('../../drizzle/' + migrations[index], import.meta.url), 'utf8'));
        connection.exec('PRAGMA user_version=' + (index + 1));
      }
      connection.exec('COMMIT');
    } catch (error) {
      connection.exec('ROLLBACK');
      connection.close();
      throw error;
    }
  }
  const operation = (sql, values) => ({
    first: async () => connection.prepare(sql).get(...values) ?? null,
    all: async () => ({ results: connection.prepare(sql).all(...values) }),
    run: () => ({ meta: connection.prepare(sql).run(...values) }),
  });
  return {
    prepare: sql => ({ ...operation(sql, []), bind: (...values) => operation(sql, values) }),
    batch: async statements => {
      connection.exec('BEGIN IMMEDIATE');
      try {
        const result = statements.map(statement => statement.run());
        connection.exec('COMMIT');
        return result;
      } catch (error) {
        connection.exec('ROLLBACK');
        throw error;
      }
    },
    close: () => connection.close(),
  };
}
