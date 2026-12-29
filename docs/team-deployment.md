# Share QUALIFI with the group

Use one private GitHub repository for editing and one Render web service for testing. The owner controls deployment. The service runs React and the Express API at the same HTTPS address. It connects to a dedicated MongoDB Atlas database, so the owner's PC can be off.

| Who | What to give them | What they can do |
| --- | --- | --- |
| Tester | Public Render HTTPS link | Register an individual test account, try the app on a phone or computer |
| Developer | GitHub collaborator invitation, plus tester access if needed | Edit the frontend and backend, run locally, push branches and open pull requests |
| Owner | Render, Atlas and repository administration | Review releases, control credentials and manage access |

The public site uses `SITE_ACCESS=public` in the Render service environment. Anyone can visit, browse public catalog data and register. Personal records and PDFs require a verified applicant session. The admin API stays local. Use fictional information and small dummy PDFs only. Never share an Atlas password, session secret or personal GitHub login.

To return to a private preview, set `SITE_ACCESS=team` and redeploy with a strong `TEAM_PASSWORD` of at least 24 characters. The browser username in this mode is `qualifi`. An unset access mode also defaults to the private preview. Removing the password alone does not enable public access.

## 1. Put the project in a private repository

Before sharing, rotate any Atlas password previously pasted into chat. Update affected local connections the next time you use them.

