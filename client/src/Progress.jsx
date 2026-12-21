import React from 'react';

const labels = { planned: 'Planned', inProgress: 'In progress', completed: 'Completed' };
const actions = {
  planned: ['Start course', 'inProgress'],
  inProgress: ['Mark complete', 'completed'],
  completed: ['Reopen course', 'inProgress']
};
const formatDate = value => new Date(value).toLocaleDateString('en-GB', { dateStyle: 'medium' });

function Milestones({ record }) {
  if (!record) return <p>Plan this course to keep it in your learning history.</p>;
  return <div className="milestones" role="status">
    <span className={'tag ' + record.status}>{labels[record.status]}</span>
    <small>Planned {formatDate(record.createdAt)}</small>
    {record.startedAt && <small>Started {formatDate(record.startedAt)}</small>}
    {record.completedAt && <small>Completed {formatDate(record.completedAt)}</small>}
  </div>;
}

export function ProgressPanel({ record, update, history, request }) {
  const [label, next] = record ? actions[record.status] : ['Plan course', 'planned'];
  return <section className="tracking">
    <div className="line">
      <h2>My progress</h2>
      <button className="text" onClick={history}>View learning history →</button>
    </div>
    <Milestones record={record}/>
    <div className="line">
      <p>{record?.status === 'completed'
        ? 'Course completed. Update your skill level when you feel ready.'
        : 'Completing a course keeps your self-reported skill level unchanged.'}</p>
      <button className={record?.status === 'completed' ? '' : 'primary'} onClick={() => update(next)}>{label}</button>
    </div>
    {request && <details>
      <summary>Inside the request · {request.method} /api{request.path}</summary>
      {request.body && <pre>{JSON.stringify(request.body, null, 2)}</pre>}
      <p>Server response</p>
      <pre>{JSON.stringify({ progress: record }, null, 2)}</pre>
    </details>}
  </section>;
}

export function LearningHistory({ results, load, open, browse }) {
  const { progress, hasMore, status, page } = results;
  return <>
    <h1>My learning history</h1>
    <p>Keep track of your courses across all jobs, even after your skill gaps change.</p>
    <section>
      <div className="line">
        <label>Course status <select value={status} onChange={e => load(e.target.value)}>
          <option value="">All courses</option>
          {Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <button className="text" onClick={browse}>Browse recommendations →</button>
      </div>
      {progress.map(row => <article className="course" key={row.courseId}>
        <div>
          <h3>{row.course?.title ?? 'Unavailable course'}</h3>
          {row.course && <small>{row.course.provider} · {row.course.resourceType}</small>}
          <Milestones record={row}/>
        </div>
        {row.course?.isActive
          ? <button onClick={() => open(row)}>{row.status === 'inProgress' ? 'Continue' : row.status === 'completed' ? 'Review' : 'See course'}</button>
          : <span className="tag">Unavailable</span>}
      </article>)}
      {!progress.length && <p className="empty">{status ? 'No courses with this status.' : 'Plan a recommended course to see it here.'}</p>}
      {(page > 1 || hasMore) && <div className="line paging">
        <button disabled={page === 1} onClick={() => load(status, page - 1)}>Previous</button>
        <span>Page {page}</span>
        <button disabled={!hasMore} onClick={() => load(status, page + 1)}>Next</button>
      </div>}
    </section>
  </>;
}
