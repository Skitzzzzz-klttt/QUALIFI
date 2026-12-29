import nodemailer from 'nodemailer';

// One plain mailbox, never a formatted list of recipients.
export const validMailbox = value => typeof value === 'string' && value.length <= 254 &&
  /^[^\s@<>,;:"()[\]\\]+@[a-zA-Z0-9.-]+\.[a-zA-Z0-9-]+$/.test(value);

export function mailSettings(env, { hosted = false } = {}) {
  const provider = env.EMAIL_PROVIDER?.trim() || 'resend';
  const required = key => {
    const value = env[key]?.trim();
    if (!value) throw new Error('Set ' + key + ' for ' + provider + '.');
    return value;
  };
  if (provider === 'resend') {
    const apiKey = required('RESEND_API_KEY');
    const from = required('RESET_EMAIL_FROM');
    if (!validMailbox(from.match(/^[^<>\r\n]*<([^<>]+)>$/)?.[1] ?? from)) {
      throw new Error('Set RESET_EMAIL_FROM to a verified sender address.');
    }
    return { provider, apiKey, from };
  }
  if (!['gmail-api','gmail-smtp'].includes(provider)) throw new Error('Unknown EMAIL_PROVIDER.');
  const user = required('GMAIL_USER');
  if (!validMailbox(user)) throw new Error('Set GMAIL_USER to the sending mailbox.');
  const from = { name:'QUALIFI', address:user };
  if (provider === 'gmail-smtp') {
    if (hosted) throw new Error('Use gmail-api for the hosted team app. Free Render blocks SMTP.');
    const pass = required('GMAIL_APP_PASSWORD').replaceAll(' ', '');
    if (!/^[a-zA-Z0-9]{16}$/.test(pass)) throw new Error('Use a 16-character GMAIL_APP_PASSWORD.');
    return { provider, from, auth: { user, pass } };
  }
  return { provider, from, oauth: {
    client_id: required('GOOGLE_CLIENT_ID'), client_secret: required('GOOGLE_CLIENT_SECRET'),
    refresh_token: required('GOOGLE_REFRESH_TOKEN'), grant_type:'refresh_token'
  }};
}

async function post(url, body, headers) {
  const response = await fetch(url, { method:'POST', body, headers, redirect:'error', signal:AbortSignal.timeout(10000) });
  if (!response.ok) {
    const error = new Error('Mail provider rejected the request.');
    error.providerStatus = response.status;
    throw error;
  }
  return response;
}

function sendJson(url, payload, token) {
  return post(url, JSON.stringify(payload), {
    Authorization:'Bearer ' + token, 'Content-Type':'application/json'
  });
}

function transport({ provider, auth, oauth, apiKey }) {
  if (provider === 'resend') {
    return mail => sendJson('https://api.resend.com/emails', { ...mail, to:[mail.to] }, apiKey);
  }
  if (provider === 'gmail-smtp') {
    const smtp = nodemailer.createTransport({
      host:'smtp.gmail.com', port:465, secure:true, auth,
      connectionTimeout:10000, greetingTimeout:10000, socketTimeout:15000
    });
    return mail => smtp.sendMail(mail);
  }
  // Gmail's HTTPS endpoint accepts a complete MIME message. No SMTP connection here.
  const mime = nodemailer.createTransport({ streamTransport:true, buffer:true, newline:'windows' });
  let accessToken, renewAt = 0;
  return async mail => {
    if (Date.now() >= renewAt) {
      const response = await post('https://oauth2.googleapis.com/token', new URLSearchParams(oauth));
      const token = await response.json();
      if (!token.access_token) throw new Error('Google did not return an access token.');
      accessToken = token.access_token;
      renewAt = Date.now() + Math.max(0, (Number(token.expires_in) || 0) - 60) * 1000;
    }
    const { message } = await mime.sendMail(mail);
    try {
      const response = await sendJson('https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
        { raw:message.toString('base64url') }, accessToken);
      const result = await response.json().catch(() => null);
      if (typeof result?.id !== 'string' || !result.id.trim()) {
        throw Object.assign(new Error('Gmail did not confirm sending.'), {code:'GMAIL_NO_MESSAGE_ID'});
      }
    } catch (error) {
      if (error.providerStatus === 401) renewAt = 0;
      throw error;
    }
  };
}

export function accountMailer(env) {
  // Existing Resend configurations work without selecting a provider.
  if (!env.EMAIL_PROVIDER?.trim() && !env.RESEND_API_KEY && !env.RESET_EMAIL_FROM) return undefined;
  const settings = mailSettings(env);
  if (!(env.PASSWORD_RESET_SECRET?.trim().length >= 32)) {
    throw new Error('Set PASSWORD_RESET_SECRET to at least 32 characters.');
  }
  const send = transport(settings);
  return async (email,code,purpose) => {
    if (!validMailbox(email)) throw new Error('Expected a single recipient.');
    const verify = purpose === 'verify';
    await send({
      from:settings.from, to:email,
      subject:verify ? 'Verify your QUALIFI email' : 'Your QUALIFI password reset code',
      text:'Your QUALIFI ' + (verify ? 'email verification' : 'password reset') +
        ' code is ' + code + '. It expires within 10 minutes. If you did not request it, ignore this email.'
    });
  };
}
