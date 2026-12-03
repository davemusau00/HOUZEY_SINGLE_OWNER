export const checklistManagers = ['operator', 'manager'];
export const checklistRoles = [...checklistManagers, 'caretaker'];
export const checkCadence = { once: 'One time', daily: 'Daily', weekly: 'Weekly' };
export const checkResult = { pass: 'Pass', fail: 'Needs attention', na: 'Not applicable' };
export const checkStatus = {
  scheduled: 'Scheduled', overdue: 'Overdue', in_progress: 'In progress',
  review: 'Awaiting review', returned: 'Changes requested', approved: 'Approved',
};
