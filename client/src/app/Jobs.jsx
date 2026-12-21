import React, { useState } from 'react';
import { Eye, MapPin, Search, ChartColumnIncreasing, CircleCheck, CircleAlert, Bookmark, ExternalLink, X } from 'lucide-react';
import { api } from '../api.js';
import { ApplicationControl } from '../Notifications.jsx';

export const levels = ['Not specified','Beginner','Intermediate','Advanced'];
const caption = job => [job.company, job.location, job.workMode].filter(Boolean).join(' · ');
const score = job => job.match.coverage.percent;
const byMatch = (a,b) => (score(b) ?? -1) - (score(a) ?? -1);
const label = job => score(job) === null ? 'No required skills' : score(job) + '% skill match';
const money = value => Number(value.$numberDecimal ?? value).toLocaleString('en-GB');
const pay = job => job.salary ? job.salary.currency + ' ' + money(job.salary.minimum) + '–' + money(job.salary.maximum) + ' / ' + job.salary.period : 'Salary undisclosed';
const number = n => String(n).padStart(2,'0');
export const percent = (met,total) => total ? Math.round(100 * met / total) : 0;
const placeholder = address => new URL(address).hostname === 'example.org';

export function Dashboard({ profile, applications, saved, progress, jobs }) {
  const done = progress.filter(r => r.status === 'completed').length;
  const current = progress.filter(r => r.status !== 'completed' && r.course?.isActive);
  const goals = [...jobs].sort(byMatch).slice(0,2);
  const value = percent(done,progress.length);
  return <>
    <h1>Your next step starts here</h1>
    <p>Welcome, {profile.displayName}. Here’s a snapshot of your applications, saved jobs and learning.</p>
    <div className="stats">
      {[[number(applications.length),'Applications','applications'],[number(saved.length),'Saved Jobs','saved'],
        [value + '%','Learning Progress','history']].map(([count,name,url]) =>
        <a href={'#/' + url} key={name}><strong>{count}</strong>{name}</a>)}
    </div>
    <section className="suggestions">
      <div className="line">
        <div><h2>{profile.skills.length ? 'Recommended for you' : 'Explore job listings'}</h2>
          <p>{profile.skills.length ? 'Sorted by required skills you meet' : 'Add your skills to personalise these matches.'}</p></div>
        <a href={profile.skills.length ? '#/jobs' : '#/profile'}>{profile.skills.length ? 'All jobs' : 'Set up profile'}</a>
      </div>
      {goals.map(job => <article className="line" key={job._id}>
        <div className="job-label">
          <span className="company" aria-hidden="true">{job.company.split(' ').map(s => s[0]).slice(0,2).join('')}</span>
          <div><h3>{job.title}</h3><small>{caption(job)}</small></div>
        </div>
        <div className="actions"><span className="match-pill">{label(job)}</span>
          <a className="btn small" href={'#/jobs/' + job._id}><Eye size={16}/> View job</a></div>
      </article>)}
      {!goals.length && <p>No live listings yet.</p>}
    </section>
    <section className="dashboard-learning">
      <h2>Current Courses</h2>
      <div className="line current-course">
        <div><p>{current[0]?.course.title ?? (done ? 'All active courses finished' : 'Choose a role to find relevant courses.')}</p>
          <progress aria-label="Courses completed" value={done} max={progress.length || 1}/>
          <small>{progress.length ? value + '% complete · ' + done + ' of ' + progress.length + (progress.length === 1 ? ' course' : ' courses') : 'No courses tracked yet'}</small></div>
        <a className="btn primary" href={current.length ? '#/course/' + current[0].courseId + '/history' : '#/learning'}>
          {current.length ? 'Continue Course' : 'Explore courses'}</a>
      </div>
    </section>
  </>;
}

