const byId = id => document.getElementById(id);
const controls = byId('controls');
const skills = byId('skill');
const level = () => byId('level').value ? Number(byId('level').value) : null;
const json = value => JSON.stringify(value, null, 2);

async function request(method, path, body) {
  const response = await fetch('/api' + path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: JSON.stringify(body)
  });
  return { response, data: await response.json() };
}

function setSkills(items) {
  skills.replaceChildren(...items.map(item => new Option(item.name, item._id)));
  for (const id of ['add', 'edit', 'remove']) byId(id).disabled = !items.length;
}

async function run(method, path, body, explanation) {
  controls.disabled = true;
  byId('request').textContent = method + ' /api' + path + (body ? '\n' + json(body) : '');
  try {
    const { response, data } = await request(method, path, body);
    byId('response').textContent = 'HTTP ' + response.status + '\n' + json(data);
    byId('response').scrollTop = 0;
    if (data.skills) setSkills(data.skills);
    const hints = {
      401: 'The practice session ended. Reload the page to start fresh.',
      404: 'Choose a skill you already added, or add it first.',
      409: 'The same skill ID is already on this profile. Choose Change level to update it.'
    };
    byId('explain').textContent = response.ok ? explanation : hints[response.status] ?? data.error;
  } catch {
    byId('explain').textContent = 'The practice server is unreachable. Restart it and reload.';
  } finally {
    controls.disabled = false;
  }
}

byId('save').onclick = () => run('PATCH', '/profile', { careerGoal: byId('goal').value },
  'PATCH changes only the fields you send. The login session decides which profile gets updated.');
byId('refresh').onclick = () => run('GET', '/profile', undefined,
  'Express used your session to load Maya’s profile from MongoDB. Check the skills array to see what she has saved.');
byId('search').onsubmit = event => {
  event.preventDefault();
  run('GET', '/skills?q=' + encodeURIComponent(byId('query').value), undefined,
    'The catalogue searches names and aliases. JS and JavaScript refer to the same skill ID.');
};
byId('add').onclick = () => run('POST', '/profile/skills', { skillId: skills.value, level: level() },
  'Express checked the shared skill ID and added it to Maya’s skills array with her personal proficiency level.');
byId('edit').onclick = () => run('PATCH', '/profile/skills/' + skills.value, { level: level() },
  'The last part of the URL is a skill ID. MongoDB updates just that entry in Maya’s profile.');
byId('remove').onclick = () => run('DELETE', '/profile/skills/' + skills.value, undefined,
  'Only the reference in Maya’s profile was removed. The shared catalogue and other applicants are unchanged.');

async function start() {
  const credentials = { email: crypto.randomUUID() + '@example.org', password: crypto.randomUUID() };
  const created = await request('POST', '/auth/register', { ...credentials, displayName: 'Maya' });
  if (!created.response.ok) throw new Error(created.data.error);
  const login = await request('POST', '/auth/login', credentials);
  if (!login.response.ok) throw new Error(login.data.error);
  byId('status').textContent = 'Signed in as Maya';
  const catalogue = await request('GET', '/skills');
  if (!catalogue.response.ok) throw new Error(catalogue.data.error);
  setSkills(catalogue.data.skills);
  byId('refresh').onclick();
}

start().catch(error => {
  byId('status').textContent = 'Practice paused';
  byId('explain').textContent = error.message;
});
