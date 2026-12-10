import { appendChildren, h, type Child } from './dom';

export interface PageOptions {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  actions?: readonly Child[];
  children?: readonly Child[];
  className?: string;
}

/** Standard page scaffold: one h1 that receives focus after client navigation. */
export function createPage(options: PageOptions): HTMLElement {
  const header = h('header', { class: 'page-header' });
  const text = h('div', { class: 'page-header__text' });

  if (options.eyebrow) {
    text.append(h('p', { class: 'eyebrow', text: options.eyebrow }));
  }
  const heading = h('h1', {
    class: 'page-title',
    text: options.title,
    attrs: { tabindex: -1, 'data-page-title': '' }
  });
  text.append(heading);
  if (options.subtitle) {
    text.append(h('p', { class: 'page-subtitle', text: options.subtitle }));
  }
  header.append(text);

  if (options.actions && options.actions.length > 0) {
    const actions = h('div', { class: 'page-actions' });
    appendChildren(actions, options.actions);
    header.append(actions);
  }

  const page = h('div', {
    class: ['page', options.className ?? ''].filter(Boolean).join(' ')
  });
  page.append(header);
  if (options.children) appendChildren(page, options.children);
  return page;
}

export function createRouteLoading(): HTMLElement {
  return h('p', {
    class: 'route-loading',
    text: 'Loading…',
    attrs: { role: 'status' }
  });
}
