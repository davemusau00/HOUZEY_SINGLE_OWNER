import { checkCadence, checkResult, checklistManagers, checklistRoles } from '../../shared/checklists.mjs';
import { todayInKenya, unitName } from '../../shared/operations.mjs';
import { isDay, memo, requireInput, text } from '../books/inputs.mjs';
import { all, one } from '../db/queries.mjs';
import { operationWrite } from './write.mjs';

const dayLength = 86_400_000;
const toDay = day => new Date(day + 'T00:00:00Z').getTime();
const addDays = (day, count) => new Date(toDay(day) + count * dayLength).toISOString().slice(0, 10);
const interval = { once: 0, daily: 1, weekly: 7 };
const runId = (template, due) => template.id + '-' + due;
const parseTemplate = ({ items_json, ...row }) => ({ ...row, items: JSON.parse(items_json) });
const parseRun = ({ responses_json, history_json, ...row }) => ({ ...row, responses: JSON.parse(responses_json), history: JSON.parse(history_json) });

function permits(ctx, template) {
  return checklistManagers.includes(ctx.member.role) ||
    ctx.member.role === 'caretaker' && ctx.member.subject === template.assignee && ctx.member.units.includes(template.unit_id);
}

function dueDates(template, today) {
  const step = interval[template.cadence];
  const first = addDays(today, -28);
  const last = addDays(today, 7);
  if (!step || template.starts_on > last) return !template.stopped_on || template.starts_on < template.stopped_on ? [template.starts_on] : [];
  const daysFromStart = Math.max(0, Math.ceil((toDay(first) - toDay(template.starts_on)) / dayLength));
  const dates = [];
  const start = addDays(template.starts_on, Math.ceil(daysFromStart / step) * step);
  for (let date = start; date <= last && (!template.stopped_on || date < template.stopped_on); date = addDays(date, step)) dates.push(date);
  return dates;
}

function validWindow(template, due) {
  if (!isDay(due) || due < template.starts_on) return false;
  const elapsed = (toDay(due) - toDay(template.starts_on)) / dayLength;
  return elapsed === 0 || !!interval[template.cadence] && elapsed % interval[template.cadence] === 0;
}

export async function checklistView(db, ctx) {
  if (!checklistRoles.includes(ctx.member.role)) return null;
  const today = todayInKenya();
  const since = addDays(today, -28);
  const [rows, results] = await Promise.all([
    all(db, 'select * from erp_checklist_template t where property_id=? and (stopped_on is null or stopped_on>=? or exists (select 1 from erp_checklist_run r where r.template_id=t.id and r.status in (?, ?, ?))) order by created_at desc',
      ctx.id, since, 'review', 'returned', 'in_progress'),
    all(db, 'select r.* from erp_checklist_run r join erp_checklist_template t on t.id=r.template_id where t.property_id=? and (r.due_on>=? or r.status<>?) order by r.due_on desc',
      ctx.id, since, 'approved'),
  ]);
  const names = new Map(ctx.data.grants.map(({ subject, name }) => [subject, name]));
  const templates = rows.filter(row => permits(ctx, row)).map(parseTemplate)
    .map(({ assignee, ...template }) => ({ ...template, assigneeName: names.get(assignee) ?? 'Former caretaker' }));
  const byTemplate = Map.groupBy(results, row => row.template_id);
  const runs = templates.flatMap(template => {
    const saved = new Map((byTemplate.get(template.id) ?? []).map(row => [row.due_on, parseRun(row)]));
    const dates = [...new Set([...saved.keys(), ...dueDates(template, today)])];
    return dates.map(due => {
      const row = saved.get(due);
      return { id: runId(template, due), template: template.id, due,
        status: row?.status ?? (due < today ? 'overdue' : 'scheduled'),
        updated: row?.updated_at ?? null, responses: row?.responses ?? [], history: row?.history ?? [] };
    });
  }).sort((a, b) => b.due.localeCompare(a.due) || a.id.localeCompare(b.id));
  return { templates, runs, today };
}

