# Automatic reader communication in protected Dev

Status: In progress. Agent: Codex. Branch: codex/automatic-dev-communication. Estimate: 4/10.

Owner approved automatic availability on Develop/Pilot with normal sign-in. The first Cloudflare or Google consent may still require interaction.

- Android resumes protected credentials first and initiates consent automatically for a signed-in reader without a session. No Settings activation control.
- Web restores the session on sign-in and starts the initial code grant from the normal notification or contact entry when necessary. The browser requires a gesture for a popup.
- Both entry points remain visible to authenticated readers while connecting or offline. A retry is offered inside the feature. API calls and drafts remain scoped to a verified Iqra account.
- Keep the exact existing Dev origin, OAuth credentials, Access protection and production behavior. A separate Pilot hostname, if provisioned, needs its own reviewed origin and configuration.
- Verify normal sign-in, existing session reuse, account switch, failed connection/retry, offline availability, and a ticket/reply on an Android device and protected web. Local tests and CI first; owner-run live smoke.

Focused Angular tests initially passed 20/20, including native automatic connection and resume, cancellation/retry, web sign-out during sign-in and feature visibility before verification. Owner device acceptance is pending.

Browser CI revealed an offline reload race when a deferred chunk failed as network connectivity was removed. A guard now preserves the currently open page offline; a focused regression test verifies reload is still available after reconnecting.
