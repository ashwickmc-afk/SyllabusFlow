import type { FieldErrors } from '../domain/validation';
import { createButton } from './components';
import { h, uniqueId } from './dom';

export type FormFieldType = 'text' | 'date' | 'number' | 'textarea' | 'select';

export interface FormDialogField {
  name: string;
  label: string;
  type: FormFieldType;
  value?: string;
  placeholder?: string;
  hint?: string;
  required?: boolean;
  options?: ReadonlyArray<{ value: string; label: string }>;
  maxLength?: number;
  min?: number;
  max?: number;
  step?: number;
  autocomplete?: string;
}

export type FormDialogSubmitResult =
  | { ok: true }
  | { ok: false; errors?: FieldErrors; message?: string };

export interface FormDialogOptions {
  title: string;
  description?: string;
  fields: readonly FormDialogField[];
  submitLabel: string;
  cancelLabel?: string;
  tone?: 'primary' | 'danger';
  onSubmit: (
    values: Record<string, string>
  ) => FormDialogSubmitResult | Promise<FormDialogSubmitResult>;
}

type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

/**
 * Accessible data-entry dialog with inline, field-keyed validation.
 *
 * Resolves true when onSubmit reports success, false when the user cancels.
 * Native <dialog> supplies focus containment and Escape; focus is restored to
 * the previously focused element afterwards. No value is ever rendered as HTML.
 */
