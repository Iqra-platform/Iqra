import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthApi } from './auth.service';
import { isGuestMode } from './guest-mode';

/** Sends a signed-out user to /welcome unless they chose local-first guest mode. */
export const signedInGuard: CanActivateFn = () => {
  const auth = inject(AuthApi);
  return auth.state() === 'signed-out' && !isGuestMode() ? inject(Router).createUrlTree(['/welcome']) : true;
};

/** Sends anyone who is not signed out (signed in or expired) to /library. */
export const signedOutGuard: CanActivateFn = () => {
  const auth = inject(AuthApi);
  return auth.state() === 'signed-out' ? true : inject(Router).createUrlTree(['/library']);
};
