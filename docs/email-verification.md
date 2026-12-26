# Email verification

When verification is required, registration creates an account that cannot sign
in until the owner enters the code sent to their email. Verification and password
reset use separate codes. The code expires within ten minutes, with five guesses
per window and a one-minute resend cooldown.

Existing local accounts verify on their next successful password check. Their
profile data remains in MongoDB. Existing sessions without verified email are
rejected when verification is required.

## Configure before deploying

Use the same `PASSWORD_RESET_SECRET`, `RESEND_API_KEY`, and `RESET_EMAIL_FROM`
settings described in [password recovery](password-recovery.md). Keep them in
the hosting environment's secret settings. Hosted team mode and production
require verification. Configure a verified sending domain before deploying to
the team site so all existing users can receive codes.

Local development enables verification when the email settings are configured.
You can also set `REQUIRE_EMAIL_VERIFICATION=true` to require it explicitly.
Without email settings, ordinary local development permits unverified accounts
for offline tests. Do not use that mode for a public deployment.

For local testing with `onboarding@resend.dev`, use the email associated with
your Resend account. Restart `npm.cmd --prefix server run app:local`, register,
and enter the code from the message titled **Verify your QUALIFI email**.
Restarting the local app clears its disposable database.