export function openFormDialog(options: FormDialogOptions): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    const titleId = uniqueId('form-dialog-title');
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    let settled = false;
    let submitting = false;

    const controls = new Map<string, Control>();
    const errorElements = new Map<string, HTMLParagraphElement>();
    const fieldElements = new Map<string, HTMLElement>();

    const errorSummary = h('p', {
      class: 'callout callout--danger form-dialog__error',
      attrs: { role: 'alert', hidden: true }
    });

    const form = h('form', { class: 'dialog__form', attrs: { novalidate: '' } });
    const header = h(
      'div',
      { class: 'dialog__header' },
      h('h2', { class: 'dialog__title', text: options.title, attrs: { id: titleId } })
    );
    if (options.description) {
      header.append(h('p', { class: 'dialog__description', text: options.description }));
    }

    const body = h('div', { class: 'dialog__body' });
    const stack = h('div', { class: 'form-stack' });
    stack.append(errorSummary);

    for (const field of options.fields) {
      const controlId = uniqueId(`field-${field.name}`);
      const errorId = `${controlId}-error`;
      const hintId = `${controlId}-hint`;
      const describedBy: string[] = [errorId];
      if (field.hint) describedBy.push(hintId);

      let control: Control;
      if (field.type === 'textarea') {
        control = h('textarea', {
          class: 'textarea',
          attrs: {
            id: controlId,
            rows: 4,
            maxlength: field.maxLength,
            placeholder: field.placeholder,
            autocomplete: field.autocomplete,
            'aria-describedby': describedBy.join(' ')
          }
        });
        control.value = field.value ?? '';
      } else if (field.type === 'select') {
        control = h('select', {
          class: 'select',
          attrs: {
            id: controlId,
            'aria-describedby': describedBy.join(' ')
          }
        });
        for (const option of field.options ?? []) {
          control.append(h('option', { text: option.label, attrs: { value: option.value } }));
        }
        control.value = field.value ?? field.options?.[0]?.value ?? '';
      } else {
        control = h('input', {
          class: 'input',
          attrs: {
            id: controlId,
            type: field.type,
            placeholder: field.placeholder,
            maxlength: field.maxLength,
            min: field.min,
            max: field.max,
            step: field.step,
            autocomplete: field.autocomplete,
            'aria-describedby': describedBy.join(' ')
          }
        });
        control.value = field.value ?? '';
      }
      if (field.required) control.setAttribute('aria-required', 'true');

      const fieldElement = h('div', { class: 'field' });
      fieldElement.append(
        h('label', {
          class: 'field__label',
          text: field.required ? `${field.label} (required)` : field.label,
          attrs: { for: controlId }
        })
      );
      if (field.hint) {
        fieldElement.append(
          h('p', { class: 'field__hint', text: field.hint, attrs: { id: hintId } })
        );
      }
      fieldElement.append(control);
      const errorElement = h('p', {
        class: 'field__error',
        attrs: { id: errorId, role: 'alert', hidden: true }
      });
      fieldElement.append(errorElement);

      controls.set(field.name, control);
      errorElements.set(field.name, errorElement);
      fieldElements.set(field.name, fieldElement);
      stack.append(fieldElement);
    }

    body.append(stack);

    const cancel = createButton({
      label: options.cancelLabel ?? 'Cancel',
      variant: 'secondary',
      onClick: () => finish(false)
    });
    const submit = createButton({
      label: options.submitLabel,
      variant: options.tone === 'danger' ? 'danger' : 'primary',
      type: 'submit'
    });
    const actions = h('div', { class: 'dialog__actions' }, cancel, submit);
    form.append(header, body, actions);

    const dialog = h(
      'dialog',
      { class: 'dialog', attrs: { 'aria-labelledby': titleId } },
      form
    );
    document.body.append(dialog);

    function clearErrors(): void {
      errorSummary.hidden = true;
      errorSummary.textContent = '';
      for (const [name, element] of errorElements) {
        element.hidden = true;
        element.textContent = '';
        controls.get(name)?.removeAttribute('aria-invalid');
      }
    }

    function showErrors(errors: FieldErrors, message?: string): void {
      let firstInvalid: Control | null = null;
      for (const [name, messages] of Object.entries(errors)) {
        const element = errorElements.get(name);
        const control = controls.get(name);
        if (!element || !control) continue;
        element.textContent = messages.join(' ');
        element.hidden = false;
        control.setAttribute('aria-invalid', 'true');
        if (!firstInvalid) firstInvalid = control;
      }
      if (message) {
        errorSummary.textContent = message;
        errorSummary.hidden = false;
      }
      firstInvalid?.focus();
    }

    function setSubmitting(busy: boolean): void {
      submitting = busy;
      submit.disabled = busy;
      cancel.disabled = busy;
      submit.textContent = busy ? 'Saving…' : options.submitLabel;
    }

    function finish(value: boolean): void {
      if (settled) return;
      settled = true;
      resolve(value);
      if (dialog.open) dialog.close();
    }

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (submitting) return;
      clearErrors();

      const values: Record<string, string> = {};
      const errors: FieldErrors = {};
      for (const field of options.fields) {
        const control = controls.get(field.name);
        if (!control) continue;
        const value = control.value;
        values[field.name] = value;
        if (field.required && value.trim().length === 0) {
          errors[field.name] = [`${field.label} is required.`];
        }
      }
      if (Object.keys(errors).length > 0) {
        showErrors(errors, 'Please complete the required fields.');
        return;
      }

      setSubmitting(true);
      void Promise.resolve(options.onSubmit(values))
        .then((result) => {
          if (settled) return;
          if (result.ok) {
            finish(true);
            return;
          }
          setSubmitting(false);
          showErrors(result.errors ?? {}, result.message ?? 'Please check the form and try again.');
        })
        .catch((error: unknown) => {
          if (settled) return;
          setSubmitting(false);
          showErrors(
            {},
            error instanceof Error ? error.message : 'The form could not be saved.'
          );
        });
    });

    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      if (!submitting) finish(false);
    });
    dialog.addEventListener('close', () => {
      if (!settled) {
        settled = true;
        resolve(false);
      }
      dialog.remove();
      previousFocus?.focus();
    });
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog && !submitting) finish(false);
    });

    dialog.showModal();
    const first = controls.values().next();
    if (!first.done) first.value.focus();
  });
}

/** Builds the update payload expected by the academic services. */
export function trimmedOrUndefined(value: string | undefined): string | undefined {
  const trimmed = value?.trim() ?? '';
  return trimmed.length > 0 ? trimmed : undefined;
}
