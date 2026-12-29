# QUALIFI

QUALIFI connects job search, skill matching, course recommendations and application tracking. React and Express share one origin. The backend uses Node.js, Mongoose and MongoDB.

**Testing the shared app?** Open [QUALIFI](https://qualifi-team.onrender.com/) directly and register with an inbox you control. Use fictional profile details and dummy documents. Every applicant needs to [verify their email](docs/email-verification.md) once, including existing users. If the old email was fictional, create a fresh test account. GitHub access is only needed to work on the code.

## Run your own copy

After accepting your invitation, install Git and Node.js 24.22.1 with npm. Replace OWNER with the GitHub username that owns the repository. Run these commands from a terminal.

```sh
git clone https://github.com/OWNER/qualifi.git
cd qualifi
npm --prefix client ci
npm --prefix server ci
npm --prefix server run app:local
```

On Windows, use `npm.cmd` if PowerShell blocks `npm.ps1`. The first run downloads a MongoDB binary and can take several minutes (roughly 925 MB on Windows). Wait for the terminal to report that QUALIFI is ready. Open [the local app](http://127.0.0.1:4100/) on that computer. Register with a fictional email and a unique 15–128 character password. No Atlas URI or Render secrets are needed.

This command builds React and starts Express with a disposable database. Ctrl+C stops it and discards the practice accounts and files. Run it again after editing code. Your local changes stay on your device until you push them. Leave the email settings empty for offline practice. If you configure [email delivery](docs/password-recovery.md) in `server/.env`, use an inbox you control even locally.

## Test verification and password recovery

See [Gmail setup](docs/gmail.md) for the masked Windows test launcher, local Nodemailer SMTP and the Gmail API option for free Render. Both flows use disposable MongoDB for local tests. Existing Resend setups remain supported.

## View local registrations

1. With `app:local` running, register a fictional account in [the local app](http://127.0.0.1:4100/).
2. In the **same terminal running QUALIFI**, type `admin reader@example.org` with your practice email and press Enter. No password goes in the terminal.
3. Refresh the dashboard and choose **Admin panel**, or open the [account directory](http://127.0.0.1:4100/#/admin) while signed in.

Search names and emails, or select a count to filter by registration time. Counts always cover all local registrations, even during a search. Each row shows only the name, email and registration time.

Only one account can view this directory at a time. Type `admin off` to revoke access, then refresh or close the tab to clear visible rows. Stopping the server clears the grant and all practice accounts. Each laptop has its own data. Accounts created on Render or in the Atlas development app stay separate.

## View live registrations on Windows

Each developer runs the viewer on their own laptop. Everyone sees the same live registrations. The practice app on port 4100 stays separate, and Render has no admin route.

1. Save your work first. To review the combined changes, switch to the integration branch instead of merging the two feature branches yourself. After release, use the updated `main` branch.

   ```sh
   git fetch origin
   git switch codex/integration-admin-auth
   git pull --ff-only
   ```

2. Install Node.js 24 with npm. Double-click **Launch QUALIFI Admin.cmd** in the repository root. Keep the launcher in the folder. You can create a desktop shortcut to it. First launch installs dependencies if the folders are missing.
3. Enter your individual Atlas reader username, such as `qualifi_timothy_viewer`. The owner can press Enter to use the original `qualifi_viewer` account. Type your own database password at the masked prompt.
4. The [local team viewer](http://127.0.0.1:4300/) opens after a successful read. Paste the temporary **local access key** from the launcher into the browser. Keep the window open. Each laptop has its own key.

**Lock** hides the rows in the browser. The same key can reopen them until the viewer stops. Close the tab and press Ctrl+C in the launcher to disconnect. After 30 minutes, double-click the launcher again for a new key. If port 4300 is busy, check for an existing viewer window first.

### Owner setup for developer access

GitHub access lets a teammate edit the code. Live access requires a separate account and network entry.

1. Once per team database, with server dependencies installed, run `powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\server\setup-directory.ps1`. Enter the database password for `qualifi_render` privately. This owner-only command creates or verifies the [MongoDB view](https://www.mongodb.com/docs/manual/core/views/) named `qualifi_team.registration_directory`. It selects local registrations and exposes only display name, email and registration time. It refuses to replace an existing object with a different definition.
2. After verification, create a separate [Atlas database user](https://www.mongodb.com/docs/atlas/security-add-mongodb-users/) per developer. Use the pattern `qualifi_<name>_viewer` in lowercase. Under **Specific Privileges**, assign only **read** on database `qualifi_team`, collection `registration_directory`. Restrict access to the Qualifi cluster. Leave built-in and custom roles empty. Never grant teammates access to the underlying `profiles` collection, which contains password hashes. The original owner's reader still uses that collection.
3. Add the developer's exact current public IP to the [Atlas IP access list](https://www.mongodb.com/docs/atlas/security/ip-access-list/) if necessary. Preserve existing entries. Provide each person only their own login through a private channel. Keep passwords, access keys and database URLs out of Git.
4. To revoke one person's access, disable or remove their individual Atlas user. Review any IP entry before removing it, since teammates may use the same network.

## Make a backend change

Start from an updated main branch. Use one branch per change.

```sh
git switch main
git pull --ff-only
git switch -c feature/job-filter
```

For example, to change how jobs are filtered, follow the request from [the jobs route](server/routes/jobs.mjs) through its handler, then update the matching tests. The API lives in `server/routes` and `server/controllers`. Schemas live in `server/models`, login and sessions in `server/auth`, and database setup in `server/seeds`. The React app lives in `client`.

Run these checks from the repository root. The tests use fictional data and local MongoDB.

```sh
npm --prefix client run build:app
npm --prefix client run build:viewer
npm --prefix server test
npm --prefix server run test:integration
```

Run `git status` to review the changes. Stage just the files you edited, including their tests. This example assumes you edited the jobs route.

```sh
git add server/routes/jobs.mjs
git diff --cached
git commit -m "Update job filtering"
git push -u origin feature/job-filter
```

Open a pull request into `main`. Have another group member review the diff and GitHub Actions checks before merging. The owner deploys the reviewed version manually. Keep credentials, private files and real applicant data out of commits, logs and screenshots.

See [the owner's GitHub and Render guide](docs/team-deployment.md) for setup, access and restart checks. See [the server README](server/README.md) for local labs and Atlas development.
