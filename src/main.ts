import './styles/index.css';
import { APP_NAME } from './types/constants';
import { NAV_GROUPS, ROUTES } from './routes';
import { resolveHash, startRouter } from './router';
import { renderNotFound } from './screens/not-found';
import { createButton, createButtonLink, createEmptyState } from './ui/components';
import { createPage, createRouteLoading } from './ui/page';
import { createAppShell } from './ui/shell';
import { initTheme } from './ui/theme';
import { registerServiceWorker } from './pwa';

const appRoot = document.getElementById('app');
if (!appRoot) {
  throw new Error('SyllabusFlow could not find its app root (#app).');
}

initTheme();
const shell = createAppShell(NAV_GROUPS);
appRoot.replaceChildren(shell.root);
document.body.append(shell.announcer);

let renderSequence = 0;
let hasRendered = false;

function createErrorScreen(message: string): HTMLElement {
  return createPage({
    eyebrow: 'Application error',
    title: 'Something went wrong',
    subtitle: 'Your stored data has not been changed by this error.',
    children: [
      createEmptyState({
        icon: 'alert-triangle',
        title: 'This screen could not load',
        description: message,
        headingLevel: 2,
        actions: [
          createButton({
            label: 'Try again',
            variant: 'primary',
            icon: 'repeat',
            onClick: () => {
              void renderCurrentRoute();
            }
          }),
          createButtonLink({
            label: 'Back to dashboard',
            href: '#/',
            variant: 'secondary',
            icon: 'dashboard'
          })
        ]
      })
    ]
  });
}

async function renderCurrentRoute(): Promise<void> {
  const sequence = ++renderSequence;
  const resolution = resolveHash(window.location.hash, ROUTES);
  const route = resolution.match?.route ?? null;

  shell.setActivePath(route ? (route.activeNavPath ?? route.path) : null);
  shell.view.replaceChildren(createRouteLoading());

  try {
    const result = resolution.match
      ? await resolution.match.route.render({
          params: resolution.match.params,
          query: resolution.match.query
        })
      : renderNotFound({ params: {}, query: resolution.query });

    if (sequence !== renderSequence) return;

    shell.view.replaceChildren(result.element);
    const pageTitle = result.title ?? route?.title ?? 'Page not found';
    document.title = `${pageTitle} · ${APP_NAME}`;
    shell.announcer.textContent = `${pageTitle} page loaded.`;

    if (hasRendered) {
      const heading = result.element.querySelector<HTMLElement>('[data-page-title]');
      heading?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
    hasRendered = true;
  } catch (error) {
    if (sequence !== renderSequence) return;

    console.error('SyllabusFlow could not render this screen.', error);
    const element = createErrorScreen(
      'The local database could not be read. Check that this browser allows IndexedDB for this site, then try again.'
    );
    shell.view.replaceChildren(element);
    document.title = `Something went wrong · ${APP_NAME}`;
    shell.announcer.textContent = 'This screen could not load.';

    if (hasRendered) {
      element.querySelector<HTMLElement>('[data-page-title]')?.focus({ preventScroll: true });
    }
    hasRendered = true;
  }
}

startRouter(() => {
  void renderCurrentRoute();
});

registerServiceWorker();
