import { ErrorHandler, signal } from '@angular/core';

const storageKey = 'learning-lab-error-reports';
const dsn = document.querySelector<HTMLMetaElement>('meta[name="learning-lab-sentry"]')?.content;
const release = document.querySelector<HTMLMetaElement>('meta[name="learning-lab-release"]')?.content;
export const reportsAvailable = Boolean(dsn) && navigator.doNotTrack !== '1' &&
  !(navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl;

function consentId(): string | null {
  try { return localStorage.getItem(storageKey); } catch { return null; }
}
export const reportsEnabled = signal(reportsAvailable && Boolean(consentId()));
let initialized = false;
async function startReports() {
  if (!reportsEnabled() || initialized) return;
  const Sentry = await import('@sentry/browser');
  if (!reportsEnabled() || initialized) return;
  initialized = true;
  Sentry.init({
    dsn, release, environment: 'production', maxBreadcrumbs: 0,
    defaultIntegrations: false, integrations: [Sentry.globalHandlersIntegration(), Sentry.dedupeIntegration()],
    beforeSend(event) {
      const id = consentId();
      if (!id || !reportsEnabled()) return null;
      // Shared experiment URLs and learner-written source can contain private content.
      const exceptions = event.exception?.values;
      if (!exceptions?.length) return null;
      const safeExceptions = [];
      for (const exception of exceptions) {
        const frames = (exception.stacktrace?.frames || []).filter(frame => {
          try {
            const file = new URL(frame.filename || '');
            return file.origin === location.origin && /^\/[\w.-]+\.js$/.test(file.pathname);
          } catch { return false; }
        }).map(frame => ({
          filename: new URL(frame.filename!).pathname,
          lineno: frame.lineno, colno: frame.colno,
        }));
        if (!frames.length) return null;
        safeExceptions.push({ type: 'LearningLabError', value: 'Unhandled Learning Lab application error', stacktrace: { frames } });
      }
      return { type: undefined, event_id: event.event_id, timestamp: event.timestamp, platform: 'javascript',
        level: event.level, exception: { values: safeExceptions }, release, environment: 'production', user: { id } };
    },
  });
}
export function setErrorReports(enabled: boolean) {
  try {
    if (enabled && reportsAvailable) localStorage.setItem(storageKey, consentId() || crypto.randomUUID());
    else localStorage.removeItem(storageKey);
  } catch { return; }
  reportsEnabled.set(reportsAvailable && Boolean(consentId()));
  if (reportsEnabled()) void startReports().catch(() => {});
}
if (reportsEnabled()) void startReports().catch(() => {});

export class LearningLabErrorHandler extends ErrorHandler {
  override handleError(error: unknown) {
    super.handleError(error);
    if (reportsEnabled()) {
      void startReports().then(async () => {
        const sdk = await import('@sentry/browser');
        if (reportsEnabled()) sdk.captureException(error);
      }).catch(() => {});
    }
  }
}
