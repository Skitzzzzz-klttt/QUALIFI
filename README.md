# QUALIFI

QUALIFI connects job search, skill matching, course recommendations and application tracking. React and Express share one origin. The backend uses Node.js, Mongoose and MongoDB.

**Testing the shared app?** Once the owner deploys, open the team's HTTPS link, enter the group access credentials, then register your own fictional applicant. You can use a phone or laptop. You only need GitHub access to work on the code.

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

This command builds React and starts Express with a disposable database. Ctrl+C stops it and discards the practice accounts and files. Run it again after editing code. Your local changes stay on your device until you push them.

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
