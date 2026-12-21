import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/poppins/latin-400.css';
import '@fontsource/poppins/latin-500.css';
import '@fontsource/poppins/latin-600.css';
import '@fontsource/poppins/latin-700.css';
import { api, startPractice, coursePath, updateSkill } from './api.js';
import { LearningHistory, ProgressPanel } from './Progress.jsx';
import { Documents } from './Documents.jsx';
import { ApplicationControl, Notifications, fetchInbox } from './Notifications.jsx';
import './style.css';

const learning = 'Learning and courses';
const matching = 'Skill matching';
const historyPage = 'Learning history';
const progressPath = '/learning-progress';
const alerts = 'Notifications';
const links = ['Dashboard', 'Job listings', learning, historyPage, matching, 'Documents', alerts];
const startPage = { documents: 'Documents', notifications: alerts }[import.meta.env.MODE] ?? learning;
const jobTitle = 'Junior Frontend Developer';
const coverage = value => value.percent === null ? 'No required skills' : value.percent + '%';
const uniqueNames = reasons => [...new Set(reasons.map(r => r.name))].join(', ');

function Goals({ saved, choose, toggle, go }) {
  return <section className="goals">
    <div className="line"><h2>Your learning goals</h2>
      <button className="text" onClick={() => go('Job listings')}>Manage jobs ↗</button>
    </div>
    {saved.map(job => <div className="goal" key={job.jobId}>
      <span>{job.title}</span>
      {job.coverage.percent === null ? <small>No required skills</small> : <div className="meter">
        <strong>{coverage(job.coverage)}</strong>
        <progress aria-label={job.title + ' required skill coverage'} value={job.coverage.met} max={job.coverage.total}/>
      </div>}
      <div className="buttons">
        <button aria-label={'View ' + job.title} onClick={() => choose(job.jobId, learning)}>View</button>
        <button className="remove" aria-label={'Remove ' + job.title} onClick={() => toggle(job.jobId)}>Remove</button>
      </div>
    </div>)}
    {!saved.length && <p>Save a job to add a learning goal.</p>}
    {saved.length > 0 && <small>Percentages show required skills met. Removing a goal removes its bookmark.</small>}
  </section>;
}

function CourseList({ items, open, completed = false }) {
  return <section>
    <h2>{completed ? 'Completed courses' : 'Course list'}</h2>
    <p>{completed ? 'Reassess these skills when you’re ready.' : 'Recommended for your skill gaps'}</p>
    {items.map(c => <article key={c.courseId}>
      <div className="course">
        <div>
          <h3>{c.title}</h3>
          <small>{c.provider} · {c.resourceType}{c.status === 'planned' && ' · Planned'}</small>
        </div>
        <button className={c.status === 'inProgress' ? 'primary' : ''} onClick={() => open(c)}>
          {completed ? 'Review' : c.status === 'inProgress' ? 'Continue' : 'See course'}
        </button>
      </div>
      <p className="reason">{c.requiredJobs ? 'Required' : 'Preferred'} · {uniqueNames(c.reasons)}</p>
      <p>{c.reasons[0].explanation}</p>
      {c.requiredJobs > 1 && <small>Required by {c.requiredJobs} saved jobs</small>}
    </article>)}
    {!items.length && <p className="empty">No new courses match the current gaps.</p>}
  </section>;
}

function CourseDetail({ course, back, fromHistory, update, history }) {
  const topics = course.reasons ?? course.coverage;
  return <>
    <button className="text" onClick={back}>← Back to {fromHistory ? 'learning history' : 'recommendations'}</button>
    <h1>{course.title}</h1>
    <p>{course.provider} · {course.resourceType}</p>
    <ProgressPanel record={course.record} request={course.request} update={update} history={history}/>
    <section>
      <h2>What you’ll learn</h2>
      {[...new Map(topics.map(r => [r.skillId, r])).values()].map(reason =>
        <article key={reason.skillId}>{reason.name && <h3>{reason.name}</h3>}<p>{reason.explanation}</p></article>)}
      {course.reasons && <h2>Why this course?</h2>}
      {course.reasons?.map(r => <article key={r.jobId + r.skillId}>
        <h3>{r.jobTitle} · {r.priority}</h3>
        <p>{r.name} {r.status === 'missing' ? 'is absent from your profile' : 'is at level ' + r.level}.
          {r.minimumLevel ? ' The target is level ' + r.minimumLevel + '.' : ' Listing the skill is enough.'}</p>
      </article>)}
      <small>Catalogue check · {course.lastCheckedAt.slice(0,10)}</small>
      {new URL(course.url).hostname === 'example.org'
        ? <p>Practice resource · The sample URL is a placeholder.</p>
        : <a href={course.url} target="_blank" rel="noreferrer">Open provider website ↗</a>}
    </section>
  </>;
}

