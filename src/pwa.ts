/** Registers the service worker only for production builds. Dev and tests are
 * intentionally uncontrolled so edits reload normally. */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;

  window.addEventListener('load', () => {
    navigator.serviceWorker.register(new URL('./sw.js', document.baseURI).href).catch((error) => {
      console.warn('SyllabusFlow service worker registration failed.', error);
    });
  });
}
