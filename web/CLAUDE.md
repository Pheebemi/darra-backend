# Darra Frontend — How the UI Works

## What Darra Is

Darra (darra.com.ng) is a Nigerian marketplace. Sellers list **digital products**
(eBooks, templates, courses, software, music, art) and **event tickets**. Buyers
pay in naira and get instant access: files land in **My Library**, and tickets are
QR codes, emailed and kept in the library, scanned at the gate with the seller's
**Scan tickets** page.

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
| `bg-ink-dark`, `bg-brand-950` | Dark in **both** themes (footer, navy bands and panels) |
| `bg-brand-600` | The deep blue bands, and the frame around the dashboard |

Watch out: `text-ink` turns near-white in dark mode. On something that stays
white in both themes (e.g. a white button on `bg-ink-dark`), use `text-ink-dark`,
or the text disappears in dark mode.

## Shape and type

Big type on flat colour, with the products as the pictures. Build pages from
`src/components/kit.tsx` before writing new classes:

- `btn({ tone, size })` for every button and button-like link.
- Public pages open with `PageHead` or `Band` (blue, navy or sky). A band pulls
  itself up behind the floating nav, so it has to be the first thing on the page.
- `Title`, `H2` for headings: extra bold, tight tracking, sized to their length.
- `Panel` for a group of fields, `Empty` for a list with nothing in it, `Busy` for a
  button's label while it works.
- Lists are rows split by `border-line-strong` lines, not a grid of bordered cards.
- Corners: pills for buttons, `rounded-[28px]` for panels, `rounded-[20px]` inside them.
- Body text is 16px or more. Numbers that change: `tabular-nums`.
- No blue-to-purple gradients, no small uppercase labels above headings.

Dashboard pages render inside `DashboardPage` (`components/dashboard/dashboard-layout.tsx`).
It checks sign-in and role, and draws the title, actions and back link. `Figure`,
`Status`, `Filters`, `Rows` and `Loading` in the same file cover most of what a page
needs. The menu for both roles is `components/dashboard/nav-items.ts`.

## Routes

- `/` home: 3D hero, a section for each category that has something on sale, the
  "Just added" shelf and the seller try-on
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
- `src/lib/product.ts` — prices, dates, places and type names, and `toItem`, which
  turns an API product into what the objects below need.
- `src/components/objects/` — products shown as things: event = ticket, eBook = book,
  audio = record, anything else = card. `flat.tsx` is the drawn version and works
  anywhere. `use-stage.ts` adds the 3D one on the home and product pages: one
  see-through three.js canvas over the page, with each object following its
  `data-slot3d` box. The flat ones show first and stay on slow phones, data saver and
  browsers without WebGL. `?3d=1` / `?3d=0` force either one. `shelf.tsx` lines
  products up on shelves.
- `src/components/site/` — the nav and footer (`chrome.tsx`), the sign-in page frame
  (`auth-shell.tsx`) and the password field.
- `themed-toaster.tsx` for toasts.

## Rules

1. Use the colour tokens above so every screen works in light and dark mode.
2. Anything that depends on the current time or the browser (theme, countdowns)
   renders a stable placeholder until mounted, so server and client markup match.
3. Keep existing hooks and contexts (`@/lib/auth/auth-context`,
   `@/lib/cart/cart-context`) as the source of auth and cart state.
4. Define components outside the component that uses them. One defined inside is a new
   component on every render, so its inputs lose focus after each letter.
5. Run `npx tsc --noEmit` before pushing; CI runs the same type-check.
