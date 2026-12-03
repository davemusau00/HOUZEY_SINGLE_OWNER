import { learningItems, orientation } from '../shared/help-content.mjs';
import { requireInput } from './books/inputs.mjs';

const result = row => ({ key: row.item_key, version: row.version, position: row.position, completed: !!row.completed, snoozedUntil: row.snoozed_until });

export async function listLearning(db, subject) {
  const { results } = await db.prepare('select * from pilot_learning where subject=?').bind(subject).all();
  return results.filter(row => learningItems.get(row.item_key)?.version === row.version).map(result);
}

export async function saveLearning(db, subject, input) {
  const item = learningItems.get(input.key);
  requireInput(item && input.version === item.version, 'This guide or tour has changed. Reload Help and try again.', 409);
  const last = (item.steps?.length ?? 1) - 1;
  const guide = 'prepare' in item;
  const { action, position } = input;
  requireInput(action === 'complete' || (!guide && action === 'advance') || (item === orientation && action === 'postpone'), 'Choose a valid progress action.', 400);
  requireInput(Number.isInteger(position) && position >= 0 && position <= last && (!guide || position === 0), 'Choose a valid learning step.', 400);
  requireInput(action !== 'complete' || guide || position === last, 'Finish the last step to complete this walkthrough.', 400);
  const until = action === 'postpone' ? new Date(Date.now() + 86_400_000).toISOString() : null;
  const row = await db.prepare(`
    insert into pilot_learning(subject, item_key, version, position, completed, snoozed_until) values(?,?,?,?,?,?)
    on conflict(subject, item_key, version) do update set
      position=max(pilot_learning.position, excluded.position),
      completed=max(pilot_learning.completed, excluded.completed),
      snoozed_until=case when pilot_learning.completed or excluded.completed then null
        when excluded.snoozed_until is not null then excluded.snoozed_until else pilot_learning.snoozed_until end
    returning item_key, version, position, completed, snoozed_until
  `).bind(subject, item.id, item.version, position, action === 'complete' ? 1 : 0, until).first();
  return result(row);
}
