# Design system

SyllabusFlow uses a warm editorial visual language: charcoal paper and off-white ink in dark mode, warm ivory paper in light mode, a single amber accent, serif display type for titles and metrics, and restrained system sans-serif for UI text. The system is hand-written CSS with no UI, icon, font or utility framework.

This document describes the tokens and patterns actually implemented in `src/styles/`. Exact values live in `src/styles/tokens.css`; this is the rationale and usage guide.

## Design principles

- **Calm, not clinical.** Warm neutrals replace cold gray and blue technology colours. No gradients, neon, glassmorphism or decorative animation.
- **Editorial hierarchy.** Large serif headings and metrics, small uppercase labels, generous line-height and a measured content width.
- **Quiet depth.** Surfaces are separated by tone and low-contrast warm borders rather than heavy shadows. Shadows stay soft and sparse.
- **One accent.** Amber marks the primary action, active navigation and progress. Status colours are muted sage, orange and violet tints.
- **Honest content.** Empty states and placeholders explain the next phase; no invented subjects, scores or streaks.
- **Accessible by default.** Text meets AA contrast for its size, focus is always visible, controls meet 44px touch targets, and reduced-motion users get effectively no animation.

## Colour

Dark is the product's signature theme and the default when no preference is saved. Light mirrors the same structure on warm ivory. Theme resolution is applied before first paint by the inline script in `index.html`.

### Core tokens

| Token | Light | Dark |
| --- | --- | --- |
| `--color-bg` | `#f6f1e7` | `#171513` |
| `--color-bg-subtle` | `#efe7d8` | `#12100e` |
| `--color-surface` | `#fffcf6` | `#211e1a` |
| `--color-surface-raised` | `#fffdf9` | `#27241f` |
| `--color-sidebar` | `#efe7d9` | `#13110f` |
| `--color-text` | `#241f18` | `#f2ede4` |
| `--color-text-muted` | `#6a6053` | `#b8af9f` |
| `--color-text-faint` | `#786e60` | `#9b9285` |
| `--color-border` | `#dfd5c4` | `rgb(244 233 216 / 10%)` |
| `--color-border-strong` | `#c6b9a4` | `rgb(244 233 216 / 18%)` |
| `--color-primary` | `#e2ae6f` | `#e7b87f` |
| `--color-primary-hover` | `#edbd82` | `#f2c994` |
| `--color-on-primary` | `#2b1c0b` | `#2a1b0c` |
| `--color-primary-soft` | `#f5e6cd` | `rgb(231 184 127 / 14%)` |
| `--color-primary-soft-text` | `#6e4010` | `#f0c995` |
| `--color-focus` | `#8a5314` | `#f4d4a5` |
| `--color-danger` | `#9e3b31` | `#f2a59a` |
| `--color-danger-soft` | `#f7e2dd` | `rgb(224 122 107 / 16%)` |
| `--color-danger-soft-text` | `#7e2b23` | `#f7b9af` |
| `--color-scrim` | `rgb(28 24 19 / 55%)` | `rgb(0 0 0 / 62%)` |

Status tones use soft background/text pairs from the same palette:

| Tone | Soft token | Text token | Typical use |
| --- | --- | --- | --- |
| Amber / accent | `--color-accent-soft` / `--color-primary-soft` | `--color-accent-soft-text` / `--color-primary-soft-text` | Learning topics, primary emphasis |
| Sage | `--color-sage-soft` | `--color-sage-soft-text` | Completed topics, practice, success |
| Orange | `--color-orange-soft` | `--color-orange-soft-text` | Needs revision, warnings, “other” tasks |
| Violet | `--color-violet-soft` | `--color-violet-soft-text` | Revision tasks and review work |
| Neutral | `--color-bg-subtle` | `--color-text-muted` | Not started, quiet metadata |

The implementation maps topic statuses as `not_started → neutral`, `learning → accent`, `needs_revision → orange`, `completed → sage`; task types use amber, violet, sage and orange pills.

### Contrast

Core text pairs were checked with the WCAG relative-luminance formula. Representative ratios:

| Pair | Ratio |
| --- | --- |
| Light text `#241f18` on background `#f6f1e7` | 14.53:1 |
| Light muted text `#6a6053` on surface `#fffcf6` | 6.01:1 |
| Light faint text `#786e60` on surface `#fffcf6` | 4.89:1 |
| Light `on-primary` `#2b1c0b` on primary `#e2ae6f` | 8.26:1 |
| Dark text `#f2ede4` on background `#171513` | 15.62:1 |
| Dark muted text `#b8af9f` on surface `#211e1a` | 7.64:1 |
| Dark faint text `#9b9285` on surface `#211e1a` | 5.41:1 |
| Dark `on-primary` `#2a1b0c` on primary `#e7b87f` | 9.17:1 |
| Light focus `#8a5314` on background `#f6f1e7` | 5.61:1 |
| Dark focus `#f4d4a5` on background `#171513` | 12.84:1 |

