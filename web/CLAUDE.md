# Darra Frontend — How the UI Works

## What Darra Is

Darra (darra.com.ng) is a Nigerian marketplace. Sellers list **digital products**
(eBooks, templates, courses, software, music, art) and **event tickets**. Buyers
pay in naira and get instant access: files land in **My Library**, and tickets are
QR codes, emailed and kept in the library, scanned at the gate with the seller's
**Verify QR** page.

"Event" and "ticket" are real features — use those words where they apply (event
pages, ticket tiers, "Get Tickets", the scanner). For downloadable goods say
"product", "library" and "purchase".

## Stack

- Next.js 16 (App Router), React 19, Tailwind CSS v4, shadcn/ui (`src/components/ui`),
  lucide-react icons, sonner toasts.
- Font: **Plus Jakarta Sans** (`--font-sans`); Geist Mono for code.
- Backend: Django REST API. Browser code calls the Next route handlers in
  `src/app/api/*`, which proxy to Django; server components fetch Django directly
  (`NEXT_PUBLIC_API_BASE_URL`).
- Light and dark themes (`theme-provider.tsx`, `theme-toggle.tsx`); dark mode is the
  `.dark` class.

## Colour — use the tokens, not hex

Tokens live in `src/app/globals.css` and flip automatically in dark mode, so a
component written with them works in both themes. Avoid raw colours like
`bg-white`, `text-gray-500` or `#5465FF` in components.

| Utility | Use for |
|---|---|
| `bg-page` | Page background |
| `bg-surface`, `bg-surface-2` | Cards, panels, raised surfaces |
| `bg-inset` | Filled wells, disabled/ended states |
| `border-line`, `border-line-strong` | Borders, dividers, inputs |
| `text-ink`, `text-ink-soft` | Headings |
| `text-strong`, `text-body`, `text-subtle`, `text-faint` | Body text, descending emphasis |
| `text-accent-link` | Brand-coloured text and icons |
| `bg-brand-soft`, `bg-brand-softer` | Subtle brand-tinted backgrounds |
| `bg-brand-500` (hover `bg-brand-600`) | Primary buttons and badges — Darra blue **#5465FF** |
| `text-ok` / `bg-ok-soft`, `text-warn` / `bg-warn-soft`, `text-err` / `bg-err-soft` | Status |
| `bg-ink-dark` | Sections that are dark in **both** themes (footer, dashboard sidebar) |

Watch out: `text-ink` turns near-white in dark mode. On something that stays
white in both themes (e.g. a white button on `bg-ink-dark`), use `text-ink-dark`,
or the text disappears in dark mode.

## Shape and type

- Cards and panels: `rounded-3xl border border-line bg-surface`.
- Buttons and pills: `rounded-full`.
- Section labels: `text-sm font-semibold uppercase tracking-widest text-accent-link`.
- Headings: `font-semibold text-ink`. Numbers that change (prices, counters):
  `tabular-nums`.
- No blue-to-purple gradients; use flat brand fills.

## Routes

- `/` home: 3D hero, a section for each category that has something on sale, the
  "Just added" shelf and the seller try-on. It has its own header and footer
- `/products`, `/products/[id]` browse and detail (events show tiers, map, countdown);
  `/products?type=event|pdf|docx|mp3` opens on that category
- `/stores`, `/store/[brand_slug]` seller stores
- `/cart`, `/payment/callback` checkout and payment confirmation
- `/dashboard/buyer/library` My Library; `/dashboard/seller/*` seller tools
  (inventory, create-event, orders, discounts, earnings, store, verify-tickets)
- `/tickets` and `/account/tickets` are legacy paths that redirect to
  `/products` and `/dashboard/buyer/library`.

## Useful shared pieces

- `src/lib/featured.ts` — the staff-featured product (partner event) used by
  `featured-bar.tsx` (announcement strip on every page but home). On the home page a
  featured event is the first one on the 3D ticket.
- `src/lib/countdown.ts` — `useEventPhase(start, end)` for live event countdowns
  (upcoming / happening now / ended), ticking each second.
- `src/components/home3d/` — the home page. Products are shown as objects:
  event = ticket, eBook = book, audio = record. `stage.ts` runs one see-through
  three.js canvas over the page, and each object follows the `data-slot3d` box CSS
  puts in the layout. `flat.tsx` holds the flat versions, which show first and stay
  on slow phones, data saver and browsers without WebGL. `?3d=1` / `?3d=0` force
  either one.
- `safe-image.tsx` for remote images; `themed-toaster.tsx` for toasts.

## Rules

1. Use the colour tokens above so every screen works in light and dark mode.
2. Anything that depends on the current time or the browser (theme, countdowns)
   renders a stable placeholder until mounted, so server and client markup match.
3. Keep existing hooks and contexts (`@/lib/auth/auth-context`,
   `@/lib/cart/cart-context`) as the source of auth and cart state.
4. Run `npx tsc --noEmit` before pushing; CI runs the same type-check.
