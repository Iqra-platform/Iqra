import { googleClientId, googleClients } from './deployment';

/** A top-level constant, so the bundler can drop the fake Drive and sign-in from builds where this is false. */
export const FAKE_DRIVE = false;

export const environment = {
  production: false,
  googleClientId: googleClientId(googleClients.development),
};