All listed pairs meet WCAG AA for normal text (4.5:1) and focus indicators (3:1). This contrast check is documented, not an automated browser assertion.

## Typography

```css
--font-display: 'Iowan Old Style', 'Palatino Linotype', 'Book Antiqua',
  Palatino, Georgia, 'Times New Roman', serif;
--font-sans: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto,
  'Helvetica Neue', Arial, sans-serif;
--font-mono: ui-monospace, SFMono-Regular, Menlo, Consolas,
  'Liberation Mono', monospace;
```

- **Display serif** is used for page titles, hero titles, card titles where appropriate, countdown numbers and progress-ring values. It gives the product its editorial identity without downloading a font.
- **System sans** is used for body copy, controls, navigation and dense metadata.
- **Mono** is reserved for code-like content and is not central to the UI.
- There are no remote font requests. The stack degrades through common serif fonts.

Type scale:

| Token | Size |
| --- | --- |
| `--text-xs` | `0.75rem` |
| `--text-sm` | `0.875rem` |
| `--text-base` | `1rem` |
| `--text-lg` | `1.125rem` |
| `--text-xl` | `1.375rem` |
| `--text-2xl` | `1.75rem` |
| `--text-3xl` | `2.4rem` |
| `--text-4xl` | `clamp(2.6rem, 2rem + 2.4vw, 3.9rem)` |

Line heights are `1.12` (tight), `1.35` (snug) and `1.6` (normal). Weights are 400, 500, 600 and 700.

Micro-labels (`.eyebrow`, `.metric-card__label`, `.panel__eyebrow`, `.ring__label`, nav group labels) are uppercase, small, letter-spaced and use muted or accent text. They provide structure without competing with headings.

Body copy is capped around `68ch` (`--measure`); page subtitles use `60ch`.

## Space, shape and elevation

- Spacing scale: 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80 and 96px (`--space-1` … `--space-24`).
- Radii: 4px extra-small, 8px small, 12px medium, 20px large, 24px extra-large, 999px pill.
- The tap target token is `2.75rem` (44px). Buttons, icon buttons and nav links use it as a minimum height.
- Shadows are warm and subtle in light mode, black and deeper in dark mode. Cards primarily rely on surface tone and a 1px border rather than elevation.
- Surfaces are borderless-feeling: `border: 1px solid var(--color-border)` with the soft border token at 10% in dark mode.
- No gradients and no neon or saturated blue/purple technology palette. Violet appears only as a muted status tint.

## Layout

- App shell: fixed 16rem sidebar (`--sidebar-width`) on desktop, content column max `72rem` (`--content-max`), 40px horizontal desktop padding and 16px mobile padding.
- At **60rem and above**, the sidebar is visible and the mobile drawer is hidden.
- Below **60rem**, the shell becomes a sticky mobile top bar plus a native `<dialog>` drawer. The drawer is `min(21rem, 88vw)` wide.
- Content breakpoints refine dashboard grids at **52rem**, settings and other screens at **36rem**, dialog actions at **32rem**, and full-width page action buttons at **26rem**.
- Pages are designed for 360–1440px. The E2E suite asserts no horizontal overflow at both ends for every route.
- The main column is min-width safe (`min-width: 0`) so long words do not force horizontal scrolling; long strings use wrapping utilities where needed.

## Components

### Buttons

Pill-shaped (`border-radius: var(--radius-pill)`), minimum 44px high, semibold, 0.875rem.

| Variant | Appearance | Use |
| --- | --- | --- |
| Primary | Amber fill, dark ink | One main action per area |
| Secondary | Transparent with strong warm border | Supporting actions |
| Ghost | No border, muted text | Quiet actions and icon buttons |
| Danger | Danger fill | Destructive confirmation |
| Danger ghost | Danger text/border, transparent | Entering the danger zone |

Icon-only buttons are exactly 44px square. Active buttons translate 1px; disabled buttons reduce to 56% opacity with no transform. All controls show the global 3px focus outline.

### Cards and panels

Cards use the surface colour, a 1px warm border, a 20px radius (`--radius-lg`) and generous padding. Inputs use 12px, and dialogs 24px. Card headers pair a serif title with an optional description and badge. Dashboard panels (`exam countdown`, `upcoming tasks`) use the same surface language with a small uppercase eyebrow.