export async function checklistTasks(db, ctx) {
  const view = await checklistView(db, ctx);
  if (!view) return [];
  const field = ctx.member.role === 'caretaker';
  const templates = new Map(view.templates.map(item => [item.id, item]));
  const work = view.runs.filter(run => field
    ? run.due <= view.today && ['scheduled', 'overdue', 'in_progress', 'returned'].includes(run.status)
    : run.status === 'review');
  // Keep the queue on the next actionable window for each schedule. The checklist view keeps each occurrence.
  const nextByTemplate = field ? [...new Map(work.toReversed().map(run => [run.template, run])).values()] : work;
  return nextByTemplate.map(run => ({
    propertyId: ctx.id, property: ctx.config.property, target: run.id, view: 'checklists', group: 'Checklists',
    label: (field ? '' : 'Review ') + templates.get(run.template).title, mine: true,
    detail: run.due, at: run.updated ?? run.due,
  }));
}

function checklistItems(input) {
  requireInput(Array.isArray(input) && input.length >= 1 && input.length <= 8, 'Enter one to eight checklist items.');
  const items = input.map((item, index) => ({
    id: String(index + 1), label: text(item?.label, 'a checklist item', 90), critical: item?.critical === true,
  }));
  requireInput(new Set(items.map(item => item.label.toLowerCase())).size === items.length, 'Give each checklist item a different label.');
  return items;
}

function responsesFor(template, input, prior, submitting) {
  requireInput(Array.isArray(input) && input.length <= template.items.length, 'Choose valid results for this checklist.');
  const answers = new Map();
  for (const response of input) {
    requireInput(response && template.items.some(item => item.id === response.id) && !answers.has(response.id), 'Choose each checklist item once.');
    requireInput(response.result === '' || Object.hasOwn(checkResult, response.result), 'Choose a valid result.');
    answers.set(response.id, response);
  }
  return template.items.map(item => {
    const answer = answers.get(item.id);
    const result = answer?.result ?? '';
    const note = memo(answer?.note, 'an observation or reason', 300, submitting && (result === 'fail' || result === 'na'));
    requireInput(!submitting || result, 'Choose a result for every item before submitting.');
    const evidence = memo(answer?.evidence, 'the evidence reference', 120, false);
    const repair = prior?.responses.find(response => response.id === item.id)?.repair ?? null;
    return { id: item.id, result, note, evidence, repair };
  });
}

