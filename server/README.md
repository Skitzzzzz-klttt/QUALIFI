# Qualifi Express API

**Group project** · For backend edits, follow the [local contributor setup](../README.md). For hosting, follow the [Render guide](../docs/team-deployment.md). The `start:team` command enables HTTPS cookies, persistent MongoDB sessions and database-backed PDF storage. Set `SITE_ACCESS=public` on Render for public signup. The default `team` mode adds a shared browser password. The local instructions below describe separate development modes.

Run these commands from the Qualifi project root using PowerShell and Node.js 24. Install dependencies with `npm.cmd --prefix server ci` on a fresh checkout.

## Run the persistent Atlas app

Install both dependency sets once with `npm.cmd --prefix server ci` and `npm.cmd --prefix client ci`. Start the app from the project root in PowerShell.

```powershell
.\server\connect-atlas.ps1 -StartApp
```

The launcher checks cluster DNS and TLS before the masked Atlas **database user** prompt. The default account is `qualifi_backend`. For a dedicated account add `-DatabaseUser your_dev_username`. The user needs `readWrite` on `qualifi_dev` and Atlas must allow your current client IP. The script passes the connection string to the server through the process environment. It never writes a password to the project.

If the connection check stops before the password prompt, verify that the cluster is running and confirm this computer's current IP in the project's [Atlas IP access list](https://www.mongodb.com/docs/atlas/security/ip-access-list/). Keep TLS verification enabled. To retry just the connectivity check without credentials, run `node server/dev/atlas-preflight.mjs qualifi.if8vubc.mongodb.net`. It verifies TLS and pings the primary with bounded network retries. Database login and the restart test follow separately.

Keep the terminal open and visit [the persistent app](http://127.0.0.1:4200/). Check [database readiness](http://127.0.0.1:4200/api/ready) if startup takes time. Use a fictional applicant and a unique test password. An applicant login is separate from the database login.

The launcher builds React and prepares the nine application collections and their model indexes in `qualifi_dev`. It inserts only missing catalogue IDs from the eight skills, five jobs and six courses. It preserves edits and existing accounts. A deleted starter catalogue ID is restored on the next launch. Accounts from the temporary lab and assessment profiles are excluded.

Stop with Ctrl+C. Start again with the same command and sign back in. Your saved data stays in Atlas. Sessions expire on restart or after 30 minutes. Documents have persistent metadata in Atlas and private PDF bytes in `%LOCALAPPDATA%\.qualifi\private` on the server PC. Running another copy on a different computer requires shared private file storage to serve those PDFs.

### Optional restart verification

```powershell
.\server\connect-atlas.ps1 -StartApp -VerifyRestart
```

The check creates a fictional applicant with a random email and writes a profile skill, saved job, application update, notification, learning record and sample PDF through the API. It stops the first Node process and launches a second one that logs back in and checks the data and PDF bytes. It removes its own test records and temporary file before normal startup. If verification stops, type R at the retry prompt to repeat the check with the same credentials or press Enter to exit. To run the same check locally without Atlas, use `node --test server/integration/persistence-api.mjs`.

## Run the temporary React demo

From the project root, install both sets of dependencies once and launch the local demo.

```powershell
npm.cmd --prefix server ci
npm.cmd --prefix client ci
npm.cmd --prefix server run app:local
```

Open [Qualifi](http://127.0.0.1:4100/). This builds the [Figma handoff](https://www.figma.com/design/QKuUGc7XTXb9H4pEbgY8CE/Web-Apps-Assessment-1--Qualifi-Low-Fidelity-and-High-Fidelity?node-id=0-1&p=f) as a React app and serves it with Express. The first launch may download MongoDB. The demo ignores Atlas settings and starts a temporary database with jobs, courses and skills. Use fictional accounts and PDFs. Signing out keeps your data until you stop the server with Ctrl+C, which discards demo data and uploads.

1. Sign up with a fictional email and a unique 15–128 character test password. The app registers you and calls login to start a session.
2. In **My profile**, add HTML and CSS at Intermediate and JavaScript at Beginner. Enter six months of experience and save.
3. Search **Job listings** for Junior Frontend Developer. Save it, log an application and open **View Skill Match**. Two of three required skills meet the listed levels, so the score rounds to 67%. The dashboard gets personalised matches from `GET /api/opportunities`.
4. Explore the recommended courses and complete JavaScript Forms Lab. Check the learning history and notification bell. Course completion leaves your self-reported skill levels unchanged.
5. Sign out, then log back in before stopping the server. Confirm your saved job, application and course are still there.

The integrated screens live in `client/src/app`. Run `npm.cmd --prefix client run build:app` and refresh the browser after editing the UI. This keeps the current demo database alive. The temporary server on port 4100 and the Atlas app on port 4200 have separate databases and sign-in cookies.

Sample job applications are private records. Sample course links support progress tracking only. Password reset and outbound email have no backend handlers. Contact creates an unsent draft. Set the optional public values `VITE_CONTACT_EMAIL`, `VITE_CONTACT_PHONE` and `VITE_CONTACT_LOCATION` in `client/.env.local` before building. With an email configured, the form opens the user's mail app to review the draft. Never put credentials in client variables.

Photos in `client/public/photos` come from Unsplash. The [handshake by Cytonn Photography](https://unsplash.com/photos/two-people-shaking-hands-n95VMLxqM2I) and [suit](https://images.unsplash.com/photo-1507679799987-c73779587ccf) follow the design. The [developer](https://images.unsplash.com/photo-1515879218367-8466d910aaa4), [mission](https://images.unsplash.com/photo-1493612276216-ee3925520721), [contact](https://images.unsplash.com/photo-1522071820081-009f0129c71c), [desk](https://images.unsplash.com/photo-1497366754035-f200968a6e72) and [course](https://images.unsplash.com/photo-1559028012-481c04fa702d) images are substitutes.

## Learn authentication and authorisation

Run `npm.cmd --prefix server run lesson` and open [the local exercises](http://127.0.0.1:3100/lesson/). Use one tab. Predict the HTTP response, send the request and check the result. The lesson uses the same handlers as the app. It keeps practice accounts in memory and generates passwords automatically. Restart the lesson to clear all practice data.

Follow one request through the code in this order.

1. Open `auth/routes.mjs`. Registration accepts a display name, an email and a password of 15–128 characters. It generates a salted hash with Node's scrypt in `auth/password.mjs`. The browser still needs to sign in.
2. Find `req.session.profileId` in the login handler. Login verifies the password, regenerates the session and saves the profile ID on the server. The browser gets an HttpOnly session cookie.
3. Read `requireLogin`. A missing session or deleted profile stops the request with 401. Otherwise `next()` lets Express run the next handler.
4. Read the profile handler. Compare the requested URL with the ID from the authenticated session. A different ID returns 403. Changing a URL never changes who signed in.
5. Logout destroys the session and clears the cookie. Even a copy of the old cookie should get a 401 on the next private request.

For a coding exercise, open `test/auth.test.mjs` and find the two-account test. Add a check that Sam can still call `/auth/me` after Maya logs out. Run `node --test server/test/auth.test.mjs` from the project root.

## Practise profiles and skills

Run `npm.cmd --prefix server run profile:lab` and open [the Profile and Skills lab](http://127.0.0.1:3200/lesson/) in one tab. Each reload signs you into a fresh fictional account. The lab starts a temporary local MongoDB instance with eight catalogue skills. The first run may download a MongoDB binary. Ctrl+C discards the practice database. This lab and `npm.cmd --prefix server run test:integration` both ignore the Atlas connection string.

Try saving a goal and searching for `JS`. Select JavaScript and click **Add skill** twice. Look for 201 on the first request and 409 on the second. Change the level to 2, read the profile, remove JavaScript and search again.

1. In `auth/routes.mjs`, login stores the applicant ID in the session. On each private request, `requireLogin` loads that applicant into `req.profile`.
2. In `routes/profile.mjs`, follow the POST route to `addSkill` in `controllers/profile.mjs`. It checks the catalogue ID and appends the skill only if that ID is absent from this applicant's array.
3. Compare `editSkill` and `removeSkill`. Both use the session owner's ID plus the skill ID in the URL. Removing a skill leaves the shared catalogue intact.

| Request | Input | Success |
| --- | --- | --- |
| GET /api/skills | Optional `?q=JS` searches names and aliases. Public. | 200, skills array |
| GET /api/profile | Session cookie | 200, own profile |
| PATCH /api/profile | One or more editable fields, e.g. `{"careerGoal":"Frontend Developer"}` | 200, updated profile |
| POST /api/profile/skills | `{"skillId":"200000000000000000000003","level":1}` | 201, updated profile |
| PATCH /api/profile/skills/:id | `{"level":2}` | 200, updated profile |
| DELETE /api/profile/skills/:id | No body | 200, updated profile |

All five profile routes require a session. Use the catalogue skill ID for `:id`. Levels are 1 (beginner), 2 (intermediate), 3 (advanced) or `null` (undisclosed, the default when adding). Use JSON for POST and PATCH.

Editable profile fields are `displayName`, `careerGoal`, `location`, `portfolioUrl` (HTTPS), `experienceMonths` (non-negative integer) and `qualifications`. Omit fields to keep them. Send `null` to clear an optional text field or experience, or `[]` to clear qualifications. Sending qualifications replaces the entire array. Each entry needs a `kind` of `degree` or `certification` and a `title`. Optional fields are `issuer`, `awardedAt` and `expiresAt`. Use ISO dates such as `2026-06-01`.

## Practise job search and details

Run `npm.cmd --prefix server run jobs:lab` and open [the job search lab](http://127.0.0.1:3300/lesson/). It starts its own temporary MongoDB database with five sample jobs and eight skills. The first run may download MongoDB. No Atlas credentials or login are needed. Ctrl+C discards the database.

1. Search for `JS`. Expand the list request under **Under the hood**. Follow `GET /api/jobs?q=JS` through `routes/jobs.mjs` to `listJobs` in `controllers/jobs.mjs`. It finds matching skill IDs and searches job requirements as well as listing text.
2. Choose Hybrid and search again. Open Junior Frontend Developer. The details request uses the job ID from the list. Compare the required and preferred skills, then look for the separate experience and qualification fields.
3. Set a minimum of 7500 AED per month. Predict the result before changing it to 7501. Reset and choose Undisclosed to see which listings have no salary.

Both public endpoints use `Job.live()` to show only published jobs whose publication date has arrived and whose expiry has not passed. The list returns `{ jobs: [...] }` sorted by publication date and ID descending. The detail route `GET /api/jobs/:id` returns `{ job: {...} }` with a description, named skill requirements, minimum experience in months and formal requirements. A malformed ID returns 400. Unavailable and unknown listings return 404.

| Optional query parameters on GET /api/jobs | Behaviour |
| --- | --- |
| `q` | Case-insensitive literal substring of title, company, description, skill name or skill alias, including preferred skills |
| `industry`, `location` | Exact text ignoring case |
| `workMode` | onsite, hybrid or remote |
| `salary` | disclosed or undisclosed. Zero counts as disclosed. |
| `minSalary`, `maxSalary` | Inclusive overlap with the offer. Use either bound or both. Enter non-negative decimal amounts of up to 34 digits. |
| `currency`, `period` | Required together for salary comparisons. Use a three-letter currency code and hour, month or year. No conversions. |
| `page`, `limit` | Page 1–10000, default 1. Page size 1–50, default 50. |

Filters combine with AND. Unknown or repeated keys, inconsistent ranges and invalid values return 400. The API retains MongoDB Decimal128 values as `{ "$numberDecimal": "6000.00" }` in JSON. An omitted salary means undisclosed. Run `npm.cmd --prefix server run test:integration` to check both labs' APIs against isolated MongoDB instances.

## Practise saved jobs

Run `npm.cmd --prefix server run saved:lab` and open [the saved jobs lab](http://127.0.0.1:3400/lesson/) in one tab. This uses a separate, temporary MongoDB database with the five fictional job listings. The page generates practice accounts. Switching users signs out the previous applicant. Reloading creates fresh accounts. Ctrl+C discards all practice data.

1. As Maya, search for `JS`, save Junior Frontend Developer and expand the request under **Inside the request**. The browser sends the job ID. Express gets the profile ID from the login session in `auth/routes.mjs`.
2. Click **Save again**. In `models/SavedJob.mjs`, find the unique index on the pair of IDs. Predict whether Sam can save the same listing.
3. Switch to Sam and save that job. Switch back to Maya and remove it. Return to Sam to check whose bookmark survived. Removing a bookmark leaves the job and application history intact.
4. Sign out and click **Check saved jobs**. Expect 401. Sign back in as Sam to retrieve the bookmark from MongoDB.

| Private endpoint | Input | Success |
| --- | --- | --- |
| POST /api/saved-jobs | JSON `{"jobId":"300000000000000000000001"}` | 201, `savedJob` containing jobId and createdAt |
| GET /api/saved-jobs | Optional page and limit, same bounds as public job search | 200, `savedJobs` newest first and `hasMore` |
| DELETE /api/saved-jobs/:jobId | Listing ID in URL, no body | 204, empty response |

All three require a session cookie. The list adds a public `job` summary to each bookmark. When a job becomes unavailable, `job` is null and the original jobId still works for removal. Invalid input returns 400. Saving an unavailable job or removing a missing bookmark returns 404. Duplicate saves return 409. The first valid save ensures the unique MongoDB index exists because automatic index creation is off. The database user needs permission to create that index.

Run `npm.cmd --prefix server run test:integration` for the API tests, including concurrent saves, account isolation and application history.

## Practise the application tracker

Run `npm.cmd --prefix server run applications:lab` and open [the application tracker](http://127.0.0.1:3500/lesson/) in one tab. The lab uses temporary local MongoDB, five fictional listings and disposable accounts. Switching applicants keeps their data separate. Refresh list keeps the account. Reloading the browser creates new practice accounts. Ctrl+C discards the database.

1. As Maya, pick Junior Frontend Developer. Add a fictional note and choose **Record application**. Expand the request to find the new application's `_id` and compare it with `jobId`. Recording a submission is manual. No message or application goes to an employer.
2. Choose **Edit**, change the status to Interview and save. Inspect the PATCH request. It uses the application ID and sends only the fields you changed. The original submission date stays the same.
3. Filter by Interview. Switch to Sam and check that Maya's record is private. Switch back, sign out and try **Refresh list** to see a 401.

| Private route | Input | Result |
| --- | --- | --- |
| POST /api/applications | JSON with jobId and optional appliedAt, status and notes | 201 with application |
| GET /api/applications | Optional status, page and limit, same bounds as job search | 200 with applications sorted by submitted date, newest first, and hasMore |
| GET /api/applications/:id | Application ID | 200 with one application |
| PATCH /api/applications/:id | JSON with status, notes or both | 200 with updated application |

The login session supplies the profile ID. New entries require a live listing and default to the current time and `applied`. Use a date like `2026-12-04` (midnight UTC) or a timestamp with a zone such as `2026-12-04T10:00:00+04:00`. Future submissions are rejected. Status values are `applied`, `underReview`, `interview`, `offered`, `accepted`, `rejected` and `withdrawn`. Applicants can correct the current status in any order. The tracker stores the latest state. Updates set source to `manual`. Notes must contain text and are limited to 2000 characters. PATCH with `{"notes":null}` clears them.

Follow `auth/routes.mjs` to `routes/applications.mjs`, then `controllers/applications.mjs` and `models/Application.mjs`. Invalid input returns 400. Missing and other applicants' records return the same 404. The first write ensures the unique profile/job index exists. A repeat submission returns 409. A listing that closes later appears as `job: null` and its tracker record stays editable. Withdrawing records a status and keeps the record.

Run `npm.cmd --prefix server run test:integration` for the isolated MongoDB tests. The normal API needs a restart to pick up new routes.

## Practise skill gap matching

Run `npm.cmd --prefix server run match:lab` and open [the skill gap explorer](http://127.0.0.1:3600/lesson/) in one tab. It creates a fictional applicant in a temporary MongoDB database with eight catalogue skills and five jobs. Changing a field edits this practice profile. Reset example restores Maya’s starting values. Ctrl+C discards the database.

1. Start with Junior Frontend Developer. Maya meets HTML and CSS. JavaScript is one level below the minimum. Two of three required skills gives 67% confirmed coverage.
2. Change JavaScript to Undisclosed. Check why coverage stays at 67% while the label changes. Set it to level 2 to reach 100%. The six-month experience gap remains.
3. Add React or change experience. Neither affects this job's denominator. Switch to UI Engineer to see React become mandatory, then Digital Studio Trainee for a job with no mandatory skills.

### How the API works

The private endpoint `GET /api/jobs/:id/match` takes a job ID and a session cookie. It accepts no query overrides. In `auth/routes.mjs`, `requireLogin` resolves the applicant. In `controllers/jobMatch.mjs`, `findJob` retrieves the live listing with catalogue names. In `services/skillMatch.mjs`, `matchSkills` looks up profile levels by skill ID. No score is stored. The response includes a `match` object with jobId, title, company, coverage, required, preferred, experience and formalRequirements.

| Skill status | Why it appears |
| --- | --- |
| met | Profile lists the skill and meets any stated minimum. Presence alone counts when the minimum is null. |
| missing | Profile has no entry for this skill ID. |
| below | Both levels are known and the applicant's level is lower. The levelGap is the difference. |
| unconfirmed | Skill is listed with no level and the job specifies a minimum. |

Coverage is the rounded percentage of all required skills with status `met`. With zero required skills, `coverage.percent` is null and the UI shows “No required skills listed”. Preferred skills, course completion, experience and qualifications do not change coverage. Experience keeps unknown months separate from zero. Formal requirements are provided for manual review. This measure describes self-reported skill coverage only.

The API returns 400 for malformed IDs or extra parameters, 401 for a missing session, 404 for an unavailable job and 503 if MongoDB is unavailable. Restart the normal server to load new routes. Run `node --test server/test/skillMatch.test.mjs server/integration/match-api.mjs` to check the algorithm and authenticated API with local data.

## Explore course recommendations with React

From the project root run `npm.cmd --prefix client ci` once on a fresh checkout, then `npm.cmd --prefix server run courses:lab`. Open [Learning and courses](http://127.0.0.1:3700/lesson/). This command builds the React client and serves it alongside the API on port 3700. The lab uses a temporary MongoDB database with five jobs, eight skills and six fictional resources. The first visit sets up two saved jobs. Reloading reuses the current practice session. Keep this practice client isolated from Atlas. Stop it with Ctrl+C. To rebuild while it is running, use `npm.cmd --prefix client run build` and reload.

1. Start with Junior Frontend Developer. Open **JavaScript Forms Lab** to see which requirement it addresses. Compare its required JavaScript skill with preferred React.
2. Choose **All saved jobs**. The same tutorial appears once with reasons for both roles. The goal bars measure required skill coverage for each saved listing.
3. Return to Junior Frontend Developer and choose **Update my skills**. Change JavaScript to intermediate, then select **View courses**. The tutorial drops off the list. Try Undisclosed next to see the prompt to confirm a level.

Both endpoints use the authenticated profile and accept no query overrides. `GET /api/jobs/:id/recommendations` uses one live job. `GET /api/saved-jobs/recommendations` uses the signed-in applicant’s live saved jobs. Each returns matches, recommendations, completed, unconfirmed and uncovered. A course's reasons list the target job, skill, priority, levels and the catalogue explanation for that skill.

Follow `controllers/recommendations.mjs` to `services/courseRecommendations.mjs`. Only missing skills and known shortfalls create training needs. The query selects active resources using catalogue IDs. Ranking compares the number of distinct jobs with required gaps, required gap count, distinct jobs with preferred gaps and total gaps, descending. Title and course ID break ties. Each course appears once. Completed resources relevant to current gaps appear separately. Neither reading recommendations nor completing a course changes a skill level. The catalogue has no prerequisite or course difficulty fields, so this ranking makes no claims about either.

The [Figma handoff](https://www.figma.com/design/QKuUGc7XTXb9H4pEbgY8CE/Web-Apps-Assessment-1--Qualifi-Low-Fidelity-and-High-Fidelity?node-id=0-1&p=f) guides the practice interface. The preview uses live API values. Sample URLs are placeholders. Course prices, weekly hours, duration, delivery format and lessons require additional verified catalogue data. Use the progress controls on a course or open **Learning history** to review earlier work.

Run `node --test server/test/recommendations.test.mjs server/integration/recommendations-api.mjs` for the ranking and HTTP checks.

## Track learning progress

Run `npm.cmd --prefix server run learning:lab` from the project root after installing dependencies in both folders. Open [Learning progress](http://127.0.0.1:3800/lesson/). The two React labs use separate cookies, builds and temporary MongoDB databases. The practice client reuses the signed-in session on reload. After session expiry it creates a new disposable account. Ctrl+C discards the lab database. The integration test signs back into the same account to check persistence.

1. Open **JavaScript Forms Lab** under Junior Frontend Developer. Choose **Plan course** and expand **Inside the request** to compare the JSON you sent with the record MongoDB stored.
2. Choose **Start course**, reload, then **Continue**. Choose **Mark complete**. Look for the start and completion dates under **Learning history**. Filter by **Completed**.
3. Predict the job match before returning to **Learning and courses**. It stays at 67% because Maya still lists JavaScript at level 1. Completion records her own progress and grants no certificate.
4. Under **Skill matching**, set JavaScript to level 2. The job match reaches 100%. See how the tutorial leaves the recommendations but remains available in **Learning history**. Use **Review** then **Reopen course** to resume it.

| Request | Input | Result |
| --- | --- | --- |
| `POST /api/learning-progress` | `{"courseId":"400000000000000000000001"}` | 201 with a planned record. A second plan returns 409. |
| `GET /api/learning-progress` | Optional `status`, `page` (1–10000) and `limit` (1–50) | 200 with `progress` and `hasMore`, most recently updated first. |
| `GET /api/learning-progress/:courseId` | Course ID | 200 with one record under `progress`. |
| `PATCH /api/learning-progress/:courseId` | `{"status":"inProgress"}`, `completed` or `planned` | 200 with the updated record under `progress`. |

The session identifies the owner. Only active courses can be planned or updated. Retired courses keep their history without a provider link. Missing catalogue entries have `course: null`. Missing and other applicants’ records both return 404. The server supplies timestamps. Repeating a status keeps its dates. Reopening clears completion and keeps an existing start, while resetting to planned clears both dates.

Follow a button click from `client/src/Progress.jsx` through `updateProgress` in `client/src/main.jsx`, then `server/routes/learningProgress.mjs`, `server/controllers/learningProgress.mjs` and `server/models/LearningProgress.mjs`. Run `node --test server/integration/learning-progress-api.mjs` for the HTTP exercise.

## Manage private PDFs

Use Node.js 24. Run `npm.cmd --prefix server ci` and `npm.cmd --prefix client ci` after checking out the project, then `npm.cmd --prefix server run documents:lab`. Open [My documents](http://127.0.0.1:3900/lesson/). This runs a temporary database and creates a separate temporary folder for uploads. Use fictional PDFs only. The downloadable example CV contains invented details.

1. Select **Use Maya’s sample CV** and **Upload PDF**. Expand **Inside the request**. Compare the returned metadata with the file you selected. The response omits the owner's ID and private storage key.
2. Choose **Edit**, rename the file with a .pdf extension and save. Refresh and download it. The name changes while the PDF contents stay the same.
3. Filter by **Certificate**. The CV disappears from this view. Switch back to **All categories** to see it again. Select **Delete** and review the confirmation before removing a practice copy.
4. Trace the upload through `client/src/Documents.jsx`, `server/auth/routes.mjs`, `server/routes/documents.mjs` and `server/controllers/documents.mjs`. Run `node --test server/integration/documents-api.mjs` to see two applicants exercise the ownership checks.

| Request | Input | Result |
| --- | --- | --- |
| `POST /api/documents` | Multipart form containing one `file` and a `kind` of `resume`, `portfolio` or `certificate` | 201 with `document` |
| `GET /api/documents` | Optional `kind`, `page` (1–10000), `limit` (1–50) | 200 with `documents` newest first and `hasMore` |
| `GET /api/documents/:id` | Document ID | 200 with `document` |
| `PATCH /api/documents/:id` | JSON with `originalName`, `kind` or both | 200 with the updated metadata |
| `GET /api/documents/:id/download` | Document ID | 200 with a PDF attachment |
| `DELETE /api/documents/:id` | Document ID | 204 after removal |

Use FormData for uploads. The browser sets the multipart boundary. The server accepts a single PDF up to 5 MiB (5,242,880 bytes), checks the filename and MIME type, and parses the PDF in a time-limited worker. A session is required before multipart parsing. The server derives the owner from that session and the size from the bytes. Other applicants' records and absent files return 404. The four original sample records contain metadata only.

The lab reuses the browser session on refresh. After the 30-minute session expires, reloading starts a new practice account with an empty library. Stop the lab with Ctrl+C to discard its database and temporary files. Restart the lab after a rebuild to regenerate the fictional sample CV.

The regular development server stores uploads in `%LOCALAPPDATA%\.qualifi\private\documents` on Windows or under `~/.qualifi/private/documents` if LOCALAPPDATA is unset. MongoDB holds the metadata. Downloads go through the authenticated API. Uploads grant no recruiter access. PDF checks do not scan for malware. Before accepting real CVs, review file scanning, storage permissions, quotas and retention. File and database writes are separate operations, so a crash may require reconciling missing files or orphaned uploads.

## Explore in-app notifications

From the project root, after installing the server and client dependencies, run `npm.cmd --prefix server run notifications:lab`. Open [Notifications](http://127.0.0.1:4000/lesson/) in one tab. This React lab uses fictional data, a disposable session and a separate temporary MongoDB database. It sends no applications, emails or push notifications. Ctrl+C discards the practice database and lab uploads.

### Try the three events

1. Maya initially meets both required skills for Web Content Assistant. Click **Check for matches** twice. The same listing should appear once. Select **Details** to see the live listing summary. **Mark as read** records the first read time.
2. Open **Job listings**, find Web Content Assistant and select **Log application** if needed. Change its status to **Interview**. Look for the unread badge. This records your manual change, with no contact from an employer implied.
3. Under **Learning and courses**, open **JavaScript Forms Lab** for Junior Frontend Developer. Plan, start and complete it. The learning alert appears when you finish. The skill level is still 1.
4. In **Skill matching**, set JavaScript to level 2 for Junior Frontend Developer. Check **Notifications** for a new job match. Open **Inside the request** and compare the three different target IDs. Filter by category or read status. **Mark all as read** covers the entire inbox, including hidden pages and categories.

### API

All routes require the applicant's session. Send an empty JSON object for writes. The server derives the recipient, message, event key and target. The browser cannot post arbitrary alerts.

| Request | Result |
| --- | --- |
| `GET /api/notifications` | Newest-first `notifications`, `hasMore` and inbox-wide `unreadCount`. Optional `type`, `unread=true` or `false`, `page` (1–10000) and `limit` (1–50). |
| `GET /api/notifications/:id` | Notification and current target summary. A closed job or missing target yields a null target. Viewing details leaves the receipt unchanged. |
| `POST /api/notifications/sync` | Check for previously unseen matching live listings and return `created` and `unreadCount`. |
| `PATCH /api/notifications/:id/read` | Return the notification and updated unread count. Repeating this keeps the original read time. |
| `PATCH /api/notifications/read-all` | Mark the owner's remaining unread alerts as read. Return `marked` and `unreadCount`. |

The React client checks for matches on startup, opening the inbox, editing skills and pressing **Check for matches**. It uses the existing matcher. A `newJob` alert means that all mandatory skills were met when checked, with at least one mandatory skill listed. Experience and credentials remain separate. A listing can become a new match after a skill edit. Each profile receives a given job match once.

An `applicationUpdate` targets the applicant's tracker record after a status change. Initial entries, notes and unchanged statuses create no alert. A `milestone` targets a learning progress record for each distinct completion. The unique recipient and event key pair prevents retries from creating duplicate alerts. Other applicants' alerts return 404. Event keys, private notes and owner IDs stay out of the response.

Follow `client/src/Notifications.jsx` through `server/routes/notifications.mjs`, `server/controllers/notifications.mjs` and `server/services/notifications.mjs`. Run `node --test server/integration/notifications-api.mjs` to test the two-account flow. Delivery after an application or progress update is best effort. A failed alert leaves the edit saved and sets the response header `X-Notification-Delivery: failed`. There is no background retry queue in this prototype.

## Read the Atlas assessment database

```powershell
.\server\connect-atlas.ps1 -StartServer
```

Enter the database password at the masked prompt. The sample API on port 3000 allows reads only and serves no frontend. It rejects registration and other write requests. With no switches the script tests connectivity. The separate `-ImportSamples` switch targets the 44 fixed records in `qualifi_sample`. Keep that importer separate from app startup.

## Local development

Run `npm.cmd --prefix server start` to start the server or `npm.cmd --prefix server run dev` to restart on code changes. Both commands read optional settings from `server/.env`. The PowerShell launcher uses environment variables and supplies the Atlas URI directly.

| Setting | Default |
| --- | --- |
| PORT | 3000 |
| CLIENT_ORIGIN | http://localhost:5173 |
| MONGODB_URI | Empty. Only the health check is available until a URI is configured. |

Include the database name in the URI. Keep credentials out of Git and the React app. Prefer the masked prompt for Atlas. The API binds to 127.0.0.1 and disables automatic collection and index creation. An invalid configured connection stops startup.

## Check the API

| GET endpoint | Expected response |
| --- | --- |
| [Health](http://127.0.0.1:3000/api/health) | HTTP 200 while Express is running |
| [Readiness](http://127.0.0.1:3000/api/ready) | HTTP 200 after a successful MongoDB ping, otherwise 503 |
| [Jobs](http://127.0.0.1:3000/api/jobs) | Up to 50 published, unexpired listings, newest first. Returns 503 when disconnected. |

The jobs endpoint returns a JSON object with a `jobs` array. It exposes public listing fields only.

## Applicant routes

| Method and path | Input | Success |
| --- | --- | --- |
| POST /api/auth/register | displayName, email, password | 201, account created |
| POST /api/auth/login | email, password | 200, session cookie set |
| GET /api/auth/me | Session cookie | 200, current identity |
| GET /api/profiles/:id | Owner's session cookie | 200, private profile |
| POST /api/auth/logout | Empty JSON object | 204, session destroyed |

Send JSON for authentication requests. React should use `credentials: 'include'` and the same hostname as the API. For example, use localhost on both ports with CLIENT_ORIGIN=http://localhost:5173. The combined login and registration limit is 20 attempts per minute per IP.

The development server uses MongoDB. Registration writes a new local profile with a unique provider/subject pair. The existing mock profiles cannot log in. Restart any previously launched API process to load these routes.

Development sessions expire after 30 minutes or a restart. Before deployment, configure a persistent session store, managed signing secrets and HTTPS cookies. Email verification and password recovery are outside this lesson. See [Express sessions](https://expressjs.com/en/resources/middleware/session/) and [OWASP password storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html).

Run `npm.cmd --prefix server test` for the local data checks, model tests and HTTP tests. These tests use isolated local ports and do not need Atlas credentials.
