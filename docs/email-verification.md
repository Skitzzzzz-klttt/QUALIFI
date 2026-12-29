# Email verification

When verification is required, registration creates an account that cannot sign
in until the owner enters the code sent to their email. Verification and password
reset use separate codes. The code expires within ten minutes, with five guesses
per window and a one-minute resend cooldown.

Existing local accounts verify on their next successful password check. Their
profile data remains in MongoDB. Existing sessions without verified email are
rejected when verification is required.

For the shared demo, keep the profile details fictional and use an inbox you
control. If you cannot receive mail at an old fictional address, register a new
test account. The old records stay separate. No accounts are automatically
verified, deleted or copied.

## Configure before deploying

Use the same provider and `PASSWORD_RESET_SECRET` as [password recovery](password-recovery.md).
Choose [Gmail API](gmail.md#gmail-api-for-free-render) or a verified Resend sender. Keep credentials in
the hosting environment's secret settings. Hosted team mode and production
require verification. The team server checks configuration before connecting
to Atlas. That check cannot confirm delivery. Follow the
[release checklist](team-deployment.md#3-create-the-render-service) and test a
real inbox before deploying.

Local development enables verification when the email settings are configured.
You can also set `REQUIRE_EMAIL_VERIFICATION=true` to require it explicitly.
Without email settings, ordinary local development permits unverified accounts
for offline tests. Do not use that mode for a public deployment.

For local testing with `onboarding@resend.dev`, use the email associated with
your Resend account. Restart `npm.cmd --prefix server run app:local`, register,
and enter the code from the message titled **Verify your QUALIFI email**.
Restarting the local app clears its disposable database.