### Badges and status chips

Pill badges with soft tinted backgrounds and matching text. They carry text labels, so status is never conveyed by colour alone. Outline badges use a transparent background with a strong border for quiet labels.

### Forms

Labels are above controls, with hints below and structured error text tied through `aria-describedby`. Inputs and selects use warm surface colours, a 1px border, 8px radius and the 44px minimum height. Focus uses the same visible outline as the rest of the app.

### Progress

- Linear progress: a rounded track with an amber fill driven by a CSS custom property.
- Circular ring (`createProgressRing`): SVG circles rotated −90°, with a warm track, amber stroke and a centred serif value plus uppercase label. Ring sizes are set with `--ring-size`; the dashboard uses 156px, subject detail 140px.
- Rings expose `role="progressbar"` with `aria-valuemin`, `aria-valuemax`, `aria-valuenow` and `aria-valuetext`.

### Empty states and callouts

Empty states pair an inline icon, a heading, one explanatory paragraph and optional actions. They are used instead of fabricated content. Callouts come in informational, sage-success and danger variants and always include an icon and text.

### Dialogs and toasts

- Confirmations use native `<dialog>` with `showModal()`, an `aria-labelledby` title, a description, optional detail callouts and a two-button action row. Focus starts on the typed-phrase input when required, otherwise on Cancel. Escape closes; focus returns to the trigger.
- Destructive dialogs require the exact phrase (`ERASE` or `REPLACE`) before the confirm button enables.
- Toasts appear in a polite region for status and an alert role for errors. Success/info toasts auto-dismiss after 6 seconds; errors stay until dismissed. Each has a 44px dismiss button.

### Navigation

- The sidebar groups links under uppercase labels: Overview, Study, System.
- Active links receive `aria-current="page"`, an amber soft background, stronger text and a 2px inset amber bar.
- The mobile drawer is a modal dialog with a close button, focus containment and a click-outside close.
- The skip link is the first focusable element, translates into view on focus and moves focus to `<main id="main">` without breaking hash routing.
- Hash links preserve normal browser history and allow deep links to survive reloads.

## Motion

Motion is deliberately restrained and functional:

| Token | Value | Use |
| --- | --- | --- |
| `--duration-fast` | 150ms | Hover/active feedback, small transforms |
| `--duration-base` | 200ms | Background and border transitions |
| `--duration-slow` | 250ms | Progress bar/ring changes |
| `--ease-standard` | `cubic-bezier(0.2, 0, 0, 1)` | Most transitions |
| `--ease-out` | `cubic-bezier(0.16, 1, 0.3, 1)` | Drawer and progress reveals |

- The mobile drawer slides in 16px and fades over 200ms.
- Dialogs fade and rise slightly (4px) over 200ms; toasts have a short entrance animation.
- Buttons translate 1px when pressed.
- Progress values transition over 250ms.
- No looping decorative animation exists. The boot spinner is the only looping keyframe animation; the drawer, dialog and toast keyframes are one-shot entrances.
- Under `prefers-reduced-motion: reduce`, all animation and transition durations are set to `0.01ms`, iteration count to 1, and smooth scrolling is disabled. The browser test checks this for a primary button.

## Accessibility

- Semantic landmarks: `<aside>`, `<nav>`, `<main>`, `<header>`, `<footer>`, and one `<h1>` per screen.
- Route changes move focus to the screen `<h1>` and announce the page in a polite live region.
- Skip link as the first tab stop; visible focus ring (3px, 2px offset; 6px offset for the page title).
- Native modal `<dialog>` supplies focus trap, inert background, Escape handling and focus restoration.
- Typed confirmation prevents accidental destructive actions.
- Controls are 44px minimum; the mobile drawer link heights are asserted in E2E.
- Status chips include readable text; no status is colour-only.
- Form fields use explicit labels, hints and `aria-describedby` error wiring; errors use `role="alert"`.
- Theme selection supports `system`, light and dark, and `color-scheme` updates native controls and scrollbars.
- Responsive layout is tested at 360px and 1440px with no horizontal overflow; all 12 routes are checked with zero console errors.

## Content style

- Use plain, calm language: “Revision due today”, “Nothing scheduled yet”, “Stored in this browser”.
- Prefer specifics over hype. No streaks, scores or motivational claims that the data cannot support.
- Empty states explain what will appear and when; placeholder screens carry a visible “Foundation placeholder” badge.
- Imported or user-entered strings are always rendered as text, never as HTML.
- Icons are inline SVG from `src/ui/icons.ts`; there are no icon fonts, remote images or emoji-based controls.
