import { localDatabase, nodeOptions } from '../server/node.mjs';
import { ownerSubjects, provision, renewUnclaimedOwner } from '../server/auth/store.mjs';
import { PilotError, requireInput } from '../server/books/inputs.mjs';

function commandLine(args) {
  const options = {};
  const permitted = new Set(['--phone', '--name', '--subject']);
  for (let index = 0; index < args.length; index += 2) {
    const [key, value] = args.slice(index, index + 2);
    requireInput(permitted.has(key) && value && !value.startsWith('--') && !Object.hasOwn(options, key),
      'Use --phone, --name and optionally --subject.');
    options[key] = value;
  }
  return options;
}

const db = localDatabase(nodeOptions(8788));
try {
  const args = process.argv.slice(2);
  const owners = await ownerSubjects(db);
  if (args.length === 1 && args[0] === '--list-existing') {
    console.log(owners.length ? owners.map(row => row.subject).join('\n') : 'There are no existing property owner identities.');
  } else {
    let invite;
    if (args.length === 1 && args[0] === '--replace-invitation') invite = await renewUnclaimedOwner(db);
    else {
      const input = commandLine(args);
      const subject = input['--subject'] ?? (owners.length === 1 ? owners[0].subject : crypto.randomUUID());
      requireInput(!owners.length || owners.some(row => row.subject === subject),
        'Choose the correct existing owner using --list-existing and --subject.');
      invite = await provision(db, { subject, name: input['--name'], phone: input['--phone'], authority: 'owner' });
    }
    const options = nodeOptions(8788);
    const url = new URL('/', options.publicOrigin?.origin ?? 'http://127.0.0.1:' + options.port);
    url.searchParams.set('access', 'activation');
    url.hash = invite.token;
    console.log('Open this one-time link privately to set the workspace owner password. It expires in 24 hours.');
    console.log(url.href);
  }
} catch (error) {
  console.error(error instanceof PilotError ? error.message : 'Unable to create the workspace owner.');
  console.error('Use npm run setup:owner -- --phone 07XXXXXXXX --name "Workspace owner"');
  process.exitCode = 1;
} finally { db.close(); }
