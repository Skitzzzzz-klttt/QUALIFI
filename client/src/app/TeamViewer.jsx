import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/poppins/latin-400.css';
import '@fontsource/poppins/latin-500.css';
import '@fontsource/poppins/latin-600.css';
import '@fontsource/poppins/latin-700.css';
import '../style.css';
import './public.css';
import Admin from './Admin.jsx';

function TeamViewer() {
  const [key, setKey] = useState('');
  const [error, setError] = useState('');
  function lock() { setKey(''); }
  useEffect(() => {
    if (!key) return;
    const timeout = setTimeout(lock, 30 * 60 * 1000);
    window.addEventListener('pagehide',lock);
    return () => {
      clearTimeout(timeout);
      window.removeEventListener('pagehide',lock);
    };
  }, [key]);
  if (key) return <Admin viewerKey={key} logout={lock} expired={() => {
    lock();
    setError('Check the local key. Restart the viewer if the key has expired.');
  }}/>;
  return <div className="admin">
    <header><div className="admin-wrap admin-bar"><a className="admin-logo" href="/">QUALIFI</a>Live team</div></header>
    <main className="admin-wrap">
      <section className="viewer-login">
        <h1>Team registrations</h1>
        <p>This viewer has read-only access to the live QUALIFI directory.</p>
        <form autoComplete="off" onSubmit={event => {
          event.preventDefault();
          const value = event.currentTarget.elements.access.value.trim();
          if (!value) return;
          setError('');
          setKey(value);
        }}>
          <label>Local access key
            <input name="access" type="password" required maxLength={64} autoComplete="off" aria-describedby="key-help"/>
          </label>
          <p id="key-help">Use the temporary key printed in PowerShell. Keep your Atlas password in PowerShell only.</p>
          {error && <p role="alert">{error}</p>}
          <button className="primary">Open directory</button>
        </form>
      </section>
    </main>
  </div>;
}

document.title = 'QUALIFI · Team registrations';
createRoot(document.getElementById('root')).render(<TeamViewer/>);
