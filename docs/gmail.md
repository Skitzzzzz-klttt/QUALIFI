# QUALIFI email setup

Both verification and password recovery use the same server settings. Only the sender needs to set up Gmail. Applicants enter codes in QUALIFI. They never need a Google app password or a Google Cloud project.

## Test on Windows

Use a dedicated test mailbox. Install the dependencies with `npm.cmd --prefix server ci` from the repository root after pulling the changes. Stop any local app using the same dependencies before reinstalling.

1. For SMTP, check [2-Step Verification](https://myaccount.google.com/signinoptions/two-step-verification) and create a [Google app password](https://myaccount.google.com/apppasswords) named **QUALIFI Local**. If Google says the setting is unavailable, see [Google's restrictions](https://support.google.com/accounts/answer/185833). Keep account protections enabled. The API option below works independently of app passwords, subject to your organization's policy.
2. Double-click **Test QUALIFI Gmail.cmd**. Enter the sender, then your own test inbox. Press Enter at the inbox prompt to use the sender's inbox. Paste only the generated 16-character app password when asked. The password is hidden.
3. Enter the verification code from the first message. After sign-in succeeds, enter the password recovery code from the second message. Success requires the new password to work and both the previous password and previous session to fail.

The launcher uses temporary MongoDB on a random local port. It generates its own test credentials, discards the account on exit and writes only a status message to the ignored `server/gmail-check.log`. The test cannot change your Google password or your live QUALIFI account.

Run these from PowerShell in the project root.

| Command | Purpose |
| --- | --- |
| `& '.\Test QUALIFI Gmail.cmd' -Offline` | Exercise the account flow with simulated mail |
| `& '.\Test QUALIFI Gmail.cmd' -Api` | Test both emails with Gmail API credentials from the steps below |
| `& '.\Test QUALIFI Gmail.cmd' -App` | Run the local website with SMTP and a fresh practice database |
| `& '.\Test QUALIFI Gmail.cmd' -Api -App` | Run the local website with Gmail API delivery |

For `-App`, run `npm.cmd --prefix client run build:app` first and make sure port 4100 is free. Open [the local app](http://127.0.0.1:4100/). The launcher keeps credentials in the process for this run. Keep them out of Git, chat, screenshots and shared folders. Revoke the test app password in Google when finished.

## Gmail API for free Render

[Free Render services block SMTP](https://render.com/docs/free). The server can use [Gmail over HTTPS](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/send) with a single authorized sender. Nodemailer formats the email in both modes. No custom website domain is needed.

1. In a Google Cloud project you control, [enable Gmail API](https://console.cloud.google.com/apis/library/gmail.googleapis.com). In Google Auth Platform, configure the app name, support email and audience. For an external app in Testing, add the sending account as a test user. Request only [gmail.send](https://developers.google.com/workspace/gmail/api/auth/scopes).
2. Create a **Web application** OAuth client. Add `https://developers.google.com/oauthplayground` under **Authorized redirect URIs**. Leave JavaScript origins empty. Before closing the creation dialog, save the client ID and secret in a password manager. [Google only shows the full secret when it is created](https://support.google.com/cloud/answer/15549257). Keep any downloaded JSON outside the repository and shared folders.
3. In [Google OAuth Playground](https://developers.google.com/oauthplayground/), open settings, select **Use your own OAuth credentials**, enter that client ID and secret, and use **Offline** access. Enter only `https://www.googleapis.com/auth/gmail.send` in step 1. Authorize with the dedicated sender and exchange the authorization code for tokens in step 2. Use the refresh token. Keep the token screen private.
4. Test with the launcher's `-Api` option first. For an external project in Testing, [Google's refresh token normally expires after seven days](https://developers.google.com/identity/protocols/oauth2#expiration). Check this before a demo. A rejected refresh token requires a fresh authorization.
5. When approved for deployment, configure the existing Render service's private environment with the following settings. Preserve the existing team password, session secret and Atlas URI.

| Server variable | Value |
| --- | --- |
| `EMAIL_PROVIDER` | `gmail-api` |
| `GMAIL_USER` | Authorized sender email |
| `GOOGLE_CLIENT_ID` | OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | OAuth client secret |
| `GOOGLE_REFRESH_TOKEN` | Refresh token for that client and sender |
| `PASSWORD_RESET_SECRET` | Stable, separate [random secret](password-recovery.md#configure-email) of at least 32 characters |

The Render dashboard manages all six mail settings separately from the infrastructure Blueprint. Use **Save only** to stage them together before deploying the reviewed commit. Selecting `gmail-api` ignores Resend settings. No app password is required on Render. Confirm verification and recovery on a team-controlled inbox after deployment.
