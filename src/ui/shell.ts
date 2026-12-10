import { APP_NAME, APP_VERSION } from '../types/constants';
import { h } from './dom';
import { createIcon, type IconName } from './icons';

/**
 * Navigation metadata the shell needs. Passed in by the app entry instead of
 * importing the route registry, which would create a ui -> routes -> screens
 * layering cycle.
 */
export interface NavRoute {
  path: string;
  title: string;
  icon: IconName;
  navLabel?: string;
}

export interface NavGroup {
  label: string;
  routes: readonly NavRoute[];
}

export interface AppShell {
  root: HTMLElement;
  view: HTMLElement;
  announcer: HTMLElement;
  setActivePath: (path: string | null) => void;
}

function brandLink(): HTMLAnchorElement {
  const link = h('a', {
    class: 'brand',
    attrs: { href: '#/', 'aria-label': `${APP_NAME} dashboard` }
  });
  link.append(
    h('img', {
      class: 'brand__mark',
      attrs: { src: './icons/icon-192.svg', width: 36, height: 36, alt: '' }
    }),
    h(
      'span',
      {},
      h('span', { class: 'brand__name', text: APP_NAME }),
      h('span', { class: 'brand__tagline', text: 'Study, locally' })
    )
  );
  return link;
}

function navigation(navGroups: readonly NavGroup[], ariaLabel: string, onNavigate?: () => void): HTMLElement {
  const nav = h('nav', { class: 'nav', attrs: { 'aria-label': ariaLabel } });

  for (const group of navGroups) {
    if (group.routes.length === 0) continue;
    const section = h('div', { class: 'nav__group' });
    section.append(h('p', { class: 'nav__label', text: group.label }));
    const list = h('ul', { class: 'nav__list' });
    for (const route of group.routes) {
      const link = h('a', {
        class: 'nav__link',
        attrs: { href: `#${route.path}` },
        on: onNavigate ? { click: () => onNavigate() } : undefined
      });
      link.dataset.navPath = route.path;
      link.append(createIcon(route.icon), document.createTextNode(route.navLabel ?? route.title));
      list.append(h('li', {}, link));
    }
    section.append(list);
    nav.append(section);
  }

  return nav;
}

function sidebarFooter(): HTMLElement {
  return h(
    'div',
    { class: 'sidebar__footer' },
    h('p', { text: 'Offline-first. No accounts, no telemetry.' }),
    h('p', { text: `${APP_NAME} v${APP_VERSION}` })
  );
}

export function createAppShell(navGroups: readonly NavGroup[]): AppShell {
  const sidebar = h('aside', { class: 'sidebar', attrs: { 'aria-label': 'Sidebar' } });
  sidebar.append(brandLink(), navigation(navGroups, 'Primary'), sidebarFooter());

  const menuButton = h('button', {
    class: 'button button--ghost button--icon',
    attrs: {
      type: 'button',
      'aria-label': 'Open navigation',
      'aria-haspopup': 'dialog',
      'aria-controls': 'mobile-navigation',
      'aria-expanded': 'false'
    }
  });
  menuButton.append(createIcon('menu'));

  const mobileTopbar = h(
    'header',
    { class: 'mobile-topbar' },
    brandLink(),
    menuButton
  );

  const drawer = h('dialog', {
    class: 'nav-drawer',
    attrs: {
      id: 'mobile-navigation',
      'aria-labelledby': 'mobile-navigation-title'
    }
  });
  const closeDrawer = (): void => {
    if (drawer.open) drawer.close();
  };
  const drawerCloseButton = h('button', {
    class: 'button button--ghost button--icon',
    attrs: { type: 'button', 'aria-label': 'Close navigation' },
    on: { click: closeDrawer }
  });
  drawerCloseButton.append(createIcon('close'));

  const drawerHeader = h(
    'div',
    { class: 'nav-drawer__header' },
    h('h2', { class: 'brand__name', text: APP_NAME, attrs: { id: 'mobile-navigation-title' } }),
    drawerCloseButton
  );
  drawer.append(drawerHeader, navigation(navGroups, 'Mobile navigation', closeDrawer), sidebarFooter());

  menuButton.addEventListener('click', () => {
    drawer.showModal();
    menuButton.setAttribute('aria-expanded', 'true');
    drawerCloseButton.focus();
  });
  drawer.addEventListener('close', () => {
    menuButton.setAttribute('aria-expanded', 'false');
  });
  drawer.addEventListener('click', (event) => {
    if (event.target === drawer) closeDrawer();
  });

  const view = h('div', { class: 'view' });
  const main = h(
    'main',
    {
      class: 'main',
      attrs: { id: 'main', tabindex: -1 }
    },
    view
  );

  const footer = h(
    'footer',
    { class: 'app-footer' },
    h('p', {
      text: `${APP_NAME} v${APP_VERSION} · Local-first · Your study data stays in this browser.`
    })
  );

  const mainColumn = h('div', { class: 'main-column' }, main, footer);

  const skipLink = h('a', {
    class: 'skip-link',
    text: 'Skip to main content',
    attrs: { href: '#main' }
  });
  skipLink.addEventListener('click', (event) => {
    event.preventDefault();
    main.focus();
  });

  const root = h('div', { class: 'app-shell' });
  root.append(skipLink, mobileTopbar, sidebar, drawer, mainColumn);

  const announcer = h('div', {
    class: 'sr-only route-announcer',
    attrs: { id: 'route-announcer', 'aria-live': 'polite', 'aria-atomic': 'true' }
  });

  function setActivePath(path: string | null): void {
    for (const link of root.querySelectorAll<HTMLAnchorElement>('[data-nav-path]')) {
      if (path !== null && link.dataset.navPath === path) {
        link.setAttribute('aria-current', 'page');
      } else {
        link.removeAttribute('aria-current');
      }
    }
  }

  return { root, view, announcer, setActivePath };
}
