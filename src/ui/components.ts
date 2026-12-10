import { appendChildren, h, uniqueId, type Child } from './dom';
import { createIcon, type IconName } from './icons';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-ghost';

export interface ButtonOptions {
  label: string;
  variant?: ButtonVariant;
  icon?: IconName;
  iconAfter?: IconName;
  type?: 'button' | 'submit';
  disabled?: boolean;
  block?: boolean;
  ariaLabel?: string;
  onClick?: (event: MouseEvent) => void;
}

export function createButton(options: ButtonOptions): HTMLButtonElement {
  const classes = ['button', `button--${options.variant ?? 'secondary'}`];
  if (options.block) classes.push('button--block');

  const button = h('button', {
    class: classes.join(' '),
    attrs: {
      type: options.type ?? 'button',
      disabled: options.disabled ?? false,
      'aria-label': options.ariaLabel
    }
  });

  if (options.icon) button.append(createIcon(options.icon));
  button.append(document.createTextNode(options.label));
  if (options.iconAfter) button.append(createIcon(options.iconAfter));
  if (options.onClick) button.addEventListener('click', options.onClick);
  return button;
}

export interface ButtonLinkOptions {
  label: string;
  href: string;
  variant?: ButtonVariant;
  icon?: IconName;
  iconAfter?: IconName;
  block?: boolean;
}

export function createButtonLink(options: ButtonLinkOptions): HTMLAnchorElement {
  const classes = ['button', `button--${options.variant ?? 'secondary'}`];
  if (options.block) classes.push('button--block');
  const link = h('a', {
    class: classes.join(' '),
    attrs: { href: options.href }
  });
  if (options.icon) link.append(createIcon(options.icon));
  link.append(document.createTextNode(options.label));
  if (options.iconAfter) link.append(createIcon(options.iconAfter));
  return link;
}

export interface CardOptions {
  title?: string;
  description?: string;
  headingLevel?: 2 | 3 | 4;
  badge?: string;
  content?: readonly Child[];
  actions?: readonly Child[];
  className?: string;
  id?: string;
}

export function createCard(options: CardOptions): HTMLElement {
  const card = h('section', {
    class: ['card', options.className ?? ''].filter(Boolean).join(' '),
    attrs: options.id ? { id: options.id } : undefined
  });

  if (options.title) {
    const titleId = uniqueId('card-title');
    const header = h('div', { class: 'card__header' });
    const text = h('div');
    const headingTag = `h${options.headingLevel ?? 2}` as 'h2' | 'h3' | 'h4';
    const heading = h(headingTag, {
      class: 'card__title',
      text: options.title,
      attrs: { id: titleId }
    });
    text.append(heading);
    if (options.description) {
      text.append(h('p', { class: 'card__description', text: options.description }));
    }
    header.append(text);
    if (options.badge) header.append(createBadge(options.badge));
    card.append(header);
    card.setAttribute('aria-labelledby', titleId);
  }

  if (options.content && options.content.length > 0) {
    const body = h('div', { class: 'card__body' });
    appendChildren(body, options.content);
    card.append(body);
  }

  if (options.actions && options.actions.length > 0) {
    const actions = h('div', { class: 'card__actions' });
    appendChildren(actions, options.actions);
    card.append(actions);
  }

  return card;
}

export type BadgeTone =
  | 'default'
  | 'neutral'
  | 'accent'
  | 'success'
  | 'warning'
  | 'danger'
  | 'outline'
  | 'sage'
  | 'orange'
  | 'violet';

export function createBadge(text: string, tone: BadgeTone = 'default'): HTMLSpanElement {
  return h('span', {
    class: tone === 'default' ? 'badge' : `badge badge--${tone}`,
    text
  });
}

export interface FieldOptions {
  label: string;
  control: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
  hint?: string;
  error?: string;
  id?: string;
}

export function createField(options: FieldOptions): HTMLDivElement {
  const controlId = options.id ?? options.control.id ?? uniqueId('field');
  options.control.id = controlId;

  const label = h('label', {
    class: 'field__label',
    text: options.label,
    attrs: { for: controlId }
  });

  const describedBy: string[] = [];
  const existingDescribedBy = options.control.getAttribute('aria-describedby');
  if (existingDescribedBy) describedBy.push(existingDescribedBy);

  const field = h('div', { class: 'field' }, label);

  if (options.hint) {
    const hintId = `${controlId}-hint`;
    field.append(h('p', { class: 'field__hint', text: options.hint, attrs: { id: hintId } }));
    describedBy.push(hintId);
  }

  if (options.error) {
    const errorId = `${controlId}-error`;
    field.append(
      h('p', {
        class: 'field__error',
        text: options.error,
        attrs: { id: errorId, role: 'alert' }
      })
    );
    describedBy.push(errorId);
    options.control.setAttribute('aria-invalid', 'true');
  }

  if (describedBy.length > 0) {
    options.control.setAttribute('aria-describedby', describedBy.join(' '));
  }

  field.append(options.control);
  return field;
}

