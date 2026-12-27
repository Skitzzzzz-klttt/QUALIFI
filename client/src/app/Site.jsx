import React, { lazy, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Bell, UserRound, Menu, X } from 'lucide-react';
import '@fontsource/poppins/latin-400.css';
import '@fontsource/poppins/latin-500.css';
import '@fontsource/poppins/latin-600.css';
import '@fontsource/poppins/latin-700.css';
import { api } from '../api.js';
import { Documents } from '../Documents.jsx';
import { Notifications, fetchInbox } from '../Notifications.jsx';
import { Public } from './Public.jsx';
import { Dashboard, Jobs, Applications, Matching } from './Jobs.jsx';
import { Profile } from './Profile.jsx';
import { Learning, History, Course } from './Learning.jsx';
import '../style.css';
import './public.css';
import './workspace.css';

const pages = {
  dashboard:'Dashboard', jobs:'Job listings', learning:'Learning and courses', matching:'Skill matching',
  saved:'Saved jobs', applications:'Applications', history:'Learning history', documents:'Documents',
  profile:'My profile', notifications:'Notifications', course:'Course description'
};
const sections = ['dashboard','jobs','learning','matching','saved','applications','history','documents'];
const publicTitles = {
  home:'Job matching and skill development', about:'About', contact:'Contact',
  login:'Log in', signup:'Sign up', 'forgot-password':'Forgot password'
};
const screens = { dashboard:Dashboard, jobs:Jobs, learning:Learning, matching:Matching, saved:Jobs,
  applications:Applications, history:History, profile:Profile, course:Course, documents:Documents, notifications:Notifications };
const go = route => { window.location.hash = '/' + route; };
const routeByName = label => Object.keys(pages).find(key => pages[key] === label);
const local = window.location.hostname === '127.0.0.1' && window.location.port === '4100';
const Admin = lazy(() => import('./Admin.jsx'));
if (local) pages.admin = 'Admin panel';
const parseRoute = () => location.hash.slice(2).split('/');

async function collect(path, field) {
  const rows = [];
  for (let page = 1; ; page++) {
    const response = await api(path + '?page=' + page + '&limit=50');
    rows.push(...response[field]);
    if (!response.hasMore) return rows;
  }
}

