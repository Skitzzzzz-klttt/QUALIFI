import React, { useEffect, useState } from 'react';
import { ArrowLeft, CalendarDays, ChevronLeft, ChevronRight, Clock3, Eye, LogOut, RefreshCw, Search, Users, X } from 'lucide-react';
import { api } from '../api.js';
import './admin.css';

const limit = 10;
const initial = { q:'', period:'all', sort:'newest', page:1 };
const periods = [
  ['all', 'All registrations', Users],
  ['week', 'Last 7 days', CalendarDays],
  ['day', 'Last 24 hours', Clock3]
];
const date = new Intl.DateTimeFormat('en-GB', { day:'numeric', month:'short', year:'numeric' });
const time = new Intl.DateTimeFormat('en-GB', { hour:'2-digit', minute:'2-digit' });

export default function Admin({ logout, expired, viewerKey }) {
  const [filters, setFilters] = useState(initial);
  const [result, setResult] = useState(null);
  const [pending, setPending] = useState(true);
  const [error, setError] = useState('');
  const [logoutError, setLogoutError] = useState('');
  const { q, period, page, sort } = filters;
  const change = patch => setFilters(prev => ({ ...prev, page:1, ...patch }));
  const reload = () => setFilters(prev => ({ ...prev }));

  useEffect(() => {
    const timer = setInterval(reload, 60000);
    window.addEventListener('focus', reload);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', reload);
    };
  }, []);

  useEffect(() => {
    let active = true;
    setPending(true);
    const timer = setTimeout(async () => {
      try {
        const path = '/admin/accounts?' + new URLSearchParams({ ...filters, limit });
        let data;
        if (viewerKey) {
          const response = await fetch('/api' + path, {
            headers:{ Authorization:'Bearer ' + viewerKey }, credentials:'omit', redirect:'error', cache:'no-store'
          });
          if (!response.ok) throw Object.assign(new Error(), { status:response.status });
          data = await response.json();
        } else data = await api(path);
        if (!active) return;
        setResult(data);
        setError('');
      } catch (err) {
        if (!active) return;
        setResult(null);
        if (err.status === 401) expired();
        else setError(err.status === 403 ? 'This account does not have admin access.' : 'Could not load registrations.');
      } finally {
        if (active) setPending(false);
      }
    }, filters.q ? 220 : 0);
    return () => { active = false; clearTimeout(timer); };
  }, [filters, expired, viewerKey]);

  const first = (page - 1) * limit;
  const total = result?.matched ?? 0;
  return <div className="admin">
    <header>
      <div className="admin-wrap admin-bar">
        <a className="admin-logo" href={viewerKey ? '/' : '#/home'}>QUALIFI</a>
        {viewerKey ? <span>Live team</span> : <a href="#/dashboard"><ArrowLeft size={16}/> Dashboard</a>}
        <button onClick={async () => {
          try { await logout(); } catch { setLogoutError('Sign out failed. Please try again.'); }
        }}>{viewerKey ? 'Lock' : 'Sign out'} <LogOut size={15}/></button>
      </div>
    </header>
    <main className="admin-wrap">
      {logoutError && <p role="alert">{logoutError}</p>}
      <div className="admin-title">
        <div><h1>Account directory</h1>
          <p>{viewerKey ? 'Live registrations from qualifi_team · Updates every minute' :
            'Local practice accounts reset when the server stops.'}</p></div>
        <span><Eye size={16}/> Read only</span>
      </div>
      {error ? <section role="alert">
        <h2>{error}</h2><button disabled={pending} onClick={reload}>Try again</button>
      </section> : <>
        <div className="admin-periods" role="group" aria-label="Filter by registration date">
          {periods.map(([key,label,Icon]) => <button key={key} aria-pressed={period === key}
            onClick={() => change({period:key})}>
            <Icon size={20}/><span>{label}</span>
            <strong>{result?.counts[key === 'all' ? 'total' : key].toLocaleString() ?? '—'}</strong>
          </button>)}
        </div>
        <section className="admin-list" aria-label="Registered accounts">
          <div className="admin-tools">
            <div className="admin-search">
              <Search size={18}/>
              <input type="text" aria-label="Search by name or email" placeholder="Search by name or email"
                autoComplete="off" value={q} maxLength={254} onChange={e => change({q:e.target.value})}/>
              {q && <button aria-label="Clear search" onClick={() => change({q:''})}><X size={17}/></button>}
            </div>
            <select aria-label="Registration order" value={sort} onChange={e => change({sort:e.target.value})}>
              <option value="newest">Newest first</option><option value="oldest">Oldest first</option>
            </select>
            <button onClick={reload} disabled={pending}><RefreshCw size={16}/>Refresh</button>
          </div>
          <div aria-busy={pending}>
            <table aria-label="Accounts by registration date">
              <thead><tr><th>Name</th><th>Email address</th><th>Registered · local time</th></tr></thead>
              <tbody>{result?.accounts.map(({displayName,email,createdAt}) => {
                const when = new Date(createdAt);
                return <tr key={email}>
                  <td><div><span aria-hidden="true">{displayName.trim().split(/\s+/).slice(0,2).map(w => [...w][0]).join('').toUpperCase()}</span>{displayName}</div></td>
                  <td>{email}</td>
                  <td><time dateTime={createdAt}>{date.format(when)} <small>{time.format(when)}</small></time></td>
                </tr>;
              })}</tbody>
            </table>
            {!pending && !total && <div className="admin-empty">
              <h2>No matching accounts</h2><p>Try a different name, email or date range.</p>
              <button onClick={() => change(initial)}>Clear filters</button>
            </div>}
          </div>
          <div className="admin-bottom">
            <span role="status">{pending ? 'Loading registrations…' : total
              ? (first + 1) + '–' + Math.min(first + limit,total) + ' of ' + total + (total === 1 ? ' account' : ' accounts')
              : '0 accounts'}</span>
            <button disabled={pending || page === 1} onClick={() => change({page:page-1})}><ChevronLeft size={16}/>Previous</button>
            <button disabled={pending || first + limit >= total} onClick={() => change({page:page+1})}>Next<ChevronRight size={16}/></button>
          </div>
        </section>
      </>}
    </main>
  </div>;
}
