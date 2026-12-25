// The lesson bundle is separate so normal visits never create practice accounts.
if (import.meta.env.MODE === 'viewer') import('./app/TeamViewer.jsx');
else if (import.meta.env.MODE === 'app' || import.meta.env.DEV) import('./app/Site.jsx');
else import('./main.jsx');