function JobDetail({ job, applications, update }) {
  const record = applications.find(row => row.jobId === job._id);
  const skills = [...job.match.required, ...job.match.preferred];
  const sample = placeholder(job.applicationUrl);
  return <section className="job-detail" aria-label="Job details">
    <small className="job-heading">Job details</small><h2>{job.title}</h2>
    <p>{caption(job)}</p><p>{pay(job)}</p>
    <h3>About the role</h3><p>{job.description}</p>
    <h3>Requirements</h3>
    <ul>{skills.map(skill => <li key={skill.skillId}>{skill.name}{skill.minimumLevel ? ' · ' + levels[skill.minimumLevel] : ''}
      {job.match.preferred.includes(skill) && ' (preferred)'}</li>)}
      {job.minimumExperienceMonths != null && <li>{job.minimumExperienceMonths} months of experience</li>}
      {job.formalRequirements.map((r,i) => <li key={i}>{r.title}{!r.isMandatory && ' (preferred)'}</li>)}
    </ul>
    <div className="actions">
      {!sample && <a className="btn primary" href={job.applicationUrl} target="_blank" rel="noreferrer">Apply now <ExternalLink size={15}/></a>}
      {record ? <a className="btn" href={'#/applications/' + record._id}>View application</a> :
        <button className={sample ? 'primary' : ''} onClick={() => update(() => api('/applications','POST',{jobId:job._id}))}>Log application</button>}
      <a className="btn" href={'#/matching/' + job._id}>View Skill Match</a>
    </div>
    <small>{sample ? 'Sample listing. ' : ''}Logging an application records it privately. It does not send anything to the employer.</small>
  </section>;
}