export async function applyChecklist(db, ctx, action, input, at, notify) {
  const { member, data } = ctx;
  const today = todayInKenya();
  const manage = checklistManagers.includes(member.role);
  if (action === 'checklist-create') {
    requireInput(manage, 'Only a manager can create a schedule.', 403);
    const unit = data.units.find(row => row.id === input.unit);
    const assignee = data.grants.find(row => row.active && row.role === 'caretaker' && row.subject === input.assignee);
    requireInput(unit && assignee?.units.includes(unit.id), 'Choose a caretaker assigned to this unit or common area.');
    requireInput(isDay(input.start) && input.start >= today && input.start <= addDays(today, 90), 'Choose a start date in the next 90 days.');
    requireInput(Object.hasOwn(checkCadence, input.cadence), 'Choose a repeat schedule.');
    const title = text(input.title, 'a checklist title', 100);
    const existing = await one(db, 'select count(*) as count from erp_checklist_template where property_id=? and stopped_on is null', ctx.id);
    requireInput(existing.count < 50, 'This property already has 50 active checklist schedules. Stop an old schedule first.', 409);
    const id = crypto.randomUUID();
    const items = checklistItems(input.items);
    const write = operationWrite(db, ctx, 'insert into erp_checklist_template(id,property_id,title,unit_id,assignee,cadence,starts_on,items_json,created_at) select ?,?,?,?,?,?,?,?,? where ',
      [id, ctx.id, title, unit.id, assignee.subject, input.cadence, input.start, JSON.stringify(items), at]);
    notify([assignee.subject], 'Checklist assigned · ' + title, 'checklists', runId({ id }, input.start));
    return { summary: 'Checklist schedule created', target: id, writes: [write] };
  }
  const raw = await one(db, 'select * from erp_checklist_template where id=? and property_id=?', typeof input.template === 'string' ? input.template : '', ctx.id);
  requireInput(raw && permits(ctx, raw), 'This checklist is unavailable.', 404);
  const template = parseTemplate(raw);
  if (action === 'checklist-stop') {
    requireInput(manage, 'Only a manager can stop a schedule.', 403);
    requireInput(!template.stopped_on, 'This schedule is already stopped.', 409);
    const write = operationWrite(db, ctx, 'update erp_checklist_template set stopped_on=? where id=? and property_id=? and ',
      [today, template.id, ctx.id]);
    return { summary: 'Checklist schedule stopped', target: template.id, writes: [write] };
  }

  const due = input.due;
  requireInput(validWindow(template, due) && due <= today, 'Choose a checklist window that is due.');
  const saved = await one(db, 'select * from erp_checklist_run where template_id=? and due_on=?', template.id, due);
  const prior = saved && parseRun(saved);
  requireInput(prior || (!template.stopped_on || due < template.stopped_on) && (template.cadence === 'once' || due >= addDays(today, -28)),
    'This checklist window is unavailable.', 409);

  let status;
  let responses;
  let note = '';
  const target = runId(template, due);
  if (action === 'checklist-review') {
    requireInput(manage && template.assignee !== member.subject, 'A separate manager must review this checklist.', 403);
    requireInput(prior?.status === 'review', 'This checklist is no longer waiting for review.', 409);
    requireInput(['approved', 'returned'].includes(input.decision), 'Choose approve or return.');
    status = input.decision;
    note = memo(input.note, 'the review note', 400, status === 'returned');
    responses = prior.responses;
    if (data.grants.some(grant => grant.active && grant.role === 'caretaker' && grant.subject === template.assignee && grant.units.includes(template.unit_id))) {
      notify([template.assignee], status === 'approved' ? 'Checklist approved' : 'Checklist returned for changes', 'checklists', target);
    }
  } else {
    requireInput(member.role === 'caretaker' && template.assignee === member.subject, 'Only the assigned caretaker can fill out this checklist.', 403);
    requireInput(!prior || ['in_progress', 'returned'].includes(prior.status), 'This checklist can no longer be changed.', 409);
    const submitting = action === 'checklist-submit';
    responses = responsesFor(template, input.responses, prior, submitting);
    status = submitting ? 'review' : 'in_progress';
    if (submitting) {
      const reviewers = [ctx.owner.subject, ...data.grants.filter(row => row.active && row.role === 'manager').map(row => row.subject)];
      const unit = data.units.find(row => row.id === template.unit_id);
      for (const response of responses.filter(row => row.result === 'fail' && !row.repair)) {
        const item = template.items.find(row => row.id === response.id);
        const repair = { id: crypto.randomUUID(), unit: template.unit_id, tenancy: null, reporter: member.subject,
          assignee: null, title: item.label, detail: response.note, priority: item.critical ? 'urgent' : 'normal', status: 'new',
          at, updated: at, checklist: target, history: [{ status: 'new', by: member.name, at, note: '', tenantNote: '' }] };
        data.repairs.push(repair);
        response.repair = repair.id;
        if (item.critical) notify(reviewers, 'Urgent checklist issue · ' + unitName(unit), 'repairs', repair.id);
      }
      notify(reviewers, 'Checklist ready for review · ' + template.title, 'checklists', target);
    }
  }

  const history = [...(prior?.history ?? []), { status, at, by: member.name, note }];
  const sql = 'insert into erp_checklist_run(template_id,due_on,status,responses_json,history_json,updated_at) select ?,?,?,?,?,? where ';
  const suffix = ' on conflict(template_id,due_on) do update set status=excluded.status,responses_json=excluded.responses_json,history_json=excluded.history_json,updated_at=excluded.updated_at';
  const write = operationWrite(db, ctx, sql, [template.id, due, status, JSON.stringify(responses), JSON.stringify(history), at], suffix);
  const summary = { review: 'Checklist submitted for review', returned: 'Checklist returned for correction', approved: 'Checklist approved', in_progress: 'Checklist progress saved' };
  return { summary: summary[status], target, writes: [write] };
}
