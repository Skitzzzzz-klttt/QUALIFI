# Password recovery

The login page links to the password recovery form. The server emails a six-digit
code to the registered address. The user enters the code and a new password.
The server validates the code and updates the password hash in MongoDB.

## Configure email

Choose [Gmail SMTP on your laptop or Gmail API on free Render](gmail.md). The
Windows launcher prompts for credentials and supplies a temporary reset secret.
For the alternative Resend provider, create a sending-only API key and verify your
sender domain with Resend. Add the following values to your private
`server/.env` for local testing, or to the hosting environment's secret settings.
Use your own values. Never commit the file or share the secrets.

```dotenv
PASSWORD_RESET_SECRET=replace-with-a-random-secret
RESEND_API_KEY=replace-with-your-sending-key
RESET_EMAIL_FROM=QUALIFI <security@your-verified-domain.example>
```

Generate a random secret with this PowerShell command and copy the result into
the secret setting. Use a distinct secret for each environment.

```powershell
node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"
```

The secret must contain at least 32 characters. The shared app checks the chosen
provider settings at startup. The local app uses a
disposable database. If configured with real email delivery, it can send real
emails, so use an address you control for testing.

From the repository root, run

```powershell
npm.cmd --prefix server run app:local
```

Register and verify a test account, log in, log out, then use Forgot password on the login screen.
Check the registered inbox and enter the code and a new password of 15–128
characters. Restarting the local app clears its practice accounts.

## Security and limitations

- Codes use the operating system's cryptographic random generator. MongoDB
  stores a keyed digest of the code, with a ten-minute window and five guesses.
- Resends are limited to once per minute per address. Resending does not
  replenish the guess limit. After five failed guesses, wait for the window to end.
- A successful code is consumed once. Changing the password invalidates existing
  applicant sessions on their next authenticated request.
- The request response is the same for registered and unregistered addresses.
  Delivery errors are logged without the address or code.
- IP limits use the server's in-memory rate limiter. For multiple server
  instances, configure a shared rate-limit store and deployment-level abuse
  protection. The per-address challenge limits are stored in MongoDB.
- [Email verification](email-verification.md) and recovery use separate codes.
  Resetting a password does not verify an unverified account.
- Test real delivery and monitor provider failures before deploying. Use HTTPS
  for hosted deployments and keep secrets in the hosting environment.

## Code map

- `client/src/app/ForgotPassword.jsx` manages the form and sends requests.
- `server/auth/routes.mjs` validates requests and updates the account.
- `server/auth/passwordReset.mjs` creates, stores and checks codes.
- `server/auth/accountMail.mjs` delivers messages through the selected mail provider.
- `server/auth/accounts.mjs` reads and updates MongoDB accounts.
- `server/auth/password.mjs` hashes passwords using scrypt.
- `server/integration/password-reset-api.mjs` tests recovery against disposable MongoDB.