const blank = { q:'',location:'',workMode:'',industry:'',salary:'' };
function filterLabel(key, value) {
  if (key === 'salary') return value === 'disclosed' ? 'Salary shown' : 'Salary undisclosed';
  if (key === 'workMode') return {remote:'Remote',onsite:'On-site',hybrid:'Hybrid'}[value];
  return value;
}
export function Jobs({ jobs, saved, applications, update, id, page, run }) {
  const bookmarks = page === 'saved';
  const [selected,select] = useState(id);
  const [more,setMore] = useState(false);
  const [query,setQuery] = useState(blank);
  const [results,setResults] = useState(null);
  const [filters,setFilters] = useState(blank);
  const savedIds = new Set(saved.map(r => r.jobId));
  const list = jobs.filter(job => (!bookmarks || savedIds.has(job._id)) && (!results || results.has(job._id)));
  const unavailable = selected && selected === id && !jobs.some(job => job._id === selected);
  const active = unavailable ? null : list.find(job => job._id === selected) ?? list[0];
  const toggle = jobId => update(() => savedIds.has(jobId) ? api('/saved-jobs/' + jobId,'DELETE') : api('/saved-jobs','POST',{jobId}));
  const field = name => ({ value:query[name], onChange:e => setQuery({ ...query,[name]:e.target.value }) });
  const applied = Object.entries(filters).filter(([,value]) => value);
  function search(criteria) {
    if (!Object.values(criteria).some(Boolean)) return clear();
    run(async () => {
      const params = new URLSearchParams(criteria);
      const ids = new Set();
      for (let n = 1; ; n++) {
        const response = await api('/jobs?' + params + '&page=' + n);
        response.jobs.forEach(job => ids.add(job._id));
        if (response.jobs.length < 50) break;
      }
      setQuery(criteria); setFilters(criteria); setResults(ids); select(null);
    });
  }
  function clear() { setQuery(blank); setFilters(blank); setResults(null); select(null); }
  return <>
    <h1>{bookmarks ? 'Saved jobs' : 'Find your next opportunity'}</h1>
    <p>{bookmarks ? 'Return to a job or remove it from your learning goals.' : 'Search, save and compare roles that fit your goals.'}</p>
    <section className="search-panel"><form onSubmit={event => { event.preventDefault(); search({ ...query, q:query.q.trim() }); }}>
      <label htmlFor="job-query">Search</label>
      <div className="search-line">
        <div className="search-inputs"><MapPin size={18}/>
          <select aria-label="Location" {...field('location')}><option value="">All locations</option>
            {[...new Set(jobs.map(j => j.location))].map(name => <option key={name}>{name}</option>)}</select>
          <input id="job-query" placeholder="Job, company or skill" maxLength={100} {...field('q')}/>
        </div>
        <button className="primary"><Search size={16}/> Search jobs</button>
        <button type="button" onClick={() => setMore(!more)} aria-expanded={more}>{more ? 'Hide filters' : 'More filters'}</button>
      </div>
      {more && <div className="actions extra">
        <select aria-label="Work mode" {...field('workMode')}><option value="">All work modes</option>
          <option value="remote">Remote</option><option value="onsite">On-site</option><option value="hybrid">Hybrid</option></select>
        <select aria-label="Industry" {...field('industry')}><option value="">All industries</option>
          {[...new Set(jobs.map(j => j.industry))].map(name => <option key={name}>{name}</option>)}</select>
        <select aria-label="Salary" {...field('salary')}><option value="">Any salary</option>
          <option value="disclosed">Salary shown</option><option value="undisclosed">Salary undisclosed</option></select>
      </div>}
    </form></section>
    {!!applied.length && <div className="actions applied-filters">Filters
      {applied.map(([key,value]) => <button key={key} aria-label={'Remove filter ' + filterLabel(key,value)}
        onClick={() => search({...filters,[key]:''})}>{filterLabel(key,value)}<X size={14}/></button>)}
      <button className="text" onClick={clear}>Clear all</button></div>}
    <div className="search-summary" role="status">{list.length} {list.length === 1 ? 'job' : 'jobs'} found</div>
    <div className="job-columns"><div>
      {list.map(job => <article className={'job-choice' + (job === active ? ' chosen' : '')} key={job._id}>
        <button className="job-select" aria-pressed={job === active} onClick={() => {
          select(job._id);
          if (window.matchMedia('(max-width: 760px)').matches) document.querySelector('.job-detail')?.scrollIntoView();
        }}>
          <strong>{job.title}</strong><small>{caption(job)}</small><small>{pay(job)}</small>
          <span className="match-pill">{label(job)}</span>
        </button>
        <div className="job-actions">
          <button className="primary" onClick={() => toggle(job._id)}><Bookmark size={13}/>{savedIds.has(job._id) ? 'Unsave' : 'Save'}</button>
          <a className="btn primary" href={'#/matching/' + job._id}>Compare</a>
        </div>
      </article>)}
      {!list.length && <p className="empty">{applied.length ? 'No active jobs match your filters. Try removing a filter.' :
        bookmarks ? <>No active saved jobs. <a href="#/jobs">Browse jobs</a></> : 'No active jobs yet.'}</p>}
      {bookmarks && saved.filter(row => !row.job).map(row => <article className="line" key={row.jobId}>Listing unavailable<button onClick={() => toggle(row.jobId)}>Remove</button></article>)}
    </div>
    {unavailable && <p role="status">This job is unavailable. Choose another listing to see its details.</p>}
    {active && <JobDetail job={active} applications={applications} update={update}/>}</div>
  </>;
}

export function Applications({ applications, update, id }) {
  const [filter,setFilter] = useState('');
  const rows = applications.filter(r => !filter || r.status === filter);
  const save = (_,key,status) => update(() => api('/applications/' + key,'PATCH',{ status }));
  return <>
    <h1>Applications</h1><p>Track applications you made outside QUALIFI. Status updates and notes are private.</p>
    <section>
      <div className="line"><h2>{rows.length} tracked</h2>
        <select aria-label="Filter by status" value={filter} onChange={e => setFilter(e.target.value)}><option value="">All statuses</option>
          {[...new Set(applications.map(r => r.status))].map(status => <option key={status} value={status}>{status === 'underReview' ? 'Under review' : status}</option>)}
        </select><a href="#/jobs">Browse jobs</a></div>
      {!rows.length && <p className="empty">Open a listing and choose Log application to get started.</p>}
      {rows.map(row => <article key={row._id}>
        <div className="line">
          <div><h3>{row.job ? <a href={'#/jobs/' + row.jobId}>{row.job.title}</a> : 'Listing unavailable'}</h3>
            <small>{row.job?.company} · Logged {new Date(row.createdAt).toLocaleDateString('en-GB')}</small></div>
          <ApplicationControl job={row.job ?? {title:'Unavailable listing'}} record={row} save={save}/>
        </div>
        <details open={row._id === id || undefined}><summary>Private notes{row.notes ? ' · saved' : ''}</summary>
          <form onSubmit={e => {
            e.preventDefault();
            const notes = new FormData(e.currentTarget).get('notes').trim() || null;
            update(() => api('/applications/' + row._id,'PATCH',{notes}));
          }}>
            <textarea name="notes" aria-label="Private notes" placeholder="Next steps, interview dates or reminders" defaultValue={row.notes} maxLength={2000}/>
            <button className="primary">Save notes</button>
          </form>
        </details>
      </article>)}
    </section>
  </>;
}

