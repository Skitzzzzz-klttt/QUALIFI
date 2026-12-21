const form = document.querySelector('#filters');
const fields = form.elements;
const results = document.querySelector('#results');
const count = document.querySelector('#count');
const panel = document.querySelector('#job');
const error = document.querySelector('#error');
const searchLog = document.querySelector('#searchLog');
const detailLog = document.querySelector('#detailLog');
let current;

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

async function request(path, log, signal) {
  const res = await fetch(path, { signal });
  const data = await res.json();
  if (signal.aborted) throw signal.reason;
  log.hidden = false;
  log.querySelector('summary').textContent = res.status + '   GET ' + path;
  log.querySelector('pre').textContent = JSON.stringify(data, null, 2);
  if (!res.ok) throw new Error(data.error);
  return data;
}

function pay(salary) {
  if (!salary) return 'Salary undisclosed';
  const format = value => Number(value.$numberDecimal).toLocaleString('en-US', { maximumFractionDigits: 6 });
  const min = format(salary.minimum);
  const max = format(salary.maximum);
  return salary.currency + ' ' + (min === max ? min : min + ' – ' + max) + ' / ' + salary.period;
}

function companyMark(company) {
  const words = company.split(' ');
  const label = words.slice(0, 2).map(word => word[0]).join('');
  const mark = element('span', label, 'mark ' + words[0].toLowerCase());
  mark.setAttribute('aria-hidden', 'true');
  return mark;
}

function showDetails(job) {
  const row = element('div', undefined, 'row');
  const title = element('div');
  title.append(element('h2', job.title), element('span', job.company + ' · ' + job.industry, 'company'));
  row.append(companyMark(job.company), title);
  const meta = [job.location, job.workMode, 'Posted ' + job.publishedAt.slice(0, 10)];
  if (job.expiresAt) meta.push('Closes ' + job.expiresAt.slice(0, 10));
  panel.replaceChildren(row, element('span', pay(job.salary), 'pay'),
    element('div', meta.filter(Boolean).join(' · '), 'meta'), element('p', job.description));
  for (const mandatory of [true, false]) {
    const skills = job.requirements.filter(r => r.isMandatory === mandatory);
    panel.append(element('h3', mandatory ? 'Required skills' : 'Preferred skills'));
    if (!skills.length) panel.append(element('span', 'None listed', 'meta'));
    for (const skill of skills) {
      const level = skill.minimumLevel == null ? 'Any level' : 'Level ' + skill.minimumLevel;
      panel.append(element('span', (skill.name ?? 'Unlisted skill') + ' · ' + level, mandatory ? 'tag required' : 'tag'));
    }
  }
  const months = job.minimumExperienceMonths;
  const other = element('div', undefined, 'other');
  const qualifications = job.formalRequirements.map(r => r.title + (r.isMandatory ? ' (required)' : ' (preferred)'));
  other.append(element('p', 'Minimum experience: ' + (months == null ? 'Unspecified' : months + ' months')),
    element('p', 'Qualifications: ' + (qualifications.join(', ') || 'None listed')),
    element('p', 'Sample application URL: ' + job.applicationUrl, 'meta'));
  panel.append(other);
}

async function openJob(id, button, moveFocus) {
  current?.abort();
  current = new AbortController();
  const { signal } = current;
  for (const item of results.children) item.setAttribute('aria-pressed', String(item === button));
  detailLog.hidden = true;
  panel.textContent = 'Loading job…';
  try {
    const { job } = await request('/api/jobs/' + id, detailLog, signal);
    showDetails(job);
    if (moveFocus && matchMedia('(max-width:720px)').matches) panel.focus();
  } catch (err) {
    if (!signal.aborted) panel.textContent = err.message;
  }
}

function syncPayOptions() {
  const undisclosed = fields.salary.value === 'undisclosed';
  fields.minSalary.disabled = fields.maxSalary.disabled = undisclosed;
  const hasAmount = fields.minSalary.value.trim() || fields.maxSalary.value.trim();
  fields.currency.disabled = fields.period.disabled = undisclosed || !hasAmount;
  document.querySelector('#hint').textContent = undisclosed
    ? 'Undisclosed pay means the employer left the salary out. The amount is unknown.'
    : 'Enter a minimum or maximum to compare overlapping offers in the same currency and pay period.';
}

async function search() {
  current?.abort();
  current = new AbortController();
  const { signal } = current;
  syncPayOptions();
  const params = new URLSearchParams();
  for (const [name, value] of new FormData(form)) {
    if (value.trim()) params.set(name, value.trim());
  }
  const path = '/api/jobs' + (params.size ? '?' + params : '');
  error.textContent = '';
  count.textContent = 'Searching…';
  results.replaceChildren();
  panel.textContent = 'Loading results…';
  searchLog.hidden = detailLog.hidden = true;
  try {
    const { jobs } = await request(path, searchLog, signal);
    count.textContent = jobs.length + (jobs.length === 1 ? ' job' : ' jobs');
    if (!jobs.length) {
      panel.textContent = 'No matching jobs. Try a wider salary range or reset the filters.';
      return;
    }
    for (const job of jobs) {
      const button = element('button', undefined, 'result');
      const text = element('span');
      text.append(element('span', job.title, 'job-title'),
        element('span', [job.company, job.location, job.workMode].filter(Boolean).join(' · '), 'company'),
        element('span', pay(job.salary), 'pay'));
      button.append(companyMark(job.company), text);
      button.addEventListener('click', () => openJob(job._id, button, true));
      results.append(button);
    }
    openJob(jobs[0]._id, results.firstElementChild, false);
  } catch (err) {
    if (signal.aborted) return;
    count.textContent = 'Search incomplete';
    error.textContent = err.message;
    panel.textContent = 'Check your filters and search again.';
  }
}

form.addEventListener('input', syncPayOptions);
form.addEventListener('submit', event => { event.preventDefault(); search(); });
document.querySelector('#resetFilters').addEventListener('click', () => {
  form.reset();
  search();
});
search();
