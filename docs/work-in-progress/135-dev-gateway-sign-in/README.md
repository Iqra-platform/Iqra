# Dev Gateway sign-in check

[Issue #135](https://github.com/Iqra-platform/Iqra/issues/135). Implementer Codex. Branch `codex/dev-gateway-sign-in`. Effort 4/10. Base `6dabd3b`.

The owner approved the Dev Google authorization-code Popup flow and asked to continue to a protected Dev test. [OAuth Dev decisions](https://github.com/Iqra-platform/Iqra/issues/130) and [Gateway integration](https://github.com/Iqra-platform/iqra-backend/issues/13).

## Scope and acceptance

1. Add a dedicated web Dev diagnostics route using the existing Google GIS loader and a separate public Dev OAuth client ID. Gate the route on the Dev build flag and the exact approved Dev app origin.
2. Exchange the one-time Google code, read the reader profile, rotate the Gateway cookie and sign out. Keep the Iqra access JWT in page memory. Never expose the Google code or Iqra credentials in the diagnostic output.
3. Verify with mocks, strict types, and a local Dev build. Existing app sign-in stays on the current flow. No Cloudflare writes or live changes are part of the local implementation.
4. Browser acceptance requires separate approval for the protected Dev Gateway CORS response, secret bindings, auth enablement, and deployment of the Dev client build.

## Status

The Dev browser entry point is implemented locally. Both web builds passed, and the output checks confirmed that the diagnostic route and its public client ID are absent from the production build. The 34 sign-in and diagnostic tests passed with local fixtures. The test page has not been published on the Dev app. Deploying it through the Iqra preview and updating Access CORS are pending owner approval.