export function JobPicker({ jobs, target, route, all = false }) {
  return <select aria-label="Target job" value={target} onChange={e => { location.hash = '/' + route + '/' + e.target.value; }}>
    {all && <option value="saved">All saved jobs</option>}
    {jobs.map(j => <option key={j._id} value={j._id}>{j.title}</option>)}
  </select>;
}

export function Matching({ jobs, id, saved }) {
  const job = id ? jobs.find(j => j._id === id) : jobs.find(j => j._id === saved[0]?.jobId) ?? jobs[0];
  if (!job) return <p>This role is unavailable. <a href="#/jobs">Browse jobs</a></p>;
  const { required,preferred,coverage,experience,formalRequirements } = job.match;
  const skills = [...required, ...preferred];
  const result = skill => skill.status === 'met' ? <CircleCheck className="positive" aria-label="Met"/> : <CircleAlert className="check" aria-label="Review"/>;
  return <>
    <h1>See how your skills match</h1><p>Compare your qualifications with a selected job.</p>
    <section className="compare">
      <label className="field">Compare your profile with<JobPicker jobs={jobs} target={job._id} route="matching"/></label>
      <div><h2>{coverage.percent == null ? 'No required skills' : coverage.percent + '%'}</h2>
        {coverage.total > 0 && <b>{coverage.met} of {coverage.total} required skills met</b>}</div>
      <p>{job.description}</p>
    </section>
    <div className="actions comparison-tools"><a className="btn primary" href="#/profile">Update my skills</a>
      <a className="btn" href={'#/learning/' + job._id}>View courses</a></div>
    <div className="comparison-grid">
      <section><h2><ChartColumnIncreasing/> Your Skills</h2>
        {skills.map(s => <div className="level-row" key={s.skillId}>
          <div>{s.name}<small>{s.status === 'missing' ? 'Not listed' : levels[s.level ?? 0]}</small></div>
          <progress aria-label={s.name + ' proficiency'} aria-valuetext={s.status === 'missing' ? 'Not listed' : levels[s.level ?? 0]} max="3" value={s.level ?? 0}/>
          <span className="level-value">{s.level ? s.level + '/3' : '—'}</span>{result(s)}
        </div>)}
        {!skills.length && <p>No skills specified.</p>}
      </section>
      <section className="requirements"><h2><ChartColumnIncreasing/> Job Requirements</h2>
        {skills.map(s => <div className="level-row" key={s.skillId}>
          <div>{s.name}<small>{s.minimumLevel ? levels[s.minimumLevel] : 'Any listed level'}</small></div>
          <span className={required.includes(s) ? 'tag completed' : 'tag below'}>{required.includes(s) ? 'Required' : 'Preferred'}</span>{result(s)}
        </div>)}
        {!skills.length && <p>No skill levels requested.</p>}
      </section>
    </div>
    <div className="line other-requirements"><div>
      {experience.minimumMonths != null && <p>Experience · {experience.minimumMonths} months requested · {experience.profileMonths ?? 'None reported'}{experience.profileMonths != null && ' months reported'}</p>}
      {formalRequirements.map((r,i) => <p key={i}>{r.title} · {r.isMandatory ? 'Required' : 'Preferred'}</p>)}
      <small>Experience and qualifications are separate from the skill score.</small>
    </div><a className="btn" href={'#/jobs/' + job._id}>Back to job</a></div>
  </>;
}
