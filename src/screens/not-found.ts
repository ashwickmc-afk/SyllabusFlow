import type { ScreenContext, ScreenResult } from '../routes';
import { createButtonLink, createEmptyState } from '../ui/components';
import { h } from '../ui/dom';
import { createPage } from '../ui/page';

/**
 * Friendly 404 used for unknown hash routes. The attempted path is not echoed
 * to avoid reflecting arbitrary URL fragments into the page.
 */
export function renderNotFound(_context: ScreenContext): ScreenResult {
  return {
    title: 'Page not found',
    element: createPage({
      eyebrow: 'Error 404',
      title: 'Page not found',
      subtitle: 'That address is not part of SyllabusFlow. Your study data is unaffected.',
      children: [
        h(
          'div',
          { class: 'not-found' },
          h('p', {
            class: 'not-found__code',
            text: '404',
            attrs: { 'aria-hidden': 'true' }
          }),
          createEmptyState({
            icon: 'lock',
            title: 'Nothing lives at this address',
            description:
              'Use the navigation to return to a real screen. Deep links work for every route in the app, but this one does not match any of them.',
            headingLevel: 2,
            actions: [
              createButtonLink({
                label: 'Back to dashboard',
                href: '#/',
                variant: 'primary',
                icon: 'dashboard'
              }),
              createButtonLink({
                label: 'Open settings',
                href: '#/settings',
                variant: 'secondary',
                icon: 'sliders'
              })
            ]
          })
        )
      ],
      className: 'not-found-page'
    })
  };
}
