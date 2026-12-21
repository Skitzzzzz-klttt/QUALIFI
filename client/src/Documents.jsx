import React, { useEffect, useRef, useState } from 'react';
import { api } from './api.js';

const kinds = { resume: 'Résumé / CV', portfolio: 'Portfolio', certificate: 'Certificate' };
const options = Object.entries(kinds).map(([value, label]) => <option key={value} value={value}>{label}</option>);
const size = bytes => bytes < 1024 * 1024
  ? Math.ceil(bytes / 1024) + ' KB' : (bytes / (1024 * 1024)).toFixed(1) + ' MiB';

function DocumentRow({ item, change, download }) {
  const [mode, setMode] = useState('view');
  const { originalName, kind, sizeBytes, createdAt } = item;
  function save(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    change(item, body, () => setMode('view'));
  }
  if (mode === 'edit') return <article>
    <form className="line file-edit" onSubmit={save}>
      <label>Filename<input name="originalName" defaultValue={originalName} required maxLength={180}/></label>
      <label>Category<select name="kind" defaultValue={kind}>{options}</select></label>
      <div className="buttons">
        <button className="primary">Save changes</button>
        <button type="button" onClick={() => setMode('view')}>Cancel</button>
      </div>
    </form>
  </article>;
  if (mode === 'delete') return <article className="line">
    <div><h3>Delete {originalName}?</h3><p>This removes the PDF and its record. You can’t undo this.</p></div>
    <div className="buttons">
      <button onClick={() => setMode('view')}>Cancel</button>
      <button className="remove" onClick={() => change(item)}>Confirm delete</button>
    </div>
  </article>;
  return <article className="line">
    <div className="file-info">
      <span className="pdf-icon">PDF</span>
      <div>
        <h3>{originalName}</h3>
        <small>{kinds[kind]} · {size(sizeBytes)} · {new Date(createdAt).toLocaleDateString('en-GB', { dateStyle: 'medium' })}</small>
      </div>
    </div>
    <div className="buttons">
      <button onClick={() => download(item)}>Download</button>
      <button onClick={() => setMode('edit')}>Edit</button>
      <button className="remove" onClick={() => setMode('delete')}>Delete</button>
    </div>
  </article>;
}

export function Documents({ run, practice = true }) {
  const [file, setFile] = useState(null);
  const [kind, setKind] = useState('resume');
  const [list, setList] = useState({ documents: [], page: 1, filter: '' });
  const [receipt, setReceipt] = useState(null);
  const input = useRef(null);

  async function load(filter = '', page = 1) {
    const query = new URLSearchParams({ page, limit: 5 });
    if (filter) query.set('kind', filter);
    const result = await api('/documents?' + query);
    setList({ ...result, page, filter });
  }
  useEffect(() => { run(() => load()); }, []);

  function sample() {
    run(async () => {
      const response = await fetch('/lesson/sample-cv.pdf');
      if (!response.ok) throw new Error('Sample unavailable. Restart the documents lab.');
      input.current.value = '';
      setKind('resume');
      setFile(new File([await response.blob()], 'Maya Chen CV.pdf', { type: 'application/pdf' }));
    });
  }

  function upload(event) {
    event.preventDefault();
    run(async () => {
      if (!file) throw new Error('Choose a practice PDF first.');
      if (file.size > 5 * 1024 * 1024) throw new Error('PDF exceeds 5 MiB.');
      const body = new FormData();
      body.set('kind', kind);
      body.set('file', file);
      const data = await api('/documents', 'POST', body);
      setReceipt({ label: 'Uploaded ' + data.document.originalName, method: 'POST', data });
      input.current.value = '';
      setFile(null);
      await load();
    });
  }

  function change(item, body, done) {
    run(async () => {
      const method = body ? 'PATCH' : 'DELETE';
      const data = await api('/documents/' + item._id, method, body);
      const label = body ? 'Updated ' + data.document.originalName : 'Deleted ' + item.originalName;
      setReceipt({ label, method, id: item._id, data });
      done?.();
      const leavesPage = !body || (list.filter && list.filter !== body.kind);
      const previous = leavesPage && list.documents.length === 1 && !list.hasMore && list.page > 1;
      await load(list.filter, previous ? list.page - 1 : list.page);
    });
  }

  function download(item) {
    run(async () => {
      const blob = await api('/documents/' + item._id + '/download');
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = item.originalName;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    });
  }

  return <div className="documents">
    <h1>My documents</h1>
    <p>Only your signed-in account can access these uploads. Use fictional files during testing.</p>
    <section>
      <div className="line">
        <h2>Add a document</h2>
        {practice && <button className="text" onClick={sample}>Use Maya’s sample CV</button>}
      </div>
      <form className="file-upload" onSubmit={upload}>
        <label>Category<select value={kind} onChange={e => setKind(e.target.value)}>{options}</select></label>
        <div className="picker">
          <input ref={input} type="file" accept=".pdf,application/pdf" hidden
            onChange={e => setFile(e.target.files[0] ?? null)}/>
          <button type="button" onClick={() => input.current.click()}>Choose PDF</button>
          <span>{file ? file.name + ' · ' + size(file.size) : 'One PDF up to 5 MiB'}</span>
        </div>
        <button className="primary" disabled={!file}>Upload PDF</button>
      </form>
      {receipt && <div className="receipt">
        <p role="status">{receipt.label}</p>
        {practice && <details><summary>Inside the request · {receipt.method} /api/documents{receipt.id && '/' + receipt.id}</summary>
          {receipt.method === 'POST' && <p>The browser sends the PDF and category as form data. MongoDB stores the following file details and private ownership information.</p>}
          <pre>{receipt.data ? JSON.stringify(receipt.data, null, 2) : '204 No Content'}</pre>
        </details>}
      </div>}
    </section>
    <section>
      <div className="line">
        <h2>Private files</h2>
        <select aria-label="Filter documents" value={list.filter} onChange={e => run(() => load(e.target.value))}>
          <option value="">All categories</option>{options}
        </select>
      </div>
      {list.documents.map(item => <DocumentRow key={item._id} item={item} change={change} download={download}/>)}
      {!list.documents.length && <div className="file-empty">
        <span className="pdf-icon">PDF</span>
        <h3>{list.filter ? 'No files in this category' : 'Your library is empty'}</h3>
        <p>{list.filter ? 'Try another category.' : practice ? 'Select Maya’s sample CV above, then choose Upload PDF.' : 'Choose a category and a PDF to add your first document.'}</p>
      </div>}
      {(list.hasMore || list.page > 1) && <div className="line paging">
        <button disabled={list.page === 1} onClick={() => run(() => load(list.filter, list.page - 1))}>Previous</button>
        <span>Page {list.page}</span>
        <button disabled={!list.hasMore} onClick={() => run(() => load(list.filter, list.page + 1))}>Next</button>
      </div>}
    </section>
  </div>;
}
