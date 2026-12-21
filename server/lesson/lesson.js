const el = id => document.getElementById(id);
const labels = { 200: 'OK', 201: 'Created', 204: 'No content', 401: 'Unauthenticated', 403: 'Forbidden' };
const account = displayName => ({
  displayName, email: displayName.toLowerCase() + '-' + crypto.randomUUID().slice(0, 12) + '@example.org',
  password: crypto.randomUUID()
});
const maya = account('Maya');
const sam = account('Sam');
const ids = new Map();
const register = user => ({
  phase: 'Registration', title: 'Create ' + user.displayName + '’s account',
  task: 'The server receives a name, an email and a generated password. Which status means it created a new account?',
  url: '/auth/register', body: user, choices: [200, 201, 401], expected: 201,
  why: 'Qualifi stores a salted password hash. Registration gives us the new profile ID. There is still no signed-in session.',
  code: 'passwordHash: await hashPassword(input.password)'
});
const login = (user, wrong = false) => ({
  phase: 'Authentication', title: wrong ? 'Try a wrong password' : 'Sign in as ' + user.displayName,
  task: wrong ? 'Maya exists, but the password is incorrect. Will Express issue a signed-in session?' :
    'This time the password matches. The browser will keep a session cookie automatically. What will the server return?',
  url: '/auth/login', body: { email: user.email, password: wrong ? crypto.randomUUID() : user.password },
  choices: [200, 401, 403], expected: wrong ? 401 : 200,
  why: wrong ? 'The password check failed. The same error is returned for an unknown email.' :
    'Express replaces the session ID and stores the profile ID on the server. The HttpOnly cookie travels with later requests. Page scripts cannot read it.',
  code: wrong ? 'await matchesPassword(input.password, profile?.passwordHash)' :
    'req.session.profileId = String(profile._id);'
});
const read = (user, own) => ({
  phase: 'Authorisation', title: 'Open ' + user.displayName + '’s private profile',
  task: 'The browser requests a profile by its ID. Compare the signed-in name above with the requested owner. Should the server show this profile?',
  url: () => '/profiles/' + ids.get(user.email), choices: [200, 401, 403], expected: own ? 200 : 403,
  why: own ? 'The session identifies the owner of this profile. The response leaves out the login fields and the password hash.' :
    'The login is valid, but the owner is different. Express denies access before returning any of the other applicant’s details.',
  code: 'if (req.params.id !== String(req.profile._id)) {\n  return res.status(403).json({ error: "This profile is private" });\n}'
});
const me = {
  phase: 'Session check', title: 'Who is signed in?',
  task: 'Ask Express for the current applicant before logging in. Which response do you expect?',
  url: '/auth/me', choices: [200, 401, 403], expected: 401,
  why: 'No valid session identifies you. The requireLogin middleware stops the request before it reaches the profile handler.',
  code: 'if (!req.session.profileId) return res.status(401).json({ error: "Sign in first" });'
};
const logout = {
  phase: 'Logout', title: 'End the session',
  task: 'The server destroys this session and clears its cookie. Which successful response has no body?',
  url: '/auth/logout', body: {}, choices: [204, 401, 403], expected: 204,
  why: 'The account still exists. The previous session ID can no longer be used to open a private profile.',
  code: 'req.session.destroy(callback);'
};
const steps = [
  me, register(maya), register(sam), login(maya, true), login(maya), read(maya, true),
  read(sam, false), logout, { ...me, title: 'Check again after logout', task: 'Send the same request as in exercise one. Has the session survived?' },
  login(sam), read(maya, false), read(sam, true), logout
];
let index = 0;
let prediction;
let score = 0;
function showStep() {
  const step = steps[index];
  prediction = undefined;
  el('step').textContent = 'Exercise ' + (index + 1) + ' / ' + steps.length;
  el('progress').max = steps.length;
  el('progress').value = index;
  el('phase').textContent = step.phase;
  el('title').textContent = step.title;
  el('task').textContent = step.task;
  el('review').hidden = true;
  el('run').disabled = true;
  el('choices').replaceChildren();
  for (const code of step.choices) {
    const button = document.createElement('button');
    button.textContent = code + '  ' + labels[code];
    button.setAttribute('aria-pressed', 'false');
    button.onclick = () => {
      prediction = code;
      for (const item of el('choices').children) item.setAttribute('aria-pressed', String(item === button));
      el('run').disabled = false;
    };
    el('choices').append(button);
  }
  const path = typeof step.url === 'function' ? step.url() : step.url;
  let request = (step.body ? 'POST' : 'GET') + ' /api' + path;
  if (step.body) request += '\n' + JSON.stringify(step.body, (k, v) => k === 'password' ? '[hidden]' : v, 2);
  el('request').textContent = request;
  el('response').textContent = 'Waiting for your prediction…';
  el('run').onclick = async () => {
    el('run').disabled = true;
    for (const button of el('choices').children) button.disabled = true;
    try {
      const res = await send(path, step.body);
      const data = res.status === 204 ? null : await res.json();
      el('response').textContent = 'HTTP ' + res.status + '\n' + (data ? JSON.stringify(data, null, 2) : '(empty body)');
      if (res.status !== step.expected) {
        throw new Error(res.status === 429 ? 'Wait one minute, then retry.' : 'Unexpected response. Reload to start a fresh run.');
      }
      if (path === '/auth/register') ids.set(step.body.email, data.profile.id);
      if (path === '/auth/login' && res.ok) el('session').textContent = 'Signed in as ' + data.profile.displayName;
      if (path === '/auth/logout') el('session').textContent = 'Signed out';
      if (prediction === res.status) score++;
      el('progress').value = index + 1;
      el('result').textContent = (prediction === res.status ? 'Correct' : 'You chose ' + prediction) + ' · Express returned ' + res.status;
      el('explanation').textContent = step.why;
      el('code').textContent = step.code;
      el('review').hidden = false;
      if (index === steps.length - 1) {
        el('next').textContent = 'Try again';
        el('explanation').textContent += ' You predicted ' + score + ' of ' + steps.length + ' responses. Can you explain why Maya got 403 for Sam’s profile but 401 after logout?';
      }
      el('next').focus();
    } catch (error) {
      el('response').textContent += '\n' + error.message;
      el('run').disabled = false;
    }
  };
}

function send(path, body) {
  return fetch('/api' + path, body ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  } : {});
}

el('next').onclick = () => {
  if (++index === steps.length) return location.reload();
  showStep();
  window.scrollTo(0, 0);
};

// Clear only the dedicated lesson cookie on a fresh run.
send('/auth/logout', {}).then(response => {
  if (!response.ok) throw new Error();
  el('session').textContent = 'Signed out';
  showStep();
}).catch(() => { el('title').textContent = 'Restart the lesson server and reload this page.'; });
