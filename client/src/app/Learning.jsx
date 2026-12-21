import React, { useEffect, useState } from 'react';
import { Eye, Trash2, ExternalLink } from 'lucide-react';
import { api, coursePath } from '../api.js';
import { JobPicker, levels } from './Jobs.jsx';
import { ProgressPanel, LearningHistory } from '../Progress.jsx';

const unique = rows => [...new Set(rows.map(s => s.name))].join(', ');

function useRecommendations(target, run, goalsKey = '') {
  const [data,setData] = useState(null);
  useEffect(() => {
    setData(null);
    if (!target || target === 'history') return;
    run(async () => setData(await api(coursePath(target))));
  }, [target,goalsKey]);
  return data;
}

export function Learning({ id, jobs, saved, progress, update, run }) {
  const goals = jobs.filter(j => saved.some(s => s.jobId === j._id));
  const target = jobs.find(job => job._id === id)?._id ?? (goals.length ? 'saved' : jobs[0]?._id);
  const data = useRecommendations(target,run,target === 'saved' ? goals.map(job => job._id).join(',') : '');
  const completed = progress.filter(row => row.status === 'completed');
  return <>
    <h1>Build your next skill</h1><p>Turn missing skills into a practical learning plan.</p>
    <section className="goals">
      <div className="line"><h2>Your learning goals</h2><a href="#/jobs">Find jobs</a></div>
      {!goals.length && <p>Save a job to add a goal. You can also explore any live role below.</p>}
      {goals.map(job => <div className="goal" key={job._id}>
        <span>{job.title}</span>
        {job.match.coverage.total ? <div className="meter"><strong>{job.match.coverage.percent}%</strong>
          <progress aria-label={job.title + ' required skill coverage'} value={job.match.coverage.met} max={job.match.coverage.total}/></div> : <small>No required skills</small>}
        <div className="buttons"><a className="btn small" aria-label={'View courses for ' + job.title} href={'#/learning/' + job._id}><Eye size={14}/>View</a>
          <button className="remove" aria-label={'Unsave ' + job.title} onClick={() => update(() => api('/saved-jobs/' + job._id,'DELETE'))}><Trash2 size={14}/>Unsave</button></div>
      </div>)}
      {!!goals.length && <small>Each bar shows the required skills you meet. Unsaving removes the job from your bookmarks.</small>}
      {target && <div className="line selector"><label>Target job<JobPicker all={!!goals.length} jobs={jobs} target={target} route="learning"/></label>
        <a href="#/profile">Update my skills</a></div>}
    </section>
    <div className="columns course-columns">
      <section><h2>Course List</h2><p>Recommended for your skill gaps</p>
        {!data && <p className="empty">{target ? 'Loading recommendations…' : 'No active jobs.'}</p>}
        {data?.recommendations.map(c => <article className="course" key={c.courseId}>
          <div><h3>{c.title}</h3><small>{c.provider} · {c.resourceType}</small>
            <p>{unique(c.reasons)}{c.status === 'planned' && ' · Planned'}</p></div>
          <a className={'btn ' + (c.status === 'inProgress' ? 'primary' : '')} href={'#/course/' + c.courseId + '/' + target}>
            {c.status === 'inProgress' ? 'Continue' : 'See course'}</a>
        </article>)}
        {!!data && !data.recommendations.length && <p className="empty">No new courses for this selection.</p>}
        {!!data?.unconfirmed.length && <p className="empty">Confirm your level in {unique(data.unconfirmed)} to check for gaps.</p>}
        {!!data?.uncovered.length && <p className="empty">No active course covers {unique(data.uncovered)} yet.</p>}
      </section>
      <section><h2>Completed courses</h2><p>Reassess your skills when you’re ready.</p>
        {completed.map(row => <article key={row._id} className="line">
          <div><h3>{row.course?.title || 'Unavailable course'}</h3><small>{new Date(row.completedAt).toLocaleDateString('en-GB')}</small></div>
          {row.course?.isActive && <a className="tag completed" href={'#/course/' + row.courseId + '/history'}>Review</a>}
        </article>)}
        {!completed.length && <p className="empty">Your completed courses will appear here.</p>}
        <a href="#/history">View learning history</a>
      </section>
    </div>
  </>;
}

export function Course({ id, source, jobs, progress, skills, update, run, go }) {
  const target = source === 'saved' || jobs.some(j => j._id === source) ? source : 'history';
  const record = progress.find(r => r.courseId === id);
  const data = useRecommendations(target,run);
  const suggestion = data && [...data.recommendations,...data.completed].find(c => c.courseId === id);
  const course = record?.course ?? suggestion;
  if (!course || course.isActive === false) return <p>{!data && target !== 'history' ? 'Loading course…' : 'This recommendation is no longer available.'} <a href="#/learning">Browse courses</a></p>;
  const topics = course.coverage ?? [...new Map(suggestion.reasons.map(s => [s.skillId,s])).values()];
  const status = { planned:'Planned', inProgress:'In progress', completed:'Completed' }[record?.status] ?? 'Not started';
  const change = next => update(() => record ? api('/learning-progress/' + id,'PATCH',{status:next}) : api('/learning-progress','POST',{courseId:id}));
  const sample = new URL(course.url).hostname === 'example.org';
  return <>
    <a className="back" href={target === 'history' ? '#/history' : '#/learning/' + target}>← Back to {target === 'history' ? 'learning history' : 'courses'}</a>
    <div className="course-intro">
      <div><h1>{course.title}</h1><p>{topics[0]?.explanation}</p>
        {sample ? <small>Sample course · The provider link is a placeholder.</small> :
          <a className="btn primary" target="_blank" rel="noreferrer" href={course.url}>Open resource <ExternalLink size={16}/></a>}</div>
      <img src="/photos/course.jpg" alt="A digital design workspace"/>
    </div>
    <div className="stats course-stats">
      {[['Provider',course.provider],['Resource type',course.resourceType],['Skills covered',topics.length],['Your status',status]].map(([key,value]) =>
        <div key={key}><small>{key}</small><strong>{value}</strong></div>)}
    </div>
    <div className="course-topics"><h2>What You’ll Learn</h2>
      {topics.map(topic => <article key={topic.skillId}>
        <h3>{skills.find(s => s._id === topic.skillId)?.name}</h3><p>{topic.explanation}</p>
      </article>)}
      {suggestion && <><h2>Why this course?</h2>{suggestion.reasons.map(reason => <article key={reason.jobId + reason.skillId}>
        <h3>{reason.jobTitle}</h3><p>{reason.name} is {reason.priority}. {reason.status === 'missing' ? 'It’s missing from your profile.' : 'Your level is ' + levels[reason.level] + ' and the target is ' + levels[reason.minimumLevel] + '.'}</p>
      </article>)}</>}
    </div>
    <ProgressPanel record={record} update={change} history={() => go('history')}/>
  </>;
}

export function History({ progress, go }) {
  const [filter,setFilter] = useState({status:'',page:1});
  const {status,page} = filter;
  const rows = progress.filter(r => !status || r.status === status);
  return <LearningHistory results={{status,page,progress:rows.slice((page-1)*5,page*5),hasMore:rows.length>page*5}}
    load={(value,n=1) => setFilter({status:value,page:n})}
    open={row => go('course/' + row.courseId + '/history')} browse={() => go('learning')}/>;
}