function SkillEditor({ match, update }) {
  return <section>
    <h2>{match.title}</h2>
    <p>{coverage(match.coverage)} · {match.coverage.met} of {match.coverage.total} required skills met</p>
    {['required', 'preferred'].map(group => match[group].map(skill =>
      <div className="skill" key={skill.skillId}>
        <div><h3>{skill.name}</h3><small className={group}>{group} · {skill.minimumLevel ? 'Level ' + skill.minimumLevel : 'Any level'}</small></div>
        <select aria-label={skill.name + ' level'} value={skill.status === 'missing' ? 'missing' : skill.level ?? 'unknown'}
          onChange={e => update(skill, e.target.value)}>
          <option value="missing">Not listed</option><option value="unknown">Undisclosed</option>
          <option value="1">1 · Beginner</option><option value="2">2 · Intermediate</option><option value="3">3 · Advanced</option>
        </select>
      </div>))}
  </section>;
}

function App({ jobs, initial, goals, first, firstInbox, firstApplications }) {
  const [saved, setSaved] = useState(goals);
  const [data, setData] = useState(initial);
  const [page, setPage] = useState(startPage);
  const [inbox, setInbox] = useState(firstInbox);
  const [applications, setApplications] = useState(firstApplications);
  const [target, setTarget] = useState(first);
  const [course, setCourse] = useState(null);
  const [history, setHistory] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  React.useEffect(() => {
    document.title = 'Qualifi · ' + (course?.title ?? page);
  }, [page, course]);
  function go(view) {
    setError('');
    if (view === alerts) return run(async () => {
      setInbox(await fetchInbox({}, true));
      setCourse(null);
      setPage(view);
    });
    if (view === historyPage) return loadHistory();
    setCourse(null);
    setPage(view);
  }
  async function run(action) {
    setBusy(true);
    setError('');
    try { await action(); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  function choose(id, view = page) {
    run(async () => {
      const response = await api(coursePath(id));
      setTarget(id);
      setData(response);
      go(view);
    });
  }
  async function refresh() {
    const all = await api(coursePath('saved'));
    setSaved(all.matches);
    setData(target === 'saved' ? all : await api(coursePath(target)));
  }
  function saveApplication(jobId, id, status) {
    run(async () => {
      const { application } = id
        ? await api('/applications/' + id, 'PATCH', { status })
        : await api('/applications', 'POST', { jobId });
      setApplications(rows => [application, ...rows.filter(row => row.jobId !== jobId)]);
      if (id) setInbox(await fetchInbox());
    });
  }
  function loadHistory(status = '', page = 1) {
    run(async () => {
      const query = new URLSearchParams({ page, limit: 5 });
      if (status) query.set('status', status);
      const result = await api(progressPath + '?' + query);
      setHistory({ ...result, status, page });
      setCourse(null);
      setPage(historyPage);
    });
  }
  function openCourse(item) {
    if (!item.status) return setCourse(item);
    run(async () => {
      const path = progressPath + '/' + item.courseId;
      const { progress } = await api(path);
      if (!progress.course?.isActive) throw new Error('This course is no longer available.');
      setCourse({ ...progress.course, courseId: item.courseId, reasons: item.reasons,
        record: progress, request: { method: 'GET', path } });
    });
  }
  function updateProgress(status) {
    run(async () => {
      const { courseId } = course;
      const request = course.record
        ? { method: 'PATCH', path: progressPath + '/' + courseId, body: { status } }
        : { method: 'POST', path: progressPath, body: { courseId } };
      const { progress } = await api(request.path, request.method, request.body);
      setCourse({ ...course, record: progress, request });
      await refresh();
      if (progress.status === 'completed') setInbox(await fetchInbox());
    });
  }
  function toggle(id) {
    run(async () => {
      if (saved.some(job => job.jobId === id)) await api('/saved-jobs/' + id, 'DELETE');
      else await api('/saved-jobs', 'POST', { jobId: id });
      await refresh();
    });
  }
  const update = (skill, value) => run(async () => {
    await updateSkill(skill, value);
    await refresh();
    setInbox(await fetchInbox({}, true));
  });
  const gaps = data.matches.flatMap(match => [...match.required, ...match.preferred]);
  const display = [...new Map(gaps.filter(s => s.status !== 'met').map(s => [s.skillId, s])).values()];
  const goalsPanel = <Goals saved={saved} go={go} choose={choose} toggle={toggle}/>;
  return <fieldset disabled={busy}>
    <aside>
      <strong>QUALIFI</strong>
      <nav>{links.map(link => <button key={link} aria-current={page === link ? 'page' : undefined}
        onClick={() => go(link)}>{link}
        {link === alerts && inbox.result.unreadCount > 0 && <span className="inbox-badge"
          aria-label={inbox.result.unreadCount + ' unread'}>{inbox.result.unreadCount}</span>}
      </button>)}</nav>
      <small>Practice account<br/>Local MongoDB</small>
    </aside>
    <main>
      <header><b>{course ? 'Course description' : page}</b><span><i>MC</i> Maya Chen</span></header>
      <div className="content">
        {error && <p role="alert">{error}</p>}
        {course ? <CourseDetail course={course} fromHistory={page === historyPage}
          back={() => go(page)} update={updateProgress} history={() => loadHistory()}/> : <>
          {page === 'Documents' && <Documents run={run}/>}
          {page === alerts && <Notifications inbox={inbox} setInbox={setInbox} run={run} choose={choose} go={go}/>}
          {page === historyPage && <LearningHistory results={history} load={loadHistory}
            open={openCourse} browse={() => go(learning)}/>}
          {page === 'Dashboard' && <><h1>Welcome, Maya</h1><p>Review your saved jobs and the skills each role needs.</p>{goalsPanel}</>}
          {page === 'Job listings' && <><h1>Job listings</h1><p>Save a listing for learning goals. Log an application to practise tracking it privately. No application is sent.</p>
            <section className="job-list">{jobs.map(job => <article className="line" key={job._id}>
              <div><h3>{job.title}</h3><p>{job.company} · {job.location} · {job.workMode}</p></div>
              <div className="buttons"><button onClick={() => choose(job._id, matching)}>Match skills</button>
                <button onClick={() => toggle(job._id)}>{saved.some(row => row.jobId === job._id) ? 'Unsave' : 'Save job'}</button>
                <ApplicationControl job={job} record={applications.find(row => row.jobId === job._id)} save={saveApplication}/>
              </div>
            </article>)}</section></>}
          {page === learning && <><h1>Build your next skill</h1><p>Choose a job to see what to practise first.</p>{goalsPanel}</>}
          {page === matching && <><h1>See how your skills match</h1><p>Changes to Maya’s practice profile update the recommendations immediately.</p></>}
          {[learning, matching].includes(page) && <>
            <div className="line selector"><label>Target job
              <select value={target} onChange={e => choose(e.target.value)}>
                <option value="saved">All saved jobs</option>
                {jobs.map(job => <option value={job._id} key={job._id}>{job.title}</option>)}
              </select></label>
              <button className="primary" onClick={() => go(page === learning ? matching : learning)}>
                {page === learning ? 'Update my skills' : 'View courses'}
              </button>
            </div>
            {page === matching ? <>
              {data.matches.map(m => <SkillEditor key={m.jobId} match={m} update={update}/>)}
              {!data.matches.length && <p>Save a job or choose a specific listing to compare skills.</p>}
            </> : <div className="columns">
              <CourseList items={data.recommendations} open={openCourse}/>
              <div>
                <section><h2>Skills to review</h2><p>Based on your selected {target === 'saved' ? 'jobs' : 'job'}</p>
                  {display.map(skill => <div className="skill" key={skill.skillId}><h3>{skill.name}</h3>
                    <span className={'tag ' + skill.status}>{skill.status === 'missing' ? 'Not listed' : skill.status === 'unconfirmed' ? 'Confirm level' : 'Level ' + skill.level + ' → ' + Math.max(...gaps.filter(s => s.skillId === skill.skillId).map(s => s.minimumLevel))}</span>
                  </div>)}
                  {!display.length && <p className="empty">{data.matches.length ? 'You meet all listed skills.' : 'Save a job or choose a listing.'}</p>}
                  {data.unconfirmed.length > 0 && <p>Confirm your level for {uniqueNames(data.unconfirmed)} to check whether you need a course.</p>}
                  {data.uncovered.length > 0 && <p>No active course covers {uniqueNames(data.uncovered)} yet.</p>}
                </section>
                {!!data.completed.length && <CourseList items={data.completed} completed open={openCourse}/>}
              </div>
            </div>}
            <details><summary>Inside the request · GET /api{coursePath(target)}</summary><pre>{JSON.stringify(data, null, 2)}</pre></details>
          </>}
        </>}
      </div>
    </main>
  </fieldset>;
}

const root = createRoot(document.getElementById('root'));
async function start() {
  root.render(<p className="loading">Setting up Maya’s practice profile…</p>);
  const jobs = await startPractice();
  const first = jobs.find(job => job.title === jobTitle)?._id ?? 'saved';
  const [initial, saved, inbox, tracker] = await Promise.all([
    api(coursePath(first)), api(coursePath('saved')), fetchInbox({}, true), api('/applications')
  ]);
  root.render(<App jobs={jobs} initial={initial} first={first} goals={saved.matches}
    firstInbox={inbox} firstApplications={tracker.applications}/>);
}
start().catch(e => root.render(<p className="loading" role="alert">{e.message} Reload to restart the exercise.</p>));
