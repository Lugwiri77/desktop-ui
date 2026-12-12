# Kastaem desktop

The desktop app for organisations: businesses, schools, churches, property managers and
other institutions. Administrators and staff run visitors, staff, money, schools and
property from it. Personal accounts and Kastaem staff can't sign in here.

It is a Next.js app (React 19, Tailwind 4, Catalyst components, TanStack Query) inside a
Tauri 2 window. It talks to the Kastaem backend (`../backend`), which owns every rule;
the app only shows what the backend allows.

## Where to read

| Topic | Doc |
|---|---|
| What each organisation type and role sees | [docs/organisations-and-access.md](docs/organisations-and-access.md) |
| Cached data, offline behaviour, live connections | [docs/offline-and-caching.md](docs/offline-and-caching.md) |
| Wallet, invoices, reconciliation screens | [docs/payments-screens.md](docs/payments-screens.md) |
| Anything the server does (rules, routes, settings) | [../backend/README.md](../backend/README.md) |

Staff-facing guides live in the app itself, under **Help** (`app/help/`).

## Run it

Needs Node.js, Rust and the backend running on port 8000
([../backend/docs/local-development.md](../backend/docs/local-development.md)).

```bash
npm install
npx tauri dev
```

`npx tauri dev` starts `npm run dev` (Next.js on port 3000) and opens the window. Signing
in goes through the Tauri side, so a plain browser on port 3000 can't sign in.

Build an installer:

```bash
npx tauri build
```

This runs `npm run build`, a static export into `out/`, which Tauri bundles.

### Where the backend is

| Setting | Read by | Default |
|---|---|---|
| `NEXT_PUBLIC_API_URL` in `.env.local` | every request URL, token refresh, chat WebSocket (`lib/config.ts`) | `http://127.0.0.1:8000` |
| `KASTAEM_API_URL` (environment) | the Tauri side's own sign-in and sign-out URLs | `http://127.0.0.1:8000` |

Change both together if the backend runs on another machine.

## How it fits together

- **Sign-in:** `LoginScreen` calls the Tauri command `authenticate_user`
  (`src-tauri/src/lib.rs`), which posts to `/auth/login` with `X-Client-Type: desktop`.
  Tokens and the user's role, organisation type and subcategory go into `localStorage`.
  `lib/roles.ts` reads them back (`loadUserInfo`). Only business and institution
  administrators and staff get in (`isAllowedUser`); personal, external-security and
  super-user accounts are sent back to sign-in.
- **Requests:** `apiRequest` in `lib/api.ts` (which `lib/graphql.ts` uses too) builds
  the URL and hands it to the Tauri command `authenticated_request`, which sends it with
  the bearer token and `X-Client-Type: desktop`. On a 401 it refreshes the token once
  (`/auth/refresh_token`), sharing one refresh between parallel requests; if that fails,
  the user is signed out.
- **One file per feature for server calls:** `lib/*-api.ts` (payments, education,
  real estate, visitors, groups, ticketing, sessions…). Pages don't build requests
  themselves.
- **Static export:** production is plain files, so a detail page takes its id from the
  query string (`/groups/view?id=…`, `useIdParam` in `app/components/use-id-param.ts`),
  not the path.
- **Layout and navigation:** `app/components/application-layout.tsx` builds the sidebar
  from the signed-in user ([docs/organisations-and-access.md](docs/organisations-and-access.md)).

## Adverts

`/adverts` is for administrators only. `app/components/adverts-manager.tsx` is kept
identical to kastaem-ui's `components/organization/AdvertsManager.tsx`. Each app passes
its own `lib/adverts-api.ts`. The desktop app never shows adverts itself. See
[adverts.md](../backend/docs/adverts.md).

## Code layout

```
app/                  one folder per screen (visitors, reception, staff, payments, wallet,
                      education, property-management, church-giving, team-chat, …)
app/components/       Catalyst components, the layout, kastaem-kit.tsx (shared pieces)
app/help/             in-app guides
lib/                  API clients (*-api.ts), roles, query cache, offline queue, websockets
lib/hooks/            shared hooks
src-tauri/            the Tauri shell: sign-in, sign-out, window config
public/               static assets
```

`app/components/catalyst-ui-kit-4/` is the vendor kit, kept as delivered.

## Working rules

- **The backend decides.** Hiding a link is convenience, not security; every rule must
  hold on the server.
- **No `alert()` or `window.confirm()`:** use the `Dialog` and toast components.
- **Theme tokens, not raw colours,** so light and dark both work.
- **A `page.tsx` exports only its page component.** Helpers go in their own files,
  without `'use client'` unless they need it.
- **Never log tokens, codes or personal details.**
- **Docs change with the code.** If a screen's behaviour changes, update the doc that
  describes it.
