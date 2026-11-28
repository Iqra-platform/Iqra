# High-level design

The Angular app runs as a PWA on Cloudflare and in the Capacitor Android shell. Both use the same feature code. PDF and EPUB rendering run on the device. IndexedDB stores reading state and metadata. Drive sync is optional and uses the reader's own account. Local reading and editing can continue offline.

| Boundary | Owner and responsibility |
| --- | --- |
| UI repository | Reader, platform adapters, build and release workflows, and future admin UI if needed |
| Future backend repository | Service code, API contracts, authentication and authorization, and service deployments |
| Cloudflare | Web production from `main`, protected acceptance testing from `develop`, and public Android delivery when configured |
| Google Cloud | OAuth clients, Drive and Calendar scopes, and optional Picker |
| Team work files | Marketing and product media in Iqra Work Files, independent of readers' Drive data |

A future admin UI should have a separate entry point. Privileged permissions must be checked by the backend. The paused feedback Worker has its own deployment config. See [low-level design](low-level.md) for data flow and [operations](../operations.md) for deployment.
