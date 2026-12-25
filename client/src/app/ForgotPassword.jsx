import React, { useState } from 'react';

export function ForgotPassword() {
  const [message, setMessage] = useState('');

  function submit(event) {
    event.preventDefault();
    setMessage('Password reset is not available yet.');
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

      <form className="form-grid" onSubmit={submit}
        style={{ maxWidth: 450, margin: '40px auto', padding: 16 }}>
        <label className="wide">
          Email Address
          <input type="email" name="email"
            placeholder="you@example.com" required />
        </label>

        <button className="primary wide">Reset Password</button>

        {message && <p className="wide" role="status">{message}</p>}

        <a className="btn wide" href="#/login">Back to Log In</a>
      </form>
    </div>
  );
}