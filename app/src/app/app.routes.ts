import { Routes } from '@angular/router';
import { inject } from '@angular/core';
import { Communication } from './communication/communication';
import { signedInGuard, signedOutGuard } from './auth/auth.guard';
import { LibraryPage } from './pages/library/library.page';
import { EPUB_ID_PREFIX } from './books/book-format';
import { canOpenGatewayCheck } from '../environments/dev-gateway';
import { DEBUG_TOOLS } from './debug/debug-flag';

declare const IQRA_DEV_GATEWAY_CLIENT_ID: string | undefined;

let reviewPage: ReturnType<typeof importReview> | undefined;
function importReview() {
  return import('./review/review.page').then((m) => m.ReviewPage);
}
export function loadReviewPage() {
  return reviewPage ??= importReview().catch((error) => {
    reviewPage = undefined;
    throw error;
  });
}

let notesPage: ReturnType<typeof importNotes> | undefined;
function importNotes() {
  return import('./notes/notes.page').then((m) => m.NotesPage);
}
export function loadNotesPage() {
  return notesPage ??= importNotes().catch((error) => {
    notesPage = undefined;
    throw error;
  });
}

export const routes: Routes = [
  { path: '', redirectTo: 'library', pathMatch: 'full' },
  { path: 'welcome', loadComponent: () => import('./pages/welcome.component').then((m) => m.WelcomePage), canActivate: [signedOutGuard] },
  { path: 'library', component: LibraryPage, canActivate: [signedInGuard] },
  { path: 'library/sources', loadComponent: () => import('./books/sources/book-sources.page').then((m) => m.BookSourcesPage), canActivate: [signedInGuard] },
  { path: 'notes', loadComponent: loadNotesPage, canActivate: [signedInGuard] },
  { path: 'import-reading', loadComponent: () => import('./data/reading-imports/reading-import.page').then((m) => m.ReadingImportPage), canActivate: [signedInGuard] },
  { path: 'review', loadComponent: loadReviewPage, canActivate: [signedInGuard] },
  { path: 'stats', redirectTo: 'profile/stats', pathMatch: 'full' },
  { path: 'community', loadComponent: () => import('./community/community.page').then((m) => m.CommunityPage), canActivate: [signedInGuard] },
  { path: 'profile', loadComponent: () => import('./profile/profile.page').then((m) => m.ProfilePage), canActivate: [signedInGuard] },
  { path: 'notifications', canMatch: [() => inject(Communication).notifications()], canActivate: [signedInGuard],
    loadComponent: () => import('./communication/notifications.page').then(m => m.NotificationsPage) },
  { path: 'settings/coupon', canMatch: [() => inject(Communication).coupons()], canActivate: [signedInGuard],
    loadComponent: () => import('./communication/coupon.page').then(m => m.CouponPage) },
  { path: 'profile/contact', redirectTo: 'settings/contact', pathMatch: 'full' },
  { path: 'settings/contact', canMatch: [() => inject(Communication).contact()], canActivate: [signedInGuard],
    loadComponent: () => import('./settings/settings.page').then(m => m.SettingsPage), data: { section: 'contact' } },
  { path: 'profile/badges', loadComponent: () => import('./badges/badges.page').then((m) => m.BadgesPage), canActivate: [signedInGuard] },
  { path: 'profile/stats', loadComponent: () => import('./stats/stats.page').then((m) => m.StatsPage), canActivate: [signedInGuard] },
  { path: 'profile/privacy', redirectTo: '/settings?legal=privacy', pathMatch: 'full' },
  { path: 'profile/terms', redirectTo: '/settings?legal=terms', pathMatch: 'full' },
  { path: 'privacy', redirectTo: '/settings/privacy', pathMatch: 'full' },
  { path: 'settings/privacy', loadComponent: () => import('./settings/settings.page').then((m) => m.SettingsPage), data: { section: 'privacy' }, canActivate: [signedInGuard] },
  { path: 'settings', loadComponent: () => import('./settings/settings.page').then((m) => m.SettingsPage), canActivate: [signedInGuard] },
  { path: 'settings/downloads', loadComponent: () => import('./settings/downloads.page').then((m) => m.DownloadsPage), canActivate: [signedInGuard] },
  { path: 'profile/downloads', redirectTo: 'settings/downloads', pathMatch: 'full' },
  { path: 'read/:bookId', canMatch: [(_route, segments) => segments[1]?.path.startsWith(EPUB_ID_PREFIX) ?? false], loadComponent: () => import('./epub/epub-reader.page').then((m) => m.EpubReaderPage), canActivate: [signedInGuard] },
  { path: 'read/:bookId', loadComponent: () => import('./reader/reader.page').then((m) => m.ReaderPage), canActivate: [signedInGuard] },
  ...(typeof IQRA_DEV_GATEWAY_CLIENT_ID === 'string' && IQRA_DEV_GATEWAY_CLIENT_ID ? [{
    path: 'dev/gateway-sign-in',
    canMatch: [() => canOpenGatewayCheck(DEBUG_TOOLS, globalThis.location?.origin ?? '')],
    loadComponent: () => import('./debug/dev-gateway-sign-in.page').then(m => m.DevGatewaySignInPage),
  }] : []),
  { path: '**', redirectTo: 'library' },
];
