# Feedback delivery (paused)

The public app currently hides the forms. These notes are retained for a future release. Re-enabling feedback requires restoring the app forms and workflow wiring from v1.5.0.

About Iqra has two in-app forms. Submitting sends the account email, message, version, platform and language. The Worker delivers plain-text messages to the maintainer with subjects **[Iqra] Bug report** or **[Iqra] Suggestion**. The app confirms submission and preserves the draft if sending fails.

1. In Cloudflare, set up an Email Service sender on a domain you control and verify the destination **ibrahim.diab@gmail.com**. Use a dedicated sender address for Iqra. [Cloudflare send bindings](https://developers.cloudflare.com/email-service/configuration/send-bindings/)
2. In **services/feedback**, run **npx wrangler@4 login**, **npx wrangler@4 deploy**, then **npx wrangler@4 secret put FEEDBACK_FROM**. Enter the verified sender address when prompted.
3. In GitHub, go to **Settings → Secrets and variables → Actions → Variables** and set **IQRA_FEEDBACK_URL** to the Worker's HTTPS URL ending in **/feedback**. This URL is public. Keep credentials in Cloudflare.
4. Run **Deploy to GitHub Pages** and **Build Android app** from GitHub Actions. Bump the app version before publishing a new APK so installed copies can detect it.
5. Submit a test report and suggestion from the deployed PWA and APK. Confirm receipt and retry behavior.

Until configuration is complete, the forms show that feedback is unavailable. The Worker uses a fixed recipient, limits submissions per IP and accepts the deployed site's and Android WebView's origins. Origin checks do not authenticate the account email. Treat it as a contact address supplied by the app. For a broader launch, add attestation or an accessible abuse challenge if abuse warrants it. Keep support content out of diagnostics and analytics.

Local Worker checks: **node --test services/feedback/worker.test.mjs**.
