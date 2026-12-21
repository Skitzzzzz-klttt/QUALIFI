const el = id => document.getElementById(id);
const initial = new Map([['HTML', 2], ['CSS', 2], ['JavaScript', 1]]);
const levels = [['absent', 'Not listed'], ['unknown', 'Undisclosed'], ['1', '1 · Beginner'],
  ['2', '2 · Intermediate'], ['3', '3 · Advanced']];
let catalogue;
let frontend;

async function request(method, path, data) {
  const response = await fetch('/api' + path, {
    method, headers: data ? { 'Content-Type': 'application/json' } : {},
    body: JSON.stringify(data)
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

async function run(action) {
  el('controls').disabled = true;
  el('error').textContent = '';
  try {
    await action();
    el('controls').disabled = false;
  } catch (error) {
    el('error').textContent = error.message + '. Reload the lab to start again.';
    el('change').textContent = 'Match unavailable. The previous result may be outdated.';
  }
}

function node(tag, text, className) {
  const item = document.createElement(tag);
  item.textContent = text;
  if (className) item.className = className;
  return item;
}

function renderSkills(group, skills) {
  const list = el(group);
  list.replaceChildren();
  if (!skills.length) {
    list.append(node('p', group === 'required' ? 'No required skills listed' : 'No preferred skills listed'));
  }
  for (const skill of skills) {
    const { name, status, minimumLevel, levelGap } = skill;
    const label = name ?? 'Unnamed skill';
    const row = node('div', '', 'row');
    const info = node('div', '');
    info.append(node('b', label), node('span', minimumLevel == null ? 'Any listed level' : 'Minimum level ' + minimumLevel));
    const select = document.createElement('select');
    select.setAttribute('aria-label', label + ' level');
    for (const [value, title] of levels) select.add(new Option(title, value));
    select.value = status === 'missing' ? 'absent' : String(skill.level ?? 'unknown');
    select.onchange = () => run(() => updateSkill(skill, select.value));
    const badges = { met: 'Met', missing: 'Missing', unconfirmed: 'Unconfirmed',
      below: levelGap === 1 ? '1 level short' : levelGap + ' levels short' };
    row.append(info, select, node('span', badges[status], 'badge ' + status));
    list.append(row);
  }
}

function guidance(match) {
  if (!match.required.length) return 'There is no percentage to calculate for this job.';
  const next = match.required.find(s => s.status !== 'met');
  if (!next) return 'Every required skill is covered. Check experience and formal qualifications separately.';
  const name = next.name ?? 'This skill';
  if (next.status === 'missing') return name + ' is missing from the profile. Add it if Maya has this skill.';
  if (next.status === 'unconfirmed') return name + ' is listed. Confirm Maya’s level to check the minimum.';
  return name + ' needs level ' + next.minimumLevel + '. Try changing it from level ' + next.level + ' and watch the score.';
}

function describeExperience({ status, minimumMonths, profileMonths, gapMonths }) {
  if (status === 'unspecified') return 'No minimum specified.';
  if (status === 'unconfirmed') return 'Enter Maya’s experience to compare it with the ' + minimumMonths + '-month minimum.';
  if (minimumMonths === 0) return 'No prior experience required.';
  const gap = gapMonths === 1 ? '1 month short.' : gapMonths + ' months short.';
  return profileMonths + ' months listed, ' + minimumMonths + ' required. ' + (gapMonths ? gap : 'Minimum met.');
}

async function showMatch(message) {
  const path = '/jobs/' + el('job').value + '/match';
  const { match } = await request('GET', path);
  const { met, total, percent } = match.coverage;
  el('percent').textContent = percent === null ? '—' : percent + '%';
  el('arc').setAttribute('stroke-dasharray', (percent ?? 0) + ' 100');
  el('fraction').textContent = total ? met + ' of ' + total + ' required skills met' : 'No required skills listed';
  el('formula').textContent = total ? met + ' ÷ ' + total + ' × 100' : '';
  el('guidance').textContent = guidance(match);
  renderSkills('required', match.required);
  renderSkills('preferred', match.preferred);
  el('experience').textContent = describeExperience(match.experience);
  el('formal').textContent = match.formalRequirements.map(r =>
    r.title + (r.isMandatory ? ' (required)' : ' (preferred)')).join(', ') || 'None listed.';
  el('change').textContent = message + ' Express recalculates coverage from the current profile and job.';
  el('trace').hidden = false;
  el('url').textContent = '200   GET /api' + path;
  el('output').textContent = JSON.stringify({ match }, null, 2);
  el('output').scrollTop = 0;
}

async function updateSkill(skill, value) {
  const skillId = skill.skillId;
  const level = value === 'unknown' ? null : Number(value);
  const path = '/profile/skills/' + skillId;
  let method;
  if (value === 'absent') {
    method = 'DELETE';
    await request(method, path);
  } else if (skill.status === 'missing') {
    method = 'POST';
    await request(method, '/profile/skills', { skillId, level });
  } else {
    method = 'PATCH';
    await request(method, path, { level });
  }
  await showMatch(method + ' updated ' + skill.name + ' on Maya’s practice profile.');
  el('controls').disabled = false;
  const inputs = document.querySelectorAll('.row select');
  for (const input of inputs) {
    if (input.getAttribute('aria-label') === skill.name + ' level') input.focus({ preventScroll: true });
  }
}

async function resetExample() {
  const { profile } = await request('PATCH', '/profile', { experienceMonths: 6 });
  const existing = new Map(profile.skills.map(s => [s.skillId, s.level]));
  for (const { _id, name } of catalogue) {
    const path = '/profile/skills/' + _id;
    if (!initial.has(name)) {
      if (existing.has(_id)) await request('DELETE', path);
    } else if (!existing.has(_id)) {
      await request('POST', '/profile/skills', { skillId: _id, level: initial.get(name) });
    } else if (existing.get(_id) !== initial.get(name)) {
      await request('PATCH', path, { level: initial.get(name) });
    }
  }
  el('months').value = 6;
  el('job').value = frontend;
  await showMatch('Open the response to compare Maya’s levels with the job minimums.');
}

el('job').onchange = () => run(() => showMatch('You selected a different job.'));
el('months').onchange = () => {
  const field = el('months');
  if (!field.reportValidity()) return;
  const experienceMonths = field.value === '' ? null : field.valueAsNumber;
  run(async () => {
    await request('PATCH', '/profile', { experienceMonths });
    await showMatch('PATCH updated experience separately from the required skills.');
  });
};
el('reset').onclick = () => run(resetExample);
run(async () => {
  const credentials = { email: crypto.randomUUID() + '@example.org', password: crypto.randomUUID() };
  await request('POST', '/auth/register', { displayName: 'Maya', ...credentials });
  await request('POST', '/auth/login', credentials);
  catalogue = (await request('GET', '/skills')).skills;
  const { jobs } = await request('GET', '/jobs');
  for (const job of jobs) el('job').add(new Option(job.title, job._id));
  frontend = jobs.find(job => job.title === 'Junior Frontend Developer')._id;
  await resetExample();
});
