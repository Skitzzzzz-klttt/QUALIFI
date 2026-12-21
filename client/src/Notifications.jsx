import React, { useState } from 'react';
import { api } from './api.js';

const labels = { newJob: 'Job match', applicationUpdate: 'Application', milestone: 'Learning' };
const statuses = {
  applied: 'Applied', underReview: 'Under review', interview: 'Interview',
  offered: 'Offered', accepted: 'Accepted', rejected: 'Rejected', withdrawn: 'Withdrawn'
};

export async function fetchInbox({ type = '', unread = '', page = 1 } = {}, sync = false) {
  if (sync) await api('/notifications/sync', 'POST', {});
  const query = new URLSearchParams({ limit: 5, page });
  if (type) query.set('type', type);
  if (unread) query.set('unread', unread);
  const path = '/notifications?' + query;
  const result = await api(path);
  return { type, unread, page, path, result };
}

export function ApplicationControl({ job, record, save }) {
  if (!record) return <button onClick={() => save(job._id)}>Log application</button>;
  return <label className="app-status">Application
    <select aria-label={'Application status for ' + job.title} value={record.status}
      onChange={event => save(job._id, record._id, event.target.value)}>
      {Object.entries(statuses).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
    </select>
  </label>;
}

function Target({ detail, choose, go }) {
  const { notification, target } = detail;
  if (!target) return <p>This item is no longer available.</p>;
  if (notification.type === 'newJob') return <>
    <p>{target.location} · {target.workMode} · Check the current requirements before applying.</p>
    <button className="text" onClick={() => choose(target._id, 'Skill matching')}>Compare my skills →</button>
  </>;
  if (notification.type === 'applicationUpdate') return <>
    <p>Current tracker status · {statuses[target.status]}</p>
    <button className="text" onClick={() => go('Job listings')}>View job listings →</button>
  </>;
  return <>
    <p>Current course status · {target.status === 'inProgress' ? 'In progress' : target.status}</p>
    <button className="text" onClick={() => go('Learning history')}>View learning history →</button>
  </>;
}

export function Notifications({ inbox, setInbox, run, choose, go, practice = true }) {
  const { type, unread, page, result, path } = inbox;
  const { notifications, hasMore, unreadCount } = result;
  const [detail, setDetail] = useState(null);
  const [notice, setNotice] = useState('');
  const filters = { type, unread };

  function load(changes, sync = false) {
    run(async () => {
      const next = await fetchInbox({ ...filters, ...changes }, sync);
      setInbox(next);
      setDetail(null);
      setNotice(sync ? 'Checked live job listings for new skill matches.' : '');
    });
  }
  function mark(id) {
    run(async () => {
      const endpoint = id ? '/' + id + '/read' : '/read-all';
      const response = await api('/notifications' + endpoint, 'PATCH', {});
      const nextPage = !id || unread === 'true' ? 1 : page;
      setInbox(await fetchInbox({ ...filters, page: nextPage }));
      setDetail(null);
      setNotice(id ? 'Marked as read.' : 'Marked ' + response.marked + ' as read across all categories.');
    });
  }
  function toggle(id) {
    if (detail?.notification._id === id) return setDetail(null);
    run(async () => setDetail(await api('/notifications/' + id)));
  }

  return <div className="inbox">
    <div className="line">
      <h1>Notifications</h1>
      <button className="primary" onClick={() => load({}, true)}>Check for matches</button>
    </div>
    <p>Get a job alert when you meet every required skill on a live listing.</p>
    <section>
      <div className="line">
        <h2>Inbox <span className="tag">{unreadCount} unread</span></h2>
        <button className="text" disabled={!unreadCount} onClick={() => mark()}>Mark all as read</button>
      </div>
      <div className="inbox-filters">
        <select aria-label="Notification type" value={type} onChange={e => load({ type: e.target.value })}>
          <option value="">All categories</option>
          {Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <select aria-label="Read status" value={unread} onChange={e => load({ unread: e.target.value })}>
          <option value="">All messages</option>
          <option value="true">Unread</option>
          <option value="false">Read</option>
        </select>
      </div>
      {notice && <p className="notice" role="status">{notice}</p>}
      {notifications.map(row => {
        const expanded = detail?.notification._id === row._id;
        return <article key={row._id} className={row.readAt ? 'read' : 'unread'}>
          <div className="line">
            <div>
              <div className="event-label">
                <span className={'tag ' + row.type}>{labels[row.type]}</span>
                <small>{new Date(row.createdAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</small>
                <small>{row.readAt ? 'Read' : 'Unread'}</small>
              </div>
              <h3>{row.message}</h3>
            </div>
            <div className="buttons">
              <button aria-expanded={expanded} onClick={() => toggle(row._id)}>{expanded ? 'Hide details' : 'Details'}</button>
              {!row.readAt && <button className="primary" onClick={() => mark(row._id)}>Mark as read</button>}
            </div>
          </div>
          {expanded && <div className="event-target"><Target detail={detail} choose={choose} go={go}/></div>}
        </article>;
      })}
      {!notifications.length && <p className="empty">{type || unread ? 'No notifications match these filters.' : 'No alerts yet. Log a status change or finish a course to see one here.'}</p>}
      {(page > 1 || hasMore) && <div className="line paging">
        <button disabled={page === 1} onClick={() => load({ page: page - 1 })}>Previous</button>
        <span>Page {page}</span>
        <button disabled={!hasMore} onClick={() => load({ page: page + 1 })}>Next</button>
      </div>}
    </section>
    <div className="line practice-links">
      <button className="text" onClick={() => go('Job listings')}>{practice ? 'Track a practice application' : 'Explore jobs'} →</button>
      <button className="text" onClick={() => go('Learning and courses')}>Explore courses →</button>
    </div>
    {practice && <details><summary>Inside the request · GET /api{path}</summary><pre>{JSON.stringify(result, null, 2)}</pre></details>}
  </div>;
}