export interface TextInputOptions {
  id?: string;
  type?: 'text' | 'file' | 'search';
  value?: string;
  placeholder?: string;
  autocomplete?: string;
  maxLength?: number;
  required?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  accept?: string;
  onInput?: (event: Event) => void;
  onChange?: (event: Event) => void;
}

export function createTextInput(options: TextInputOptions): HTMLInputElement {
  const input = h('input', {
    class: 'input',
    attrs: {
      id: options.id,
      type: options.type ?? 'text',
      placeholder: options.placeholder,
      autocomplete: options.autocomplete,
      maxlength: options.maxLength,
      required: options.required ?? false,
      disabled: options.disabled ?? false,
      'aria-label': options.ariaLabel,
      accept: options.accept
    }
  });

  if (options.value !== undefined) input.value = options.value;
  if (options.onInput) input.addEventListener('input', options.onInput);
  if (options.onChange) input.addEventListener('change', options.onChange);
  return input;
}

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectOptions {
  id?: string;
  value?: string;
  options: readonly SelectOption[];
  ariaLabel?: string;
  disabled?: boolean;
  onChange?: (event: Event) => void;
}

export function createSelect(options: SelectOptions): HTMLSelectElement {
  const select = h('select', {
    class: 'select',
    attrs: {
      id: options.id,
      'aria-label': options.ariaLabel,
      disabled: options.disabled ?? false
    }
  });

  for (const option of options.options) {
    select.append(h('option', { text: option.label, attrs: { value: option.value } }));
  }
  if (options.value !== undefined) select.value = options.value;
  if (options.onChange) select.addEventListener('change', options.onChange);
  return select;
}

export interface ProgressOptions {
  value: number;
  max: number;
  label: string;
  valueText?: string;
}

export function createProgress(options: ProgressOptions): HTMLDivElement {
  const percent =
    options.max > 0 ? Math.round((Math.min(options.value, options.max) / options.max) * 100) : 0;
  const bar = h('div', { class: 'progress__bar' });
  bar.style.setProperty('--progress-value', `${Math.max(0, percent)}%`);

  return h(
    'div',
    { class: 'progress' },
    h(
      'div',
      { class: 'progress__meta' },
      h('span', { text: options.label }),
      h('span', { text: options.valueText ?? `${percent}%` })
    ),
    h(
      'div',
      {
        class: 'progress__track',
        attrs: {
          role: 'progressbar',
          'aria-label': options.label,
          'aria-valuemin': 0,
          'aria-valuemax': 100,
          'aria-valuenow': percent
        }
      },
      bar
    )
  );
}

export interface ProgressRingOptions {
  value: number;
  max: number;
  label: string;
  valueText?: string;
  size?: number;
  tone?: 'amber' | 'sage' | 'orange' | 'violet';
}

export function createProgressRing(options: ProgressRingOptions): HTMLDivElement {
  const percent =
    options.max > 0 ? Math.round((Math.min(options.value, options.max) / options.max) * 100) : 0;
  const clamped = Math.min(100, Math.max(0, percent));
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const tone = options.tone ?? 'amber';

  const wrapper = h('div', {
    class: `ring ring--${tone}`,
    attrs: {
      role: 'progressbar',
      'aria-label': options.label,
      'aria-valuemin': 0,
      'aria-valuemax': 100,
      'aria-valuenow': clamped,
      'aria-valuetext': options.valueText ?? `${clamped}%`
    }
  });
  wrapper.style.setProperty('--ring-size', `${options.size ?? 140}px`);

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'ring__svg');
  svg.setAttribute('viewBox', '0 0 120 120');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');

  const track = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  track.setAttribute('class', 'ring__track');
  track.setAttribute('cx', '60');
  track.setAttribute('cy', '60');
  track.setAttribute('r', String(radius));
  track.setAttribute('stroke-width', '7');

  const bar = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  bar.setAttribute('class', 'ring__bar');
  bar.setAttribute('cx', '60');
  bar.setAttribute('cy', '60');
  bar.setAttribute('r', String(radius));
  bar.setAttribute('stroke-width', '7');
  bar.style.strokeDasharray = String(circumference);
  bar.style.strokeDashoffset = String(circumference * (1 - clamped / 100));

  svg.append(track, bar);
  wrapper.append(
    svg,
    h(
      'div',
      { class: 'ring__center' },
      h('span', { class: 'ring__value', text: options.valueText ?? `${clamped}%` }),
      h('span', { class: 'ring__label', text: options.label })
    )
  );
  return wrapper;
}

export interface EmptyStateOptions {
  icon: IconName;
  title: string;
  description: string;
  actions?: readonly Child[];
  headingLevel?: 2 | 3 | 4;
}

export function createEmptyState(options: EmptyStateOptions): HTMLDivElement {
  const headingTag = `h${options.headingLevel ?? 3}` as 'h2' | 'h3' | 'h4';
  const container = h(
    'div',
    { class: 'empty-state' },
    h('div', { class: 'empty-state__icon' }, createIcon(options.icon)),
    h(headingTag, { class: 'empty-state__title', text: options.title }),
    h('p', { class: 'empty-state__description', text: options.description })
  );
  if (options.actions && options.actions.length > 0) {
    const actions = h('div', { class: 'empty-state__actions' });
    appendChildren(actions, options.actions);
    container.append(actions);
  }
  return container;
}

