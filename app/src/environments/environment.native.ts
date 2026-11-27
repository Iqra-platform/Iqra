import { googleClientId, googleClients } from './deployment';

/** The Android app bundle: the real Drive and Google sign-in (no fake), production behaviour. */
export const FAKE_DRIVE = false;

export const environment = {
  production: true,
  googleClientId: googleClientId(googleClients.development),
};
