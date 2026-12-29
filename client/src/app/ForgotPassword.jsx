import React, { useState } from 'react';
import { api } from '../api.js';

export function ForgotPassword({ destination = '' }) {
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [step, setStep] = useState('request');
  const [pending, setPending] = useState(false);

  async function requestCode() {
    await api('/auth/forgot-password', 'POST', { email });
    setStep('reset');
    setMessage('If this email is registered, check your inbox and spam folder for a reset code. It expires in 10 minutes.');
  }

  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setMessage('');
    try {
      if (step === 'request') {
        await requestCode();
      } else {
        if (form.get('password') !== form.get('confirm')) {
          setMessage('Passwords do not match.');
          return;
        }
        await api('/auth/reset-password', 'POST', {
          email, code: form.get('code'), password: form.get('password')
        });
        setStep('done');
        setMessage('Password updated. You can now log in.');
      }
    } catch (error) {
      setMessage(error.message);
    } finally {
      setPending(false);
    }
  }

  async function resend() {
    setPending(true);
    setMessage('');
    try { await requestCode(); }
    catch (error) { setMessage(error.message); }
    finally { setPending(false); }
  }

  return (
    <div className="account">
      <div className="account-top">
        <a className="brand" href="#/home">QUALIFI</a>
      </div>

      <div className="account-title">
        <h1>Forgot Password</h1>
        <p>Enter your email to reset your password.</p>
      </div>

      {step !== 'done' && <form className="form-grid" onSubmit={submit}
        style={{ maxWidth: 450, margin: '40px auto', padding: 16 }}>
        {step === 'request' ? <label className="wide">
          Email Address
          <input type="email" name="email"
            placeholder="you@example.com" value={email}
            onChange={event => setEmail(event.target.value)} required maxLength={254} />
        </label> : <>
          <p className="wide">Resetting password for {email}</p>
          <label className="wide">Email code
            <input name="code" inputMode="numeric" autoComplete="one-time-code"
              pattern="[0-9]{6}" maxLength={6} required />
          </label>
          <label className="wide">New password
            <input name="password" type="password" autoComplete="new-password"
              minLength={15} maxLength={128} required />
          </label>
          <label className="wide">Confirm new password
            <input name="confirm" type="password" autoComplete="new-password"
              minLength={15} maxLength={128} required />
          </label>
        </>}
        <button className="primary wide" disabled={pending}>
          {pending ? 'Please wait…' : step === 'request' ? 'Send reset code' : 'Reset password'}
        </button>
        {step === 'reset' && <button type="button" className="wide" disabled={pending} onClick={resend}>Request another code</button>}
      </form>}
      <div className="form-grid" style={{ maxWidth: 450, margin: '0 auto', padding: 16 }}>
        {message && <p className="wide" role="status">{message}</p>}
        {step === 'reset' && <button className="wide" disabled={pending} onClick={() => {
          setStep('request'); setMessage('');
        }}>Change email</button>}
        <a className="btn wide" href={'#/login' + destination}>Back to Log In</a>
      </div>
    </div>
  );
}