On GitHub, [create an empty private repository](https://docs.github.com/en/migrations/importing-source-code/using-the-command-line-to-import-source-code/adding-locally-hosted-code-to-github) named `qualifi`. Leave the initial README, license and ignore file unchecked. The local folder already contains Git metadata. From the QUALIFI root, review the initial files.

```sh
git status
git remote -v
git add .gitignore .github README.md render.yaml docs client server
git diff --cached --name-only
git diff --cached --stat
```

Confirm there is no real `.env`, private key, upload, database export or password. The placeholder `server/.env.example` and fictional JSON fixtures are expected. If a private file appears, stop and unstage it before continuing. For the first commit with no existing remote, replace OWNER below with your GitHub username.

```sh
git commit -m "Add QUALIFI MERN app and team deployment"
git branch -M main
git remote add origin https://github.com/OWNER/qualifi.git
git push -u origin main
```

If a remote already exists, verify its destination first. Never force-push over group work. Check that the repository shows **Private** and the first Actions run passes.

## 2. Configure the team's database

1. In Atlas, [create a database user](https://www.mongodb.com/docs/atlas/security-add-mongodb-users/) for the Render service with the built-in `readWrite` role scoped to **qualifi_team** only. Restrict it to the intended cluster. Keep the sample and personal development databases separate.
2. In **Connect → Drivers**, copy the SRV connection string. Use the new database user's credentials, URL-encode reserved characters in the password, and put the database name before the question mark. This example contains placeholders.

   ```text
   mongodb+srv://USER:ENCODED_PASSWORD@CLUSTER_HOST/qualifi_team?authSource=admin
   ```

3. Enter the completed URI only in Render's secret input in step 3. Leave Atlas TLS defaults enabled. The team startup checks the database name and rejects `qualifi_dev` and `qualifi_sample`. No manual import is required.

## 3. Create the Render service

**Existing service upgrade** — For Gmail, use the [Gmail API settings](gmail.md#gmail-api-for-free-render). Free Render blocks outbound SMTP. For Resend, use the three settings below. Add missing values privately in the service's **Environment** tab and use [Save only](https://render.com/docs/configure-environment-variables#setting-environment-variables) to stage them. [Blueprint updates](https://render.com/docs/blueprint-spec#setting-environment-variables) skip new `sync: false` entries on existing services.

- `PASSWORD_RESET_SECRET` needs a separate random value of at least 32 characters. See [generation instructions](password-recovery.md#configure-email).
- `RESEND_API_KEY` needs a sending key.
- `RESET_EMAIL_FROM` needs an address on a verified sender domain.

Before releasing, test both verification and password recovery on a disposable [local copy](password-recovery.md#configure-email) with a team-controlled inbox and separate test credentials. The hosted process stops before connecting to Atlas if settings are missing. Passing startup checks alone cannot confirm delivery.

1. Sign in to Render. Choose **New → Blueprint**, connect the private repository, and select `main` with [render.yaml](../render.yaml) at the root. Limit GitHub integration access to the intended repository. Confirm one Node web service and the free instance plan before applying. If the service name is taken, choose an available one in the YAML before setup.
2. For a new service, enter `MONGODB_URI` when prompted. The [Blueprint](https://render.com/docs/blueprint-spec) generates `TEAM_PASSWORD` and `SESSION_SECRET`. In the service's **Environment** tab, add all six [Gmail API settings](gmail.md#gmail-api-for-free-render) including a distinct `PASSWORD_RESET_SECRET`, or configure the Resend settings above. The service requires these mail settings to start. If the initial build finished before they were supplied, deploy again after saving them. Keep all three secrets stable across deploys. Render supplies the port and [external URL](https://render.com/docs/environment-variables). Leave `APP_ORIGIN` unset for the default address.
3. As soon as the service exists, open **Connect → Outbound**. Add the [listed outbound ranges](https://render.com/docs/outbound-ip-addresses) to the [Atlas project IP access list](https://www.mongodb.com/docs/atlas/security/ip-access-list/). Render ranges can be shared. Retain only necessary entries and avoid `0.0.0.0/0`. Teammates accessing the website need no Atlas network access. If the first deployment timed out, retry **Manual Deploy** after Atlas applies the changes.
4. Set **Blueprint → Settings → Auto Sync** to **No** before inviting collaborators. [Blueprint sync](https://render.com/docs/infrastructure-as-code) can apply configuration changes separately from code deployments. Service auto-deploy is already off in the YAML. Review all changes to the build, dependencies, workflow and server before deploying, since deployed code has access to secrets.
5. For public access set `SITE_ACCESS=public` in **Environment** and deploy the reviewed release. Check `/api/health` for `"status":"ok"` and `/api/ready` for `"database":"ready"`. In a fresh browser session the homepage should load directly. A signed-out request to `/api/auth/me` should return 401 without a browser challenge.

## 4. Verify access before sharing

- On a phone using mobile data, open the Render address. Create an applicant with a test inbox you control and a unique password of 15–128 characters. Verify the six-digit code and sign in. Older accounts must also verify. Replace fictional addresses by registering fresh test accounts, leaving the old records alone.
- Save a job, edit the profile and upload a small fictional PDF. On another browser or device, sign in as the same applicant and check these changes. Register a second applicant and verify that the first applicant's private documents and saved jobs are absent.
- Restart the service. Verify the same account still has its data and can download the PDF. Sessions have a 30-minute lifetime. After expiry, sign in again. Signing out of QUALIFI clears the applicant session. Close all private windows to clear cached browser credentials on a shared device.
- Share only the public HTTPS address. Local addresses such as `127.0.0.1:4200` only work on the computer running that server.

## 5. Give developers editing access and release changes

In GitHub, open **Settings → Collaborators → Add people** and [invite each verified username](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/repository-access-and-collaboration/inviting-collaborators-to-a-personal-repository). Send developers the [local setup and branch workflow](../README.md). They can edit the whole repository, including `server/`. A personal repository collaborator can push changes. Agree to use pull requests and enable branch protection with required reviews where your GitHub plan supports it.

The [checks workflow](../.github/workflows/checks.yml) builds React and tests Express against temporary MongoDB without deployment credentials. After review and passing checks, merge into `main`. In Render, deploy the specific reviewed commit and confirm its SHA. Sync the Blueprint manually only after reviewing any configuration changes. Repeat the device checks. If a release fails, redeploy the last working commit. This leaves database changes in place. Suspend the service if access needs to stop immediately.

When someone leaves, remove their GitHub access and change `TEAM_PASSWORD` in Render. Rotate `SESSION_SECRET` as well if all existing app sessions should be invalidated. Review access again after grading.

## Storage and limits

The initial catalogue adds 8 skills, 5 jobs and 6 courses. Restarts add missing catalogue IDs only. There are nine domain collections, plus `sessions` for expiring sign-ins, `passwordResetChallenges` for expiring verification and recovery challenges and `privatePdfFiles` for file bytes. PDF metadata stays in `documents`. The 5 MiB per-file limit still applies. Watch Atlas storage usage.

[Render free services](https://render.com/docs/free) can sleep when idle and have temporary local storage. Allow time for the first request to wake the service. The team app keeps uploads and sessions in MongoDB. This is a coursework preview. Applications are tracked privately and contact prepares a draft. Use fictional profile details and dummy documents.