function Workspace({ route, logout, expired, isAdmin }) {
  const [page,id,source] = route;
  const [data,setData] = useState(null);
  const [inbox,setInbox] = useState(null);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [menu,setMenu] = useState(false);
  const Screen = screens[page];
  async function run(action) {
    setError('');
    setBusy(true);
    try { await action(); }
    catch (e) {
      if (e.status === 401) expired();
      else { setError(e.message); window.scrollTo(0,0); }
    } finally { setBusy(false); }
  }
  async function refresh(sync = false) {
    const [{ profile }, { skills }, jobs, saved, applications, progress, next] = await Promise.all([
      api('/profile'), api('/skills'), collect('/opportunities','jobs'), collect('/saved-jobs','savedJobs'),
      collect('/applications','applications'), collect('/learning-progress','progress'), fetchInbox({}, sync)
    ]);
    setData({ profile, skills, jobs, saved, applications, progress });
    setInbox(next);
  }
  useEffect(() => { run(() => refresh(true)); }, []);
  useEffect(() => {
    setMenu(false);
    setError('');
    if (page === 'notifications' && data) run(async () => setInbox(await fetchInbox({}, true)));
  }, [page,id,source]);
  if (!data) return <div className="loading">{error ? <><p role="alert">{error}</p>
    <button onClick={() => run(() => refresh(true))}>Try again</button> <button onClick={logout}>Sign out</button></> : 'Loading your account…'}</div>;
  const { profile } = data;
  const update = (action, sync = false, done) => run(async () => {
    await action();
    await refresh(sync);
    done?.();
  });
  const unread = inbox.result.unreadCount;
  return <fieldset className="workspace" disabled={busy} aria-busy={busy}>
    <aside className={menu ? 'expanded' : ''} onKeyDown={event => {
      if (menu && event.key === 'Escape') {
        setMenu(false);
        event.currentTarget.querySelector('.hamburger').focus();
      }
    }}>
      <a href="#/home" className="brand">QUALIFI</a>
      <button className="hamburger" aria-label={menu ? 'Close navigation' : 'Open navigation'} aria-expanded={menu} aria-controls="workspace-links"
        onClick={() => setMenu(!menu)}>{menu ? <X/> : <Menu/>}</button>
      <nav id="workspace-links" aria-label="Main" onClick={() => setMenu(false)}>
        {sections.map(key => <a key={key} href={'#/' + key} aria-current={page === key ? 'page' :
          page === 'course' && key === (source === 'history' ? 'history' : 'learning') ? 'location' : undefined}>{pages[key]}</a>)}
      </nav>
      <div className="side-end" onClick={() => setMenu(false)}>
        {isAdmin && <a href="#/admin">Admin panel</a>}
        <a href="#/contact">Help &amp; support</a>
        <div><a href="#/profile">My profile</a> · <button onClick={() => run(logout)}>Sign out</button></div>
      </div>
    </aside>
    <main>
      <header><b>{pages[page]}</b><div className="account-links">
        <a href="#/notifications" aria-label={'Notifications, ' + unread + ' unread'}><Bell size={17}/><span>Notifications</span> ({unread})</a>
        <a href="#/profile" aria-label={'My account, ' + profile.displayName}><UserRound size={17}/><span>My account</span></a>
      </div></header>
      <div className="content">
        {error && <p role="alert" className="warning">{error}</p>}
        <Screen key={route.join('/')} {...data} id={id} source={source} page={page} update={update} run={run}
          inbox={inbox} setInbox={setInbox} practice={false} logout={() => run(logout)}
          choose={(jobId,label) => go(routeByName(label) + '/' + jobId)}
          go={label => go(routeByName(label) ?? label)}/>
      </div>
    </main>
  </fieldset>;
}

function Site() {
  const [route,setRoute] = useState(parseRoute);
  const [member,setMember] = useState(undefined);
  const [error,setError] = useState('');
  useEffect(() => {
    function navigate() {
      setRoute(parseRoute());
      window.scrollTo(0,0);
    }
    window.addEventListener('hashchange',navigate);
    api('/auth/me').then(({profile}) => setMember(profile)).catch(e => {
      if (e.status === 401) setMember(null);
      else setError(e.message);
    });
    return () => window.removeEventListener('hashchange',navigate);
  }, []);
  const [requested, ...rest] = route;
  const privatePage = Object.hasOwn(pages,requested);
  const auth = ['signup','login','forgot-password'].includes(requested);
  const page = privatePage ? (member ? requested : 'login') :
    auth && member ? 'dashboard' :
    Object.hasOwn(publicTitles,requested) ? requested :
    member ? 'dashboard' : 'home';
  useEffect(() => {
    document.title = 'Qualifi · ' + (pages[page] ?? publicTitles[page]);
  },[page]);
  if (error) return <div className="loading"><p role="alert">{error}</p><button onClick={() => location.reload()}>Retry</button></div>;
  if (member === undefined) return <p className="loading">Opening QUALIFI…</p>;
  if (Object.hasOwn(screens,page) || page === 'admin') {
    const logout = async () => { await api('/auth/logout','POST',{}); go('home'); setMember(null); };
    if (page === 'admin') return <Suspense fallback={<p className="loading">Opening admin panel…</p>}>
      <Admin logout={logout} expired={() => setMember(null)} />
    </Suspense>;
    return <Workspace key={member.id} route={[page, ...rest]} logout={logout}
      isAdmin={local && member.isAdmin} expired={() => setMember(null)}/>;
  }
  const intended = privatePage ? route.join('/') : rest.join('/');
  const destination = Object.hasOwn(pages,intended.split('/')[0]) ? '/' + intended : '';
  return <Public page={page} member={member} local={local} destination={destination}
    finish={user => { setMember(user); go(destination ? destination.slice(1) : 'dashboard'); }}/>;
}

createRoot(document.getElementById('root')).render(<Site/>);
