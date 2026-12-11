import { environment } from '../../environments/environment';

declare const IQRA_DEBUG_TOOLS: boolean | undefined;

/**
 * True in Dev builds only: the `develop` web preview, the Android Dev APK and local `ng serve`. Production builds
 * (Cloudflare `main` and the production APK) set it false, so the diagnostics log records nothing and the debug
 * screen cannot open. `scripts/build.mjs` decides the value.
 */
export const DEBUG_TOOLS: boolean = typeof IQRA_DEBUG_TOOLS === 'boolean' ? IQRA_DEBUG_TOOLS : !environment.production;
