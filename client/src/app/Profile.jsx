import React, { useRef, useState } from 'react';
import { UploadCloud, Plus, X } from 'lucide-react';
import { api } from '../api.js';

function Levels() {
  return <><option value="">Undisclosed</option><option value="1">Beginner</option>
    <option value="2">Intermediate</option><option value="3">Advanced</option></>;
}

function Upload({ run }) {
  const input = useRef(null);
  const [file,setFile] = useState(null);
  const [message,setMessage] = useState('');
  function pick(next) { setFile(next); setMessage(''); }
  function upload() {
    run(async () => {
      if (!file || !/\.pdf$/i.test(file.name) || file.size > 5242880) throw new Error('Choose one PDF up to 5 MiB.');
      const body = new FormData();
      body.set('kind','resume');
      body.set('file',file);
      await api('/documents','POST',body);
      setMessage(file.name + ' uploaded.');
      setFile(null);
      input.current.value = '';
    });
  }
  return <section>
    <h2>CV &amp; portfolio</h2>
    <input type="file" accept=".pdf,application/pdf" ref={input} hidden onChange={e => pick(e.target.files[0])}/>
    <button type="button" className="drop" onClick={() => input.current.click()} onDragOver={e => e.preventDefault()}
      onDrop={e => { e.preventDefault(); pick(e.dataTransfer.files[0]); }}>
      <UploadCloud/>{file?.name || 'Drop a CV here or choose a file'}<small>PDF up to 5 MiB · Use fictional files for testing</small>
    </button>
    <div className="actions"><button disabled={!file} type="button" className="primary" onClick={upload}>Upload CV</button>
      <a href="#/documents" className="btn">Manage documents</a></div>
    {message && <p role="status">{message}</p>}
  </section>;
}

export function Profile({ profile, skills, run, update, logout }) {
  const [qualifications,setQualifications] = useState(profile.qualifications);
  const [draft,setDraft] = useState(profile.skills);
  const [chosen,setChosen] = useState('');
  const [level,setLevel] = useState('1');
  const [message,setMessage] = useState('');
  const available = skills.filter(skill => !draft.some(s => s.skillId === skill._id));
  const pendingSkills = chosen ? [...draft,{skillId:chosen,level:Number(level) || null}] : draft;
  const name = id => skills.find(s => s._id === id)?.name ?? 'Unavailable skill';
  function changeQualification(i,patch) {
    setQualifications(rows => rows.map((item,index) => i === index ? { ...item,...patch } : item));
  }
  function submit(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const value = key => fields.get(key).trim() || null;
    const data = {
      displayName:value('displayName'), location:value('location'), careerGoal:value('careerGoal'),
      experienceMonths:value('experienceMonths') === null ? null : Number(value('experienceMonths')),
      portfolioUrl:value('portfolioUrl'), qualifications
    };
    setMessage('');
    update(async () => {
      await api('/profile','PATCH',data);
      for (const row of profile.skills) {
        if (!pendingSkills.some(s => s.skillId === row.skillId)) await api('/profile/skills/' + row.skillId,'DELETE');
      }
      for (const row of pendingSkills) {
        const old = profile.skills.find(s => s.skillId === row.skillId);
        if (!old) await api('/profile/skills','POST',row);
        else if (old.level !== row.level) await api('/profile/skills/' + row.skillId,'PATCH',{ level:row.level });
      }
    },true,() => {
      setDraft(pendingSkills);
      setChosen('');
      setMessage('Profile saved. Your job matches are up to date.');
    });
  }
  return <>
    <h1>My Profile</h1><p>Keep your qualifications, skills and career goals up to date.</p>
    <form onSubmit={submit} onChange={() => setMessage('')} className="profile-form">
      <div className="profile-grid">
        <section><h2>Personal information</h2>
          <div className="form-grid">
            <label>Full name<input name="displayName" defaultValue={profile.displayName} required maxLength={100}/></label>
            <label>Career goal<input name="careerGoal" defaultValue={profile.careerGoal} placeholder="Junior developer" maxLength={150}/></label>
            <label>Location<input name="location" defaultValue={profile.location} placeholder="City, country" maxLength={120}/></label>
            <label>Portfolio URL<input name="portfolioUrl" type="url" pattern="https://.+" defaultValue={profile.portfolioUrl} placeholder="https://…" title="Use an HTTPS address"/></label>
          </div>
        </section>
        <Upload run={run}/>
      </div>
      <div className="profile-grid lower">
        <section><h2>Skills</h2>
          <p>Choose the level you can demonstrate.</p>
          <div className="skill-list">{draft.map(row => <div className="skill-edit" key={row.skillId}>
            <label><span>{name(row.skillId)}</span><select value={row.level ?? ''} aria-label={name(row.skillId) + ' level'}
              onChange={e => setDraft(draft.map(s => s === row ? { ...s, level:Number(e.target.value) || null } : s))}><Levels/></select></label>
            <button type="button" aria-label={'Remove ' + name(row.skillId)} onClick={() => {setMessage('');setDraft(draft.filter(s => s !== row));}}><X size={15}/></button>
          </div>)}</div>
          {!!available.length && <div className="add-skill actions">
            <select aria-label="Choose a skill" value={chosen} onChange={e => setChosen(e.target.value)}>
              <option value="">Choose skill</option>{available.map(s => <option key={s._id} value={s._id}>{s.name}</option>)}</select>
            <select aria-label="Skill level" value={level} onChange={e => setLevel(e.target.value)}><Levels/></select>
            <button type="button" className="primary" disabled={!chosen} onClick={() => {
              setDraft(pendingSkills);setChosen('');setMessage('');
            }}><Plus size={15}/>Add skill</button>
          </div>}
        </section>
        <section>
          <h2>Experience &amp; qualifications</h2>
          <label className="field">Experience in months<input type="number" name="experienceMonths" min="0" max="1200" step="1"
            defaultValue={profile.experienceMonths ?? ''} placeholder="Leave blank if undisclosed"/></label>
          {qualifications.map((item,i) => <div key={i} className="qualification">
            <select aria-label="Qualification type" value={item.kind} onChange={e => changeQualification(i,{kind:e.target.value})}>
              <option value="degree">Degree</option><option value="certification">Certification</option></select>
            <input value={item.title} aria-label="Qualification title" onChange={e => changeQualification(i,{title:e.target.value})}
              placeholder="Qualification title" required maxLength={160}/>
            <button type="button" aria-label="Remove qualification" onClick={() => {setQualifications(qualifications.filter((_,n) => n !== i));setMessage('');}}><X size={16}/></button>
          </div>)}
          <button type="button" className="text" onClick={() => {setQualifications([...qualifications,{kind:'degree',title:''}]);setMessage('');}}>
            <Plus size={16}/>Add qualification</button>
        </section>
      </div>
      <div className="actions profile-actions"><button className="primary">Save changes</button>
        <a href="#/dashboard" className="btn">Cancel</a>
        <span role="status">{message}</span>
      </div>
    </form>
    <button className="text" onClick={logout}>Sign out</button>
  </>;
}