/* Toasts ---------------------------------------------------------------- */

type ToastTone = 'info' | 'success' | 'error' | 'warning';

function toastRegion(): HTMLElement {
  const existing = document.querySelector<HTMLElement>('.toast-region');
  if (existing) return existing;
  const region = h('div', {
    class: 'toast-region',
    attrs: { 'aria-label': 'Notifications' }
  });
  document.body.append(region);
  return region;
}

export function showToast(message: string, tone: ToastTone = 'info'): void {
  const region = toastRegion();
  const toast = h('div', {
    class: `toast toast--${tone === 'info' ? 'success' : tone}`,
    attrs: { role: tone === 'error' ? 'alert' : 'status' }
  });
  const close = h(
    'button',
    {
      class: 'toast__close',
      attrs: { type: 'button', 'aria-label': 'Dismiss notification' },
      on: {
        click: () => remove()
      }
    },
    createIcon('close')
  );

  const remove = (): void => {
    window.clearTimeout(timer);
    toast.remove();
  };

  toast.append(h('p', { class: 'toast__message', text: message }), close);
  region.append(toast);

  toast.addEventListener('focusin', () => window.clearTimeout(timer));
  const timer =
    tone === 'error'
      ? 0
      : window.setTimeout(() => {
          if (!toast.contains(document.activeElement)) remove();
        }, 6_000);
}

/* Dialogs --------------------------------------------------------------- */

export interface ConfirmDialogOptions {
  title: string;
  message?: string;
  details?: readonly Child[];
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'primary' | 'danger';
  /** When set, the confirm button stays disabled until this exact phrase is typed. */
  requirePhrase?: string;
}

/** Native <dialog>-based confirmation with focus containment and Escape support. */
export function confirmAction(options: ConfirmDialogOptions): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    const titleId = uniqueId('dialog-title');
    let settled = false;
    let phraseInput: HTMLInputElement | null = null;
    let errorText: HTMLParagraphElement | null = null;

    const form = h('form', { class: 'dialog__form' });
    const header = h(
      'div',
      { class: 'dialog__header' },
      h('h2', {
        class: 'dialog__title',
        text: options.title,
        attrs: { id: titleId }
      })
    );
    if (options.message) {
      header.append(h('p', { class: 'dialog__description', text: options.message }));
    }

    const body = h('div', { class: 'dialog__body' });
    if (options.details) appendChildren(body, options.details);

    if (options.requirePhrase) {
      const inputId = uniqueId('confirm-phrase');
      phraseInput = h('input', {
        class: 'input',
        attrs: {
          id: inputId,
          type: 'text',
          autocomplete: 'off',
          autocapitalize: 'characters',
          spellcheck: false
        }
      });
      const field = h('div', { class: 'field' });
      field.append(
        h('label', {
          class: 'field__label',
          text: `Type ${options.requirePhrase} to confirm`,
          attrs: { for: inputId }
        })
      );
      field.append(phraseInput);
      errorText = h('p', {
        class: 'field__error',
        text: `The phrase must exactly match ${options.requirePhrase}.`,
        attrs: { hidden: true }
      });
      field.append(errorText);
      body.append(field);
    }

    const cancel = createButton({
      label: options.cancelLabel ?? 'Cancel',
      variant: 'secondary',
      onClick: () => finish(false)
    });
    const confirm = createButton({
      label: options.confirmLabel,
      variant: options.tone === 'danger' ? 'danger' : 'primary',
      type: 'submit',
      disabled: Boolean(options.requirePhrase)
    });

    if (phraseInput) {
      phraseInput.addEventListener('input', () => {
        const matches = phraseInput?.value === options.requirePhrase;
        confirm.disabled = !matches;
        if (errorText) errorText.hidden = true;
      });
    }

    const actions = h('div', { class: 'dialog__actions' }, cancel, confirm);
    form.append(header, body, actions);
    const dialog = h(
      'dialog',
      { class: 'dialog', attrs: { 'aria-labelledby': titleId } },
      form
    );
    document.body.append(dialog);

    const finish = (value: boolean): void => {
      if (settled) return;
      settled = true;
      resolve(value);
      dialog.close();
    };

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (options.requirePhrase && phraseInput?.value !== options.requirePhrase) {
        if (errorText) errorText.hidden = false;
        phraseInput?.setAttribute('aria-invalid', 'true');
        phraseInput?.focus();
        return;
      }
      finish(true);
    });

    dialog.addEventListener('close', () => {
      if (!settled) {
        settled = true;
        resolve(false);
      }
      dialog.remove();
    });

    dialog.showModal();
    if (phraseInput) {
      phraseInput.focus();
    } else {
      cancel.focus();
    }
  });
}
