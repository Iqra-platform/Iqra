import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { appLanguage, deviceLanguages, languagePreference, resolveLanguage } from './app/core/app-language';

document.documentElement.lang = appLanguage;
document.documentElement.dir = appLanguage === 'ar' ? 'rtl' : 'ltr';
window.addEventListener('languagechange', () => {
  if (resolveLanguage(languagePreference(), deviceLanguages()) !== appLanguage) location.reload();
});

bootstrapApplication(App, appConfig).catch((err) => console.error(err));
