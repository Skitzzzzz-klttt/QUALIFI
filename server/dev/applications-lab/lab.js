const el = id => document.getElementById(id);
const path = '/applications';
const labels = {
  applied: 'Applied', underReview: 'Under review', interview: 'Interview', offered: 'Offered',
  accepted: 'Accepted', rejected: 'Rejected', withdrawn: 'Withdrawn'
};
for (const [value, label] of Object.entries(labels)) {
  el('stage').add(new Option(label, value));
  el('filter').add(new Option(label, value));
}
const accounts = new Map();
let active;
let editing;

async function run(action) {
  el('controls').disabled = true;
  try {
    await action();
  } catch (error) {
    el('hint').textContent = error.message;
  } finally {
    el('controls').disabled = false;
  }
}

// Show tracker traffic only. Practice credentials stay out of the inspector.
async function request(method, route, body, explanation) {
  const res = await fetch('/api' + route, {
    method, headers: body ? { 'Content-Type': 'application/json' } : {},
    body: JSON.stringify(body)
  });
  const data = res.status === 204 ? null : await res.json();
  if (route.startsWith(path) && (explanation || !res.ok)) {
    el('request').textContent = res.status + '   ' + method + ' /api' + route;
    el('response').textContent = (body ? 'Request body\n' + JSON.stringify(body, null, 2) + '\n\n' : '')
      + 'Response\n' + JSON.stringify(data, null, 2);
    el('response').scrollTop = 0;
    el('trace').hidden = false;
    el('hint').textContent = explanation;
  }
  if (!res.ok) {
    if (res.status === 401) setIdentity(null);
    if (res.status === 409 && route === path) throw new Error('Already recorded. Choose Edit on the existing application.');
    throw new Error(data.error);
  }
  return data;
}

function editor(row = null) {
  editing = row;
  el('title').textContent = row ? 'Edit application' : 'Log an application';
  el('submit').textContent = row ? 'Save changes' : 'Record application';
  el('cancel').hidden = !row;
  el('listing').disabled = el('date').disabled = Boolean(row);
  el('listing').querySelector('[data-unavailable]')?.remove();
  if (row && !row.job) {
    const unavailable = new Option('Listing unavailable', row.jobId);
    unavailable.dataset.unavailable = 'true';
    el('listing').add(unavailable);
  }
  if (row) el('listing').value = row.jobId;
  else el('listing').selectedIndex = 0;
  const today = new Date().toISOString().slice(0, 10);
  el('date').max = today;
  el('date').value = row ? row.appliedAt.slice(0, 10) : today;
  el('stage').value = row?.status ?? 'applied';
  el('notes').value = row?.notes ?? '';
}

function node(tag, text, className) {
  const item = document.createElement(tag);
  item.textContent = text;
  if (className) item.className = className;
  return item;
}

function render(rows) {
  const list = el('list');
  list.replaceChildren();
  el('heading').textContent = active ? active + '’s applications (' + rows.length + ')' : 'My applications';
  if (!rows.length) {
    const empty = node('div', '', 'empty');
    const filtered = el('filter').value !== '';
    empty.append(node('b', !active ? 'Signed out' : filtered ? 'No matching applications' : 'No applications yet'),
      !active ? 'Select an account to sign in.' : filtered ? 'Try All statuses.' : 'Record your first application to track its progress.');
    list.append(empty);
  }
  for (const row of rows) {
    const card = node('div', '', 'entry');
    const title = row.job?.title ?? 'Listing unavailable';
    const top = node('div', '', 'row');
    top.append(node('strong', title), node('span', labels[row.status], 'badge ' + row.status));
    const bottom = node('div', '', 'row');
    const edit = node('button', 'Edit');
    edit.setAttribute('aria-label', 'Edit ' + title);
    edit.onclick = () => run(async () => {
      const { application } = await request('GET', path + '/' + row._id, undefined,
        'The URL contains the application ID. Express also checks that the session owns this record.');
      editor(application);
      if (matchMedia('(max-width:900px)').matches) el('title').scrollIntoView();
    });
    bottom.append(node('p', 'Applied ' + row.appliedAt.slice(0, 10) + ' · ' + (row.job?.company ?? 'Unavailable')), edit);
    card.append(top, bottom);
    list.append(card);
  }
}

async function load(show = true) {
  const filter = el('filter').value;
  const data = await request('GET', path + (filter ? '?status=' + filter : ''), undefined, show
    ? 'Express lists only your applications, newest submission first. Expand the request to inspect the JSON.' : null);
  render(data.applications);
}

function setIdentity(name) {
  active = name;
  el('identity').textContent = name ? 'Signed in as ' + name : 'Signed out';
  el('logout').disabled = el('filter').disabled = el('submit').disabled = !name;
  el('filter').value = '';
  for (const account of ['Maya', 'Sam']) {
    const button = el(account.toLowerCase());
    button.disabled = account === name;
    button.setAttribute('aria-pressed', String(button.disabled));
  }
  editor();
  render([]);
}

async function signOut() {
  await request('POST', '/auth/logout', {});
  setIdentity(null);
  el('trace').hidden = true;
  el('response').textContent = '';
  el('request').textContent = '';
  el('hint').textContent = 'Signed out. Try Refresh list to see what a private route returns.';
}

async function signIn(name) {
  if (active) await signOut();
  if (!accounts.has(name)) {
    const credentials = { email: crypto.randomUUID() + '@example.org', password: crypto.randomUUID() };
    await request('POST', '/auth/register', { displayName: name, ...credentials });
    accounts.set(name, credentials);
  }
  const { profile } = await request('POST', '/auth/login', accounts.get(name));
  setIdentity(profile.displayName);
  await load();
}

el('editor').onsubmit = event => {
  event.preventDefault();
  run(async () => {
    const status = el('stage').value;
    const notes = el('notes').value.trim();
    if (editing) {
      const changes = {};
      if (editing.status !== status) changes.status = status;
      if ((editing.notes ?? '') !== notes) changes.notes = notes || null;
      if (!Object.keys(changes).length) throw new Error('Change the status or notes before saving.');
      await request('PATCH', path + '/' + editing._id, changes,
        'PATCH changed the fields you edited. Check that the original submission date stayed the same.');
    } else {
      const body = { jobId: el('listing').value, appliedAt: el('date').value, status };
      if (notes) body.notes = notes;
      await request('POST', path, body,
        'POST created one manual record for this job. Choose Edit to update the same record.');
    }
    editor();
    el('filter').value = '';
    await load(false);
  });
};
el('cancel').onclick = () => editor();
el('filter').onchange = () => run(load);
el('refresh').onclick = () => run(load);
el('maya').onclick = () => run(() => signIn('Maya'));
el('sam').onclick = () => run(() => signIn('Sam'));
el('logout').onclick = () => run(signOut);
run(async () => {
  const { jobs } = await request('GET', '/jobs');
  for (const job of jobs) el('listing').add(new Option(job.title, job._id));
  await signIn('Maya');
});
