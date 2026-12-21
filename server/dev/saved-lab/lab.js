const byId = id => document.getElementById(id);
const accounts = new Map();
const path = '/saved-jobs';
let active;
let listings = [];
let bookmarks = [];

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

async function run(action) {
  byId('controls').disabled = true;
  try {
    await action();
  } catch (error) {
    byId('explanation').textContent = error.message;
  } finally {
    byId('controls').disabled = false;
  }
}

// Only show the public job search and bookmark requests in the inspector.
async function request(method, route, body, explain) {
  const response = await fetch('/api' + route, {
    method, headers: body ? { 'Content-Type': 'application/json' } : {},
    body: JSON.stringify(body)
  });
  const data = response.status === 204 ? null : await response.json();
  if (explain || route.startsWith(path) && !response.ok) {
    byId('trace').hidden = false;
    byId('request').textContent = response.status + '   ' + method + ' /api' + route;
    byId('response').textContent = (body ? 'Request body\n' + JSON.stringify(body, null, 2) + '\n\n' : '')
      + (data ? 'Response\n' + JSON.stringify(data, null, 2) : 'No response body');
    byId('explanation').textContent = explain;
  }
  if (response.status === 401) setIdentity(null);
  if (!response.ok) {
    if (response.status === 409 && route === path) {
      throw new Error('Already saved. MongoDB allows only one bookmark for each applicant and job pair.');
    }
    throw new Error(data.error);
  }
  return data;
}

function entry(job, label, action, style) {
  const row = element('div', '', 'row entry');
  const info = element('div');
  const title = job?.title ?? 'Listing unavailable';
  info.append(element('b', title), element('span', job
    ? [job.company, job.location, job.workMode].filter(Boolean).join(' · ')
    : 'You can still remove this bookmark.'));
  const button = element('button', label, style);
  button.setAttribute('aria-label', label + ' ' + title);
  button.disabled = !active;
  button.onclick = () => run(action);
  row.append(info, button);
  return row;
}

function render() {
  const saved = new Set(bookmarks.map(item => item.jobId));
  byId('heading').textContent = active ? active + '’s bookmarks (' + saved.size + ')' : 'My bookmarks';
  byId('jobs').replaceChildren(...listings.map(job => {
    const exists = saved.has(job._id);
    return entry(job, exists ? 'Save again' : 'Save', async () => {
      await request('POST', path, { jobId: job._id },
        'Express got the job ID from your request and the applicant ID from your session. Try Save again.');
      await loadBookmarks(false);
    }, exists ? 'again' : 'save');
  }));
  if (!listings.length) byId('jobs').textContent = 'No matches. Clear the keyword and search again.';
  byId('saved').replaceChildren(...bookmarks.map(({ job, jobId }) =>
    entry(job, 'Remove', async () => {
      await request('DELETE', path + '/' + jobId, undefined,
        'Only your bookmark was removed. The listing and any applications remain in MongoDB.');
      await loadBookmarks(false);
    })));
  if (!bookmarks.length) {
    const empty = element('div', '', 'empty');
    empty.append(element('b', active ? 'No saved jobs yet' : 'Signed out'),
      active ? 'Choose Save on a listing to keep it here.' : 'Choose Maya or Sam to sign in.');
    byId('saved').append(empty);
  }
}

function setIdentity(name) {
  active = name;
  bookmarks = [];
  byId('identity').textContent = name ? 'Signed in as ' + name : 'Signed out';
  byId('logout').disabled = !name;
  for (const person of ['Maya', 'Sam']) {
    const button = byId(person.toLowerCase());
    button.setAttribute('aria-pressed', String(person === active));
    button.disabled = person === active;
  }
  render();
}

async function loadBookmarks(show = true) {
  const data = await request('GET', path, undefined, show
    ? 'Express uses the signed-in profile to load its bookmarks, newest first. Switch accounts to compare.' : null);
  bookmarks = data.savedJobs;
  render();
}

async function signOut() {
  await request('POST', '/auth/logout', {}, 'Session ended. Try Check saved jobs before signing back in.');
  setIdentity(null);
}

async function signIn(name) {
  if (active) await signOut();
  if (!accounts.has(name)) {
    const credentials = { email: crypto.randomUUID() + '@example.org', password: crypto.randomUUID() };
    await request('POST', '/auth/register', { displayName: name, ...credentials });
    accounts.set(name, credentials);
  }
  const login = await request('POST', '/auth/login', accounts.get(name));
  setIdentity(login.profile.displayName);
  await loadBookmarks();
}

async function search() {
  const term = byId('keyword').value.trim();
  const data = await request('GET', '/jobs' + (term ? '?q=' + encodeURIComponent(term) : ''), undefined,
    'Search is public. The Save button sends the selected job ID to a private endpoint.');
  listings = data.jobs;
  render();
}

byId('search').onsubmit = event => { event.preventDefault(); run(search); };
byId('maya').onclick = () => run(() => signIn('Maya'));
byId('sam').onclick = () => run(() => signIn('Sam'));
byId('logout').onclick = () => run(signOut);
byId('reload').onclick = () => run(loadBookmarks);
run(async () => {
  await search();
  await signIn('Maya');
});
