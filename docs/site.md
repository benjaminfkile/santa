# WMSFO v2 public site: technical design

The public site is a static single-page application: Vite, React 19, TypeScript, deployed on Vercel. It reads three JSON objects, media, and icons from the CDN (plus one API read for the panel's preview frame), listens to one hub channel, and performs exactly four kinds of authenticated write (`POST /cookies`, the `/me/subscriptions` family, `PUT /me/seen`, and `PUT /me/preferences`, and nothing else) plus the three anonymous POSTs (`/contact`, `/subscriptions/verify`, `/subscriptions/unsubscribe`). It never calls the API for a read. Every name and shape below is the one in the shared contracts; where this document says "contracts 1.2" it means that section of the contracts document.

Visual design is a separate track. This document covers structure and behaviour only.

---

## 1. Stack

| Concern | Choice |
|---|---|
| Build | Vite 8, `@vitejs/plugin-react`, TypeScript strict, ES2020 target; `oxlint` for linting |
| UI | React 19, `react-router-dom` v7 (browser router) |
| Store | One framework-free module (`src/store`), exposed to React through `useSyncExternalStore` |
| Realtime | `@microsoft/signalr`, WebSockets only, negotiation skipped, dynamic import |
| Map | Google Maps JavaScript API through `@googlemaps/js-api-loader`, dynamic import |
| Auth | The site's own pages over the Cognito Identity Provider API through `amazon-cognito-identity-js` (SRP sign-in, sign-up, confirmation, password reset, refresh), dynamic import; no hosted UI, no redirect |
| Types | Generated from the vendored `contracts/` folder: `openapi-typescript` for REST, `json-schema-to-typescript` for the CDN objects |
| Tests | Vitest + Testing Library for units and the status switch; Playwright for the preview site |
| Hosting | One Vercel project, git-integrated: `main` is Production at `https://<site-domain>`, `dev` is the Preview branch at `https://<preview-site-domain>` |
| Package manager | npm, lockfile committed, Node 22 |

No server functions, no service worker, no server rendering.

---

## 2. Project structure

```
santa/
  index.html                      CSP meta and preconnect built from VITE_ values at build time
  vite.config.ts
  vercel.json                     SPA rewrite and static headers (section 21)
  package.json
  tsconfig.json
  .env.example                    every VITE_ key with a placeholder value
  contracts/                      vendored copy of the API repo's contracts/ folder
  CONTRACTS_SHA                   API commit the copy came from
  public/
    favicon.svg, robots.txt, manifest.webmanifest
  src/
    main.tsx                      env validation, analytics gate, store start, render
    app/
      App.tsx                     router, error boundary, shell
      routes.tsx                  route table (section 4)
      ScrollToTop.tsx             scroll to the top or the hash anchor on navigation (section 4)
      Shell.tsx                   nav menu, sign-in link, banners (updates paused, offline, preview), footer
      HeaderLinks.tsx             the header link buttons from settings.headerLinks, first in the actions row (section 7.7)
      PriorityNav.tsx             the inline nav above 760 px with its More menu (section 7.7)
      navOverflow.ts              the More menu's collapse math
    config/
      env.ts                      typed, validated import.meta.env
    contracts/
      generated/                  types generated from ../../contracts (checked in)
      index.ts                    LiveObject, Snapshot, Sponsor, CookieType, ApiError re-exports
    store/
      store.ts                    createStore, getState, subscribe, select
      types.ts                    Store (contracts 1.9) and Diagnostics
      applyLive.ts                shouldReplace, applyLive (pure)
      liveState.ts                selectLiveState, selectTimeReady (pure)
      cadence.ts                  isHubQuiet, pollCadenceMs (pure)
      loop.ts                     startDataLoop: startup, poll timer, visibility, URL changes
      fetchers.ts                 fetchLive, fetchSnapshot (schemaVersion check)
      hub.ts                      startHub: connection, join, ack, evictions, reconnect
      backoff.ts                  1 s, 2 s, 3 s, then 5 s forever
      useStore.ts                 React binding and selectors
    auth/
      cognito.ts                  amazon-cognito-identity-js wrapper (lazy): signUp, confirm, resend, signIn (SRP), forgot, reset, refresh, revoke, current session
      session.ts                  token storage (localStorage), expiry, getIdToken with refresh
      getIdToken.ts               re-exports the bearer for API calls (section 11.4)
      errors.ts                   Cognito error names to site copy
      AuthProvider.tsx            auth state for React, sign-out
    alerts/
      AlertsProvider.tsx          useAlerts: the snapshot's alerts, the unread count against the read marker, markSeen (section 7.7)
      seenMarker.ts               the read marker under wmsfo.alerts.seenId: read, raise, subscribe (section 7.7)
      SubscriptionProvider.tsx    useSubscription: the subscription flag, the one GET /me, and the preferences sync's lifetime (sections 6.1 and 7.7)
      AlertsBell.tsx              the header's alerts bell, its badge and swing, BellGlyph
      AlertsDialog.tsx            the alerts dialog on the shared dialog recipe
      alertId.ts                  an alert's id as a number
      Alerts.module.css           the bell's badge and swing, the dialog's rows
    account/
      preferences.ts              a signed-in person's theme and tracker choices: localPreferences, applyServerPreferences, startPreferencesSync (section 7.7)
    api/
      client.ts                   fetch wrapper: bearer, error shape, timeouts
      errors.ts                   ApiRequestError, code to copy mapping
      cookies.ts                  GET /me/cookies, POST /cookies
      subscriptions.ts            /me/subscriptions family, GET /me (getMe) and PUT /me/seen, verify, unsubscribe
      preferences.ts              PUT /me/preferences (putPreferences), the Preferences and TrackerPreferences types
      contact.ts                  POST /contact
      preview.ts                  GET /preview/document
      qr.ts                       the scan beacon (section 4)
    content/
      registry.ts                 kind to component map (sections) and block kind to component map; the only wiring point
      PageRenderer.tsx            page = section stack; SectionFrame applies presentation
      SectionFrame.tsx            width, align, background (token or media), spacing, decoration icons, anchor
      selectPage.ts               role or slug to ContentPage (pure)
      nav.ts                      nav entries from pages and settings (pure)
      inline/                     parse.ts (the inline grammar), Inline.tsx (React renderer), placeholders.ts
      blocks/                     Heading, Paragraph, List, Quote, Media, Links, Icon, Divider
      primitives/                 Icon.tsx (library or media, <img>), Media.tsx (srcset), LinkView.tsx, StatusPill.tsx, resolve.ts
      icons/generated/            the icon library as components, written by scripts/gen-icons.mjs from contracts/icons
      sections/
        RichText/  Hero/  MediaGallery/  Links/  IconRow/  Divider/
        FundsRing/  Countdown/  EventTimes/  LatestMessage/  Leaderboard/
        SponsorCarousel/  SponsorGrid/  RoutePreview/  CookieControl/  AlertsSignup/  ContactForm/
        Map/                      Map.tsx (the live screen: full-viewport map plus overlays), TrackerMenu.tsx, InfoOverlays.tsx,
                                  LiveIndicator.tsx, MessagesPill.tsx, MessagesDialog.tsx, FlightGauge.tsx, MapControls.tsx, RouteDisclaimer.tsx, LocationPrompt.tsx, glyphs.tsx,
                                  trackerToggles.ts, gauges/ (the flight gauge's three instruments and their slot contract, types.ts)
        Unknown.tsx               renders nothing, logs once per kind
      theme/                      tokens.css (the only file with a colour literal), colorScheme.ts (light/dark/system), favicon.ts, Frost.module.css,
                                  seasonalLayers.tsx (snow and lights), OrnamentsLayer.tsx
    pages/
      HomePage.tsx                the role page for live.eventStatusId
      SlugPage.tsx                the none page for /:slug, or NotFound
      PreviewPage.tsx             /preview: fetches the bundle, renders the named page
      QrPage.tsx                  /q/:tag (section 4)
      StatusPage.tsx              the status card (7.1) the pages below render on
      Loading.tsx  ReloadPrompt.tsx  NotFound.tsx
      Alerts/                     VerifyPage.tsx, UnsubscribePage.tsx (token landing pages)
      Auth/                       SignInPage, SignUpPage, ConfirmPage, ForgotPasswordPage, ResetPasswordPage (section 11), each a themed form in AuthCard on the site's own shell; returnTo.ts, pendingSignUp.ts
    ui/                           the shared recipes as CSS modules: Button, IconButton, Field, Dialog; TakeoverSurface, the takeover's dialog surface (11.5)

    map/                          the renderer choice, the theme loader, and the Google tracker (section 8); imported through import() by sections/Map and, in route mode on Google, by sections/RoutePreview
      renderer.ts                 pickRenderer and canUseWebGl2: the renderer choice and the WebGL 2 probe (8.1)
      loadMaps.ts                 Loader singleton, importLibrary("maps" | "marker" | "geometry")
      MapView.tsx                 React host for the map element
      mapController.ts            the controller interface (8.3) and its Google implementation: follow, recenter, zoom, mapType, theme
      santaPin.ts                 the Santa marker element: a theme-coloured circle under the Santa hat (inline SVG) with the heading arc on its rim, and its colours (in the `theme` chunk)
      santaMarker.ts              the Santa marker on Google: the circle, the hat, and the arc in an OverlayView, centred on the fix, with the signal-lost filter on the body
      flightHistoryOverlay.ts     polyline, arrows, time labels (the previous flight from the snapshot)
      userLocation.ts             watchPosition, user marker, dotted line, distance
      themes/                     index.ts: the loader over snapshot.trackerThemes (8.4)
      wakeLock.ts
    mapHost/                      the MapLibre map host (8.10): route mode for sections/RoutePreview, live mode for sections/Map; imported through import()
      MapHost.tsx                 React host: the mode, the theme's style body, terrain, the control stack, the fullscreen refit, the runtime fallback to Google
      handle.ts                   the route mode map: MapLibre over the theme's style, the bounds, the fit, the terrain diff, the markers, the dot layer tooltips
      maplibreController.ts       the MapLibre implementation of the controller interface (8.3)
      themeStyle.ts               injects the event's map sources, the glyph template, and the sprite into a theme's style; drops the terrain layers without a terrain file; the event box as the pan limit and the fitted minimum zoom (8.2, through map/bounds.ts)
      places.ts                   the nine-kind map and the filter on the theme's wmsfo:places layers
      routeLayers.ts              the path, marks, arrows, time labels, and viewpoint dots as GeoJSON sources and layers over the theme's style
      pins.ts                     the start marker, the viewpoint badges and popovers, the Santa marker, and the user location as HTML markers
      maplibre.css                the part of MapLibre's stylesheet the host uses, on the site's tokens
    copy/
      copy.ts                     the few site-coded strings (loading, errors, sign-in hint, not found, the alerts bell and its dialog under `alerts`); everything else is content
    lib/
      time.ts                     formatCountdown, formatElapsed, formatEventTime, formatClock
      useNow.ts                   a ticking clock for React
      units.ts                    mpsToMph, metresToFeet, metresToMiles, headingToCardinal
      motion.ts                   prefersReducedMotion, useReducedMotion
      inAppBrowser.ts
      storage.ts                  guarded localStorage get/set
      messageSeen.ts              the read mark of the event's latest message, `wmsfo.messages.seen.<eventId>`, with in-page listeners
      analytics.ts
  tests/
    unit/                         Vitest, mirrors src/
    e2e/                          Playwright: specs/, harness/, fixtures/
  .github/workflows/
    ci.yml                        typecheck, lint, unit, build, contracts check, size budget
    e2e.yml                       Playwright against the preview site after a dev deploy
```

Rules that keep the structure honest:

- Only `src/store/fetchers.ts` fetches from the CDN and only `src/api/client.ts` calls the API. Nothing else issues a network request except the Maps loader, the SignalR connection, the map host's reads of tiles, glyphs, sprites, and theme style bodies from the CDN (8.10), and the analytics script.
- `src/map/**`, `src/mapHost/**`, `maplibre-gl`, and `@microsoft/signalr` are never imported statically from anywhere; they enter through `import()` (section 18).
- The store has no dependency on auth. Auth state lives in `AuthProvider` and gates two surfaces: the `alerts_signup` section and the `cookie_control` section.
- `src/content/registry.ts` is the only place a section kind or a block kind is wired to a component. Nothing else switches on `kind`. A kind missing from the registry renders `Unknown`.
- No page layout, copy, image, or link is coded into the site beyond `copy/copy.ts`; everything the visitor reads comes from `snapshot.content`.

---

## 3. Configuration

All configuration is Vercel environment variables with the `VITE_` prefix, validated at boot by `src/config/env.ts`. A missing or malformed value renders a plain "site misconfigured" page naming the variable and stops.

| Variable | Production | Preview and local |
|---|---|---|
| `VITE_ENV` | `production` | `preview` |
| `VITE_CDN_BASE_URL` | `https://<cdn-domain>` (prod distribution) | dev distribution |
| `VITE_HUB_URL` | `wss://<gateway-domain>/hub` | same |
| `VITE_HUB_CHANNEL_PREFIX` | `wmsfo-api` | `wmsfo-api-dev` |
| `VITE_API_BASE_URL` | `https://<api-domain>` (prod) | dev API host |
| `VITE_COGNITO_USER_POOL_ID` | `<pool-id>` (the prod people pool; its `<region>_` prefix is the region) | dev people pool |
| `VITE_COGNITO_CLIENT_ID` | `<site-client-id>` (prod) | dev |
| `VITE_GOOGLE_MAPS_KEY` | referrer-restricted browser key | same key, referrers include the preview origin and `localhost:5173` |
| `VITE_ANALYTICS_ID` | GA4 measurement id | empty |
| `VITE_ANALYTICS_ORIGINS` | `https://<site-domain>` (comma-separated exact origins) | empty |

```ts
// src/config/env.ts
export const env = {
  ENV: read("VITE_ENV", /^(production|preview)$/),
  CDN_BASE_URL: readUrl("VITE_CDN_BASE_URL", "https:"),
  HUB_URL: readUrl("VITE_HUB_URL", "wss:"),
  HUB_CHANNEL_PREFIX: read("VITE_HUB_CHANNEL_PREFIX", /^[a-z0-9-]+$/),
  API_BASE_URL: readUrl("VITE_API_BASE_URL", "https:"),
  COGNITO_USER_POOL_ID: read("VITE_COGNITO_USER_POOL_ID", /^[a-z]{2}-[a-z]+-\d_[A-Za-z0-9]+$/),
  COGNITO_CLIENT_ID: read("VITE_COGNITO_CLIENT_ID", /^[a-z0-9]+$/),
  GOOGLE_MAPS_KEY: read("VITE_GOOGLE_MAPS_KEY", /^\S+$/),
  ANALYTICS_ID: readOptional("VITE_ANALYTICS_ID"),
  ANALYTICS_ORIGINS: readOptional("VITE_ANALYTICS_ORIGINS").split(",").map(s => s.trim()).filter(Boolean),
} as const;

export const LIVE_URL = `${env.CDN_BASE_URL}/live/location.json`;
export const LOCATION_CHANNEL = `${env.HUB_CHANNEL_PREFIX}:location`;
export const COGNITO_IDP_URL = `https://cognito-idp.${env.COGNITO_USER_POOL_ID.split("_")[0]}.amazonaws.com`;   // the only Cognito host the site talks to
export const IS_PRODUCTION = env.ENV === "production";
```

Local development uses `.env.local` with the preview set and runs on `http://localhost:5173`, a hub allowed origin for dev; the CDN answers CORS for every origin and the Cognito API answers CORS for any origin, so no origin registration is needed for auth. `VITE_API_BASE_URL` is used only as the base for the writes in section 12; the site fetches `LIVE_URL` and otherwise only absolute URLs found inside CDN objects. No secrets exist in the bundle; the Maps key is referrer-restricted.

---

## 4. Routing

`BrowserRouter`; every path is served by `index.html` through the Vercel rewrite in section 21. The route table is fixed; the pages behind it are content.

| Path | Component | Chunk | Notes |
|---|---|---|---|
| `/` | `HomePage` | main (map chunk loads when the page holds a `map` section) | The page whose `role` matches `live.eventStatusId` (section 5.4) |
| `/preview` | `PreviewPage` | main | `token`, `page`, and `theme` from the query string; starts the tab's preview session and navigates with `replace` to the page's normal path (section 7.8) |
| `/alerts/verify` | `VerifyPage` | alerts | `token` from the query string |
| `/alerts/unsubscribe` | `UnsubscribePage` | alerts | `token` from the query string |
| `/auth/sign-in` | `SignInPage` | auth | `returnTo` from the query string (a site path, else `/`) |
| `/auth/sign-up` | `SignUpPage` | auth | `returnTo` carried through to the confirmation and sign-in |
| `/auth/confirm` | `ConfirmPage` | auth | `email` and `returnTo` from the query string; the six-digit code from the email |
| `/auth/forgot` | `ForgotPasswordPage` | auth | |
| `/auth/reset` | `ResetPasswordPage` | auth | `email` from the query string; the code from the email plus the new password |
| `/:slug` | `SlugPage` | main | The `none` page with that slug; a role page's slug redirects to `/` except inside a preview session, where it renders that role page whatever the event status; unknown renders `NotFound` on the status card (7.1) |
| `/q/:tag` | `QrPage` | main | A printed code (contracts 4.5a): sends the scan beacon, then opens what the snapshot says |
| `*` | `NotFound` | main | The status card (7.1): the compass, "This page flew off course", "Santa checked the list twice and this page is not on it.", and a "Back to home" link to `/` |

While `live.eventStatusId === 3` the router renders the `live` role page for every path; the table above applies in every other status. The only exceptions are the site-coded paths, which must keep working during the event: the five `/auth/*` pages (a visitor signs in to leave a cookie mid-flight), `/alerts/verify` and `/alerts/unsubscribe` because email links land there, and `/preview`, which starts a preview session for whatever page the panel asks for. During the takeover the auth pages and the status card render inside the takeover's dialog surface (section 11.5) so the tracker stays underneath.

**`/q/:tag`** renders nothing of its own. On mount it reads `snapshot.qrCodes[tag]` (waiting for the first snapshot when the store has none yet), sends one scan beacon, a `fetch` of `${API}/qr-codes/${tag}/scans` with JSON `{ referrer: document.referrer }`, `keepalive: true`, and `credentials: "omit"` (a keepalive fetch survives the navigation like `sendBeacon` would, and without credentials its preflight passes the wildcard origin the edge answers with, which a credentialed `sendBeacon` cannot), then navigates with `replace`: to `/<pageSlug>` (`/` for the home page), to `forwardUrl` through `window.location.replace` (the one-second hop is accepted), or to `/` when the tag is absent. The beacon is sent before the navigation so a forward never cancels it. While live, the live page takes over like every other path after the beacon. A tag is `qr-` and digits; anything else is `NotFound` without a beacon.

**Scroll on navigation.** `app/ScrollToTop.tsx` sits inside the router beside the shell and renders nothing. On every location change (`useLocation` with `useNavigationType`): a PUSH or REPLACE whose pathname changed scrolls the window to `0, 0` with `behavior: "instant"`, never animated; a POP (back, forward, the first load) does nothing and leaves the offset to the browser (`history.scrollRestoration` stays `"auto"`); a location with a hash scrolls the element with that id into view instead (`scrollIntoView({ block: "start" })`, which honours the html `scroll-padding-top` so the sticky header does not cover it), retrying once on the next animation frame when the element is not rendered yet (a lazy page), and falling back to the top when a new pathname's anchor is still missing; a hash-only change on the same pathname scrolls to its anchor too; a change of the search alone scrolls nothing. During the live takeover the document does not scroll, so the call is harmless; `/preview` follows the same rule.

Route-level `lazy()` with a `Suspense` fallback for the `alerts` and `auth` chunks. The shell (nav menu, banners, footer) wraps every route; on a page whose first section is `map` the shell renders only its menu button and banners over the map and no footer.

Menu entries come from `content/nav.ts`: the home entry (`settings.homeNavLabel`, `/`), then every non-hidden `none` page with a `navLabel` in `navPosition` order, then `settings.navExtraLinks`, then Sign out when signed in or Sign in when signed out. Each entry carries the icon the menu panel draws in its row (7.7). The sign-in entry is a plain link-styled button; nothing else on the site references accounts except the two sections that need one.

---


---

## 5. The store

**Numbers.** One format for every number the tracker shows, `formatCount` in `src/lib/number.ts`. Under a thousand the number reads as itself ("999"); from a thousand up it is abbreviated to one decimal with a trailing ".0" dropped, so 1000 is "1k", 1100 is "1.1k", 4120 is "4.1k" and 12,345 is "12.3k", then "M" and "B" for the larger units. Rounding that would reach the next unit carries into it, so 999,950 is "1M" and never "1000k"; a negative keeps its sign; a value that is not finite returns an empty string and the caller decides what to show. Nothing on the live screen uses a thousands separator any more. It covers the cookie tally and the leaderboard counts, the cookie dialog's per-type tally, the watching count on the live pill, the distance from Santa (feet, and miles past a thousand, the exact two decimals below that), and the dock's speed, altitude and accuracy. `formatCountWithUnit(value, unit)` is the same thing with a unit after it.

### 5.1 Shape

The store holds exactly the contract's `Store` (contracts 1.9) plus a `diag` object for connectivity indicators. Nothing in `diag` influences which screen renders. The store carries nothing for alerts beyond the snapshot itself: the alerts list is `snapshot.event.alerts` and the sign-up switch `snapshot.subscriptionsOpen` (contracts 1.3), and the subscription flag (7.7) lives in `localStorage` outside the store.

```ts
// src/store/types.ts
import type { LiveObject, Snapshot } from "../contracts";

export type Store = {
  live: LiveObject | null;
  snapshot: Snapshot | null;
  snapshotUrl: string | null;        // the URL store.snapshot was fetched from
  hub: "connecting" | "connected" | "reconnecting" | "disconnected";
                                     // "connected" is set on the `joined` ack for `<service>:location`,
                                     // not when start() resolves; start() resolving leaves it "connecting"
  lastHubLocationAt: number | null;  // performance.now() of the last hub `location` event
  lastSeqChangeAt: number | null;    // performance.now() when an applied object carried a `seq` different
                                     // from the previous one; set on the first apply too
  schemaMismatch: boolean;           // true once an unknown schemaVersion was seen
};

export type Diagnostics = {
  online: boolean;                   // navigator.onLine, kept current by the online/offline events
  lastPollOkAt: number | null;       // performance.now() of the last 200 or 304 on live/location.json
  consecutivePollFailures: number;   // reset to 0 on success
  snapshotFetchFailing: boolean;     // a wanted snapshotUrl has failed at least once and is retrying
  firstLoadStartedAt: number;        // performance.now() at startDataLoop
};

export type SiteStore = Store & { diag: Diagnostics; preview: ContentBundle | null };   // preview: set only by /preview (7.8)

export const initialStore: SiteStore = {
  live: null, snapshot: null, snapshotUrl: null,
  hub: "disconnected", lastHubLocationAt: null, lastSeqChangeAt: null, schemaMismatch: false,
  preview: null,
  diag: { online: true, lastPollOkAt: null, consecutivePollFailures: 0,
          snapshotFetchFailing: false, firstLoadStartedAt: 0 },
};
```

```ts
// src/store/store.ts
export type Listener = () => void;
export function createStore(initial: SiteStore) {
  let state = initial;
  const listeners = new Set<Listener>();
  return {
    getState: () => state,
    setState(patch: Partial<SiteStore> | ((s: SiteStore) => SiteStore)) {
      state = typeof patch === "function" ? patch(state) : { ...state, ...patch };
      listeners.forEach(l => l());
    },
    subscribe(l: Listener) { listeners.add(l); return () => listeners.delete(l); },
  };
}
export const store = createStore(initialStore);
```

React reads through `useStore(selector)` built on `useSyncExternalStore` with referential selectors, so a new live object re-renders only the components that read the fields that changed; the hook memoizes the selector result against the store state and the selector itself, so a selector that closes over a prop (the slug page reads its route parameter) recomputes as soon as the prop changes without waiting for the next poll. The map module subscribes to the store directly and moves the marker imperatively; React never re-renders the map on a fix.

### 5.2 State machine

The page at `/` is a pure function of the store. States and the events that move between them:

```
                 startDataLoop()
                        |
                        v
                  [ loading ]  <----------------------------- (retry 1 s, 2 s, 3 s, then 5 s forever)
                        |  first live object applied
                        v
        +---------------------- role page for live.eventStatusId ----------------------+
        |          |            |          |          |            |              |
   [ no_event ] [ planned ] [ scheduled ] [ live ]  [ ended ]  [ cancelled ]  [ postponed ]
      null         1            2          3          4            5              6
        ^          ^            ^          ^          ^            ^              ^
        +--------------- every applied live object re-evaluates the switch -------------+

   a known status whose role page is not in the published document ---> [ planned ]

   any state --- an object with schemaVersion !== 1 ---> [ reload ]   (terminal until location.reload())
```

Orthogonal indicator states, rendered as banners or chips, never as pages:

| Indicator | Condition | Where |
|---|---|---|
| `hubEnabled` | `live.hubEnabled === false` (1.2): the hub is never started and a started one is stopped (`syncHubWithStore` in `store/hub.ts` follows the flag on every applied live object); the transport then reads `polling`. The operator's switch for every visitor at once | Data loop |
| `transport` | `live` while `hub === "connected"`; `polling` while it is not and a poll succeeded within `2 * pollIntervalMs`; `offline` otherwise. Transport only: the beacon's cadence never moves it (the quiet rule of 5.5 drives the poll cadence, not this label) | Live indicator on the live screen |
| `updatesPaused` | `!diag.online` or `diag.consecutivePollFailures >= 3` | Banner in the shell on every page |
| `waitingForFix` | live screen and `live.seq === null` | Marker state and chip |
| `signalLost` | live screen, `live.seq !== null`, `performance.now() - lastSeqChangeAt > 30000` | Marker state and chip |
| `timeReady` | `(snapshot?.event?.statusId ?? null) === live.eventStatusId` | Countdown, liftoff timer, end time render blank when false |
| `snapshotStale` | `diag.snapshotFetchFailing` | Small "refreshing details" note under the latest message |

One page per status, all admin-composed. The site holds no screen components: it holds section kinds and renders the page the document names for the role.

### 5.3 Apply rule

`applyLive` is pure and is the only way a live object enters the store.

```ts
// src/store/applyLive.ts
export function shouldReplace(cur: LiveObject | null, L: LiveObject): boolean {
  if (cur === null) return true;
  if (L.eventId !== cur.eventId) return L.publishedAt > cur.publishedAt;   // ordinal string compare
  if (cur.seq !== null && L.seq === null) return false;
  if (cur.seq !== null && L.seq !== null && L.seq < cur.seq) return false;
  if (L.seq === cur.seq && L.publishedAt <= cur.publishedAt) return false;  // covers both-null seq
  return true;
}

export type ApplyResult = { state: SiteStore; applied: boolean; snapshotUrlChanged: boolean };

export function applyLive(state: SiteStore, L: unknown, now: number): ApplyResult {
  if (!isRecord(L) || L.schemaVersion !== 1) {
    return { state: { ...state, schemaMismatch: true }, applied: false, snapshotUrlChanged: false };
  }
  const live = L as LiveObject;
  if (!shouldReplace(state.live, live)) return { state, applied: false, snapshotUrlChanged: false };
  const seqChanged = state.live === null || state.live.seq !== live.seq;
  return {
    state: { ...state, live, lastSeqChangeAt: seqChanged ? now : state.lastSeqChangeAt },
    applied: true,
    snapshotUrlChanged: live.snapshotUrl !== state.snapshotUrl,
  };
}
```

`publishedAt` comparisons are plain `<`, `>`, `<=` on the strings; the canonical fixed-width format makes that time order. Unknown fields on any object are ignored. The site derives nothing from the object except the screen choice.

### 5.4 Page selection

```ts
// src/content/selectPage.ts
import type { ContentBundle, ContentPage, PageRole } from "../contracts";

export type Surface = "loading" | "reload" | { page: ContentPage } | "notFound";
const ROLE_BY_STATUS: Record<number, PageRole> = { 1: "planned", 2: "scheduled", 3: "live", 4: "ended", 5: "cancelled", 6: "postponed" };

export function selectBundle(s: SiteStore): ContentBundle | null {
  if (s.preview) return s.preview;
  if (!s.snapshot) return null;
  // Memoized on the snapshot identity: the store object changes on every live
  // poll while the snapshot does not, and a fresh bundle each poll rebuilds
  // everything keyed on it.
  return { content: s.snapshot.content, media: s.snapshot.media, icons: s.snapshot.icons };
}

export function selectRole(s: SiteStore): PageRole | null {
  if (s.live === null) return null;
  if (s.live.eventStatusId === null) return "no_event";
  return ROLE_BY_STATUS[s.live.eventStatusId] ?? null;              // unknown status id: null, treated like reload
}

export function selectHome(s: SiteStore): Surface {
  if (s.schemaMismatch) return "reload";
  const role = selectRole(s); const bundle = selectBundle(s);
  if (s.live === null || bundle === null) return "loading";
  if (role === null) return "reload";
  const page = bundle.content.pages.find(p => p.role === role)
    ?? bundle.content.pages.find(p => p.role === "planned");        // role page not published yet: the planned page
  return page ? { page } : "reload";
}

export function selectSlug(s: SiteStore, slug: string): Surface {
  if (s.schemaMismatch) return "reload";
  const bundle = selectBundle(s);
  if (bundle === null) return "loading";
  const page = bundle.content.pages.find(p => p.slug === slug);
  if (!page) return "notFound";
  return page.role === "none" ? { page } : "redirectHome" as never;   // role pages live at /
}
```

```ts
// src/store/liveState.ts
export type LiveState = "waitingForFix" | "tracking" | "signalLost";
export function selectLiveState(s: SiteStore, now: number): LiveState {
  if (s.live?.seq === null) return "waitingForFix";
  return s.lastSeqChangeAt !== null && now - s.lastSeqChangeAt > 30000 ? "signalLost" : "tracking";
}
export function selectTimeReady(s: SiteStore): boolean {
  return (s.snapshot?.event?.statusId ?? null) === (s.live?.eventStatusId ?? null);
}
```

Status 6 (`postponed`) has its own role page. A deployment whose editor has not yet published that page (contracts: the migration adds it unpublished) serves a document without it; `selectHome` then renders the `planned` page, the same fallback for any known status whose role page the document lacks. Only an unknown status id (`selectRole` returns null) renders the reload prompt. Nothing status-gated follows the postponed status: the countdown renders on status 2 only and the airborne time on status 3 only.

The switch happens the moment the live object is applied: `selectRole` changes, and `HomePage` renders the role page from the snapshot it already holds. The snapshot named by the new `snapshotUrl` arrives a moment later and, if the pages changed since the last publish, the page re-renders; the event fields (name, times, message) fill in then, and until then the time-shaped sections render blank per `selectTimeReady`.


### 5.5 Poll cadence

```ts
// src/store/cadence.ts
export function isHubQuiet(s: SiteStore, now: number): boolean {
  const live = s.live;
  if (live === null || live.eventStatusId !== 3) return false;        // outside status 3 the hub is never quiet
  return s.hub !== "connected"
    || s.lastHubLocationAt === null
    || now - s.lastHubLocationAt > 2 * live.pollIntervalMs;
}

// isHubQuiet drives the poll cadence only; the live indicator reads the
// transport (5.2), never this, so a beacon that fixes slower than the poll
// window does not flip the label.
export function pollCadenceMs(s: SiteStore, now: number): number {
  const base = s.live?.pollIntervalMs ?? 5000;
  return isHubQuiet(s, now) ? Math.max(1000, base / 2) : base;
}
```

---

## 6. The data loop

`startDataLoop()` runs once from `main.tsx` and is idempotent. Nothing else on the site fetches anything.

### 6.1 Startup

1. `diag.firstLoadStartedAt = performance.now()`. `GET LIVE_URL`. On failure (network error, non-2xx, unparsable JSON) retry after 1 s, 2 s, 3 s, then every 5 s forever. The loading screen renders until the first success.
2. Apply the object (5.3). When `snapshotUrlChanged`, fetch the snapshot (6.5); the snapshot carries the flight history, so nothing else is fetched.
3. Dynamically import the hub module and start the connection (6.3). Arm the poll timer (6.4). Register the `visibilitychange`, `online`, and `offline` listeners (6.6).
4. The one read, `GET /me` (contracts 4.4: `{ subscription, seenUpToId, preferences }`), made by `SubscriptionProvider` at most once per page load per account, in exactly two cases: (a) the visitor signs in during this page load (the sign-in page and the confirm page store tokens through `session.set`, whose listeners hear the reason `"signIn"`, 11.3); (b) after the first live object applies, when `useAuth()` is `signedIn`: every signed-in page load, a session restored at boot included, with or without a subscription flag (7.7), so a browser that never signed in through the form still learns the subscription and the server's read marker. On the answer: a non-null `subscription` writes the flag for the account from that row (verified: `active`; unverified: `pending`), a null one clears any flag for the account; a non-null `seenUpToId` raises the read marker (7.7, never lowers it). Non-null `preferences` are applied through `applyServerPreferences` of `src/account/preferences.ts` (the theme and the tracker choices, 7.7), so the server copy wins on a device that has not been used with this account; null `preferences` while the browser holds a choice (a theme other than system, or any tracker key) push the local copy once with `PUT /me/preferences`, so the first sign-in from a browser that already has choices seeds the account; null `preferences` and nothing local send nothing. `SignInRequired` or any failure leaves the flag, the marker, and the choices as they were. No call: a signed-out visitor, a refresh, a route change, or a later live object. A flag written through `setFlag` (a row the API just returned: a sign-up, an adopted row, a resend) marks its account checked, so no read follows it. Besides the bell's write and the preferences writes (7.7), this is the only API call the site makes on its own.

### 6.2 CDN fetches

```ts
// src/store/fetchers.ts
async function fetchJson<T>(url: string, timeoutMs = 10000): Promise<T> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { credentials: "omit", signal: ctl.signal });   // default cache mode, no headers
    if (!res.ok) throw new CdnError(res.status, url);
    return (await res.json()) as T;
  } finally { clearTimeout(t); }
}
export const fetchLive = () => fetchJson<unknown>(LIVE_URL);
export const fetchSnapshot = (url: string) => fetchJson<unknown>(url);
```

Rules: default cache mode (the browser revalidates `live/location.json` because of `max-age=0`, and a `304` is a success), `credentials: "omit"`, no custom headers, no query strings ever appended, only absolute URLs read from objects. Every fetched object is checked for `schemaVersion === 1` before it is stored; any other value sets `schemaMismatch` and the object is dropped.

### 6.3 Hub

```ts
// src/store/hub.ts (loaded with import("@microsoft/signalr") from loop.ts)
const connection = new signalR.HubConnectionBuilder()
  .withUrl(env.HUB_URL, { skipNegotiation: true, transport: signalR.HttpTransportType.WebSockets })
  .withAutomaticReconnect([1000, 2000, 3000, 5000, 5000, 5000, 5000, 5000, 5000, 5000, 5000, 5000])
  .configureLogging(signalR.LogLevel.Warning)
  .build();
connection.keepAliveIntervalInMilliseconds = 15000;
connection.serverTimeoutInMilliseconds = 30000;
```

Lifecycle, in this order:

1. Register handlers before `start()`:
   - `connection.on("ChannelEvent", envelope => ...)`: route on `envelope.channel === LOCATION_CHANNEL` and `envelope.event`. `location`: `applyLive(envelope.data)` and set `lastHubLocationAt = performance.now()`. `joined`: set `hub = "connected"`. `channelEvicted`: step 6. Every other envelope is ignored.
   - `connection.onreconnecting(() => hub = "reconnecting")`.
   - `connection.onreconnected(async () => { await join(); pollNow(); })`.
   - `connection.onclose(() => { hub = "disconnected"; startLoop(); })`.
2. `startLoop()`: `hub = "connecting"`; `await connection.start()`; on rejection wait 1 s, 2 s, 3 s, then 5 s forever and try again; the backoff resets on success. `start()` resolving leaves `hub` at `"connecting"`.
3. `join()`: `await connection.invoke("JoinChannel", LOCATION_CHANNEL)`. The `joined` ack, not the invoke resolving, sets `"connected"`.
4. A rejected join: if the error text matches `/throttl|budget|rate/i` retry with the 1 s, 2 s, 3 s, 5 s backoff; otherwise (denied or unknown) wait 10 s before the first retry, then the same backoff. Polling continues regardless; a join that never succeeds means the site runs on the CDN at the quiet cadence while live.
5. After a successful re-join (reconnect or eviction) the loop calls `pollNow()` so anything published during the gap is fetched from the CDN.
6. `channelEvicted` with `data.reason === "auth_expired"`: `join()` again immediately, then `pollNow()`. This happens roughly every 15 minutes for every connection and is routine. `data.reason === "service_removed"`: keep the connection and retry `join()` every 5 s.
7. Exactly one connection exists per tab; `hub.ts` guards against a second `startHub()`.

The hub is started in every status. Outside status 3 it carries the status change itself; inside status 3 it is the fast path for fixes.

### 6.4 Poll timer

```ts
// src/store/loop.ts (excerpt)
let timer: number | null = null;
let inFlight = false;

async function tick() {
  timer = null;
  if (document.hidden || inFlight) return;
  inFlight = true;
  try {
    const obj = await fetchLive();
    store.setState(s => applyAndFetchDependents(s, obj));
    store.setState(s => ({ ...s, diag: { ...s.diag, lastPollOkAt: performance.now(), consecutivePollFailures: 0 } }));
  } catch {
    store.setState(s => ({ ...s, diag: { ...s.diag, consecutivePollFailures: s.diag.consecutivePollFailures + 1 } }));
  } finally {
    inFlight = false;
    arm();
  }
}

function arm() {
  if (timer !== null || document.hidden) return;
  timer = window.setTimeout(tick, pollCadenceMs(store.getState(), performance.now()));
}

export function pollNow() { if (timer !== null) { clearTimeout(timer); timer = null; } void tick(); }
```

- The timer is re-armed after each fetch completes, never on a fixed interval, so fetches never overlap and a changed `pollIntervalMs` on the applied object takes effect on the next arm.
- A `403`, `404`, `5xx`, timeout, or network failure keeps the current store and waits for the next tick.
- Cadence is `pollIntervalMs` when not quiet and `max(1000, pollIntervalMs / 2)` when quiet; quiet is defined only while `eventStatusId === 3` (5.5).

### 6.5 URL change handling

After every applied live object:

```
wantedSnapshotUrl = live.snapshotUrl
if wantedSnapshotUrl !== store.snapshotUrl and no fetch for wantedSnapshotUrl is in flight:
  fetch it with the 1, 2, 3, 5 s backoff on failure (diag.snapshotFetchFailing = true while retrying)
  on success, and only if wantedSnapshotUrl still equals store.getState().live.snapshotUrl:
    schemaVersion check; store.snapshot = S; store.snapshotUrl = wantedSnapshotUrl; snapshotFetchFailing = false
  a result for a URL that is no longer wanted is discarded
```

The old snapshot keeps rendering while a replacement is in flight. A changed `snapshotUrl` is the only way a new sponsor, message, funds percent, cookie type, or route map reaches the browser.

### 6.6 Visibility and lifecycle

| Event | Action |
|---|---|
| `document.hidden` becomes true | Clear the poll timer. Keep the hub connection. Pause the sponsor carousel timer and the 1 s UI clock. |
| `document.hidden` becomes false | `pollNow()`, re-arm, resume timers, re-acquire the wake lock on the live screen. |
| `offline` | `diag.online = false` (banner). Polling continues; failures are cheap. |
| `online` | `diag.online = true`; `pollNow()`. |
| `pagehide` | Nothing; the browser tears the socket down. |

A 1 s UI clock (`useNow()`) drives the countdown, liftoff timer, "updated N s ago", and the signal-lost evaluation; it does not touch the store.

---

## 7. Pages and sections

All time formatting uses the device clock; times arrive as UTC and are shown in the viewer's browser timezone with the zone abbreviation from `Intl.DateTimeFormat`. Every string a visitor reads comes from the content document, rendered through the inline grammar (7.5); the site's own copy is limited to `copy/copy.ts`.

### 7.1 Loading and reload

**The status card.** `pages/StatusPage.tsx` is the one card every site-coded status page renders on: `NotFound`, `Loading`, the alerts verify and unsubscribe states (13.2, 13.3), the preview expired and unreachable states (7.8), and `ReloadPrompt`. It is a `<main id="main">` centring a card in the frost recipe (7.7) at `min(440px, 100%)`, inside the same `min-height` wrap as the auth card (11.2) so the footer sits where the auth pages put it. Top to bottom: the site name in the display font when a bundle is held (nothing when none), a 72 px library icon in `--accent` (aria-hidden), the title (the page's one `h1`, display font, 1.5rem, `--text-bright`), one line of copy in `--text`, then an optional action, a router link or a button in the `btnFill` recipe. Waiting states carry `role="status"` with `aria-live="polite"` and failures `role="alert"` on the title and line. During the live takeover the card renders inside the shared takeover dialog surface (`ui/TakeoverSurface`, 11.5). Every string comes from `copy.ts`.

**Loading.** `Loading` shows until the first live object and the first snapshot are both held, and is the route-level `Suspense` fallback for the lazy chunks. For the first 300 ms it renders an empty `<main id="main">` holding the card wrap's `min-height` and nothing inside, so the footer does not jump and a warm visit (content within 300 ms, the common case) paints nothing at all. After 300 ms the status card fades in over 200 ms (opacity, ease-out) with the snowflake icon turning one full turn every 8 s, linear, with no reduced-motion check (17), titled "Loading"; after 15 s without success the line "Still trying to reach the server" appears below the title. There is no exit animation: when the content arrives the page simply renders. Both timers are cleared on unmount.

**Reload.** `ReloadPrompt` covers the app when `schemaMismatch` is set (section 19): the status card with the sparkles icon, "A fresh update is ready", the line "The site needs to reload to get the latest updates.", and a Reload button.

### 7.2 Page renderer

```tsx
// src/content/PageRenderer.tsx
export function PageRenderer({ page, bundle }: { page: ContentPage; bundle: ContentBundle }) {
  return (
    <main id="main">
      {page.sections.map(s => {
        const Kind = registry.sections[s.kind] ?? Unknown;
        return (
          <SectionFrame key={s.id} presentation={s.presentation} bundle={bundle} anchor={s.presentation.anchor}>
            <Kind data={s.data} items={s.items} bundle={bundle} />
          </SectionFrame>
        );
      })}
    </main>
  );
}
```

`SectionFrame` turns `presentation` into layout: `width` picks the max-width token (`full` is edge to edge, `wide` 1200 px, `narrow` 720 px), `align` sets text alignment, `spacing` the vertical padding token, `background` either nothing, a theme token class (`surface`, `muted`, `accent`, `night`), or a media image with a dark overlay at the given opacity, `iconBefore` and `iconAfter` render as decorative icons (`aria-hidden`) above and below the content, and `anchor` becomes the section's `id`. A `map` section is the exception: it ignores width and spacing and takes the viewport (7.6); while the event is live the live page renders that section alone.

**Card by default.** Every section renders inside a card so the page reads as a stack of panels, unless its `presentation.card` is `false` (absent or `null` means carded). The one exception is `map`: it never has a card, even with `card: true`. The card is built only from tokens: `background: var(--panel)`, `1px solid var(--line)` border, `var(--radius-md)` corners, `var(--shadow)`, and `var(--space-5)` padding on desktop reducing to `var(--space-4)` below 640 px. Every card has one fixed maximum width, `var(--width-wide)`, and is centred inside the frame whatever the section's `presentation.width`; below that width the card fills the frame. The card's content fills the card minus its padding. `presentation.width` does not change a card's width; a section with `card: false` (and `map`) renders on the page background and honours it. `presentation.align` still aligns the content inside the card (Centre alignment below). A carded hero keeps its min-heights inside the card. A `hero` immediately followed by a `countdown` (the `heroCountdownPair` layout) renders as one card holding both, under the same card rule; when the hero's `card` is `false` the pair stays open on the page background. Consecutive card frames are separated by `var(--space-4)`; the outer page gutter is unchanged. A `background.kind = "token"` (surface, muted, accent, night) becomes the card fill instead of the panel and keeps its text colour; a `background.kind = "media"` renders inside the card so the image clips to the rounded corners under the overlay. The frame exposes the decision on the section element as `data-card="true"` or `data-card="false"` for tests and styles to read. One card per section, never nested: the section components no longer paint their own outer chrome where the frame supplies it (the `card` style of `latest_message`, `event_times`, `funds_ring`, the full `leaderboard`, `cookie_control`'s closed and signed-out panels, the `card` variant of `sponsor_carousel`), while inner item cards (`links` in the `cards` style, `sponsor_grid`'s sponsor cards, the leaderboard rows) stay because those are items, not the section.

**Centre alignment.** A section whose `presentation.align` is `center` centres everything it draws, not only its text: a row of items justifies to the centre, a bounded box (a form, a list, a grid narrower than its card) sits in the middle, a column's items centre, and text centres. `start` is the default look, everything at the start. The frame sets `text-align` on the section and exposes the align as `data-align` on the section element; every other centre rule lives in the section's own CSS module, keyed on the frame's `section[data-align="center"]` (`:global(section[data-align="center"]) .x`), never on a prop. With the card off and any width (`full` included) the same rules apply inside `.content`. The hero immediately followed by a countdown (`heroCountdownPair`) carries no `data-align`, so neither side of the pair moves. The `map` section ignores alignment. Per kind:

| Kind | What moves under `center` |
|---|---|
| `rich_text` | The 68ch column sits in the middle; headings, link rows and lists, media, quotes, and lists centre (7.4, 7.5) |
| `hero` | The icon or logo, the copy, and the links row centre (7.4); the paired hero stays at the start |
| `media` | Every figure centres its image or video, credit, and caption, so a picture narrower than its card or grid cell sits in the middle |
| `links` | `buttons`: the row justifies to the centre. `list`: the items centre, each item's link and description centred. `cards`: the grid's tracks justify to the centre, and the icon, label, and description centre inside each card |
| `icon_row` | Nothing more: the row is centred at every align |
| `divider` | Nothing more: the line, snowflakes, and lights span or centre at every align |
| `funds_ring` | The whole stack (ring, heading, caption, Donate) centres (7.4) |
| `countdown` | Each counter centres its number and label in its column; the paired countdown is unaffected |
| `event_times` | The label and value columns shrink to their content and the pair sits in the middle, each column's text at its start |
| `latest_message` | `card`: text only. `ticker`: the body and its time centre in the line |
| `map` | Ignores alignment |
| `leaderboard` | The list shrinks to its widest row and sits in the middle with each row's text at the start; the Expand or Collapse button centres |
| `sponsor_carousel` | Text only: the slide, the arrows, and the bars are centred at every align |
| `sponsor_grid` | Text only: the grid's tracks fill the card at every align (`auto-fill`, 7.4), so the grid has no free space to move in |
| `route_preview` | The disclaimer's icon and text centre in its box; the map fills the section |
| `cookie_control` | The Leave cookies or Sign in button centres; the dialog is not affected |
| `alerts_signup` | The 560 px box sits in the middle; the field keeps the box's width with the Subscribe button centred under it; each sent alert's head row centres |
| `contact_form` | The 560 px box sits in the middle and the Send button centres; labels stay above their fields, the fields keep the box's full width with their text at the start, the counter stays at the end of its field, and the error and success lines centre with the text (14) |

**Card fill opacity.** The card's fill can be translucent so the background ornaments show through while scrolling. For each theme the frame resolves the value in this order: the section's `presentation.cardOpacityLight` or `cardOpacityDark`, else the sitewide `settings.theme.cardOpacityLight` or `cardOpacityDark`, else 100 (absent or `null` falls through). Light and dark resolve independently. The frame publishes the resolved pair on the card element as the custom properties `--card-opacity-light` and `--card-opacity-dark` (percentages) and emits nothing when both resolve to 100. `SectionFrame.module.css` picks the one for the theme in use, scoped the way `tokens.css` scopes the themes (`:root[data-theme="dark"]` and otherwise light), so flipping the appearance switches the value live with no script. The rule is fill only: the card's background becomes `color-mix(in srgb, <fill> <alpha>, transparent)` where the fill is `var(--panel)` or the `token` background's colour. The border, the shadow, the radius, the padding, and every child (text, icons, images, controls) stay fully opaque; the card element never takes CSS `opacity`. A `media` background is the fill and is unaffected. The `heroCountdownPair` card takes the hero's values. A section with `card: false` (and `map`) has no card, so its values have no effect.

The registry:

```ts
// src/content/registry.ts
export const registry = {
  sections: { rich_text: RichText, hero: Hero, media: MediaGallery, links: Links, icon_row: IconRow, divider: Divider,
              funds_ring: FundsRing, countdown: Countdown, event_times: EventTimes, latest_message: LatestMessage, map: Map,
              leaderboard: Leaderboard, sponsor_carousel: SponsorCarousel, sponsor_grid: SponsorGrid, route_preview: RoutePreview,
              cookie_control: CookieControl, alerts_signup: AlertsSignup, contact_form: ContactForm } as Record<string, SectionComponent>,
  blocks: { heading: HeadingBlock, paragraph: ParagraphBlock, list: ListBlock, quote: QuoteBlock, media: MediaBlock,
            links: LinksBlock, icon: IconBlock, divider: DividerBlock } as Record<string, BlockComponent>,
};
```

A test asserts that every kind in the vendored `contracts/kinds.json` has an entry and that each renders its `defaults` without throwing. `Unknown` renders nothing and logs the kind once.

A section whose component renders nothing collapses its frame: no card, no padding, no background, no icons before or after, and the section element takes no space in the flow.

### 7.3 Primitives

| Primitive | Component | Rendering |
|---|---|---|
| `Icon` | `primitives/Icon.tsx` | `source: "library"`: `<img src={bundle.icons[id]}>`; `source: "media"`: `<img src={bundle.media[id].url}>`. Always `<img>`, never inline SVG. Decorative uses pass `alt=""` and `aria-hidden`; an icon standing for something (a link icon without a label) gets the label as `alt`. Unresolvable id: renders nothing, logs once. |
| `MediaRef` | `primitives/Media.tsx` | `<img src={entry.url} srcset={...} sizes={...} width height alt loading="lazy" decoding="async">`; `srcset` lists every `variants[w]` as `{url} {w}w` plus the original as `{url} {width}w`; `sizes` from the frame width (`full`: `100vw`; `wide`: `(min-width: 1200px) 1200px, 100vw`; `narrow`: `(min-width: 720px) 720px, 100vw`), or the block's size for a media block; `alt` is `ref.alt ?? entry.alt`. `svg` and `gif` render with `src` only; a `video` renders `<video>` (Video below). Missing id: an empty box with the alt text, logged once. |
| Logo | `content/Logo.tsx` | The site settings `logoMedia` through `Media` (so the media entry's resolution, variants, and dark mode handling apply) inside a box of a given height: the image fills the height with `width: auto` and `object-fit: contain`, no badge, no crop, loaded eagerly. `alt` is `logoMedia.alt`, else the asset's alt, else `settings.siteName` (an empty string counts as unset). Renders nothing when `logoMedia` is absent or `null`. Used by the header (7.7) and by the hero with `showLogo` (7.4). |
| `Link` | `primitives/LinkView.tsx` | Site paths render as router links; absolute URLs and `mailto:` as `<a>` with `rel="noopener noreferrer"` and `target="_blank"` when `newTab`; the icon before the label. |
| `Inline` | `inline/Inline.tsx` | Section 7.5. |

**Component recipes.** Every button, icon button, pill, chip, and badge on the site renders from the recipes in `src/ui/`, and every caller composes them (`composes:`) instead of copying: `Button.module.css` (`.btn`, the secondary: the accent on `--accent-soft`, weight 500, 40 px tall at the least, `0.4rem 1rem`; `.btnFill`, the primary: `--on-accent` on `--accent`, weight 600; `.btnQuiet`: `--text` on `--panel-2`; `.btnSm`, 34 px), `IconButton.module.css` (`.ibtn`, a 44 px circle on `--panel-2`, `aria-pressed="true"` in the accent on `--accent-soft`), `Pill.module.css` (`.pill`, `var(--font-sans)` 0.75rem weight 600 in sentence case with no letter spacing, `3px 10px`, on `color-mix(in srgb, currentColor 14%, transparent)`, with the tone classes `pillOk`, `pillWarn`, `pillErr`, `pillDim`, `pillAccent`, and `pillText` setting the colour; `StatusPill` keeps its dot), and `Field.module.css` for inputs (every text input and textarea, the contact form's included, is 16 px: iOS zooms the page into a focused field set smaller and does not zoom back out, which reads as a page that scrolls sideways). The look is Frost: fills without borders (only the tracker's `.glass` surface keeps its line border, since it sits on a map). Two radii: `--radius-control` (999 px) for every button, icon button, pill, chip, glass pill, and input, and `--radius-md` (16 px) for cards, dialogs, menus, and popovers; `--radius-sm` (6 px) is left for tiles and thumbnails. Hover is a tint: a filled button takes `filter: brightness(0.94)` in light and `brightness(1.12)` in dark, and the secondary, quiet, and icon buttons take `--accent-soft` with `--accent` text; a disabled control is at half opacity with no hover change, and focus is the global outline. The alerts bell's count badge stays a solid `--err` circle. The token contrast test holds the accent on `--accent-soft` over the panel, `--on-accent` on `--accent`, `--text` on `--panel-2`, and every pill tone on its 14 percent tint over the panel to 4.5:1 in both themes, and a build test fails when a CSS module outside `src/ui/` declares a 40 px button of its own.

`presentation.iconSize` sizes both `iconBefore` and `iconAfter`: `sm` 24 px, `md` 48 px, `lg` 72 px, `xl` 96 px; absent or `null` is `sm`. The values live in `SECTION_ICON_SIZES` in `src/content/iconSizes.ts`.

`primitives/resolve.ts` holds `resolveMedia(bundle, id)` and `resolveIcon(bundle, icon)`; nothing else touches the maps.

A media-sourced icon whose entry is raster loads its smallest variant (the `480` key when present) and falls back to `url`; svg and gif entries keep `url`.

Dark mode for a media entry is CSS only, so nothing flashes on load (the head script stamps `data-theme` before first paint) and no script picks an image. An entry whose `dark` is set renders two images with the same alt: the light one carries a class hidden under `:root[data-theme="dark"]` and the dark one (`dark.url`, its own `srcset` from `dark.variants`) a class hidden otherwise; `display: none` keeps the hidden one out of the accessibility tree. An entry with `invertInDark` true and no `dark` renders one image with a class that applies `filter: invert(1) hue-rotate(180deg)` under `:root[data-theme="dark"]`. With neither set, and always in light mode, one plain image. The rules live in `primitives/DarkMedia.module.css` and apply wherever `Media` or a media-sourced `Icon` draws an entry: section icons, the Logo, a media background, sponsor logos, galleries, and media blocks (a media-sourced icon takes the dark version's `480` variant when raster). Library icons and the deep-zoom poster viewer are not affected.

Small screens for a media entry are CSS only too, on the site's 760 px cut. An entry whose `small` is set (contracts 1.3b Small screens: `small.url`, `small.variants`, `small.dark`, `small.invertInDark`) renders two branches with the same alt: the entry itself, carrying a class hidden under `@media (max-width: 759.98px)`, and the small version, carrying a class hidden under `@media (min-width: 760px)`, so the small version draws in the asset's place under 760 px and the entry at 760 px and up, with no script involved and nothing flashing at either boundary. Each branch composes with dark mode on its own: the entry's branch uses the top-level `dark` and `invertInDark` as above, and the small branch uses `small.dark` (its own `srcset` from `small.dark.variants`) and `small.invertInDark` by the same rules; the small image's `srcset` comes from `small.variants`. Each image carries `data-screen` (`wide` or `small`) beside `data-dark-mode`. The rules live in `primitives/DarkMedia.module.css` beside the dark mode ones and apply wherever `Media` draws: media sections, galleries, rich text media blocks, section background images, the `route_preview` image, and the Logo. An entry without `small` renders as it does without this rule. Icons (library and media-sourced) and sponsor logos (`Media` with `small={false}`) always draw the entry itself.

**Video.** An entry whose `kind` is `"video"` (contracts 75, 1.3b) renders `<video controls playsinline preload="metadata" width height>` with one `<source src={entry.url} type="video/mp4">`, and `aria-label` from the alt when it is not empty. `poster` is the poster entry's `variants["960"]`, else its `url`, when `posterMediaId` resolves in the bundle (through `resolveMedia`); otherwise the video has no poster. It never autoplays, loops, or starts muted. The element takes the box an image would (`primitives/Video.module.css`: `display: block; max-width: 100%; height: auto`, so the width attribute caps it at its container and the height follows the aspect of `width` and `height`; a media block's `small` and `medium` cap it at 320 px and 640 px), so a video sits where the picture would in a block or a gallery cell. The dark mode, small screen, and `srcset` rules do not apply to a video (the poster is drawn as given), while `display` sizes its wrapper as for an image. The credit and the caption render as for an image; the missing-entry box is unchanged. The contracts allow a video only in a rich text `media` block and a `media` section item, so no other caller of `Media` meets one.

A media entry's `credit` (contracts 43, a string or `null`) renders where the entry is a visible picture: every figure of a `media` section and every rich text `media` block. `primitives/MediaCredit.tsx` draws a non-null, non-blank credit as one `<p data-testid="media-credit">` directly under the image and above any caption, small (0.75rem) and muted with `--text-dim` so it reads in both themes, wrapping when long (`overflow-wrap: anywhere`); a media block's line follows the section's align and is capped at the block's size. The line belongs to the entry, not to an image branch, so the dark mode and small screen versions draw above the same single line. A `null` or absent credit renders nothing. Section background images, icons (library and media-sourced), the Logo, the `route_preview` image, and sponsor logos never render a credit.

An icon (either source) or a `MediaRef` with `display` set renders inside a wrapper built by `displayStyle` in `primitives/display.ts`; every key is optional and a value outside the contract is ignored. `sizePx` (12 to 600) sets the box: an icon's width and height, a media's width with height auto, or with `fit: cover` a square of that size; it beats every preset size (the hero `iconSize`, the `icon_row` size, the `icon` and `media` block sizes, and `presentation.iconSize`). `fit` (`contain`, `cover`) sets the image's `object-fit`. `shape` sets the wrapper's radius: `circle` 50 percent, `rounded` `var(--radius-md)`, `square` 0, and `none` keeps the usual look. `paddingPx` (0 to 48) pads the wrapper. `background` fills it with the same tokens as the section backgrounds (`surface` `--panel`, `muted` `--panel-2`, `accent` `--accent`, `night` `--ground`; `none` fills nothing). `shadow` true adds `var(--shadow)`. `align` (`start`, `center`, `end`) places the wrapper in its line. With no `display` (absent or `null`) the icon or media renders exactly as it does without the key.

### 7.4 Section kinds

Content kinds read `data`, `items`, and the bundle only. Live kinds read the store through selectors, exactly as contracts 1.3a lists.

| Kind | Reads | Behaviour |
|---|---|---|
| `rich_text` | `data.blocks` | Renders each block through `registry.blocks` (7.5); an unknown block kind renders nothing. The blocks sit in one column capped at 68ch that follows the section's `presentation.align`: `center` centres the column in its card or content box (and the frame centres its lines), `start` keeps it at the start |
| `hero` | `data` | Title as `<h1>` (the first hero on a page) or `<h2>`, tagline, icon above the title, up to two links as buttons; `height` picks a min-height token; `iconSize` sizes the icon at `sm` 56 px, `md` 96 px, `lg` 144 px, `xl` 200 px (absent or `null` is `sm`; the values live in `HERO_ICON_SIZES` in `src/content/iconSizes.ts`): a library icon sits in a round badge of that size with the glyph at 60 percent, a media icon (any uploaded image) renders at that size with no badge and no circle crop (`object-fit: contain`); `showLogo: true` with the site settings `logoMedia` set draws the Logo (7.3) in place of the icon, its height taken from the same table (`sm` 56, `md` 96, `lg` 144, `xl` 200 px by `iconSize`) and its width following the image, and with no `logoMedia` the hero draws its icon as usual (absent or `null` `showLogo` is false); the background image, when the frame's `presentation.background` is media, is the frame's cover image with its overlay. The hero follows the section's `presentation.align` at every width: `start` puts the icon or logo, the copy, and the links at the start, `center` centres them; existing heroes aligned `start` (the default) render start-aligned on desktop too, and the admin sets Centre for a centred hero. The paired hero (`heroCountdownPair`, 7.2) stays start-aligned whatever the align |
| `media` | `data.layout`, `items` | `single`: one image with caption; `grid`: CSS grid with `data.columns`; `carousel`: one at a time with previous and next buttons and swipe, no autoplay, crossfade; an item with `link` wraps the image. A video item (7.3) plays inline with its controls in every layout: in `carousel` the slide holds the video, only the shown slide takes the pointer (so the hidden slides stacked over it never cover its controls), and a video on a slide that leaves the view is paused; the carousel has no auto-advance, so nothing else waits on a playing video. A `link` never wraps a video (an anchor around it would steal the controls): it renders as a caption link under the video instead, `<p data-testid="media-link-caption">` holding the link with its `label` |
| `links` | `data.style`, `items` | Buttons, cards (label, icon, description), or a list; `center` centres every style (7.2) |
| `icon_row` | `data`, `items` | Decorative row of icons with optional labels; icons `aria-hidden` when unlabelled |
| `divider` | `data.style` | A line, a row of snowflake icons, or a string of lights (CSS) |
| `funds_ring` | `snapshot.event.fundsPercent`, `year` | SVG ring filled to the percent with the number in the middle (always centred in the ring), animated fill; the fill's colour comes from the raw `fundsPercent` before any clamp, as `data-level` on the fill with the colours in the CSS module: below 30 is `low` in `--err`, 30 up to but not including 100 is `mid` in `--gold`, 100 and above is `met` in `--ok` (no event is `low`); one column at every width with the heading, caption, and Donate button under the ring; `presentation.align` puts the whole stack at the start or the centre (centre also centres the text); `showYear` adds the year to the heading; 0 and no year when `event` is null |
| `countdown` | `snapshot.event.scheduledAt`, `live.eventStatusId` | `Xd Xh Xm Xs` from the 1 s clock; renders nothing unless status is 2 and `now < scheduledAt`; blank while `!timeReady` |
| `event_times` | `snapshot.event.scheduledAt`, `wentLiveAt`, `endedAt`, `live.eventStatusId` | One labelled line per field in `data.fields` whose value exists, formatted in the viewer's timezone; `airborneFor` is `formatElapsed(now - wentLiveAt)` on the 1 s clock while status is 3; blank while `!timeReady` |
| `latest_message` | `snapshot.event.latestMessage` | `card`: body plus `createdAt`; `ticker`: one collapsible line; `aria-live="polite"`; nothing when null. Rendering a message with a numeric id marks it read (`markMessageSeen(event.id, message.id)`, 7.6) in an effect keyed on the two ids, in both styles and with the ticker collapsed, so the tracker's envelope pill shows it as read |
| `map` | the live object, `snapshot.event.flightHistory`, and everything section 8 lists | The live screen (7.6) |
| `leaderboard` | `live.cookieTally`, `snapshot.cookieTypes` | Section 9 |
| `sponsor_carousel` | `snapshot.sponsors`, `bundle.media` | Section 15; logo through `Media` with `sizes` fixed at `data.logoWidth` |
| `sponsor_grid` | `snapshot.sponsors`, `bundle.media` | Every sponsor in snapshot order (pinned first, then largest gift first; the site never re-sorts) as equal cards in one responsive grid: `repeat(auto-fill, minmax(min(280px, 100%), 1fr))` (a card narrower than 280 px only on a screen narrower than that) with a 16 px gap below 1100 px and `repeat(auto-fill, minmax(340px, 1fr))` from 1100 px, which gives three columns from 1024 px to 1099 px, two down to about 640 px, and one below, and from 1100 px three columns only where the grid is at least 1052 px wide (3 x 340 plus two 16 px gaps), else two; every card the same height in its row (`align-items: stretch`, the grid's implicit rows). A card is the sponsor's name as its heading at the top, the logo large and centred in a fixed 3:2 box (the 480 variant through `Media`, `object-fit: contain`, the name as large text when `logoMediaId` is null), then a bottom row with "Sponsor for N years" at the left when `showYears` and the link icons at the right (globe for `websiteUrl`, Facebook for `fbUrl`, Instagram for `igUrl`, each an `<a>` with its `aria-label` and `rel="noopener"`, only when non-null). The whole card is a link to `websiteUrl ?? fbUrl ?? igUrl` (new tab) when any is set, with the icons as separate links above it in the tab order; otherwise a plain card. The frost card recipe of 7.7, no tiers, no amounts, nothing that hints at a gift's size; `emptyText` when none |
| `route_preview` | `snapshot.routeMap`, `snapshot.routeMapConfig`, `snapshot.routeView`, `snapshot.trackerThemes`, `content.settings.landmarks` | The heading, `data.disclaimer` above the map when set, and the route map of 8.9: the site route's `routeMap.path` (contracts 1.3, top-level keys present whether or not an event is current) drawn by the map host in route mode over `snapshot.routeView.map` (MapLibre) or over Google Maps when the renderer choice of 8.1 lands there, locked to `snapshot.routeView.bbox`, in a frame `--route-preview-max-h` (`min(70vh, 720px)`) tall at the section's width, with a fullscreen button and a terrain toggle on the map unless `routeMapConfig.controls.fullscreen` or `routeMapConfig.controls.terrain` is false (absent or null means true). It reads nothing from `snapshot.event`, so it renders the same way in the off season (`event` null), showing last season's route. When `routeMap` is null (the site settings name no route, or it cannot be read) or its path has fewer than two points, or the map fails after the fallbacks of 8.9, it renders the heading and `emptyText`, never a picture, and nothing when `emptyText` is empty. The section data is the heading, the disclaimer, and `emptyText`; a `style` key in an older published document is ignored |
| `cookie_control` | auth, `live.eventStatusId`, `snapshot.cookieTypes` | Section 10; `closedCopy` outside status 3; `signedOutCopy` with a sign-in link when signed out |
| `alerts_signup` | auth, the subscription flag (7.7), `snapshot.event.alerts`, `snapshot.subscriptionsOpen` | Section 13; no API call on mount; `signedOutCopy` with a sign-in link (`returnTo` the current path) when signed out |
| `contact_form` | `settings.contactEmail` | Section 14 |

Headings: every kind with a `heading` renders it as `<h2>` when non-null. Copy fields (`copy`, `caption`, `emptyText`, and the rest) are `Inline`.

### 7.5 Blocks and inline text

Blocks render through `registry.blocks` inside `rich_text`: `heading` (`<h1>` to `<h3>` by `level`, icon before the text), `paragraph`, `list` (bullet, numbered, or icon-marked with `data.icon` before each item), `quote` (`<blockquote>` with `<cite>`), `media` (`Media` at `small` 320 px, `medium` 640 px, or the frame width, with a `<figcaption>`; a video entry renders the inline video of 7.3 in the same box), `links` (buttons or a list), `icon` (one icon at `sm` 24, `md` 48, `lg` 96, `xl` 160 px, aligned), `divider`.

Every block follows the section's `presentation.align` (the frame's `data-align` hook, styled in `RichText.module.css`). Under `center` the heading row and the links row justify to the centre (a links list centres its items), a media block centres its image and its caption, and a quote and a list centre as a box fitted to their content; a list's items keep their start alignment so bullets stay readable. Under `end` the column sits at the end with its lines set to the end, and every block mirrors the centre rule at the end. Under `start` every block sits at the start. A heading's and a list item's inline text render in one span beside the icon (`.blockHeadingText`, `.blockListText`: `flex: 1 1 auto; min-width: 0`), so the text runs and a link in the middle of a sentence wrap as one paragraph instead of breaking into separate flex items; under `center` and `end` the heading's span stops growing so the icon and the text justify together.

**A block's own align.** The `heading`, `paragraph`, `list`, `quote`, `media`, and `links` blocks take an optional `align`, `start` or `center` (contracts 80); absent follows the section. A block that sets one carries `data-align` with its own value on its root element (`blockAlign` in `blocks/blockAlign.ts`), and a block without it carries no attribute and renders exactly as the section-level rules draw it. `RichText.module.css` keys the overrides on the block's own `[data-align="start"]` and `[data-align="center"]` under `.richText`, one class more specific than the `section[data-align]` rules and setting the same properties with no `!important`: `center` draws the block as a centre section does (text centred, the heading and links rows justified to the centre, a links list's items centred, the media figure and its caption and credit centred, the quote and the list centred as a box fitted to their content with the quote's bar and the list's markers and padding kept at the start) and `start` puts it back as a start section draws it (text at the start, the rows justified to the start, the quote and the list at full width from the start). So a centred section can set a single paragraph or list to the start, and a start section can centre one heading. The `icon` block keeps its own required `align` and carries no `data-align`.

**Text size.** `rich_text` data's optional `textSize` (contracts 73) sets the size of the section's body text. `"large"` puts the class `.textLarge` and the attribute `data-text-size="large"` on the section's root (`.richText`); under it paragraphs, list items, and quote text are 1.25rem from 641 px up and 1.125rem below 641 px, with line height 1.5. Headings, captions, the quote's `<cite>`, media, links blocks, icon blocks, and dividers keep their sizes. `"normal"`, null, or an absent `textSize` renders the normal size with neither the class nor the attribute.

`inline/parse.ts` is the site's copy of the grammar in contracts 1.3a and mirrors the API's parser: it tokenizes `**`, `*`, backtick, `[label](href)`, `{icon:<id>}`, `{icon:media:<uuid>}`, `{event:name}`, `{event:year}`, `{event:scheduledAt}`, and newlines; a link followed directly by `{newtab}` consumes the marker and its token carries `newTab: true`; `{newtab}` anywhere else, including after a space, is text; everything else is text; unbalanced markers are text. `Inline.tsx` maps tokens to `<strong>`, `<em>`, `<code>`, `LinkView` (passing the token's `newTab`: an external link opens with `target="_blank"` and `rel="noopener noreferrer"`, a site path `/slug` renders a plain `<a>` with `target="_blank"` and `rel="noopener"` in place of the router link), `Icon` (inline-sized, `aria-hidden`), `<br>`, and text nodes. Placeholders resolve through `inline/placeholders.ts` from `snapshot.event` (`name`, `String(year)`, `scheduledAt` formatted in the viewer's timezone; empty string when `event` is null or the field is null). There is no `dangerouslySetInnerHTML` anywhere in the site.

### 7.6 The live screen (`map` section)

Full-viewport map with overlays, each switched by `data.overlays` and each control by `data.controls`:

**Height.** Under the live takeover the section is fixed to the viewport (`100dvh`), in a preview session too. On an ordinary page (a `map` section outside the live takeover) it sits in the page flow at `height: min(80vh, 720px)` with a `min-height` of 480 px, and `MapView`'s root fills it through its CSS class (`position: absolute; inset: 0`) with no inline geometry, so the map, its overlays, and the tracker menu render inside that box.

**Map unavailable.** When the map cannot be shown (8.1) the map area, or the whole section when the error boundary caught the failure, renders the panel `MapUnavailable` (`data-testid="map-unavailable"`, `role="alert"`) over `--panel`, centred: the title "Map unavailable" (`copy.map.unavailable`), under it the reason in one line (`.unavailableReason`, `data-testid="map-unavailable-reason"`: the mono font at 0.8125rem in `--text-dim`, `max-width: 32rem`, `overflow-wrap: anywhere`), and one button, "Reload the page" (`copy.map.retry`), which reloads the page.

**Choices follow the account.** For a signed-in person the tracker menu's choices (history, time labels, viewpoints, the gauge, the map type, Snow) and the cookie tally's open or collapsed state sync through `src/account/preferences.ts` (7.7); `Map.tsx`, `CookieTally`, and the snow layer follow the tracker store rather than reading it once at mount, so the server copy applied after the screen mounted shows at once.

| Component | Reads | Behaviour |
|---|---|---|
| `MapView` + `mapController` (`Map.tsx`) | `live.lat`, `live.lng`, `snapshot.event.flightHistory`, `content.settings.landmarks`, `content.settings.places`, theme, map type, `data.flightHistoryDefault`, `snapshot.event.trackerBbox`, `snapshot.event.trackerStartView`, `snapshot.event.trackerMap`, `snapshot.trackerThemes` | Section 8. The map is the MapLibre host in live mode (8.10) when the renderer choice of 8.1 is `maplibre` and the Google controller otherwise; both sit behind the controller interface of 8.3, so nothing in this table knows the renderer, and both are locked to the event's box (8.2). Both open on the event's start view, or on the whole box without one (8.2); the `map` section's data carries no start view, and its `defaultCenter` and `defaultZoom`, still accepted by the contract, are not read (24). The map shows one marker at Santa's displayed position, gliding along his path a short delay behind the newest fix (8.7), and nothing about where he has been. The tracker's places come from the site settings' `settings.places.tracker` (contracts 57), never from the section's data: while it is absent the map style keeps its own places and the section hands the controller `setPois(null)`; while it is present the map shows only the kinds in its `kinds` (unknown kinds dropped, repeats removed, an empty list meaning none) and the section hands the controller `setPois({ kinds })`. The section resolves the settings' `places` through the route map's `resolvePlaces` (8.9) once per change. The tracker menu has no control for this; it is the editor's choice |
| `santaMarker` | `live.lat/lng`, `live.headingDeg`, `live.seq`, `selectLiveState` | Glides between the fixes a short adaptive delay behind arrival, a theme-coloured circle under the Santa hat, its centre on the fix, with a heading arc on its rim that turns the short way to the displayed heading (the playback and the indicator of 8.7, `src/map/santaMotion.ts`); the first fix, a long gap, a jump too big to be real, and a return from a hidden tab place it at once; it comes to rest on the newest fix and never runs ahead of it; `waitingForFix` shows no marker at the default view; `signalLost` desaturates and dims the same body (the circle and the hat, never the arc) and the marker rests where it is. The circle takes the theme's `chrome` colours, the arc its heading colour, the hat stays red and white (8.7) |
| `LiveIndicator` | `hub`, `lastPollOkAt`, `live.pollIntervalMs`, `live.publishedAt`, `live.onlineCount`, `data.overlays.onlineCount` | A pill: the dot and label by `transport` (5.2): "Live" in `--ok`, "Polling" in `--warn`, "Offline" in `--err`. While `transport` is `live` and `live.onlineCount` is a finite number, the label is followed by the count of connected viewers: a 14 px eye glyph in the accent and the count through `formatCount` ("1.2k", "12.3k"), `data-testid="watching-count"`, updated in place as live objects arrive; the word "watching" is not on screen but follows the count in a visually hidden span for screen readers. Polling, offline, a null count, or `overlays.onlineCount` false (on by default; Map passes it as `showCount`) leave neither eye nor count. Then "Updated N s ago" from `publishedAt` on the device clock only once the feed has gone quiet for the 30 s signal-lost threshold, in `--warn`; while fixes are flowing the pill is the label (and the count) alone, so a normal cadence never churns the text, so a stalled beacon shows here as well as on the marker |
| `FixStatus` | `selectLiveState`, `lastSeqChangeAt` | A pill under the live indicator and the airborne and distance pills, only while waiting for the first fix or after the signal is lost (in `--err`) |
| `AirbornePill` (`InfoOverlays.tsx`, `overlays.liftoffTimer`) | `snapshot.event.wentLiveAt`, `timeReady` | A pill directly under the live indicator (`data-testid="airborne-pill"`) holding `TakeoffGlyph` and the time since liftoff through `formatElapsed` ("1h 12m") on the `useNow(1000)` clock. It is not one of the gauge's instruments: the flight's own clock is a reading a visitor wants up the whole time, not one stop of a cycle. Absent entirely, rather than showing a placeholder, until `timeReady` and while `wentLiveAt` is null or unparseable, and absent with `overlays.liftoffTimer` off. The value carries a visually hidden "Airborne for" as its prefix and is not in a live region: it moves every second |
| `DistancePill` (`InfoOverlays.tsx`, `overlays.distanceChip`) | the user location state (8.6), `overlays.distanceChip` | A pill under the airborne pill, above the fix status (`data-testid="distance-pill"`), holding `PersonPinGlyph` and the visitor's distance from Santa through `formatDistanceMetres` ("3.11 mi", "840 ft"); while the visitor is outside the event box (`UserLocationState.outside`, 8.6) the value is followed by a middle dot and `copy.map.distance.outside`, "14.20 mi · outside the area", present only while the flag is on, the visitor has their location enabled, and the distance is a finite number. The value carries a visually hidden "Distance to Santa" as its prefix and is not in a live region: it moves every second and would talk over everything else. The same distance stays in the dock's foot line and the tracker menu's data row |
| `FlightGauge` (`FlightGauge.tsx`, `gauges/`) | `live.speedMps`, `altitudeM`, `headingDeg`, `data.overlays.flightDock`, the `flightDock` toggle (8.5) | Three round dials stacked above the sponsor tile in the bottom-left stack, all three up at once, packed as tight as the circles allow (`data-testid="flight-gauge"`, a column with a 2 px gap). It replaced the instrument dock that spanned the bottom of the map, so nothing covers the map's bottom edge, neither bottom stack is lifted, and there is no collapsed state or handle pill: the gauge is either there or hidden. **Each face** is the glass recipe as a 78 px circle (74 px at 760 px and below) around its dial. **The dial** is `gauges/GaugeFrame.tsx` at 70 px (64 px below 760 px) on the 54 by 54 viewBox: the 270 degree track arc from 135 degrees in `--panel-2` (stroke 5, round caps), three 1 px marks in `--text-dim` at the arc's start, top and end, the value arc in `--accent` dashed to its fraction and swept over 300 ms through a transition on `stroke-dashoffset`, the value in the mono font at the centre, the unit under it at 6, and the label under the dial at 6 uppercase with 0.08em letter spacing in `--text-dim`. The label's size is what keeps it inside the circle: it sits near the bottom of the 54 unit box, where the face has narrowed to about half its width, so at 7 a long one like ALTITUDE poked out both sides. The value's size comes from `valueFontSize`, 16 down to 9 by the reading's length, so "58" is big and "312° NW" still clears the dial's walls. **The instruments** are three, each a slot from `gauges/` meeting the contract in `gauges/types.ts`: speed on a 0 to 120 mph dial, altitude on a 0 to 10,000 ft dial, and the heading compass, a compass face of its own with `track={false}` so it draws no track and no marks: the bezel circle, a long tick at each of north, east, south and west with a short one at the four points between, the letters N (in `--accent`), E, S and W around the inside at 4.5, and a two-ended needle that turns to the heading, an accent head reaching the bezel and a dim tail opposite, both stopping short of the middle (`NEEDLE_INNER`) so the reading sits in the clear centre. The compass reads the cardinal alone through `headingCardinalText` ("NW"), at a fixed 12 (`valueSize`) rather than the length-based size, so it clears the E and W letters either side; the degrees stay in the tracker menu's data row, which keeps `headingText` ("312° NW"). The needle turns through a CSS transform transition on the group, and its rotation is kept cumulative so each change takes the short way round; an unavailable heading draws the face with no needle and the placeholder. **The face turns with the map.** The bezel, the ticks, the letters and the needle sit in one group (`data-testid="flight-gauge-heading-face"`, `data-bearing` the bearing in whole degrees) turned to minus the map's bearing about the dial's centre over the same 300 ms, its rotation kept cumulative too, so N on the dial points where north is on the map as it is turned and the needle points the same way as the heading arc on Santa's rim (8.9). The needle keeps its place on the rose, so the cardinal in the middle is still the true heading; the reading and the label sit outside the group and never turn, and the letters turn with the face like a compass card. `Map.tsx` passes the bearing it keeps for the north-up button to `FlightGauge` (`bearingDeg`, 0 when north-up or on Google, where the map never turns, so the dial draws as before); the heading slot's contract carries it as an optional `bearingDeg`. The airborne time and the distance are not among them: each has its own pill under the live pill, because both are readings a visitor wants up the whole time rather than one stop of a cycle. There is nothing to step with and nothing to remember: all three dials are up together. Flags: `overlays.flightDock` (a code-only key of the map section's data typing, the contract schema unchanged; absent means on) governs the whole gauge, so with it off there is no dial and no gauge button in the menu; `overlays.liftoffTimer` no longer reaches the gauge at all, it governs the airborne pill. A null reading shows `copy.live.unavailablePlaceholder` and no value arc, and airborne is blank until `timeReady`. The tracker menu's gauge button (the `flightDock` toggle) shows or hides the whole thing, hidden until the viewer turns it on, and it hides with the other overlays while the menu is open |
| `MessagesPill` and `MessagesDialog` (`overlays.latestMessage`) | `snapshot.event.latestMessage`, `snapshot.event.id`, the read mark in `src/lib/messageSeen.ts` | A 34 px pill in the pill recipe last in the top-left stack, under whatever else is in it (`data-testid="messages-pill"`), present while `overlays.latestMessage` is on and `snapshot.event.latestMessage` is not null and has a numeric id: `EnvelopeGlyph` (an envelope with its flap, the house stroke, 14 px, in the accent like the other pill glyphs) and nothing else; `aria-label` "Latest message", or "Latest message, new" while it is unread. `src/lib/messageSeen.ts` is the one owner of the read mark: `messageSeenKey(eventId)` is `wmsfo.messages.seen.<eventId>`, `readSeenMessageId(eventId)` reads it through `storageGet`, `markMessageSeen(eventId, messageId)` stores the id through `storageSet` (a no-op when the stored id is already that high, otherwise telling in-page listeners), and `subscribeMessageSeen(listener)` returns an unsubscribe. The message is unread while its id is greater than the stored id (absent means unread), and reading it anywhere on the site counts: the pill re-reads the mark through `subscribeMessageSeen`, so a `latest_message` section (7.4) that marks the message read clears the pill's dot on the same page without a reload. While unread a red ornament dot sits at the envelope's top right (8 px, `--err` ringed in the `--icon-snow` fill variable). When the message id rises while the pill is mounted the envelope shakes once (the `envelopeShake` keyframe, 600 ms) and the dot returns. The pill never opens anything on its own: a new message changes only the dot. Pressing it opens `MessagesDialog` on the shared dialog recipe (`<dialog>` with `showModal`, closing on a backdrop press, Escape, and Close; rendered inside the section, so it takes the map style's tokens as the cookie dialog does): the title "Flight updates" and one row (`data-testid="messages-dialog-row"`) holding the body through `Inline` as the `latest_message` section draws it, its time from `formatEventTime(createdAt)` (the message carries `id`, `body`, and `createdAt`, contracts 54), and a "New" marker while the message was unread when the dialog opened. Opening calls `markMessageSeen`, so the dot clears at once, while the "New" marker stays until the dialog closes. Hidden with the rest of the top-left stack while the tracker menu is open. The `latest_message` section (7.4) is not drawn on the live screen |
| `CookieTally` (`overlays.leaderboardPanel`) | `live.cookieTally`, `snapshot.cookieTypes` | The cookie tally under the tracker menu button, top-right: a bare column with no background, border, box, or header, under one collapse chevron (`data-testid="cookie-tally-toggle"`, `aria-expanded`, `aria-controls` the list, labelled `copy.map.cookieTally.hide` or `.show`), a bare 34 by 26 button in `--text-bright` carrying the same drop shadow as the counts, the chevron pointing up to fold the column away and down to bring it back. The chevron collapses the ranked rows (`cookie-tally-list`): collapsed, the chevron is what is left of the tally, and the leave-a-cookie button below the column, with the cookie total beside it, is untouched. The choice is stored in `trackerToggles.ts` (8.5) under `cookieTally` like the tracker's other choices, so a remount keeps it; nothing is persisted. Collapsed is the default: a first visit sees the chevron alone until the viewer opens the rows. There is no total row in the column: the total of every type sits beside the leave-a-cookie glyph (next row). Under the chevron, one row per `snapshot.cookieTypes` entry ordered by `rankCookieTypes` (section 9: count descending, then `sort`, then `id`; a type with no cookies shows 0 and sorts last), each row the count through `formatCount` immediately left of the type's icon with a 5 px gap, the icon 28 px through the `Icon` primitive (a placeholder disc when it cannot resolve). Rows align to the right edge under the menu button, so a longer count hangs further left while the icons stay in one column. Legibility on every map style comes from shadow, not a box: the count in the mono pill font, `--text-bright`, tabular digits, with a three-layer `text-shadow` in the chrome's `--panel` colour, and the icon with a three-stop `drop-shadow` filter in the same colour (1 px for a tight edge against whatever is under it, then 4 px and 8 px to carry it over busy map detail). Counts update in place as live objects arrive; a change of order moves the rows with no animation. Ties follow section 9: the rows stretch to the widest so each tied row's bracket piece (`data-testid="cookie-tally-bracket"`, `--accent`, the icons' shadow) sits 4 px left of the column and the pieces line up, and the run's first row carries a small vertical `copy.cookies.tie` ("TIE", `data-testid="cookie-tally-tie"`, read bottom to top) left of the bracket, centred on the run; both are positioned outside the row's flow after the count and the icon, `aria-hidden`, and the count reads the hidden "tied for" words. The tally shows no rank numbers |
| Leave-a-cookie glyph and the cookie total (`overlays.cookieControl`) | `live.eventStatusId`, `live.cookieTally`, auth, `snapshot.cookieTypes`, `GET /me/cookies` | Under the tally, with the same shadow and no box, a two-part control in one right-aligned row (`cookieLeaveRow`, `data-testid="cookie-tally-leave-row"`): the cookie total, then the glyph button, lined up with the tally's rows: the glyph's centre on the icon column (25 px in from the column's right edge) and the total's right edge on the counts' (44 px in), so the 44 px hit area sits 3 px in from the edge and reaches 3 px under the total (`cookieLeaveRow` has no gap; the button carries `margin: 0 3px 0 -3px`). **The total** is the sum of `live.cookieTally` over every `snapshot.cookieTypes` entry (`cookieTotal`, exported from `CookieTally.tsx`; a type missing from the tally, a null tally, or no cookie types counts 0, and 0 renders as 0), read from the same store fields as the tally and recomputed with every live object, through `formatCount` in the tally's count class `cookieTallyCount` so it reads like the ranked counts, with `data-testid="cookie-tally-leave-total"`, `data-count` the sum, and a visually hidden label from `copy.map.cookieTally.total` ("cookies in all") after the number. It is rendered exactly when the glyph is: it is not inside the tally's collapsing list, so it stays while the rows are collapsed and shows with `overlays.leaderboardPanel` off, and when the glyph is not rendered (outside status 3, cookies closed, the tracker menu open, the flag off) nothing of the total is. **The glyph** is one bare button, the cookie glyph with a small plus (`CookiePlusGlyph`), 26 px inside a 44 px hit area, drawn in `--cookie` (and `--cookie-bright` on hover) so it reads as a cookie rather than as another map control, `data-testid="cookie-tally-leave"`, present only while `live.eventStatusId === 3` and cookies are open: while `snapshot.cookieLimitPerPerson === 0` (cookies closed, section 10) the glyph is not rendered, so the dialog cannot open and no `GET /me/cookies` is sent; the tally above it is unchanged. Its `aria-label` and `title` follow auth: "Leave cookies" signed in, `copy.cookies.signInToLeave` ("Sign in to leave cookies") while `auth.status` is `signedOut`, so the label says what the press does. It opens the cookie dialog of section 10, which asks a signed-out visitor to sign in. It is the only way to leave a cookie on the live screen |
| `SponsorCarousel` overlay | `snapshot.sponsors` | Section 15, the `tile` variant bottom-left, logos at the 480 px size |
| `TrackerMenu` | themes, map type, toggles, `live.speedMps/headingDeg/altitudeM/accuracyM`, distance, liftoff | The legacy tracker's card in the top-right corner (400 px above 760 px, the full width on a phone, the frost recipe; the card is 400 px so the one-row footer, seven 44 px buttons with their captions and the route group's rules, keeps clear space after the account button with the route group open; below a 360 px viewport, a foldable's cover screen, the footer wraps: the account button and the right group take their own rows and the right group wraps its buttons): the event's enabled themes for the active renderer (8.4) as round thumbnails with a nickname and an accent underline on the active one; a row of Terrain, Road, and Snow (Frost controls: `--panel-2` fill, fully round, no border, and `--accent-soft` with `--accent` text when selected or pressed, no underline); the data row as a glyph and a value per item (speed, heading, altitude, accuracy, distance, liftoff), every number through `formatCount` like the rest of the tracker, so an altitude of 10,499 ft reads "10.5k ft" here as well as on the dial, the liftoff the only time it carries: the fix diagnostics, when the beacon recorded a position and when this browser received it, are not shown; then the footer row of fixed 44 px round buttons in the same Frost look (pressed is `--accent-soft` with `--accent` text) (`flex: none`, never shrinking at any width; the glyph inside is 22 px on a phone and 19 px above 760 px, where the card is denser, the 44 px hit area the same at both), each under a short caption (`copy.tracker`: Sign in or Sign out, Gauges, Location, Route, Times, Viewpoints, Close; `aria-hidden`, the button's `aria-label` is the same word, so the caption and the accessible name never disagree; the groups align their buttons on one line), in two groups (`justify-content: space-between`, `align-items: flex-start`, a 4 px gap): the right group is one row that never wraps (`flex-wrap: nowrap`, `justify-content: flex-end`, a 4 px gap), the account button alone at the left, and on the right the gauges (`GaugeGlyph`, `aria-pressed`, `aria-label` from `copy.tracker.data`, "Gauges", `data-testid="tracker-menu-flight-dock"`, shows or hides the `FlightGauge`; present while the gauge has any instrument), location (opens `LocationPrompt`; `aria-pressed` while the visitor's location is on, `data-testid="tracker-menu-location"`), the route (`RouteGlyph`, two stops joined by a winding path, `aria-label` from `copy.tracker.history`, "Route": the projected route from a previous flight, off unless `data.flightHistoryDefault`), the viewpoints (`ViewpointGlyph`, binoculars, the map convention for a lookout, `aria-pressed`, `aria-label` from `copy.tracker.landmarks`, "Viewpoints", `data-testid="tracker-menu-viewpoints"`, the `landmarks` toggle of 8.5, first pressed; present while the site settings have at least one viewpoint and `data.controls.landmarks` is not false, the flag only hiding the button, so the viewpoints still draw without it), close. **The route group.** Route and the buttons it switches on are one `role="group"` labelled "Route" (`.footerGroup`, `data-testid="tracker-menu-route-group"`), in the row beside the others. While Route is on the group also takes `.footerGroupOpen`, a 1 px `--line` rule down each side with 5 px of padding, so the pair reads as a set rather than as more buttons in the row; with Route off there are no extras and no rules, and the toggle sits in the row like any other button. The group holds time labels (`TimesGlyph`, `aria-pressed`, `aria-label="Time labels"`, `data-testid="tracker-menu-time-labels"`), under the caption Times, present only while Route is on. The account button follows auth (11.3): signed out, the name-tag glyph (`SignInGlyph`) labelled `copy.signIn.button`, `data-testid="tracker-menu-sign-in"`, which closes the menu and calls `signIn` with the current path and search as `returnTo`, so the sign-in card opens as the auth dialog over the tracker (11.5); signed in, the mitten glyph (`SignOutGlyph`) labelled `copy.signIn.signOut`, `data-testid="tracker-menu-sign-out"`, which calls `signOut` and leaves the menu open; while auth is `unknown` the left group is empty. Each right-hand entry present only when its control is on, the flight history entries also only when `snapshot.event.flightHistory` is non-null, and viewpoints only when the site has viewpoints |
| `MapControls` | follow state, the map's bearing | Bottom-right: zoom in and out stacked in one 44 px column while following; a single recenter button once the visitor has dragged (a drag stops following; recenter makes one animated pan to the displayed marker and resumes it). While following, the camera keeps up with the marker by the follow rule (8.3). While the map is turned (on MapLibre a two-finger twist rotates it; its bearing more than 0.5 degrees from 0 either way, `isRotated` in `src/map/follow.ts`) a north-up button sits at the top of the column, above the zoom pair or the recenter button: the same 44 px `ctrl` recipe on the glass surface, `data-testid="map-north-up"`, accessible name "Point north up" (`copy.map.northUp`). Its glyph is `CompassNeedleGlyph` in `glyphs.tsx` (a compass needle on a ring, the north half filled in `--err` red and the south half in the current colour at half strength; the name `CompassGlyph` was already the heading row's compass face), turned against the bearing so that it points north on the map. A tap calls the controller's `resetNorth` (8.3), Follow unchanged; the button leaves once the map is north-up again. `Map.tsx` keeps the bearing in state from `onBearingChange`, back to 0 when a new controller is adopted; on Google it never shows. At 390 px the column is at most three 44 px buttons tall |
| `RouteDisclaimer` | `storage` key `wmsfo.routeDisclaimerAck` | Dialog on the first live-screen visit per browser; "I understand", alone at the right of the shared action row (22), stores the key |
| `Snow` | tracker menu toggle | The site's snow layer, off by default on the live screen; the tracker menu's Snow toggle is the site's only snow control, and its choice is stored with the tracker's other choices (8.5), so a refresh keeps it (7.7, seasonal layers) |
| `wakeLock` | mount | Section 8.8 |

Data row units: speed as mph from `speedMps`, heading as degrees plus cardinal from `headingDeg`, altitude as feet from `altitudeM`, accuracy as feet from `accuracyM`; a null field shows a placeholder from `copy.ts`. `recordedAt` and `receivedAt` are shown in the data row as times; they decide nothing.

**The takeover.** While `live.eventStatusId === 3`, in a preview session too, the live page renders its `map` section alone (`PageRenderer` drops every other section of that page), the section is fixed to the viewport (`position: fixed; inset: 0`), the shell renders neither header, banners, nor footer, and `<html data-takeover="live">` locks scrolling. The page does not zoom during the takeover, since the map has its own zoom: the takeover rule on `html` and `body` adds `touch-action: pan-x pan-y`, so a browser that honours it stops a page pinch there while the map keeps its own pinch on the canvas, and the shell installs `installPageZoomGuard` (`src/lib/pageZoomGuard.ts`) for as long as the takeover lasts, removing it with the `data-takeover` stamp. The guard adds non-passive listeners for WebKit's `gesturestart` and `gesturechange` and for `touchmove`, and cancels a gesture event, or a move with more than one touch, whose target is page-owned: not an element, inside `[data-map-overlay]`, or outside `[data-map-canvas]` (`MapView`'s canvas node). The viewport tag cannot do this: Safari ignores its `user-scalable` and `maximum-scale` for pinch on purpose. Outside the takeover none of it applies and the rest of the site stays zoomable. Nothing else on the site is visible or reachable until the status changes; the tracker menu is the only menu. The layout follows the legacy tracker: pills 8 px from the top-left corner (the live indicator with its watching count, the airborne pill, the distance pill, the fix status, and the messages pill, which is always last in the stack), the tracker menu button with the cookie tally and the leave-a-cookie glyph, the cookie total to its left, under it top-right, bottom-left the flight gauge above the sponsor tile, and zoom (while following) or recenter (after a drag) bottom-right, with the north-up button above them while the map is turned. Both bottom stacks sit `--map-bottom-inset` (28 px) up rather than the usual 8 px gutter: Google's logo block measures 26 px and its attribution strip 14, both flush to the bottom of the map, so at 8 px the sponsor tile and the recenter button hung over them. The inset is the logo plus 2, as low as they go without touching it. Nothing spans the map: neither bottom stack is lifted by anything. On the map itself the airborne time and the distance are pills under the live pill, speed, altitude and heading are the gauge's three stacked dials, and accuracy shows only in the tracker menu's data row, which keeps the full table. Every pill is 34 px tall, every button 44 px, on the shared glass surface (`--panel` at 94 percent, a pre-blended fill with no backdrop filter, 18), and every colour on the live screen comes from the chosen map style's chrome (8.4), as the legacy tracker's did; the tracker menu is the style's panel colour, and its footer row holds the account button (sign in or sign out) alone on the left with the other round buttons on the right. While the menu is open the top-left pills, the cookie tally with its glyph, the flight gauge, and the map controls are hidden, as the legacy tracker did.

**Stacking order.** Inside the section, from the bottom: the map canvas (Google's `.gm-style` root or the MapLibre canvas, its own stacking context at 0, so nothing inside the map paints above anything over it), the corner stacks `.topLeft`, `.topRight`, `.bottomLeft`, `.bottomRight` at 2, the viewpoint popover (8.5) at 3, the unavailable panel (`.unavailable`) at 4, and the tracker menu at 5.

### 7.7 Shell, theme, footer

`Shell` wraps every route: skip link, `<header>` with the brand link to `/` from `settings`, the actions row (in order: the header links, the Sign in or Sign out button, the alerts bell, the theme picker, and the menu button), the menu button (`aria-expanded`, `aria-controls`), the `<nav>` menu panel from `content/nav.ts`, the `updatesPaused` and `preview` banners, the reload prompt when `schemaMismatch`, and a `<footer>` with `settings.footerLinks` and `settings.footerText`. While the event is live (7.6, the takeover) the shell renders only the page: no header, no banners, no footer, and the document does not scroll; the one exception is a preview session, whose Preview banner floats fixed over the tracker (7.8). Off the takeover the root is a column that fills the viewport and the page's `<main>` takes the slack, so the footer sits at the bottom of the viewport on a short page and after the content on a long one. **Sticky header.** The whole top bar (`.siteHeader`) is `position: sticky; top: 0` at `z-index: 10`: it keeps its place in the document flow, so nothing shifts at any width when it pins, and it stays at the top of the viewport while the page scrolls, above `main` (`z-index: 1`) and the ornaments backdrop (`z-index: 0`). Sticky positioning follows the document scroll, so iOS momentum scrolling keeps it pinned. The header carries no transform, filter, or containment, so the fixed menu panel inside it stays anchored to the viewport. `html` has `scroll-padding-top: var(--header-height)`, so anchor jumps and the skip link land below the header. The brand, the inline nav and its bucket, and the actions are unchanged. **Menu panel.** At 760 px and below the menu button opens the `<nav>` panel: a compact card fixed in the viewport's top right corner (`top` and `right` `var(--space-2)`, 180 px wide, never wider than the viewport less 40 px, `var(--radius-md)`, `var(--panel)` with a `var(--line)` border, and the `--shadow-raised` elevation, defined for both schemes in the token file). It holds one row per destination from `content/nav.ts` (home, the nav pages, `settings.navExtraLinks`, then Sign in or Sign out): each row is the whole tap target, at least 65 px tall, rounded, on the raised `var(--panel-2)` surface with a `var(--line)` border and the accent wash on hover, and starts with a 24 px icon slot (`data-testid="panel-row-icon"`) followed by the label. The slot draws the destination's icon through the `Icon` primitive (7.3: a library id inline in the accent, a media id through `<img>` resolved from `bundle.media`, with its dark version or invert in dark mode): a page's `icon` from the content document, for the home row the `icon` of the role page served at `/` now, a nav extra link's `icon` as configured, and for the account rows a bundled library icon (`gift-tag` on Sign in, `mitten` on Sign out; `SIGN_IN_ICON` and `SIGN_OUT_ICON` in `content/nav.ts`). Every row icon is drawn at the slot's 24 px (the icon's `display` box and `sizePx` are not applied there; `.rowIcon svg, .rowIcon img` fill the slot with `object-fit: contain`), so the rows match in both schemes. A destination without an icon, or with one that resolves to nothing, leaves the slot empty, so every label starts at the same inset. The inline nav and its More menu stay text only: no row or link there draws an icon. When the rows outgrow the viewport the panel scrolls within itself (`max-height` of the dynamic viewport less the inset, `overflow-y: auto`, `overscroll-behavior: contain`). While the panel is open the menu button keeps its box but is hidden (`visibility: hidden` through `data-panel-open`), since the panel occupies its corner. Opening slides the panel in from the right (the `panelIn` class, a transform from `translateX(calc(100% + var(--space-2)))` to rest, 500 ms `cubic-bezier(0.25, 0.46, 0.45, 0.94)`); closing slides it out to the right (the `panelOut` class, the same length and curve) and the panel is hidden once the slide ends, with a timer as a fallback. The panel's `data-panel` is `closed`, `open`, or `closing` and its `data-motion` is `in`, `out`, or `none`. The panel closes on Escape, on a tap or click anywhere outside the panel and its button, and on the choice of any row (a link closes it as it navigates; the sign-in and sign-out rows close it as they act); each path returns focus to the menu button once it shows again, and Tab cycles within the open panel. **At the breakpoint.** While the panel is open or closing the shell listens to `matchMedia("(min-width: 761px)")`; crossing into the desktop breakpoint (or opening with it already matched) closes the panel at once, with no exit slide (`data-panel` `closed`, `data-motion` `none`, hidden), and releases everything an open panel holds: the Tab trap, the Escape and outside press listeners, the breakpoint listener itself, and the menu button's `data-panel-open` and `aria-expanded`. Focus is not handed back, since the menu button is not displayed above 760 px. The panel never locks the page scroll, so there is no scroll state to restore. The panel therefore never stands open beside the inline nav. Tests: the header rule is sticky at the top with no transform; the panel is fixed top right, capped in width, and scrollable, with 65 px rows; the button hides while open; the slide classes carry the documented timing and the panel slides in and out under a matchMedia that reports reduced motion; outside press, row choice, and Escape close with focus on the button; crossing into the desktop breakpoint with the panel open (or closing) closes it at once and releases the trap, the listeners, and the hidden button; rows draw library icons inline and media icons through `<img>` at 24 px, the home row takes the served role page's icon, the Sign in row draws its library icon, and a row without an icon (or with an unresolved one) keeps an empty slot first so its label aligns; the inline nav and its measuring copy draw no link icons. Above 760 px the menu button is hidden and the inline nav filters the sign-in and sign-out entries out, so the actions area beside the theme picker renders the Sign in button (`data-testid="menu-sign-in"`) when signed out and a Sign out button (`data-testid="menu-sign-out"`, same recipe, calling `signOut`) when signed in.

**Nav bucket.** Above 760 px the inline nav (`src/app/PriorityNav.tsx`) is a priority-plus row: it takes the header's free width between the brand and the actions (at least room for the More button; the brand gives way first, its logo scaling down and its name wrapping), keeps as many items as fit on one line counted from the first, and collapses the rest, last first, into a More menu at the end of the row (`data-testid="nav-more"`, a button with `aria-expanded` and `aria-controls`, and a chevron). When every item fits there is no More button. The math is `visibleCount` in `src/app/navOverflow.ts`: the whole row when it fits, else the largest leading run of items that fits beside a gap and the More button, down to none. Widths come from a hidden copy of the full row plus a More button (`aria-hidden`, `inert`, clipped by its own box so it never widens the page), measured in a layout effect before paint, again whenever a `ResizeObserver` sees the nav or the copy change size, and when `document.fonts` finishes loading, so the row settles without a visible flicker; items never wrap (`white-space: nowrap`) and the nav never scrolls. The menu (`data-testid="nav-more-menu"`) uses the site's menu recipe (the theme menu's panel, border, radius, and shadow, 44 px rows with the accent wash on hover), right-aligned under More. It is keyboard reachable (More is a native button; the menu's links follow it in tab order) and closes on More, on a press outside More and the menu, on the choice of any item in it, and on Escape, which returns focus to More; it starts closed whenever More comes back. At 760 px and below the inline nav, and More with it, is not displayed; the menu panel takes its place. Tests: the collapse math moves items into More last first and restores them as the width grows; the component collapses and restores on resize, keeps the copy out of the accessibility tree, and closes the menu on each path.

**Current page.** The header marks the page on screen in both views. The home and page entries of the inline nav, its More menu, and the menu panel are react-router `NavLink`s, which set `aria-current="page"` on the current one: home with `end`, so it is current only on `/`, and a page on its own `href` path (and the paths below it); letter case, the hash, and the search are ignored, so `/about#crew` marks About. Extra links and the sign in and sign out buttons never carry it. The measuring copy of the inline nav renders the same nodes. Above 760 px the current link keeps the accent colour and gains a 2 px accent underline 8 px below its text: an absolutely placed `::after` bar across the link's width (the link is `position: relative`), on the links' 120 ms hover transition (`--hover-transition`). When the current entry sits in the More menu, the More button carries `data-current="true"`, takes the accent, and draws the same underline, and the menu row shows the current state as the accent text on the `--accent-soft` fill, without an underline. In the menu panel the current row (`.row[aria-current="page"]`) draws a 3 px accent bar on its start edge, inset 10 px from the top and the bottom, radius `0 2px 2px 0`, and sets its label to weight 700; its fill, border, icon, and hover wash are unchanged, and it keeps the bar under hover. Tests: `aria-current` lands on the right link for `/`, `/about`, and `/about#crew`, and on no extra link or account button, in both the inline nav and the panel; the More button carries `data-current` when the current entry overflows; the stylesheet holds the underline and the bar rules.

**No sideways scroll.** From 320 px up no page scrolls horizontally, without an `overflow-x` rule on `html` or `body`: the header's actions never shrink and the brand is the part that gives up width (the logo scales down in its box; the site name never wraps: the shell measures it on one line at every header resize and, when it would not fit, hides it (`data-fit="no"`) so the logo stands alone, the link keeping the site name as its accessible name); the page's `<main>` breaks a word longer than its line (`overflow-wrap: break-word`), and the flex rows of the rich text and links blocks (headings with an icon, icon list items, link buttons, list links) let a long word break inside the row (`min-width: 0`, `overflow-wrap: anywhere`) rather than run past the card. The e2e suite checks `scrollWidth` against the viewport at 320, 375, and 390 px on every ordinary page (22.2).

**Alerts bell.** `AlertsProvider` (`src/alerts/AlertsProvider.tsx`, mounted by `App` inside `SubscriptionProvider` around the shell) exposes `useAlerts()` with `{ alerts, unreadCount, seenId, markSeen }`. It reads `snapshot.event.alerts` from the store (contracts 1.3: the current event's alerts, the same for every visitor, newest first, at most 50) and never reads alerts from the API; a new snapshot brings new alerts. **The read marker.** `src/alerts/seenMarker.ts` owns the one number under `localStorage["wmsfo.alerts.seenId"]` (through `storageGet` and `storageSet`; absent means none seen): `read()`, `raise(id)` (writes only when `id` is higher than the stored value and returns whether it advanced), and `subscribe(listener)`, which `AlertsProvider` follows (`useSyncExternalStore`) so every raise in this page load, from the bell or from the read of 6.1 step 4, re-renders it. The ids are the snapshot alerts' `id`, the id space of `seenUpToId` (contracts 4.4); the old key `wmsfo.alerts.seen` held ids of another id space and is removed on the first read. Unread alerts are the snapshot alerts with an id above the marker, for every visitor, signed in or not. `markSeen` raises the marker to the newest snapshot alert id. When it advanced, the visitor is signed in, and the subscription flag's `account` is the signed-in email (subscribed, pending or active), it also sends `PUT /me/seen { seenUpToId }` once; a failure is ignored (the next open that advances the marker sends again). Not subscribed, or signed out: the browser marker only, no call. Opening the bell with nothing new sends nothing. `AlertsBell` sits in the header actions between the sign-in control and the `ThemePicker`, at every width, and renders for every visitor, signed in or not, whenever the snapshot has an event; it is hidden while `event` is null. It is a 44 px icon button on the `.themeToggle` recipe (`data-testid="alerts-bell"`, `aria-label` "Alerts", or "Alerts, 2 new" while there are unread alerts) drawing `BellGlyph` (`data-testid="alerts-bell-glyph"`), a classic notification bell outline (the dome with its lip and a small clapper below) in the house stroke (24 px grid, 1.75 px, round caps and joins, `currentColor`) at 20 px. While `unreadCount` is above zero a plain round count badge overlaps the bell's top right: 16 px at the least, filled `--err`, the count in white through the `--icon-snow` fill variable (defined in the token file), "9+" past nine. When `unreadCount` rises while the bell is on screen it swings once (the `bellSwing` keyframe, a 700 ms rotation about the glyph's top). The bell never opens on its own; pressing it opens `AlertsDialog` on the shared dialog recipe (`<dialog>` with `showModal`, closing on a backdrop press, Escape, the close X, and Close; 600 px wide on desktop, the full width less 16 px a side on a phone, and at most 80 percent of the viewport tall, with the head and the Close row staying put while only the rows scroll in the recipe's `.scroll` region): the title "Your alerts" with a close X at the head's end (`copy.alerts.close` as its `aria-label`, `data-testid="alerts-dialog-close-x"`, on the icon button recipe, closing as Close does), the snapshot's alerts newest first (`sortAlerts`: `createdAt`, then id), each with `createdAt` in the viewer's timezone, the event name from `snapshot.event.name`, the `subject`, the alert's `message` under it when non-null (the event message's body, at full length in `--text-dim` with line breaks kept; nothing when null; an `event_message` alert whose `message` is non-null shows the message alone in the subject's place and tone, `.messageLead`, since its subject is the message's first 60 characters and would read twice), the kind label of 13.1 (an `event_message` alert reads "update", an `event_status` alert "status", through the same `alertKindLabel`), and a "New" marker on each one unread when the dialog opened; "No alerts yet" when the list is empty; and a footer with Close alone (the dialog carries no link to the alerts form). Opening calls `markSeen`, so the badge clears at once, while the "New" markers stay until the dialog closes. At 320 px the actions row holds the header links, the bell, the theme toggle, and the menu button (the Sign in and Sign out buttons hide at 760 px and below); the brand gives way as above, so no page scrolls sideways. Email is unchanged: subscribers keep receiving status alerts and event messages by email; a subscription only decides who gets the email, and the bell lists the same alerts for everyone.

**The subscription flag.** `src/alerts/subscriptionFlag.ts` keeps the one alerts subscription this browser knows of under `localStorage["wmsfo.alerts.subscription"]` as `{ account, id, address, state }` (`state` `"pending"` or `"active"`), through `storageGet` and `storageSet`, or nothing; a stored value of any other shape reads as no flag. `SubscriptionProvider` (`src/alerts/SubscriptionProvider.tsx`, mounted by `App` inside `AuthProvider`) holds it and exposes `useSubscription()` with `{ flag, setFlag, clearFlag }`. The site holds one address per account. Writes and clears:

| Event | Flag |
|---|---|
| `201` from `POST /me/subscriptions` | Written for the signed-in account: `pending` when `verifiedAt` is null, `active` otherwise |
| `200` from `POST /me/subscriptions` (the pending re-POST) | Written as for `201` |
| `202` from resend | Rewritten with its state unchanged |
| `409 already_verified` from resend | Rewritten as `active` (13.1) |
| `200` on the verify page (13.2) with a pending flag | Becomes `active`; the token does not name its address, so the pending flag this browser holds is taken as the one confirmed |
| `409 already_subscribed` from `POST /me/subscriptions` | The account is subscribed but this browser holds no flag (a cleared browser, another device): one `GET /me`, then written from its `subscription` as for `201` (13.1); not written when it is null or the call fails |
| `409 address_taken`, `409 subscriptions_closed` | Not written |
| `204` from `DELETE /me/subscriptions/{id}` | Cleared |
| `204` on the unsubscribe page (13.3) | Cleared |
| Sign-out (the auth state `signedOut`) | Cleared |
| A signed-in account that is not the flag's `account` | Cleared |
| `GET /me` on a sign-in (6.1 step 4 (a)) with a `subscription` | Written for the signed-in account from that row: `active` when verified, `pending` otherwise |
| `GET /me` on a sign-in with `subscription` null | Any flag for the account cleared, unless a flag was written while the read was in flight |
| `completePendingSubscribe` after a sign-in (11.2) | Written from the `POST /me/subscriptions` row, or from the `GET /me` row after `409 already_subscribed` |
| `GET /me` once per signed-in page load (6.1 step 4 (b)) | Rewritten from `subscription`, or cleared when it is null |
| `SignInRequired` or a failure of `GET /me` | Left as it was |

**The sign-up alerts intent.** Beside the flag, `src/alerts/pendingSubscribe.ts` keeps `localStorage["wmsfo.alerts.subscribeOnSignUp"]`: the lowercased address a person asked alerts for when signing up (11.2), an address only, never a password, through `storageGet`, `storageSet`, and `storageRemove`; a stored value that is not an address reads as none. `setPendingSubscribe(address)`, `readPendingSubscribe()`, `clearPendingSubscribe()`, and `completePendingSubscribe(email)` are its interface; the last writes the flag through `writeFlag` and clears the intent as 11.2 says. Every `writeFlag` and `removeFlag` tells the `onFlagChange` listeners, and `SubscriptionProvider` listens, so a flag written outside it reaches its state; a `GET /me` whose answer lands after a newer flag write leaves that flag as it is.

The flag is never sent anywhere; it decides what the alerts page (13.1) shows, whether the once-per-load read of 6.1 step 4 runs, and whether opening the bell sends `PUT /me/seen`.

**Header actions.** The header actions compose the recipes of 7.3: the Sign in and Sign out buttons (`.signIn`) and the header links (`.headerLink`) compose `.btn`, the theme toggle, the alerts bell, and the menu button (`.themeToggle`, `.menuButton`) compose the icon button, the preview banner's exit button (`.bannerAction`) composes the pill recipe in the accent tone as a 44 px button (its tint mixed over the panel so it reads on the accent banner), the theme menu is a `--radius-md` popover whose options keep the accent wash on hover, and the sponsor dialog's Visit and Close compose `.btnFill` and `.btnQuiet`.

**Header links.** `HeaderLinks` (`src/app/HeaderLinks.tsx`) renders `settings.headerLinks` (contracts 52: `Link[]`, 0 to 3; absent or empty renders nothing; the starter content holds the flyover's Facebook page with the library `facebook` icon) first in the actions row, before the sign-in control, at every width; the menu panel carries no header link rows. Each link, in order, is one `<a>` (`data-testid="header-link"`) with `href` as given, `aria-label` and `title` set to the label, and `target="_blank"` with `rel="noopener"` when `newTab`. It is a 44 px round button composing the secondary button recipe (7.3, the `.headerLink` class: the accent on `--accent-soft`) at the icon button's exact geometry, so it is the same size as the controls beside it and the accent wash alone tells it apart. It draws the link's icon at 18 px through the `Icon` primitive without the icon's display box (a library id inline through the generated components, a media id through `<img>`); a link without an icon, or with one that resolves to nothing, draws the label's first letter, upper case, in an 18 px circle (`data-testid="header-link-letter"`). The label is never drawn at any width: it is the button's accessible name and its title, and the button holds the icon alone. Below 400 px the header and the actions row close their gaps to `var(--space-2)` and the brand mark may shrink with the brand, so at 320 px three header links, the theme picker, and the menu button fit and no page scrolls sideways. Tests: no links renders nothing; three links render three anchors in order with their labels, icons, and new-tab attributes; an unresolved icon draws the letter; the label is never rendered and the stylesheet has no label or wide-screen rule; the actions row order is header links, sign-in, bell, theme, menu.

**Brand.** When `settings.logoMedia` is set the brand link shows the Logo (7.3, `data-testid="brand-logo"`) 32 px tall, 28 px below 640 px, in place of the built-in mark, followed by `settings.siteName` unless `settings.headerShowsSiteName` is `false` (absent or `null` means true). With the name hidden the link carries `aria-label` set to the site name, so its accessible name stays the site name. When `logoMedia` is absent or `null` the link shows the built-in `BrandMark` (the Montana outline with the gold star) and the site name, whatever `headerShowsSiteName` says. `settings.logo` is not drawn in the header.

**Ornaments.** `OrnamentsLayer` (`src/content/theme/OrnamentsLayer.tsx` with `OrnamentsLayer.module.css`, rendered by `App` beside the snow layer) draws five Christmas ornaments hanging behind every page except the live screen, when `settings.theme.ornaments` is true. The layer is `position: fixed; right: 0; bottom: 0; left: 0; pointer-events: none; aria-hidden`, below `main` and above the page background in the stacking order (`z-index: 0` with `main` at 1), so it never takes a click and never moves layout. The whole layer is a backdrop: it is dimmed to `var(--orn-opacity)` (0.55 in light, 0.4 in dark) and its top offset follows `var(--header-height)`, a variable the shell sets on the document root from the header's measured height on mount and through a `ResizeObserver`, so the strings start below the header band rather than at the viewport top. Each ornament is inline SVG: a thin string from the top edge, a small metal cap, and a sphere with one soft highlight. Positions are fixed viewport percentages spread across the width (left 6 %, 22 %, 58 %, 78 %, 93 %); the cards in front of the layer are opaque, so the ornaments show in the hero band and in the gaps between cards. String lengths are 96, 64, 36, 72, 110 px (the blue one hangs short so its sphere clears the hero title) and spheres are 64 to 84 px. Colours come from the token file, the same hues the header lights use: `--orn-red`, `--orn-green`, `--orn-blue`, `--orn-gold`, `--orn-frost`, defined for both schemes (10 % darker in light so they sit on the pale ground); no hex values in the component. Below 640 px the module scales the whole layer by 0.5 and the token file drops `--orn-opacity` to 0.3, so the header and the first card stay clear on phones. Each ornament sways about its string by ±3° on a `transform: rotate` keyframe of 7 to 11 s, staggered per ornament. Tests: renders five ornaments when the setting is on and the page is not live, none otherwise; each sphere carries one of the five token classes; the layer carries `opacity: var(--orn-opacity)` and `top: var(--header-height, 0px)`; the module scales the layer to 0.5 below 640 px.

**Colour scheme.** The site has one visual direction, North Pole Night, in a dark and a light rendering, and the visitor chooses light, dark, or follow the system. `data-theme="light"` or `"dark"` on `<html>` is the resolved scheme. An inline script in `<head>` of `index.html`, before any stylesheet, reads `localStorage["wmsfo.theme"]` (`"light"` or `"dark"`; absent or anything else means system) and `matchMedia("(prefers-color-scheme: dark)")` and stamps the attribute, so the first paint is already right. `content/theme/colorScheme.ts` owns the rest: a `change` listener on the media query keeps a system-following visitor live; the header's theme picker (`ThemePicker`: a sun or moon button that opens a small menu of Light, Dark, and System with the current choice checked) stores light or dark, and System removes the stored key. There is no other scheme control anywhere on the site. `subscribeChoice(listener)` tells its listeners after every write of the stored choice (a persisted `setTheme`, `clearTheme`), never after the preview session's non-persisted `setTheme(theme, { persist: false })` nor after `releaseTheme`. **The signed-in sync.** For a signed-in person the choice, with the tracker menu's choices (8.5), follows the account through `src/account/preferences.ts`: `localPreferences()` builds `{ theme: getChoice() === "system" ? null : getChoice(), tracker: readTrackerSettings() }`, adding `tracker.theme` when `readThemeKey()` (8.4) is non-null; `applyServerPreferences(p)` calls `setTheme(theme)` for light or dark and `clearTheme()` for null, then `replaceTrackerSettings(p.tracker)` (which keeps `theme` out of `wmsfo.tracker.settings`) and `writeThemeKey(p.tracker.theme)` (absent removes the stored key), under a guard that keeps its own writes from being sent back (a preview session's override stays on screen); `startPreferencesSync()`, started once by `SubscriptionProvider` and stopped with it, follows `subscribeChoice`, `subscribeTrackerSettings`, and `subscribeThemeKey` and, while `useAuth()` is `signedIn`, sends one `PUT /me/preferences` with `localPreferences()` 1 s after the last change of a burst (a change during the wait restarts it). Nothing is sent while signed out, during an apply, for a preview override, or at boot; a failure (`SignInRequired`, a 4xx, a network error) is ignored and the local copy stays the truth. The server copy arrives once per page load on the `GET /me` answer (6.1 step 4). Sign-out changes nothing locally. The head script keeps stamping `data-theme` from `wmsfo.theme` before first paint, so the same device never flashes; a new device swaps once after the read. Nothing about the scheme is in the snapshot or the site settings. Non-CSS consumers (the map's overlay palette, canvas snow) follow the attribute through a `MutationObserver`, as the portfolio does. Each theme root declares its `color-scheme` (`light` or `dark`), so native controls and the page scrollbar follow the theme, and one global rule in the token file gives every scrollbar on the site (the page, the dialogs, the menu panel, the tracker menu, the viewpoint popover) a thin thumb in the line colour lifted toward the dim text (`color-mix(in srgb, var(--text-dim) 70%, var(--line))`, 3:1 on `--panel` in both themes, checked by `tokens.contrast.test.ts`) on a transparent track, the dim text colour on hover, resolved per element so the tracker's rebound tokens recolour its menu's scrollbar.

**Storage keys for the choices.** `localStorage["wmsfo.theme"]` (the scheme), `localStorage["wmsfo.tracker.settings"]` (the tracker menu's choices, 8.5), and `localStorage["wmsfo.tracker.theme"]` (the tracker map theme's key, 8.4, kept under its own key and joined into the saved copy as `tracker.theme`) are the local truth for every visitor; for a signed-in person they are also the copy saved on the server with `PUT /me/preferences` and read back as `preferences` on `GET /me`. An anonymous visitor's choices stay in the browser and are never sent.

**Tokens.** `content/theme/tokens.css` is the only file in the repository with a colour literal: the dark palette on `:root[data-theme="dark"]` and the light palette on `:root[data-theme="light"]`, the same token names in both (`--ground`, `--panel`, `--panel-2`, `--line`, `--text`, `--text-bright`, `--text-dim`, `--accent`, `--accent-soft`, `--on-accent`, `--gold`, `--link`, `--ok`, `--warn`, `--err`, `--shadow`, `--shadow-raised`, `--snow`, `--frost-a`, `--frost-b`), plus the type scale, spacing, and the two radii (6 and 10 px). The values are the North Pole Night set:

| Token | Dark | Light | Role |
|---|---|---|---|
| `--ground` | `#070d1c` | `#eef3fa` | page background |
| `--panel` | `#0f182e` | `#ffffff` | cards, header, footer |
| `--panel-2` | `#16213c` | `#f5f8fd` | raised panel, inputs, logo tiles |
| `--line` | `#243252` | `#d3ddee` | borders, rules |
| `--text` | `#c9d5ec` | `#2c3850` | body text |
| `--text-bright` | `#eef3ff` | `#0f1a30` | headings, values |
| `--text-dim` | `#8393b5` | `#5a6885` | labels, secondary text |
| `--accent` | `#6fd3ff` | `#0b6bb5` | the accent: eyebrows, active nav, buttons, icons |
| `--accent-soft` | `rgba(111,211,255,.14)` | `rgba(11,107,181,.11)` | accent washes, hover fills |
| `--on-accent` | `#070d1c` | `#ffffff` | text on a filled accent button |
| `--gold` | `#f0c05a` | `#8a6210` | funds ring fill from 30 up to 100 percent, the star in the brand mark |
| `--link` | `#9cc7ff` | `#0b6bb5` | prose links |
| `--ok` | `#56d29a` | `#1c7548` | status good, live dot, funds ring fill at 100 percent and above |
| `--warn` | `#f0c05a` | `#8a6210` | status degraded, disclaimer |
| `--err` | `#ff7a70` | `#ba3329` | status down, validation errors, funds ring fill below 30 percent |
| `--shadow` | `none` | `0 1px 3px rgba(15,26,48,.08)` | panels (dark has no shadows) |
| `--shadow-raised` | `0 10px 28px rgba(0,0,0,.5)` | `0 10px 28px rgba(15,26,48,.18)` | the elevated menu panel |
| `--snow` | `rgba(255,255,255,.85)` | `rgba(140,165,205,.55)` | snow flakes |
| `--frost-a`, `--frost-b` | `rgba(111,211,255,.4)`, `rgba(255,122,112,.28)` | `rgba(11,107,181,.2)`, `rgba(194,54,44,.14)` | the aurora halo behind frost glass |

`docs/design/theme-studio.html` is the reference rendering: every page and home state built on these tokens with the exact component recipes (header, hero with the liftoff card, live strip, Cheer Meter ring, sponsor cards, alerts form, footer, the live map overlays, the poster viewer, the icon set). It is a static mock kept in the repository for the build and for review; the site's CSS modules reproduce its recipes through the tokens, never by copying its literals. Open it in a browser with the "North Pole Night" direction and "Bricolage" face selected. `tokens.contrast.test.ts` parses the file and fails the build when any text token on any surface token drops under 4.5:1 or a status token on `--panel` under 3:1. A hex anywhere else is a review failure. Components are CSS modules co-located with the component (`X.module.css`, typed by `typed-css-modules` so an unknown class fails `tsc`); there is no UI library and no utility framework.

**Type.** IBM Plex Sans for prose and UI, IBM Plex Mono for every value that came from the API at runtime (countdown, funds, speed, distance, times, timestamps) with `font-variant-numeric: tabular-nums`, Bricolage Grotesque for `<h1>` and `<h2>` only. All three are self-hosted through `@fontsource` (section 21; `font-src 'self'`). Body 16 px on 1.5; labels 13 px mono uppercase with 0.12 em tracking; the spacing scale runs 4, 8, 12, 16, 20, 24, 36, 48 px and the section frame pads 20 px vertically at normal spacing.

**Section card.** The section frame's card (7.2) is the base panel recipe: `background: var(--panel)`, `1px solid var(--line)`, `var(--radius-md)`, `var(--shadow)`, `var(--space-5)` of padding on desktop and `var(--space-4)` below 640 px, and `overflow: hidden` so a media background clips to the rounded corners. A token background swaps the fill (`surface` = panel, `muted` = panel-2, `accent` and `night` keep their text colours). Consecutive card frames sit `var(--space-4)` apart; the outer page gutter is unchanged. The frame writes `data-card="true"` on the section when it renders the card and `"false"` on `hero`, `map`, `divider`, and the `countdown` paired with a hero (the `heroCountdownPair` layout). Section components no longer paint outer chrome where the frame supplies it; inner item cards (the `cards` style of `links`, `sponsor_grid`'s sponsor tiles, the leaderboard rows) keep their own treatment because they are items, not the section.

**Seasonal layers.** Off the live screen snow follows the published `settings.theme.snowDefault` and nothing else: the menu panel and the footer carry no snow control. The only snow control is the tracker menu's Snow button on the live screen (7.6), shown by its own rules. On the live screen snow is off until the visitor presses Snow, and that choice is stored with the tracker's other choices (`sections/Map/trackerToggles.ts`, 8.5), so a refresh and the next live visit keep it; once the event is not live the site renders `snowDefault` again, whatever was chosen. Any `wmsfo.snow` key left in `localStorage` from an older build is removed and never read. `settings.theme.lightsDefault` turns the string of lights under the header on or off for everyone; the visitor has no lights switch. Snow is a canvas of small, slow, translucent flakes coloured by `--snow` (half-strength white in dark, a faint blue-grey in light, about one flake per 30,000 square pixels), fixed at `z-index: 0` so it falls over the ground and the section backgrounds but behind every positioned surface: the cards, the header, the footer, and the text. On the live screen it sits over the map at `z-index: 31`, and there the flakes ignore `--snow`: they are near-white with a thin cool outline (`LIVE_FLAKE_FILL`, `LIVE_FLAKE_OUTLINE`), a little larger and about one per 22,000 square pixels, the same on every map style. Lights are a row of 7 px bulbs on a 1 px wire in the accent, gold, ok, and err tokens with a slow twinkle. Frost glass (an aurora halo in `--frost-a` and `--frost-b` blurred 12 px just outside the panel, over it a glass layer of `--panel` at 90 percent (pre-blended, no backdrop filter, 18) and a border tinted 40 percent toward the accent; both are pseudo-elements of the `.frost` class in `theme/Frost.module.css`, so a composing class sets only its own padding) dresses the paired countdown card beside the hero (7.2) and the sponsor grid's tiles. The live screen's surfaces follow the map style instead (7.6, 8.4). `settings.favicon` replaces the `<link rel="icon">` href with the resolved icon URL when set; the defaults are applied whenever the bundle changes.

**Motion.** Hover is a 120 ms ease-out change of background or colour (the tint of 7.3) and nothing moves more than 2 px; focus is a 2 px accent outline with a 2 px offset; the hero rises 12 px on load with a 60 ms stagger; the funds ring and leaderboard reorder animate as section 17 says. Every tap target is at least 44 px.

**Icons.** Library icons are inline SVG components generated at build time from the vendored `contracts/icons/<id>.svg` files (the API repository publishes its icon library there beside the schemas, so the contracts check covers them) (24 px grid, 1.5 px stroke and soft tints in `currentColor`, round caps and joins, plus fixed red, gold, green, snow, and cocoa fills through `--icon-*` CSS variables with fallbacks), so the strokes take the accent and the fills read the same inline or through `<img>`; the `Icon` primitive renders a library id inline and a media id through `<img>`. A library id missing from the generated set falls back to `<img>` from `bundle.icons`.

### 7.8 Preview

**The session.** A preview is a session of the browser tab, not a page. `/preview?token=wpv_...&page=<slug>&theme=<light|dark>` starts it: `PreviewPage` stores the token and the optional theme in the tab's session state and in `sessionStorage` under the one key `wmsfo.preview` (reads and writes wrapped in `try`/`catch`, so a blocked storage only loses the resume), waits for the first draft, and navigates with `replace` to `/` when no `page` is named and to `/<slug>` otherwise; a role page's slug renders that role page inside the session in every status except live, so the planned, ended, or cancelled page can each be checked before its day (an unknown slug renders `NotFound`; while live the takeover wins, below). A session already in the tab is replaced by a new token; the same token only updates the theme. On load the app resumes the session kept in `sessionStorage`, so a reload of any page in the tab stays in preview. While a session is active `store.preview` holds the draft and `selectBundle` prefers it everywhere, so every route, the menu, and the footer render from the draft with no per-page change; links and the menu keep their normal paths and stay inside the session. Live sections read the real store, so the map, tally, and sponsors are live data under draft content. The data loop runs as usual.

**A live event in a preview session.** The takeover applies in a preview session exactly as on the published site: the moment the event goes live the session switches to the fullscreen tracker built from the draft's live page (its `map` section alone, 100dvh, no header or footer), so preview is the real live experience over the draft content. The one addition is the Preview banner, which floats fixed over the top of the tracker (`.takeoverBanners`) so Exit preview stays reachable; the updates-paused banner never shows there. While live, other draft pages are not reachable inside the session, the same as the real site; they come back when the status leaves live.

**Following the draft.** `PreviewSession`, mounted once above the routes in `App`, owns the poll and survives navigation. It calls `GET <api>/preview/document?token=` (the one CDN-free read on the site; `credentials: "omit"`, no bearer). While `document.visibilityState` is `visible` it fetches the document again every 2000 ms (the next fetch is scheduled when the previous one settles), stops while the tab is hidden, and fetches once at once when the tab becomes visible again. Each request sends `If-None-Match` with the last `ETag` the API returned (none when the last response carried no `ETag`); a `304` means no change. On a `200` the body text is compared with the last body and `store.preview` is replaced only when it differs, so an unchanged draft never re-renders; a replaced bundle updates the page in place, with no navigation, no reload, and the scroll position kept. A failed fetch (network error, timeout, any status other than `404`) keeps the last good draft and tries again on the next tick; after five failures in a row the Preview banner shows "Reconnecting", cleared by the next success (with no draft yet, `/preview` shows the error on the status card with a Retry button instead).

**The banner.** While a session is active the Preview banner shows on every page: "Preview", then "Live, last change hh:mm:ss" (the time the last changed bundle was applied, on a 24-hour clock in the viewer's timezone), "Reconnecting" when it applies, and an "Exit preview" button. Exit ends the session: it clears the `sessionStorage` key, `store.preview`, and the theme override, stops the poll, and stays on the current path, which now shows the published site.

**Expiry.** A `404` ends the session: polling stops and does not retry, the `sessionStorage` key, `store.preview`, and the theme override are cleared, and the page falls back to the published site. The banner then reads "This preview link has expired" with the same Exit action, which dismisses it. A link that is already expired lands on `/` with that banner; `/preview` with no token renders the status card (7.1) with the question icon, the title "Preview", and the line "This preview link has expired", and starts nothing. With no draft after five failures `/preview` renders the same card with the line "Could not reach the server." and a Retry button.

**Theme and robots.** A `theme=light` or `theme=dark` parameter (the panel's light and dark toggle) applies that theme through `setTheme` without storing it for as long as the session is active, and the visitor's stored choice applies again when it ends; any other value is ignored. Search engines never see a preview: `<meta name="robots" content="noindex">` is present on `/preview` and on every page while a session is active. `/preview` is the one path the admin panel may frame: `vercel.json` sends `X-Frame-Options: DENY` on every other path and `Content-Security-Policy: frame-ancestors 'self' https://*.vercel.app` on `/preview`.

---

## 8. Map layer

### 8.1 Loading

**Renderer choice.** `src/map/renderer.ts` decides, once per page, which renderer a surface gets:

```ts
// src/map/renderer.ts
export function pickRenderer(snapshot, surface: "route" | "live" = "live"): "maplibre" | "google" {
  const map = surface === "route" ? snapshot.routeView?.map : snapshot.event?.trackerMap;
  const hasMl = map != null && snapshot.trackerThemes.some(t => t.renderer === "maplibre");
  return hasMl && canUseWebGl2() ? "maplibre" : "google";
}
```

The tracker (`live`) asks about the current event's map, `event.trackerMap`; the route preview (`route`) asks about `routeView.map` (contracts 1.3), the map of the event the route view follows, so it has an answer in the off season too. `reportRenderer(surface, snapshot)` passes its surface to the choice.

`canUseWebGl2()` creates a `webgl2` context on a detached canvas with `failIfMajorPerformanceCaveat: true`, reads nothing else, loses the context, and caches the answer for the page life. The choice is reported once per page through `sendEvent` as a `map_renderer` event (section 16) with `surface` (`route` or `live`), `renderer`, and `reason` (`ok`, `no_map`, `no_theme`, `webgl2_unavailable`). The same choice drives the route preview (8.9) and the tracker, so the route page, public for weeks before the event, measures the WebGL 2 rate across the real audience before event night. `maplibre` loads the host of 8.10; `google` loads the Maps libraries below. A viewer never downloads both unless they fall back.

**Runtime fallback**, on both surfaces: a `webglcontextlost` without `webglcontextrestored` within 5 s, a failed load of the MapLibre chunks, or a style load failure tears the MapLibre host down and builds the Google controller in its place with the snapshot's Google themes (the route preview with the built-in Google theme when there is none, 8.9), keeping the viewer's stored theme key when a Google theme has it and resolving the default otherwise (8.4). A `map_renderer_fallback` event records `surface` and `reason` (`context_lost`, `chunk_failed`, `style_failed`). A Google failure after that keeps the "map unavailable" panel on the tracker (below) and the route preview's `emptyText` on the route page (8.9).

**Google Maps.**

```ts
// src/map/loadMaps.ts
import { importLibrary, setOptions } from "@googlemaps/js-api-loader";
export const LOAD_TIMEOUT_MS = 15_000;
export async function loadMaps() {   // one attempt in flight; a failure clears it
  setOptions({ key: env.GOOGLE_MAPS_KEY, v: "weekly" });   // once
  const libs = Promise.all([importLibrary("maps"), importLibrary("marker"), importLibrary("geometry")]);
  const timeout = new Promise((_, reject) =>
    setTimeout(() => reject(new Error("Google Maps did not answer in 15 s")), LOAD_TIMEOUT_MS));
  const [maps, marker, geometry] = await Promise.race([libs, timeout]);   // the timer is cleared on settle
  return { maps, marker, geometry };
}
```

`src/map/**` is imported with `import()` from `sections/Map/Map.tsx` and, in route mode on Google (8.9), from the route preview; nothing imports it statically. The three library imports race a 15 s timer (`LOAD_TIMEOUT_MS`), so a script that loads without Google's callback firing fails with "Google Maps did not answer in 15 s" instead of hanging; any failure clears the attempt in flight, so the next call starts a new one. A map can fail by two paths, and both end in the same "map unavailable" panel (7.6). **Load:** a library-load failure retries by itself up to three times with doubling backoff from one second (`MapView`), so a network blip at the moment the live screen mounts heals without anyone noticing; only after those attempts is the error surfaced, reported, and the map area renders the panel. **Render:** the `map` section sits inside an error boundary (`sections/Map/index.tsx`): a failed load of the `map` chunk, or any throw while the section renders or runs its effects (a live flip included), is reported and renders the panel in the section's place (fixed over the viewport during the takeover) instead of a blank page. The panel shows the reason in one line under its title (`describeError` in `src/lib/analytics.ts`: an `Error`'s name when it says more than "Error" plus its message, a non-empty string as it is, else "Unknown error", at most 160 characters), and its one button, "Reload the page", reloads the page (`reloadPage` in `src/lib/reload.ts`). There is no in-place retry: every browser keeps a failed dynamic import in its module map, so importing the chunk again rejects without a fetch, and a reload is the only cure. Each surfaced failure is reported once by `reportMapError(source, error)`: one `console.error` line and a `map_error` event (section 16) with `map_error_source` (`load` or `render`) and `map_error_reason` (the panel's reason line). The automatic retries are not reported. A load that settles after the section has unmounted builds nothing. The data row, leaderboard, message, carousel, and cookie control still work because they read the store, not the map. Google's console notice deprecating `google.maps.Marker` is expected and ignored (section 24: advanced markers require a cloud map id, which would disable the themes' JSON style arrays, 8.2), and a transient 500 from Google's internal `GetViewportInfo` telemetry call does not affect the map.

### 8.2 Map options

```ts
{
  center: startView.center,          // snapshot.event.trackerStartView; without one, fitBounds(bbox, 0) after the build
  zoom: max(startView.zoom, minZoom),
  restriction: { latLngBounds: bbox, strictBounds: true },   // the event box, snapshot.event.trackerBbox (Bounds below)
  minZoom: fittedMinZoom(bbox, viewport),                     // the zoom that fits the box, never below 5
  mapTypeId: "terrain",
  disableDefaultUI: true,
  gestureHandling: "greedy",
  clickableIcons: false,
  keyboardShortcuts: true,
  styles: poiStyles(style, pois),        // the theme's fetched JSON style array (8.4); no mapId
}
```

`styles` is the theme's array followed by the place filter, which comes from the site settings' `settings.places.tracker` (7.6) (`src/map/poiStyles.ts`, whose `POI_KINDS` is the one list of the nine kinds): with the filter null the theme's array alone; with a filter, one `{ featureType, stylers: [{ visibility: "off" }] }` rule per kind not in its list, `featureType` being `poi.<kind>` for the eight `poi` kinds and `transit` for `transit`.

Classic `google.maps.Marker` and `google.maps.Polyline` with JSON `styles` (a `mapId` would disable JSON styling; the arrays are theme rows fetched from the CDN, 8.4).

Initial view: the event's start view, `snapshot.event.trackerStartView` (`{ center, zoom }` inside the box, or null; contracts 1.3), which `Map.tsx` passes to both controllers as `startView`. With a start view the map opens at its `center` and `zoom`, the zoom raised to the renderer's minimum zoom when the box forces a larger one, never below the fitted minimum. Without one the map opens on the whole box: on Google it is built without a centre or zoom and fitted with `map.fitBounds(bbox, 0)` (no padding) right after, the restriction and the minimum zoom applying as below; on MapLibre the box is the constructor's `bounds` (8.10). A fix in hand at mount does not change the first view; the follow camera moves to Santa (8.3) at the start zoom. The `map` section's `defaultCenter` and `defaultZoom` are not read (24). The route preview's view is its own (8.9).

**Bounds.** Both controllers take `snapshot.event.trackerBbox` (`{ west, south, east, north }`, required on every event; contracts 1.3) at build and apply it the same way. Google: `restriction: { latLngBounds: bbox, strictBounds: true }` and `minZoom` set to the zoom that fits the box in the current viewport, computed from the viewport size and the box's Mercator extent, recomputed on resize, never below 5; the follow camera and the recenter pan clamp to the box (they move to the displayed marker, which is clamped). MapLibre: `maxBounds: bbox` and `minZoom` computed the same way (8.10). Shared: `recenter` and `fitHistory` clamp their targets to the box; a flight history point outside the box is drawn but not fitted to; the user location marker outside the box draws 20 px inside the viewport edge toward the true position (8.6) with the distance chip still accurate; a fix outside the box pans to the nearest in-box point and the marker sits on the edge, so a beacon that leaves the area never blanks the map. In route mode the box is the pan limit and the minimum zoom only; the view stays fitted to the path (8.9).

### 8.3 Controller

`MapController` (`src/map/mapController.ts`) is one interface with two implementations: `createMapController` over a `google.maps.Map` and `maplibreController` over the MapLibre host (8.10). `Map.tsx` and the tracker menu call the interface and never know the renderer. It is, in full: `setTheme(theme)` (async: it awaits the theme's style body, 8.4), `setPois(filter)`, `setMapType("terrain" | "roadmap")` (the terrain switch for both implementations: MapLibre maps `"terrain"` to its terrain layers in and `"roadmap"` to out; there is no `setTerrain`), `setFlightHistory(points)`, `setToggles(t)`, `setLiveFix(state, pos, seqChanged)` (`pos` is the store's fix: `lat`, `lng`, and the `seq` and `headingDeg` when it has them), `follow(on)`, `recenter(pos)`, `zoomBy(delta)`, `resetNorth()` (MapLibre: `easeTo({ bearing: 0, duration: 300 })`, a programmatic call that keeps Follow; Google: a no-op, the raster map never turns), `fitHistory()`, `setViewpoints(list)`, `enableUserLocation()`, `disableUserLocation()`, `getUserLocation()`, `destroy()`. The map object itself is not on the interface: whatever needs it is a method, because the MapLibre implementation has no Google map to expose. The options carry `onBearingChange(bearingDeg)` next to `onFollowChange`, fired on every `rotate` and `rotateend` of the MapLibre map and never on Google. The Santa marker, the flight history overlay (8.5), the viewpoints (8.5), the user location (8.6), and the place filter sit behind the interface, each in a Google and a MapLibre form. `Map.tsx` subscribes to the store once and calls `setLiveFix` on every change; each implementation holds one Santa motion (`src/map/santaMotion.ts`, 8.7) and pushes it every call that carries a position with a new `seq`, stamped with `performance.now()` (a call without a position, or `waitingForFix`, rests it). The motion's sink is where the marker is placed: on every frame while a fix plays it moves the marker's centre to the displayed position and turns its heading arc to the displayed heading (8.7). The camera never moves per frame. **Follow** is one rule shared by both implementations (`src/map/follow.ts`): while following, each frame (and on Google each redraw of a small projection overlay) takes the displayed position in container pixels and asks `needsPan`, which is true when the point lies outside the central box spanning 60 percent of each dimension (a 20 percent margin on every side; a container with no size never needs a pan). When it is true and the last follow pan started at least 500 ms ago (`FOLLOW_GAP_MS`, a timestamp on the frames' clock, so at most two pans a second and the 300 ms pan before it is over), the controller makes ONE short eased pan to the displayed position and no other camera call: `map.panTo(position)` on Google, `map.easeTo({ center, duration: 300, easing })` on MapLibre (`FOLLOW_PAN_MS`, an ease out cubic), the zoom untouched on both. There is no `moveCamera` and no `jumpTo` anywhere while following; Santa glides inside the box and the camera catches up a few times a second at most. Nothing calls `panTo` on a new `seq`. **Gestures turn Follow off before the renderer moves.** Each controller puts capture-phase listeners on the map container (`watchGestures`, removed on `destroy`). On Google a `pointerdown` followed by a move of more than 4 px, a `wheel`, a `touchstart` with two or more touches (a pinch), and a `dblclick` call the same `stopFollowing` that `dragstart` uses, which sets Follow off (`onFollowChange(false)`) and forgets the last follow pan. MapLibre's map may be twisted, and a twist is not a drag: there `watchGestures` takes `mapDecidesMultiTouch`, so a second touch is not a gesture and no pointer movement counts from the moment two or more pointers are down until every pointer is up, and the map's own events decide those. As built on MapLibre: a two-finger twist alone keeps Follow (`rotatestart` no longer stops it); a one-pointer drag past 4 px, a `wheel`, or a double tap turns it off at once; a drag whose `dragstart` carries an `originalEvent` turns it off once the map's centre has moved more than 12 px (`DRAG_SLOP_PX`) from where the gesture began (the centre at `dragstart`, measured on every `drag` through `map.project`); a `zoomstart` with an `originalEvent` (a pinch, a wheel, a double tap) turns it off; a follow pan still running is stopped with `map.stop()` whenever Follow turns off. A programmatic camera call carries no `originalEvent`, so the tracker's own + and - buttons (`zoomBy`), the north-up button (`resetNorth`), and the controller's own pans keep Follow on, and the rule pans when the new zoom leaves Santa outside the box. The follow pan's `easeTo` carries the centre only, so it leaves the bearing as the viewer turned it. Nothing re-centres until the Follow control is pressed: the recenter button sets `follow(true)` and makes one animated `panTo` to the displayed position; the follow rule waits until that pan settles (`idle` on Google, `moveend` on MapLibre, at most `RECENTER_PAN_MS`, 1.5 s) and then applies again. **Whole pixels.** Every element a Google overlay positions sits on whole pixels: the Santa marker, the viewpoint badges, the route mode start element and badges, and the viewpoint popover on both renderers take `Math.round` of the projected `left` and `top` on every draw; no `will-change: transform` is added. The MapLibre markers keep MapLibre's default whole pixel positioning (`subpixelPositioning` is not enabled). The user location and the outside visitor's dot on Google are `google.maps.Marker`s, which Google places itself. The user location line and the distance keep following the store's fix, not the displayed one, so nothing restyles per frame. While the page is hidden the motion schedules no frame (`followPageVisibility`). `zoom_changed` (debounced 150 ms) redraws the flight history overlay so arrow density and label interval match the zoom. `destroy()` removes the map listeners and the pending zoom redraw and detaches the marker, the overlay, and the user location; after it every method is a no-op, so a late call or a late map event on a disposed controller (a rapid live flip) draws nothing and calls back into nothing. A build that fails part way detaches what it had already put on the map before `MapView` retries. `setPois(filter)` keeps the place filter the section resolves from `settings.places.tracker` (`{ kinds }`, or null while that key is absent) and calls `map.setOptions({ styles })` with the current theme's styles plus that filter (8.2); `setTheme` re-applies the same filter on top of the new theme's styles; on MapLibre the same call sets the filter on the theme's `wmsfo:places` layers (8.10). `setViewpoints(list)` compares the list against what is drawn (place, name, icon, description) and returns without touching the map when they say the same thing, so a repeated list leaves the badges alone and an open viewpoint popover stays open; only a real edit rebuilds the overlay. The user location ignores a permission answer that arrives after `destroy()`: no watch starts and no change is reported.

### 8.4 Themes

Map styles are separate from the site's colour scheme: the picker in the tracker menu stays, exactly as the legacy tracker had it, and the chosen style does not change when the visitor flips light and dark (the appearance only picks the starting style for a visitor who has never chosen one). The themes are rows the admin panel manages, one per renderer, `google` or `maplibre`; the snapshot carries the current event's enabled ones in admin order as `snapshot.trackerThemes` (contracts 1.3), each with its chrome, its overlay palette, a `styleUrl` on the CDN, a `spriteUrl` (MapLibre, else null), a `thumbnailMediaId`, and the two default flags. `src/map/themes/index.ts` is a loader over that list, not a registry: nothing about a theme is in the repository, and a new theme is a panel edit, not a deploy. A Google theme's style body is a JSON style array (`google.maps.MapTypeStyle[]`); a MapLibre theme's is a full style (8.10). Each theme carries the overlay palette the flight path layer needs plus a `chrome` palette: what the tracker's pills, panels, tiles, buttons, and dialogs paint with while that style is on. The map section rebinds the site's surface tokens (`--panel`, `--panel-2`, `--text`, `--text-bright`, `--text-dim`, `--line`, `--accent`, `--accent-soft`, `--shadow`) to the chrome on its root, so everything inside it follows the map style and nothing inside it follows the site's light or dark scheme. The picker shows the enabled themes of the active renderer as round thumbnails in a three by two grid, each the `480` variant of its `thumbnailMediaId` resolved through the snapshot's `media` map (contracts 1.3b), the way a sponsor logo is; a theme without a thumbnail shows a swatch of its chrome. The `map` section's data no longer names themes (its `themes` and `defaultTheme` keys are gone): the event's enabled list is the offer. The themes' own `poi` and `transit` rules are the base the section's place filter (8.2) subtracts from.

```ts
export type MapTheme = {
  key: string;                        // the row's slug, stable across edits; what the stored choice names
  renderer: "google" | "maplibre";
  name: string;                       // the menu's nickname
  styleUrl: string;                   // themes/<sha>.json on the CDN, immutable
  spriteUrl: string | null;           // MapLibre only
  thumbnailMediaId: string | null;    // resolved through snapshot.media
  defaultLightMode: boolean; defaultDarkMode: boolean;
  overlay: { routeColor: string; routeOpacity: number; arrowColor: string; timeLabelBg: string; timeLabelFg: string; timeLabelOpacity: number; userColor: string; headingColor: string };
  chrome: { bg: string; fg: string; text: string; tile: string; tileFg: string; panel: string; accent: string };
  getStyle(): Promise<google.maps.MapTypeStyle[] | StyleSpecification>;   // fetches styleUrl once and caches the body
};
```

The style body is fetched on demand through `getStyle()`, once per theme per page, so `setTheme` awaits the body and the menu's theme switch awaits `setTheme`; the controller is built only after the starting theme's body is in hand, fetched in parallel with the renderer's own load. A Google array is a few KB; a MapLibre style is 100 to 200 KB and cached immutably under its hash.

The chosen key persists in `localStorage["wmsfo.tracker.theme"]` through `lib/storage.ts` (guarded). The starting style resolves per renderer in this order (`resolveInitialTheme`): (1) the stored key, when it names an enabled theme of the active renderer; (2) the enabled theme carrying `defaultDarkMode` when `<html data-theme>` is `dark` (which already accounts for the viewer's Light, Dark, or System choice) and the one carrying `defaultLightMode` otherwise; (3) the first enabled theme in admin order. The API keeps at most one holder per renderer for each flag, and one theme may carry both. A blocked storage or a stored key the event no longer enables therefore starts from the appearance. Picking a style in the tracker menu stores it, and a stored choice always wins over the appearance. The key is a store in `map/themes/themeKey.ts`, re-exported by `map/themes/index.ts` and pinned to the `theme` chunk so the index chunk reaches it without the map chunk: `readThemeKey()` (the stored key, with a memory copy so a blocked storage still keeps it for the page load), `writeThemeKey(key)` (null removes it), and `subscribeThemeKey(listener)`, fired on every write; `resolveInitialTheme` reads through `readThemeKey`, and `Map.tsx`'s pick writes through `writeThemeKey`. `Map.tsx` follows the store: a key written after mount that names an offered theme of the active renderer other than the current one is applied as a pick is (the controller's `setTheme` awaited, a failed style load logged and the current theme kept); a key that names no offered theme, or null, leaves the map as it is until the next mount, when the start rule above applies. For a signed-in person the chosen key follows the account through `account/preferences.ts` (7.7), applied after the `GET /me` read, so a second device switches once after the read. Theme changes await the body, apply it (`map.setOptions({ styles })` on Google, a style swap on MapLibre), redraw the flight path overlay, and recolour the user marker and dotted line.

**Overlay palettes.** Everything the site draws over a map (the flight path and its arrows, the time labels, the user marker and dotted line, and the tracker chrome: chips, the menu card, the tiles in it, the accent) takes its colours from the theme's `overlay` and `chrome`. The six Google themes the API seeds are the legacy tracker's style arrays under their current keys with the palettes below, chosen against each map's dominant tint so text keeps a contrast of at least 4.5:1 on its chrome and the path reads against both land and water; `standard` carries `defaultLightMode` and `night` `defaultDarkMode`. The table is the seed's record: an edit in the panel changes a value without a site deploy. Each theme also carries `overlay.headingColor`, the Santa heading arc's colour (8.7), never the route's: `#69f0ae` on `charcoal` and `nebula`, `#ffb300` on the other seeds, the two MapLibre seeds included; the loader reads a row without one as an empty string.

| Theme | Map tint | `routeColor` (opacity) | `arrowColor` | `timeLabelBg` / `timeLabelFg` (opacity) | `userColor` | `chrome.bg` | `chrome.fg` | `chrome.text` | `chrome.tile` / `chrome.tileFg` | `chrome.panel` | `chrome.accent` |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `standard` | Google default: pale grey land, light blue water, white and yellow roads | `#1a56c4` (0.9) | `#ffffff` | `#1c1c1e` / `#ffffff` (0.8) | `#c62828` | `#ffffff` | `#5f6368` | `#202124` | `#e8f0fe` / `#1a56c4` | `#ffffffe6` | `#1a56c4` |
| `expedition` | Retro: sand `#ebe3cd`, teal water, brown labels | `#b3401a` (0.9) | `#fff8e6` | `#3b2f1b` / `#fff8e6` (0.85) | `#1f5e3a` | `#f5f1e6` | `#6b5e3f` | `#2c2416` | `#e2d5b0` / `#2c2416` | `#f5f1e6e6` | `#8a4a1a` |
| `blizzard` | Silver: `#f5f5f5` land, `#c9c9c9` water, grey labels | `#0060b8` (0.9) | `#ffffff` | `#2b2b2b` / `#ffffff` (0.8) | `#b0164a` | `#f7f7f7` | `#5c5c5c` | `#1f1f1f` | `#dfe6ee` / `#1f3a5f` | `#f7f7f7e6` | `#0060b8` |
| `charcoal` | Dark: `#212121` land, black water, `#757575` labels | `#ffb300` (0.9) | `#ffffff` | `#000000` / `#ffffff` (0.8) | `#4fc3f7` | `#2a2a2a` | `#a0a0a0` | `#f0f0f0` | `#3a3a3a` / `#ffffff` | `#1c1c1ce6` | `#ffb300` |
| `night` | Night: `#242f3e` land, `#17263c` water, gold `#d59563` labels | `#33d6ff` (0.85) | `#ffffff` | `#0b1220` / `#ffffff` (0.8) | `#ffb74d` | `#0f1a2b` | `#8fa3c2` | `#f2f6ff` | `#1e2b40` / `#f2f6ff` | `#0b1220e6` | `#33d6ff` |
| `nebula` | Aubergine: `#1d2c4d` land, `#0e1626` water, `#8ec3b9` labels | `#ffd166` (0.9) | `#ffffff` | `#0e1626` / `#ffffff` (0.8) | `#ff7eb6` | `#1d2c4d` | `#98a5be` | `#f0f4ff` | `#2a3d63` / `#f0f4ff` | `#141f36e6` | `#ffd166` |

The thumbnails show the map, not the chrome. The contrast rule (`chrome.text` on `chrome.bg` and `chrome.tileFg` on `chrome.tile` at 4.5:1 or better, WCAG relative luminance with alpha composited) is checked by the API at write and shown live in the panel's editor; the site tests nothing about a theme's colours.

### 8.5 Flight history overlay

**Flight history.** Input: `snapshot.event.flightHistory.points` (`{ lat, lng, recordedAt }[]`, route order, already thinned by the API; contracts 1.3). It is a previous flight drawn as the projected route, the legacy tracker's "history" toggle; it is not where Santa has been tonight. Two toggles from the menu, `flightHistory` (initial state `data.flightHistoryDefault`, off by default) and `timeLabels` (on by default); both absent when `flightHistory` is null. The viewer's choice is stored (`sections/Map/trackerToggles.ts`: one JSON object under `localStorage["wmsfo.tracker.settings"]` through `lib/storage.ts`, guarded, with a memory copy so a blocked storage still keeps it for the page load; the same store keeps `flightDock`, the flight gauge shown or hidden, first hidden, `cookieTally`, the cookie tally open or collapsed, first collapsed, 7.6, `mapType`, the Terrain or Road choice, first terrain, and `snow`, the live screen's Snow button, first off, 7.7), so a refresh, a remount of the section (a live flip), and the next visit keep it and off stays off; the content default applies only until the viewer has chosen. For a signed-in person these choices also follow the account through `src/account/preferences.ts` (7.7): the store's `readTrackerSettings`, `replaceTrackerSettings`, and `subscribeTrackerSettings` feed the sync, and the menu's toggles read the store through `useTrackerToggle` and `useTrackerMapType` (`useSyncExternalStore`), so a replace that lands after the section mounted shows at once. The button's `aria-pressed` and its accent underline always match the overlay (`data-flight-history` on the map root). The menu's toggles take the accent colour on hover only under a pointer that hovers (`@media (hover: hover)`), so a tap on a touch screen leaves no coloured button behind. On Google the overlay is drawn as follows; on MapLibre the same module draws it as one GeoJSON source with a line layer, an arrow symbol layer, and a time label symbol layer under the same step and interval tables (8.10).

- **Line**: one geodesic `Polyline`, `strokeWeight 2`, `strokeColor theme.overlay.routeColor`, `strokeOpacity theme.overlay.routeOpacity`.
- **Arrows**: a second `Polyline` with `strokeOpacity 0` and `icons[]` of `FORWARD_CLOSED_ARROW` symbols placed every `step` points, where `step` is 20 at zoom 15 and above, 40 at 13 to 14, 80 at 11 to 12, 150 at 9 to 10, 250 below; symbol scale 3 at zoom 9 and above, else 2.
- **Time labels**: markers with an SVG data-URI icon (rounded box, label text, a dot in `routeColor`), one label each time the elapsed time from the first point with a non-null `recordedAt` crosses the next interval; interval 5 minutes above zoom 12, else 20 minutes. Label text `35 min`, `1 hr`, `1 hr 20 min`. Points with `recordedAt` null are skipped for labels; no labels when no point has a time. Below the name zoom (`NAME_MIN_ZOOM`, 12, exported from `viewpointsOverlay.ts`; `timeLabelsCollapsedForZoom(zoom)` is true below it) a time label collapses: its marker is a dot alone (`timeDotSvgDataUri(theme)`, a 12 px circle in `routeColor` with the label's stroke, anchored at its centre), `clickable: true`, with `title` the label text, so a desktop hover shows the time as the browser's native tooltip. A click on the dot (a tap on a touch screen) swaps its icon to the full label for 2.5 s (`TIME_LABEL_PEEK_MS`) and then back; each marker has one timer, a second click restarts it, and every timer is cleared with the markers. At or above zoom 12 the label markers are the full labels, `clickable: false`, as described above.
- Redraw on zoom, theme change, toggle change, and when a new snapshot carries a different `flightHistory.routeId`. All previous overlays are removed first. `fitHistory()` is offered as a menu action when the overlay is on.

**Viewpoints** (`src/map/viewpointsOverlay.ts`). Viewpoints are good spots to watch Santa fly over. The code and these docs call them viewpoints, while the contract keys keep their names: `settings.landmarks`, `controls.landmarks`, the `Landmark` schema type, and the `landmarks` toggle key. Input: the site settings' `landmarks` (`content.settings.landmarks`, read through the route map's `resolveViewpoints`, so an entry without a name or numeric coordinates is dropped), the same list the route map draws (8.9). The controller's `setViewpoints(list)` builds one Google Maps `OverlayView` per viewpoint on the overlay mouse target pane (on MapLibre an HTML `Marker` per viewpoint holding the same element); the overlay rebuilds whenever the snapshot's viewpoints change. Each element is a 28 px round badge on the glass recipe centred on the point, holding the viewpoint's icon at 18 px through the `Icon` primitive when it has one that resolves, else an 8 px dot in `--accent`, with the name beside it in the map's label style (0.75rem sans in `--text-bright` with a halo in the chrome's `--panel`). The badge is a button labelled "About <name>"; a click opens the viewpoint's popover above the badge: the name, the description when there is one, a Close button, and the "Get directions" link (`directionsHref`, the Google Maps directions URL for the point, Apple Maps on an Apple touch device, opening in a new tab). One popover is open at a time; a click on its badge, its Close button, Escape, or a press anywhere outside it and the open badge closes it. The popover does not live in Google's pane: everything in the map paints inside Google's `.gm-style` root (`position: absolute; z-index: 0; overflow: hidden`, transformed panes), a stacking context at level 0 under the corner stacks, which also clips at the map's edges. `createViewpointsOverlay` takes a popover host, and the controller passes the canvas node's parent (`container.parentElement ?? container`, the `.mapView` wrapper, whose box is the canvas's box, so the map's container pixels are host pixels). The open popover is appended to the host with `position: absolute`, `z-index: 3`, and `transform: translate(-50%, -100%)`; its `left` and `top` are the point's `fromLatLngToContainerPixel` with `top` 22 px higher (the gap above the badge), and the overlay's `draw`, which Google calls on every pan and zoom, places it again. The horizontal position is clamped so the popover stays 8 px inside the host's width (skipped while the host or the popover measures no width). In the stacking order of 7.6 it is above every pill, the gauges, the cookie tally, and the sponsor tile, and below the unavailable panel and the tracker menu. The viewpoints are on the map only at zoom 10 and above (labels crowd an overview) and while the `landmarks` toggle is on. Below the name zoom (`NAME_MIN_ZOOM`, 12) the names hide too: `update({ visible, zoom })` sets `data-name="hidden"` on every viewpoint element below it and `data-name="shown"` at or above it, on every call, and the stylesheet hides the name label while hidden. The badges stay. Under `@media (hover: hover)` a hidden name shows as a tooltip above the badge (the glass recipe, small sans text) while the badge is hovered or focus-visible. A click on the badge opens the popover at any zoom. The toggle is on by default, its button in the tracker menu's footer (7.6), and its choice is stored in `trackerToggles.ts` like the others; `controller.setToggles` carries it as `landmarks`. `data.controls.landmarks` false removes only the button. Each viewpoint's element carries `data-map-overlay=""`: Google ignores gestures from it (`preventMapHitsAndGesturesFrom`), so a pinch that starts there is the page's, and the takeover's page zoom guard (7.6) cancels it. The badge carries `touch-action: none`. The takeover does not change the overlay. The route map uses the same badges and popover through `createViewpointBadges` (8.9).

### 8.6 User location and distance

```ts
// src/map/userLocation.ts
export type UserLocationState = { enabled: boolean; position: google.maps.LatLngLiteral | null; error: GeolocationPositionError["code"] | null; distanceMetres: number | null; outside: boolean };
export function createUserLocation(map, theme, onChange: (s: UserLocationState) => void) {
  return { enable(), disable(), setTheme(theme), setSanta(pos: LatLngLiteral | null), destroy() };
}
```

- `enable()`: if `navigator.permissions?.query` exists, query `geolocation`; `denied` reports the error without calling geolocation. Otherwise `navigator.geolocation.watchPosition(onFix, onError, { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 })`. `disable()` clears the watch and removes the marker and line.
- User marker: `SymbolPath.CIRCLE`, scale 8, `fillColor theme.overlay.userColor` (on MapLibre an HTML marker, a 16 px circle in the same colour); pulses by toggling visibility every 600 ms.
- Dotted line: `Polyline` from Santa to the user with `strokeOpacity 0` and a small circle symbol repeated every 10 px in `theme.overlay.routeColor`; redrawn when either end moves.
- Distance: `geometry.spherical.computeDistanceBetween(user, santa)` in metres; displayed as feet (`Math.round`) under 1609.344 m, otherwise miles to two decimals, grouped with commas.
- Outside the event box: `outside` is true only when the event box is given and the fix lies outside it (`inBox`), false otherwise, and both renderers set it on every fix. Santa's end of the line is always drawn at his point clamped to the box (`clampToBbox`), and so are the marker and the visitor's end while the fix is inside. While outside, the outside dot sits 20 px inside the viewport edge on the line toward the true position and follows pan, zoom, and resize: the true position is projected to container pixels, clamped to the rectangle 20 px inside every viewport edge (`clampToViewport`; dot radius 8, chevron 8, margin 4), and unprojected back, and the dot, its chevron, and the visitor's end of the line all use that point, so the whole dot and its chevron are on screen at every view. When the projected true position already lies inside that rectangle (a visitor just outside the box, on screen at a low zoom) the dot is drawn at the true position with no chevron; `outside` and the pill suffix stay true. The point is recomputed whenever the view changes, moving what is already drawn and never rebuilding it: on Google on the map's `bounds_changed` (coalesced to one update per animation frame, the projection from an empty `OverlayView` on the map while the visitor is outside) and on the container resize the controller observes, through `setPosition` and `setIcon` on the marker and `setPath` on the polylines; on MapLibre on every `move` and `resize` of the map, through the marker's `setLngLat` and `setData` on the line's GeoJSON source, the style rebuilt only when the line appears, disappears, or Santa moves. Both remove their listeners on `destroy()`. On Google the icon becomes an SVG data URL, 40 px square, holding the dot and the chevron and anchored on the dot's centre, so one marker still pulses; on MapLibre the chevron is a child element of the marker element. The chevron sits on the dot's outer side, its centre 12 px from the dot's centre, pointing along the initial bearing on the sphere from the drawn point to the true point (diagonally at a corner), drawn in the dot's colour with the dot's white stroke and pulsing with it (`src/map/outsideMarker.ts`). The line fades toward the dot: on Google the first 60 percent is today's polyline and the last 40 percent five equal polylines (split with `spherical.interpolate`) whose circle symbols step `fillOpacity` 0.8, 0.6, 0.45, 0.3, 0.15; on MapLibre the source takes `lineMetrics: true` and the layer a `line-gradient` from the route colour at `routeOpacity` up to 60 percent of the length down to 15 percent of that opacity at the dot end. Because the fade runs along the drawn line, it falls across the visible part of the line. Inside the box the marker and the line are exactly as above, no chevron, no viewport clamp, no fade. The distance is always measured between the true positions.
- State is per page load. Nothing about location is persisted.

`LocationPrompt` is a `<dialog>` opened from the menu's location button. Disabled state: explains why location is asked, warns when `inAppBrowser()` is true (user agent contains `FBAN`, `FBAV`, or `Instagram`) that location may not work inside the Facebook or Instagram browser and suggests opening the page in the system browser, gives OS-specific steps (iOS, Android, desktop) for a previously blocked permission, and offers Cancel then Enable. Enabled state: offers Back then Disable. Both pairs sit right-aligned in the shared action row (22), the confirming action last. After a `PERMISSION_DENIED` error the prompt reopens on the instructions section.

### 8.7 Marker states

| State | Marker | Chip |
|---|---|---|
| `waitingForFix` | none; the map at the event's start view, or the whole box fitted without one, on both renderers (8.2, 8.10) | "Waiting for the first fix" |
| `tracking` | The Santa marker, its centre at `live.lat/lng` | none |
| `signalLost` | Same position, the same body (the circle and the hat) desaturated and dimmed (`filter: grayscale(1) opacity(0.55)`); the arc unchanged | "No update for N s" from `lastSeqChangeAt` |

**Playback.** The marker plays the fixes back a short delay behind their arrival and never predicts. `src/map/santaMotion.ts` (in the `map` chunk, renderer free) keeps the fixes in arrival order with their arrival times (`performance.now()` when the store subscription sees a new `seq`; `recordedAt` is not used, so a device's clock skew cannot matter). On each animation frame the display time, the clock minus the playback delay, picks the two fixes around it; the position is interpolated linearly between them and the heading the short way around (`(((b - a) % 360) + 540) % 360 - 180`, the compass's rule). A fix with a null heading takes the last known one, so the display heading is null only before any fix carried one, and the heading indicator is then hidden.
- **The delay** is the median of the last eight arrival intervals times 1.25, clamped to 300 ms and 6000 ms, re-evaluated on every push: fixes every 250 ms play about 300 ms behind, fixes every 5 s about 6 s behind, and a cadence change during the night moves it within eight fixes. The display clock runs at normal speed and closes a gap to its target at up to half speed either way, so a delay change bends the pace rather than jumping, and it never runs backwards.
- **Never ahead.** The display time never passes the newest fix's arrival; when it reaches it the marker rests there with no frame scheduled until the next fix. When the display falls more than three delays behind the newest fix (a burst after a stall, a throttled tab) it jumps forward to one delay behind.
- **Snaps.** A fix is placed at once, the queue cleared and nothing sliding, when it is the first fix (also after `waitingForFix`), when more than 30 s passed since the previous arrival (the `signalLost` threshold of 5.2), when it lies more than 5 km from the previous fix or implies more than 250 m/s (over at least the playback delay, so a jittered or burst arrival is not a jump), or when the page was hidden since the previous fix. Hiding the page cancels the frame loop; showing it places the marker on the newest fix at once.
- **Heading.** The body never rotates; it stands upright on both renderers. Its direction is a separate indicator on its rim: an arc of radius 19 css px about the circle's centre (the circle's 14, half the ring's 3, and a 3.5 px gap) spanning 50 degrees, 25 each side of the heading (north before the turn: `M -8.03 -17.22 A 19 19 0 0 1 8.03 -17.22`), drawn twice with round caps and no fill: once stroked 5.5 px in a dark halo (`rgba(0, 0, 0, 0.45)`), then 3.5 px in the heading colour, so it reads on light ground and in a white heading colour (`ARC_RADIUS`, `ARC_SPREAD`, `ARC_WIDTH`, `ARC_HALO_WIDTH` in `santaPin.ts`). The arc sits above the body and the hat in the stacking order, so when Santa heads north it crosses the hat. Its colour is the theme's `overlay.headingColor` (its own colour, never the route's), else `overlay.arrowColor`, else `chrome.accent` (`santaHeadingColor`; the fallbacks serve only a theme row older than the field). The indicator is an SVG 60 css px square (`HEADING_BOX`, `viewBox="-30 -30 60 60"`, `overflow: visible`), absolutely placed at (-16 px, -16 px) in the 28 px wrapper so its centre is the circle's centre (`data-testid="santa-heading"`, `aria-hidden`, `data-heading` the true heading in whole degrees, `data-bearing` the map's bearing in whole degrees, 0 to 359); nothing in it needs an id. It turns about its centre (`transform-origin: 50% 50%`) with `transform: rotate(<deg>deg)` and a 300 ms CSS transition on `transform` and `opacity`; `setHeading(headingDeg, bearingDeg = 0)` turns it to the heading minus the bearing, so the arc always points where Santa is heading on the map as it is currently turned (heading 90 on a map turned 30 turns the SVG 60). The applied rotation is kept unwrapped and stepped by the short way rule above, so a turn from 350 to 10 passes through 0. The MapLibre controller passes `map.getBearing()` on every frame and applies the last displayed heading again on every `rotate` and `rotateend`, so the arc follows a twist while it happens; the Google marker passes 0. Rotating the map never rotates the body. While the display heading is null the arc is hidden (opacity 0) and its `data-heading` and `data-bearing` absent. While the signal is lost the arc keeps its colour and its last heading, as before; whether to hide it then is not yet decided. A theme change recolours the arc with the circle's fill and ring (`setColors(santaMarkerColors(theme))`: `setTheme` on the Google marker, the controller's `setTheme` on MapLibre); it takes no pointer events.

Viewpoints (8.5) have no states: a badge and a name at the point from zoom 10 while the toggle is on, nothing otherwise.

The marker is a theme-coloured circle under the Santa hat, drawn as inline SVG; there is no image asset. `createSantaPinElement(colors)` in `src/map/santaPin.ts` (in the shared `theme` chunk) builds the one element both renderers use: a wrapper `div` 28 css px square (`SANTA_MARKER_SIZE`; every other size below follows from it), `position: relative`, no pointer events, whose centre is the fix, holding first the body and then the heading arc (Heading above). The body is an SVG 28 css px square (`data-testid="santa-body"`, `aria-hidden`, `viewBox="-14 -14 28 28"`, `overflow: visible`) holding a circle of radius 14 at the origin filled in the theme's `chrome.bg` and stroked 3 px in its `chrome.accent` (the stroke centred on the edge, so the ring reaches 15.5 px), with `drop-shadow(0 1.5px 2.5px rgba(0, 0, 0, 0.4))`; `santaMarkerColors(theme)` gives `{ fill: chrome.bg || "#ffffff", ring: chrome.accent || santaHeadingColor(theme), heading: santaHeadingColor(theme) }`, the fallbacks serving a theme row with an empty chrome field. Over the circle the hat, a group `translate(-16.1 -30.69) scale(0.3538)` (a 91 x 63 drawing scaled to 1.15 times the circle's width, 32.2 css px, centred, its bottom edge a fifth of the circle's width, 5.6 px, below the circle's top edge, so the brim sits on the circle) with `drop-shadow(0 1px 1.5px rgba(0, 0, 0, 0.3))`, holding four shapes in order: the cone (a path filled Santa red `#d8262b`), its highlight (a path in white at 0.12 opacity), the brim (a rounded rect 85 x 16 in white, stroked 0.8 px in `#d6d6d6`), and the pom (a circle of radius 7.5 in white, stroked the same). The hat's colours are fixed on every theme; only the circle and the arc take theme colours. On Google the wrapper sits in an `OverlayView` on the marker pane, its `left` and `top` rounded to whole pixels, translated by (-50%, -50%) so its centre is on the displayed position; on MapLibre it is an HTML `Marker` anchored `center` with MapLibre's default whole pixel positioning (8.10). The signal-lost variant is a CSS filter on the body only (the arc keeps its colour and heading).

### 8.8 Wake lock

```ts
// src/map/wakeLock.ts
let sentinel: WakeLockSentinel | null = null;
export async function acquire() {
  if (!("wakeLock" in navigator) || document.hidden) return;
  try { sentinel = await navigator.wakeLock.request("screen"); sentinel.addEventListener("release", () => { sentinel = null; }); } catch { /* denied or unsupported */ }
}
export function release() { void sentinel?.release(); sentinel = null; }
```

Acquired when the live screen mounts and on every `visibilitychange` to visible while the live screen is mounted; released on unmount. Nothing is shown to the user about it.

### 8.9 Route map (route mode)

`route_preview` (7.4) draws the site route, `routeMap.path` (contracts 1.3: the recording the published `settings.route.routeId` names, simplified and smoothed by the API), with the map host of 8.10 in route mode: the same component, theme style, bounds, and layer modules as the tracker, over the route view's map (`snapshot.routeView.map`) on MapLibre, or over Google Maps when the renderer choice of 8.1 lands there (Route mode on Google below).

**Inputs and the off season.** The route is one site-wide setting, so the section reads only top-level snapshot keys, never `snapshot.event`: `routeMap` (the path and the timeline), `routeMapConfig` (the display and the controls), `routeView.bbox` (the pan limit and the minimum zoom), `routeView.map` (the tile package; null sends the choice to Google), and `trackerThemes` (the themes of the event the route view follows). All of them are present whether or not an event is current: with no current event the API takes the route view from the event with the greatest year, so in the off season the section draws last season's route over last season's box and map exactly as it did while that event was current. With no event at all `routeView.map` is null and `trackerThemes` is empty, and the route is drawn on Google in the built-in Google theme (Route mode on Google below). **No route:** `routeMap` null (the published settings name no route, or its row or object cannot be read) or a path with fewer than two points renders the heading and `emptyText` (nothing when `emptyText` is empty), with or without a current event; no renderer is chosen and no map chunk loads. Over it, `routeMap.timeline` (the path's predicted position every 5 minutes from liftoff, plus the last point) drives the 5 minute marks and the time labels (every 15 minutes unless the display settings below say otherwise). The view reads as a plan, never as live tracking: nothing on it moves, and a start marker stands where Santa starts. Every time this view shows is elapsed flight time from liftoff; the event's `scheduledAt` does not affect it.

**Config.** The route map's inputs come from two sources. The site-wide config in the snapshot, `routeMapConfig` (the published `settings.route.mapConfig`, contracts 1.3), gives `display` (the five display values) and `controls` (the fullscreen and terrain switches); it carries no `pois`, and a config that still carries one is not read. The places come from the site settings, `settings.places` (contracts 57): the route map takes `places.routeMap.kinds` as its POI kinds, absent meaning none. The viewpoints come from the site settings, `settings.landmarks` in the snapshot's content (contracts 54), the one sitewide list the live tracker draws too; absent means none, and a config that still carries a `landmarks` key draws nothing from it. Each value resolves on its own: the config's value, else its default. The defaults are a time label every 15 minutes, arrows on, `medium` arrows, `normal` route width, `medium` labels, both controls on, no viewpoints, and no POI kinds. A null or absent config, block, or key reads as absent, so a null config renders the default map. A viewpoint without a string `name` and numeric `lat` and `lng` is left out, and an `icon` that is not a `library` or `media` reference counts as no icon. The section data carries only `heading`, `style`, `disclaimer`, and `emptyText`, and the site settings carry no route map block. `src/content/sections/RoutePreview/routeMapConfig.ts` holds the resolution (`resolveRouteMapConfig` for the config, `resolveViewpoints` for the settings' list, `resolvePlaces` for the settings' `places`: each of `tracker` and `routeMap` is its `kinds` list kept to strings when the part is an object whose `kinds` is a list, else absent).

**Loading.** `RoutePreview` decides first, from what it already has, whether a map can render (a route map with two or more points); only then does it mount a frame and `React.lazy`-import the host (`src/mapHost/MapHost.tsx`, the `tracker-maplibre` chunk, which alone imports the `routemap` chunk holding `maplibre-gl`, `pmtiles`, and the handle; section 18), so a section that falls back never loads either. The host loads MapLibre only on the `maplibre` branch: that branch imports the handle (`src/mapHost/handle.ts`) through `import()` in parallel with the theme body, a failed import reporting `chunk_failed` through `onFail` (Runtime fallback below), and the `google` branch imports neither `routemap` nor the handle. Before the host mounts, the renderer choice (8.1) runs and the route page's `map_renderer` event is sent (`reportRenderer("route")`, whose answer the section follows); on `maplibre` the section starts the host's chunk and, through `import()`, the theme loader (`src/map/themes`, in the `map` chunk), resolves the route theme (Light and dark below, `resolveDefaultTheme`), and starts its style body (8.4) at once, so the body is fetched in parallel with the chunk; the host reads the same cached body through `getStyle()`. The host sets MapLibre's worker URL to its own bundled worker (`maplibre-gl-worker-*.js`, emitted by Vite), registers the `pmtiles://` protocol once, and builds the style as 8.10 describes: the theme's `basemap` source reads `pmtiles://<trackerMap.tilesUrl>` and its `terrain` source `pmtiles://<trackerMap.terrainUrl>`, the map row's `minZoom` and `maxZoom` bound the map's zoom (the archive header is no longer read for it), `glyphs` is the CDN glyph template (the basemap layers use Noto Sans Regular, Medium, and Italic), and `sprite` is the theme's `spriteUrl` or absent (the seeded themes carry none, so their one-way arrows and road shields are left out and the place labels keep their text without the town dot). Tiles, glyphs, sprites, and style bodies are all on the CDN origin, which the CSP's `connect-src` already names (21.1).

**Map.** The path is a GeoJSON line layer in the theme's `overlay.routeColor` and `routeOpacity` with round joins and caps, over every layer of the theme; the last point is a small circle marker (`route-ends`, filled in the text colour and ringed in the chrome background) and the first carries the start marker (Start marker below). No start circle is drawn: the marker stands there. The camera fits the path's bounds with 40 px padding (less on a very small frame) when the map is created and again whenever the frame resizes (a `ResizeObserver` on the host; `trackResize` is off). The event box is the pan limit (`maxBounds`) and sets the minimum zoom to the zoom that fits it (8.2); the path's bounds are clamped to the box only when the path leaves it, so the fitted view is exactly what it was before the box existed. The map takes gestures directly, in the card and in fullscreen alike: `cooperativeGestures` is not set, so the scroll wheel zooms the map with no modifier key and one finger pans it on touch (two fingers pinch zoom and twist the map round); mouse drag rotation, pitch, and box zoom are off. The attribution control is always expanded and reads "© OpenStreetMap contributors" (linked to the OSM copyright page), on the site's panel and text tokens. MapLibre's own stylesheet is not loaded (its weight is icons for controls the route map does not show); `src/mapHost/maplibre.css` carries the canvas, control corner, attribution, and marker rules the host uses. The map is removed on unmount; a new snapshot with the same path neither refits nor rebuilds, a changed path updates the line in place and refits.

**Light and dark.** Route mode has no theme picker and no chrome rebinding: the style is the snapshot's enabled MapLibre theme (`trackerThemes`) carrying the default flag for the page's appearance (`defaultDarkMode` when `<html data-theme>` is `dark`, else `defaultLightMode`; the first enabled MapLibre theme when none carries the flag), re-resolved on every scheme change through `subscribeScheme` (7.7), so light, dark, and system all apply live; the viewer's stored tracker theme plays no part here, and the site's own tokens dress the frame, the controls, and the popovers as before. The two seeded MapLibre themes, `light` (default light) and `dark` (default dark), are the route map's former light and dark styles, generated once from the retired style builder with the vector source renamed `basemap` and the places layer present and marked (8.10), so the route preview renders the same style JSON it rendered before: light follows `standard` (Google's default roadmap: pale grey land `#f8f9fa`, `#aadaff` water, green parks, white roads with grey casings, yellow highways, and the labels in `standard`'s chrome text colours), dark follows `night` (`#242f3e` ground, `#17263c` water, `#263c3f` parks and woods, `#38414e` roads with `#212a37` casings, `#746855` highways, gold `#d59563` place labels, `#9ca5b3` road labels); their overlay palettes are the route map's former path and label colours and their chrome the chrome of the Google theme each follows (`standard`, `night`), which is where the route palette's marker, halo, and viewpoint colours came from. A scheme change calls `setStyle` with `diff: true` on the same map; the two seeds share every source and layer id, so the diff changes paint properties only and the tiles stay on screen with no reload and no flash.

**Timeline.** The timeline entries with numeric `minutes`, `lat`, and `lng` are used, in minute order; with fewer than two of them the path, its end circle, and the start marker are drawn exactly as above and there are no marks and no time labels. The timeline draws only the marks and the time labels: there is no slider, no time readout, and no Santa marker.
- *Marks*: a small dot at every entry, a GeoJSON circle layer (`route-marks`) above the route line and below the end markers, filled in the chrome background and ringed in the route colour at 2 to 3 px, so it stays subtle in both appearances. It shares its source and layer id across both styles, so the appearance switch stays a paint-only diff.
- *Time labels*: the host passes `routeLayers`' `timeLabels` option (see Layer options below) with one label at every interior entry whose minutes are a multiple of the time label interval (15 by default, see Display settings below; an interval of 0 passes no labels, so the style has no time label source or layers; never minute 0 and never the final entry, where the start and end markers already stand), each a dot a little larger than the marks with its elapsed time beside it in the "1h 15m" form: minutes only under an hour and hours plus minutes from one hour, with no zero padding ("15m", "45m", "1h 0m", "1h 15m"); no wall clock time appears in this view, whether or not the event has a `scheduledAt`. The 5 minute marks stay as they are. MapLibre's collision handling stays on, so where labels crowd some are dropped rather than overlapping. A new timeline rebuilds them through the same `setStyle` diff.

**Start marker.** Whenever the path has two or more points, a MapLibre `Marker` anchored `bottom` stands on `path[0]` in place of a start circle (`src/content/sections/RoutePreview/routeStartMarker.ts`). Its element is an inline SVG flag 36 css px tall in `currentColor` (`--text-bright`): a short pole on a round base, and at its top a five-point star filled `--gold` with a thin `--text-bright` stroke. Beside the star sits a label, "Starts here" (`copy.map.routeStart`), in the pill recipe (7.3) on `--panel` with a 1 px `--line` border and a small shadow, so it reads over the light and the dark basemap alike. The marker never moves and takes no pointer events. It and its label are `aria-hidden`; the map region's accessible name carries the meaning: "Santa's planned route; the star marks where he starts" (`copy.map.routeMap.region`). A changed path moves the marker to the new first point; the marker is removed with the map.

**Controls.** A control stack sits at the top right of the map frame, above the canvas and the attribution, in the icon button recipe (`src/ui/IconButton.module.css`: 44 px round touch targets on `--panel-2` with no border, the accent wash on hover and when pressed, the same in both appearances). It appears once the map has mounted and holds, top to bottom:
- *North up*, on MapLibre only and only while the map is turned (its bearing more than 0.5 degrees from 0 either way, reported by the handle's `onBearingChange` on every `rotate` and `rotateend`), whatever the switches below say: there is no switch for it, because a turned map always offers the way back. `data-testid="route-map-north-up"`, accessible name "Point north up" (`copy.map.northUp`), the same `controlClassName` recipe, a compass needle with a red north half turned so that it points north on the map. A tap calls the handle's `resetNorth()`, `easeTo({ bearing: 0, duration: 300 })`; the button leaves once the map is north-up again. Google route mode never turns, so it never shows there. The route page's map and the `route_preview` section's map both have it, being the same host; with both switches off the stack holds this button alone while the map is turned.
- *Fullscreen*, unless `routeMapConfig.controls.fullscreen` is false. Its accessible name is "Show the route map fullscreen" (`copy.map.routeMap.fullscreen`) and, while fullscreen, "Exit fullscreen" (`copy.map.routeMap.exitFullscreen`), with `aria-pressed` following the state.
- *Terrain*, unless `routeMapConfig.controls.terrain` is false, and only when the route view's map carries a terrain file (`trackerMap.terrainUrl`) and the theme has a layer whose `source` is `terrain`. Its accessible name is "Terrain view" (`copy.map.routeMap.terrain`), with `aria-pressed` on while the relief is shown.

Both switches come from the site-wide config (`controls: { fullscreen?: boolean, terrain?: boolean }`, Config above); an absent or null `controls`, or an absent or null key in it, means true.

**Fullscreen.** The fullscreen target is the wrapper around the map frame (`route-map-stage`), so the map, its markers, the control stack, and the attribution all go fullscreen together; the heading and the disclaimer stay behind. The Fullscreen API counts as available only through the unprefixed element API: `document.fullscreenEnabled === true` and a `requestFullscreen` function on the wrapper (`fullscreenSupported` in `src/lib/fullscreen.ts`); the webkit prefixed request is only the call fallback once that check passes. iPhone Safari reports `webkitFullscreenEnabled` but takes element fullscreen only for video, so it fails the check and always gets the takeover; iPadOS and desktops keep real fullscreen. Where the API is available the button requests fullscreen on the wrapper, and the state turns on and off only on the `fullscreenchange` events (never when the request is made); a request that rejects, or that brings no `fullscreenchange` within 1 second, falls back to the takeover. The takeover renders the same wrapper through a portal to `document.body` (`TakeoverPortal`, the same React tree moved, so the map is not rebuilt and no transformed or filtered ancestor traps it), fixes it over the viewport (`position: fixed; inset: 0`, z-index 1000, the site background `--ground`, padding that respects the safe area insets), and contains overscroll; the body scroll is locked (`overflow: hidden` on `<body>`) only while the takeover is mounted under `document.body`, and released on every exit: the button, Escape, a route change, and an unmount. In both, the map frame takes the whole height. The same button exits both, Escape exits both, a route change exits both, and leaving through the browser's own fullscreen controls turns the state off too. On entering and on leaving the map resizes to its frame and refits the path (the same fit as on mount). The switch is instant: no transition runs.

**Terrain.** The terrain view is the theme's `terrain` source (`raster-dem`, `terrarium` encoding) over `pmtiles://<trackerMap.terrainUrl>` and every layer of the theme whose `source` is `terrain` (the seeds carry one `hillshade` layer, `terrain-hillshade`, directly under the basemap's `water` layer, so the relief shades the ground and landuse fills while the water, the roads, the labels, and the route draw over it). There is no known layer id: "on" means those layers are present and "off" removes them, through the same `setStyle` diff as a scheme switch, so a scheme switch keeps the state. When `trackerMap.terrainUrl` is null the layers are dropped at load and the toggle is hidden, with no probe and no request. The hillshade paint (exaggeration, shadow, highlight, and accent colours) is the theme's. The viewer's choice is kept through the site's storage helper (`src/lib/storage.ts`) under `wmsfo.routeMap.terrain` (`on` or `off`; absent means on) and restores on the next mount. So the terrain view defaults on: where the toggle is available (the switch on, a terrain file on the map, and terrain layers in the theme) a viewer with no remembered choice gets the hillshade, and a viewer who turned it off keeps it off. The tracker's own Terrain and Road pair is remembered as `mapType` in `wmsfo.tracker.settings` and synced with the account (8.5, 7.7), default terrain: each surface keeps its own toggle.

**Layer options.** The site has no style builder: the basemap is the theme's, and the two seeds live in the API contracts fixtures (`contracts/fixtures/themes/`), which are the one cross-repo fidelity check (`tests/unit/mapHost/themeStyle.test.ts` runs the `light` body through `themeStyle`). The host builds each style in one pass (`src/mapHost/handle.ts`): the theme's body through `themeStyle.ts` (the sources, the glyphs, the sprite, the terrain layers dropped without a terrain file), the place filter of `places.ts` on the marked layers, the terrain layers taken out while the terrain view is off, and then `src/mapHost/routeLayers.ts` appended: GeoJSON sources and layers for the path, the marks, the end circle, the arrows, the time labels, and the viewpoint dots, added above the theme's last layer and rebuilt through the same `setStyle` diff, with every colour from the theme's `overlay` and `chrome` (the line and the time label dots in `routeColor` at `routeOpacity`, the arrows in `arrowColor`, the marks in `chrome.bg` ringed in the route colour, the end circle in `chrome.text` ringed in `chrome.bg`, the label text in `timeLabelFg` on a `timeLabelBg` halo, the viewpoint dots in `chrome.fg` ringed in `chrome.bg`; the seeds' palettes are exactly the former route palette, so nothing is restyled). Its options are `{ arrows?: boolean; arrowScale?: number; routeWidthScale?: number; labelScale?: number; labelMinZoom?: number; timeLabels?: { lat: number; lng: number; label: string }[]; viewpoints?: { lat: number; lng: number; label: string; badge?: boolean }[] }`. `arrows` adds a line placed symbol layer (`route-arrows`) over the route line that repeats an arrowhead every 140 px, turned along the line direction and tinted in `overlay.arrowColor` through `icon-color`; the icon is the SDF image `makeRouteArrowImage()` returns, which the host adds under the exported `ROUTE_ARROW_ICON` name from MapLibre's missing image resolver (`setMissingStyleImageResolver`, which MapLibre awaits before drawing the tile that asked; a `styleimagemissing` listener runs too late for it), so it survives every `setStyle` diff and needs no sprite. `arrowScale` (default 1; values at or under 0 read as 1) multiplies the arrow layer's `icon-size` and `symbol-spacing` by the same factor, so larger arrowheads sit further apart; nothing else reads it. `routeWidthScale` (default 1; values at or under 0 read as 1) multiplies the route line's `line-width` at each zoom stop (3 px at zoom 8 and 5 px at zoom 14 at a scale of 1); the line has no casing, so nothing else reads it. `timeLabels` adds, for each entry, a dot a little larger than the 5 minute marks (`route-time-label-dots`) and its ready made `label` beside it (`route-time-labels`): Noto Sans Medium at a full size of 20 px on the zoom curve of Label sizes below, in `overlay.timeLabelFg` with a 3 px halo in `overlay.timeLabelBg`, placed by MapLibre's collision handling so no two labels overlap. The module never formats a time. The host passes `timeLabels` (the Time labels of the Timeline above), `arrows`, `arrowScale`, `routeWidthScale`, and `labelScale` (Display settings below), and `viewpoints` from the site settings (POI kinds and viewpoints below). The admin panel's poster studio draws its own overlay from the same theme rows and maps; nothing in the site serves it.

**Display settings.** Five display values shape the site's route map: the time label interval (`timeLabelIntervalMinutes`: 0, 5, 10, 15, or 30), `arrows` (a boolean), `arrowSize` (`small`, `medium`, `large`, `xlarge`), `routeWidth` (`thin`, `normal`, `thick`, `xthick`), and `labelSize` (`small`, `medium`, `large`), the `display` block of the site-wide config (Config above). Each value resolves on its own: the config's value, else the default (15, true, `medium`, `normal`, `medium`); a value that is absent, null, or outside its contract set takes the default. `src/content/sections/RoutePreview/routeMapConfig.ts` holds the resolution and one table (`DISPLAY_SCALES`) turning the named sizes into the style's scales:

| Name | Scale | Name | Scale |
| --- | --- | --- | --- |
| `arrowSize: small` | 0.75 | `routeWidth: thin` | 0.75 |
| `arrowSize: medium` | 1 | `routeWidth: normal` | 1 |
| `arrowSize: large` | 1.5 | `routeWidth: thick` | 1.5 |
| `arrowSize: xlarge` | 2 | `routeWidth: xthick` | 2 |
| `labelSize: small` | 0.8 | `labelSize: large` | 1.3 |
| `labelSize: medium` | 1 | | |

The interval replaces the fixed 15 of the Time labels above (the interior multiples only rule still holds, and 0 removes the labels); `arrows` becomes `routeLayers`' `arrows`, the arrow size's scale its `arrowScale`, the route width's scale its `routeWidthScale`, and the label size's scale its `labelScale` (Label sizes below). A change of any of them rebuilds the style through the same `setStyle` diff.

**Label sizes.** The time labels and the viewpoint names, with the dots under them, grow with the zoom so they stay light over the whole route and read fully at street level. `routeLayers` multiplies each of those four sizes (the time label text, 20 px at full size; the viewpoint text, 14 px; the time label dot, 3.5 px at zoom 8 to 4.5 px at zoom 14; the viewpoint dot, 2.5 px to 3.5 px) by a zoom factor that is two thirds at zoom 12 and under, the fitted view of a valley route in the card, rises linearly to 1 at zoom 16, street level, and stays 1 above it (`LABEL_CURVE` in `routeLayers.ts`), so nothing jumps as the map zooms. Each size is one `interpolate` `linear` `zoom` expression over the zooms of the curve and of the dot's own stops. The option `labelScale` (default 1; values at or under 0 read as 1) multiplies every one of those sizes at every zoom, and the site passes the scale of the config's `labelSize` (0.8, 1, or 1.3; absent means `medium`, 1).

**Map detail.** The basemap's own label layers (places, roads, POIs) are the theme's: which of them exist, and from what zoom, is decided in the style file, not by the site. The site touches only the layers the theme marks with `"metadata": { "wmsfo:places": true }` (POI kinds and viewpoints below).

**POI kinds and viewpoints.** The section passes `settings.places.routeMap.kinds` as the place filter and the plain viewpoints of `settings.landmarks` (neither an icon that resolves nor a description; the others are badges, Viewpoint icons and descriptions below) with each `name` as the `label` of `routeLayers`' `viewpoints` (Config above); without them it passes neither, and the fullscreen, terrain, and time label behaviour above is unchanged. The place filter is the host's (8.10): the route map's kinds are Protomaps `kind` values already (contracts 57, up to 100 of them, the editor's own list) and pass to it as they are, becoming a filter on every layer the theme marks `wmsfo:places`; an absent or empty list hides those layers, so the route map shows no places unless the settings name some, and a theme with no marked layer shows none whatever the list. `viewpoints` adds, for each entry, a dot (`route-landmark-dots`, 2.5 to 3.5 px at full size in the chrome's `fg`, ringed 1 px in the chrome's `bg`) and its `label` beside it (`route-landmarks`, Noto Sans Medium at a full size of 14 px, smaller than the 20 px time labels at every zoom, both on the zoom curve of Label sizes above, in the same `timeLabelFg` on `timeLabelBg` pair with the same 3 px halo), both over the end markers and under the time label layers, drawn at every zoom from the `route-landmarks` source. Collision handling stays on, so a crowded viewpoint label is dropped rather than overlapping, and a time label wins over a viewpoint.

**Viewpoint icons and descriptions.** A viewpoint may carry an `icon` (the shared `Icon` reference) and a `description` (up to 300 characters), both from the site settings (Config above). The route map uses the tracker's viewpoint badges and popover (8.5, `createViewpointBadges` in `src/map/viewpointsOverlay.ts`) on MapLibre and on Google alike, with the same look and the same behaviour. The section passes the whole list as `viewpointBadges`, each icon kept only when it resolves against the bundle (an icon that does not resolve counts as no icon) and each entry flagged `badge` when it has an icon or a description, and `mountIcon`, which draws an icon through the site's `Icon` primitive (7.3) in its own React root: a library icon inline, a media icon through an image element with its dark version or invert rule. A `badge` viewpoint stands the tracker's element on its point (on MapLibre in a `Marker` centred on the point, on Google in an `OverlayView` on the overlay mouse target pane) and is left out of the style's viewpoints: the 28 px round badge on the glass recipe holding the icon at 18 px, or the 8 px accent dot without one, with the name beside it in the map's label style. A viewpoint with neither is a plain viewpoint and is drawn by the style exactly as above, with no element. The badge is a button labelled "About <name>" (`copy.map.routeMap.viewpoint`) with `aria-haspopup="dialog"` and `aria-expanded`; a click opens the viewpoint's popover above the badge, and a click on a plain viewpoint's style dot opens its popover above the dot (Names at a distance below). The popover is the tracker's: a `role="dialog"` panel labelled by its heading (the name), with a close button ("Close", `copy.map.routeMap.closeViewpoint`, in the icon button recipe) that takes focus on open, the description when there is one, and under it a "Get directions" link (`copy.map.routeMap.directions`), a plain `<a>` in the small outline button recipe (`src/ui/Button.module.css`) with `target="_blank"` and `rel="noopener"`, so it works without script once the popover is open. On an Apple touch device (an iPhone, iPad, or iPod user agent, or a Macintosh one with more than one touch point, which is how iPadOS reports itself) it points at `https://maps.apple.com/?daddr=<lat>,<lng>`, and everywhere else at `https://www.google.com/maps/dir/?api=1&destination=<lat>,<lng>`, with the viewpoint's own coordinates (`src/lib/directions.ts`). It is navigation, not a fetch, so the CSP needs neither host. The popover lives in the map frame (the host container's parent, whose box is the canvas's box, so the map's container pixels are its pixels): its bottom centre sits 22 px above the point's container pixel, placed again on every MapLibre `move` and on every Google draw and `bounds_changed`, and it is kept 8 px inside the frame's width. One popover is open at a time; it closes from its close button, Escape (both return focus to the badge), a press anywhere outside the popover and the open badge, or that badge again. An Escape the popover closes is marked handled, so a fullscreen map stays fullscreen; the next Escape leaves fullscreen as before. The badge names follow the zoom as on the tracker (`setNames`: `data-name="hidden"` below zoom 12 with the tooltip above the badge on a hover device, `data-name="shown"` at or above it), set at mount and on every zoom; the badges stand at every zoom, since the tracker's zoom 10 floor and its toggle are the tracker's own. The badges and an open popover are removed with the map; a changed viewpoint list replaces them and a list that draws the same badges keeps them.

**Names at a distance.** The section passes `labelMinZoom={10}` to the map (`MapHost` passes it through to the host's option of the same name, re-applied on every update). `routeLayers`' `labelMinZoom?: number` option, when set, gives the two text layers (`route-landmarks` and `route-time-labels`) that `minzoom`, so the viewpoint names and the time label text hide below zoom 10, the whole route in the card; the dot layers (`route-landmark-dots`, `route-time-label-dots`) never carry a `minzoom` and stay at every zoom. Without the option no layer gains a `minzoom`. The map handle binds MapLibre events on the two dot layers by layer id (`map.on("mouseenter", "route-landmark-dots", ...)` and the same for the time label dots), so the listeners survive every `setStyle` diff. While `map.getZoom()` is below `labelMinZoom`, a pointer entering a dot shows a `Popup` (`closeButton: false`, `closeOnClick: false`, `offset: 10`, `className: "route-map-tip"`, styled in `maplibre.css` on the glass recipe in small sans text) with the feature's `label` at the feature's point and the pointer cursor; leaving the dot removes it. A click on a time dot below that zoom (a tap on a touch screen) shows the same popup for 2.5 s. A click on a viewpoint dot, at any zoom, opens the popover of the `viewpointBadges` entry at the feature's coordinates, above that point, so every viewpoint opens a popover: a plain viewpoint's holds the name, the close button, and the directions link, with no description paragraph. The handle stamps the map container with `data-names="hidden"` or `data-names="shown"` by the same rule, at mount and on every `zoom` event. A badge viewpoint, which has no style dot, shows its hidden name as the tracker's tooltip above its badge (8.5).

**Route mode on Google.** When the renderer choice lands on Google (no `routeView.map`, no enabled MapLibre theme, no WebGL 2, or a runtime fallback) the section renders the same host with `renderer="google"`, and the host draws the same options with Google primitives instead of MapLibre: it imports `loadMaps` and `src/map/routeMode.ts` from the `map` chunk through `import()` (the three attempts of 8.1 with doubling backoff from one second included) and builds the map through `mountGoogleRoute(libs, container, options)`, whose handle has the same `update`, `refit`, and `destroy` and stamps the same `data-names`, so the section does not know the renderer. The path is a geodesic `Polyline` in `overlay.routeColor` at `routeOpacity`, 4 px wide times the route width scale; `arrows` adds `FORWARD_OPEN_ARROW` symbols on it tinted `overlay.arrowColor`, repeated every 140 px at a symbol scale of 2.5, both times the arrow scale; the timeline marks are small circle symbols filled in `chrome.bg` and stroked in the route colour; each time label is a dot in the route colour titled with its text (the native tooltip) and a label marker beside it (the elapsed text in `timeLabelFg` on a `timeLabelBg` pill at `timeLabelOpacity`, 14 px times the label scale); each plain viewpoint is a dot in `chrome.fg` ringed in `chrome.bg` and a name marker in the same pair at 12 px times the label scale, and a click on its dot or its name opens its popover above the point; the viewpoint badges and the popover are the ones of MapLibre (Viewpoint icons and descriptions above), each badge in an `OverlayView` centred on its point and the popover placed through the projection of an empty probe `OverlayView`. The label and name markers are on the map only at `labelMinZoom` and above. The start marker flag stands on the first point in an `OverlayView` anchored at its bottom centre, and the end is a circle filled in `chrome.text` ringed in `chrome.bg`. The terrain toggle switches `mapTypeId` between `terrain` and `roadmap`, shows whenever `controls.terrain` allows it, and keeps its choice under `wmsfo.routeMap.terrain` like the MapLibre one; the fullscreen control is unchanged. The map takes the bounds of 8.2 (the restriction to `routeView.bbox` and the fitted minimum zoom, recomputed on resize) and the options of 8.2 otherwise, with `styles` as `poiStyles(theme style, { kinds: places.routeMap.kinds })` (absent hides every kind); the camera fits the path's bounds with the same padding on mount, on every resize, and on a new path, clamped to the box only when the path leaves it. The style is the snapshot's enabled Google theme carrying the default flag for the page's appearance (the first enabled Google theme when none carries it), its body through `getStyle()`, re-resolved on every scheme change and applied to the same map through `map.setOptions({ styles })`. Google needs no theme: with no enabled Google theme (no event at all, or an event that enables none) the map draws in the built-in `GOOGLE_DEFAULT_THEME` (`src/map/themes`, key `google-default`): Google's own roadmap (an empty style array) under the overlay and chrome palettes of the seeded `standard` theme, kept as data in `src/map/themes/googleDefault.json`, in both appearances. Hillshade colouring and the pattern layers of a MapLibre theme have no Google equivalent and are simply absent, the same as on the tracker. It costs one Google map load per route page view for the viewers who land there.

**Fallbacks**, in order: `routeMap` null or a path with fewer than two points renders the heading and `emptyText` (nothing when `emptyText` is empty), never a picture; a MapLibre failure (the chunks, the style body, the glyphs, or the tiles failing before the first complete render, MapLibre's first `idle`, or a lost WebGL context) tears the host down and rebuilds the same view on Google with a `map_renderer_fallback` event (8.1); a Google load failure then renders the heading and `emptyText`. A failure logs one `console.warn` and swaps the frame for the heading and `emptyText`, so no card is ever left blank; a tile that fails after the first complete render (a blip while panning) leaves the map up.

### 8.10 The MapLibre tracker

`src/mapHost/` is one MapLibre host for the route preview and the tracker, in the `tracker-maplibre` chunk with its MapLibre modules in the `routemap` chunk (section 18), behind the controller interface of 8.3. It owns the map, the theme style, bounds, terrain, fullscreen, and the layer modules. Two modes, each on both renderers:

| Piece | Route mode (`route_preview`, 8.9) | Live mode (`map` section, `maplibre` renderer) |
|---|---|---|
| Style | The snapshot's enabled MapLibre theme carrying the default flag for the page's appearance, re-resolved on every `<html data-theme>` change; no theme picker, no chrome rebinding, the site's tokens as before | The viewer's theme (8.4), never changed by a scheme change; the chrome rebinding of 8.4 |
| Path, arrows, time labels | From `routeMap` and `routeMapConfig.display`: the path, one mark per `timeline` entry, labels at the configured interval (`routeLayers`) | The flight history overlay of 8.5, the same module, drawn from the same config |
| Pins | Viewpoints from `settings.landmarks`, with the popover and directions link (`pins`) | The same list, the same module |
| Place filter | `settings.places.routeMap.kinds` | `settings.places.tracker.kinds` |
| Controls | North-up while the map is turned (8.9); fullscreen and terrain per `routeMapConfig.controls`; the terrain toggle remembered under `wmsfo.routeMap.terrain`, on unless off | Menu, follow, recenter, zoom, north-up while the map is turned, location, and the Terrain and Road pair in the menu (7.6): default terrain, remembered as `mapType` in `wmsfo.tracker.settings` (8.5) |
| Markers | The start marker flag and the end circle; nothing moves | Santa (the circle under the hat gliding upright with the heading arc of 8.7, the camera following by the rule of 8.3: one 300 ms `easeTo` when he leaves the central box, at most two a second, never per frame), user location |
| Bounds | Fit to the path; `routeView.bbox` as the pan limit and the minimum zoom (8.2) | The event box (8.2); the first view the event's start view, or the box fitted without one |

**Live mode.** `Map.tsx` makes the renderer choice (8.1) and passes it to `MapView`; on `maplibre`, `MapView` loads `createMaplibreController` (`src/mapHost/maplibreController.ts`, in the `routemap` chunk, which `Map.tsx` reaches through `import()` of the host and its `loadMaplibreController`, itself an `import()`) and the starting theme's body in parallel and builds it in place of the Google controller, never loading Google; on `google` it builds the Google controller exactly as before. Everything in 7.6 is unchanged, because the pills, the menu, the gauge, and the tally read the store and the controller interface, never the map; the chrome rebinding of 8.4 is the same, and the picker offers the enabled themes of the active renderer. The map takes `maxBounds` and the fitted minimum zoom from `trackerBbox` (`mapBounds` in `themeStyle.ts`, the least zoom recomputed when the container resizes) and the map row's `maxZoom`. The first view is the event's start view (`startView`, from `snapshot.event.trackerStartView`; 8.2): its `center` and its `zoom`, the zoom raised to the least zoom when the box forces a larger one; without one the box is fitted (the constructor's `bounds`). A fix in hand at mount does not change it: the controller takes no fix at build, and once the first fix plays a follow pan moves to Santa at the start zoom when he stands outside the central box (8.3). The `map` section's `defaultCenter` and `defaultZoom` are not read. The style is the viewer's theme body through `themeStyle.ts`, the place filter of `places.ts` on its marked layers (`settings.places.tracker.kinds` expanded through `protomapsKinds`; while that key is absent the theme's own places layers stay as they are), the theme's terrain layers out while the map type is `roadmap`, and above it the overlays from `routeLayers.ts`; every change is one `setStyle` with `diff: true`. The Santa marker is an HTML `Marker` anchored `center`, so the circle's centre is on the displayed position, holding the same element as on Google (`createSantaPinElement`, 8.7: the circle under the hat and the heading arc) with the same `signalLost` filter on its body only, removed while waiting for a fix (8.7), placed by the Santa motion's frames through `setLngLat` with MapLibre's own whole pixel placement, the default rotation alignment, and no `setRotation`, so the body stays upright while the frames turn its heading arc and `setTheme` recolours the circle's fill and ring and the arc (`santaMarkerColors`); a fix outside the box stands it on the edge and the follow pan goes there. Follow on MapLibre is the rule of 8.3: `map.project` gives the container pixel, `easeTo` with `duration: 300` and the centre only is the one pan (the bearing untouched), and a one-pointer drag past 4 px, a wheel, or a double tap on the container, a gesture drag that moves the centre more than 12 px from where it began (`DRAG_SLOP_PX`: `dragstart` with an `originalEvent` remembers the centre, each `drag` measures it through `map.project`), or a `zoomstart` with an `originalEvent` turns it off and `stop`s a running follow pan; a two-finger twist alone (`rotatestart`, the touches the container sees while two or more pointers are down) keeps it. The map is built with `dragRotate: false` and touch rotation on, so a twist turns it: every `rotate` and `rotateend` applies the last heading to the arc again at `map.getBearing()` (8.7) and reports the bearing through `onBearingChange`, and `resetNorth` eases it back to 0 over 300 ms. The flight history overlay is one GeoJSON source (`flight-history`) with a line, an arrow symbol, and a time label symbol layer (`flightHistoryLayers`) under the same step and interval tables as 8.5, redrawn when the debounced zoom (150 ms) changes the tables; `fitHistory` and `recenter` clamp to the box. The viewpoints are HTML `Marker`s holding the same badges and popover as on Google (`createViewpointBadges` in `viewpointsOverlay.ts`), shown from zoom 10 while the toggle is on, rebuilt only when the list says something new. The user location is an HTML marker (a 16 px circle in `overlay.userColor`, pulsing) and a dotted GeoJSON line to Santa (`userLineLayers`), Santa's end on the box edge when he is outside it, with the distance measured between the true positions (`src/mapHost/userLocation.ts`). While the viewer is outside the box (`UserLocationState.outside`, 8.6) the outside dot sits 20 px inside the viewport edge on the line toward the true position (`map.project`, `clampToViewport`, `map.unproject`) and follows pan, zoom, and resize: on every `move` and `resize` the marker takes `setLngLat` and the `user-line` source `setData`, with no style rebuild, and `onLineChange` restyles only when the line appears or disappears or Santa moves. While the clamp moves the dot a chevron child element (`data-testid="user-location-chevron"`) points toward the true position, and the controller passes `fade` to `userLineLayers`, which gives the source `lineMetrics: true` and the layer a `line-gradient` from the route colour at `routeOpacity` up to 60 percent of the length down to 15 percent of that opacity at the dot; inside the box there is no viewport clamp, no chevron, and no gradient. The Terrain and Road pair in the menu calls `setMapType`, `"terrain"` putting the theme's terrain layers in and `"roadmap"` taking them out, default terrain, the choice remembered as `mapType` in `wmsfo.tracker.settings` and synced with the account (8.5, 7.7). A style error before the first `idle`, or a lost context not restored within 5 s, reports to `MapView`, which falls back (Runtime fallback below); `destroy` removes the map, its markers, and its timers, and every method is a no-op after it. Terrain and appearance stay per-surface behaviours, as the table says.

**Sources.** A MapLibre theme declares sources named `basemap` (`vector`) and, optionally, `terrain` (`raster-dem`), with no URL; the API refuses a style with one. The host (`themeStyle.ts`) injects `pmtiles://<trackerMap.tilesUrl>` into `basemap` and `pmtiles://<trackerMap.terrainUrl>` into `terrain` at load, sets `glyphs` to the CDN glyph template (`<cdn>/basemap/glyphs/{fontstack}/{range}.pbf`; the fonts do not depend on the box) and `sprite` to the theme's `spriteUrl` (absent when null), the same values the API writes into the stored body, and gives the map `maxBounds` and the fitted minimum zoom from `trackerBbox` (8.2) with the map row's `minZoom` and `maxZoom` as the tile range. Theme and map are independent: any theme renders on any map. When `trackerMap.terrainUrl` is null every layer whose `source` is `terrain` is removed before the style is set and the terrain control is hidden; the host never probes an archive. The worker is the bundled `maplibre-gl-worker-*.js` and the `pmtiles://` protocol is registered once per page, as the route map always did.

**Places.** The place filter of 8.2 applies here as a layer filter on Protomaps `kind` values: `places.ts` takes the list and sets `["all", <the layer's own filter, when it has one>, ["in", ["get", "kind"], ["literal", kinds]]]` on every layer whose `metadata` carries `"wmsfo:places": true` (the layer's own filter stays, so a seed's zoom rule still holds; the host remembers each marked layer's original filter and rebuilds from it on every change); a null or empty list hides those layers (`visibility: "none"`), and a theme with no marked layer shows no places whatever the list. The route map passes `settings.places.routeMap.kinds` as they are, Protomaps kinds already (8.9); the tracker passes `settings.places.tracker.kinds`, the nine kinds of `POI_KINDS` (`poiStyles.ts`), expanded first through `protomapsKinds` and its `PLACE_KINDS` table in `places.ts` (7.6). The Google renderer keeps `poiStyles` wrapping the theme's array, as before.

**Runtime fallback.** As 8.1: a `webglcontextlost` without `webglcontextrestored` within 5 s (`watchContext` in `handle.ts`, `CONTEXT_RESTORE_MS`), a failed MapLibre chunk, or a style load failure (the body fetch, a body that is not a MapLibre style, or MapLibre's `error` before its first `idle`) removes the map and hands the container to the Google controller with the event's Google themes, the viewer's stored key kept when a Google theme has it and the default of 8.4 resolved otherwise (`resolveInitialTheme` for `google`); `reportRendererFallback` (`src/map/renderer.ts`) sends one `map_renderer_fallback` event per surface per page with `surface` and `reason`. On the tracker `MapView` does it once per mount: the Map section answers the Google theme, switches its picker and chrome to the Google themes, and the store subscription, the toggles, the flight history, the viewpoints, the place filter, the map type, and the user location carry over through the interface (a location that was on is enabled on the new controller); a Google failure after that ends in the "map unavailable" panel after the usual retries. The route preview rebuilds the same view in route mode on Google (8.9), the host reporting the MapLibre reason through `onFail`; a Google failure after that renders `emptyText`. Route mode on Google is drawn by the host in the same `tracker-maplibre` chunk, so after a failed chunk on the route page the fallback event is sent and the section renders `emptyText`.

---

## 9. Leaderboard

```ts
type LeaderboardProps = { cookieTypes: Snapshot["cookieTypes"]; tally: LiveObject["cookieTally"]; variant: "panel" | "full" };

export function rankCookieTypes(cookieTypes, tally) {
  return cookieTypes
    .map(t => ({ ...t, count: tally[String(t.id)] ?? 0 }))
    .sort((a, b) => b.count - a.count || a.sort - b.sort || a.id - b.id);
}
```

- One row per `snapshot.cookieTypes[]` entry, a four column grid: the rank (`data-testid="leaderboard-rank"`, mono tabular, `--text-dim`, rank 1 in `--accent` bold), the tie bracket column (6 px, below), the type's `icon` through the `Icon` primitive with `alt=""` (a neutral placeholder circle when `icon` is null or unresolvable), then one text cell holding the `name` and, right after it, the count in parentheses through `formatCount`, `Chocolate chip (1.2k)` (`data-testid="leaderboard-count"`, mono tabular). The name takes an ellipsis when the row is narrow; the count is `flex: none` and never truncates. Types with zero cookies show `(0)`.
- The icon column and the icon are 40 px from 641 px up and 32 px at 640 px and below, the section card's breakpoint; the placeholder takes the same sizes. `Icon` sizes through inline styles, so the size reaches its `size` prop from `useMediaQuery("(min-width: 641px)", true)` in `src/lib/useMediaQuery.ts` (wide where there is no `matchMedia`).
- The `full` variant draws a bar to the leader under the text cell (grid column 4), its width the count over the leader's count; the rank and the bracket span the bar's row too.
- **Ties.** `tiesOf(ranked, shown)` beside `rankCookieTypes` gives each row its rank, `ranked`, `tied`, `place`, and `span`. Equal counts share one rank and the next rank skips (147, 147, 147, 145 rank 1, 1, 1, 4); in `rankCookieTypes` order equal counts are always adjacent, and their order among themselves stays `sort`, then `id`. A type with 0 cookies is unranked: no rank shown, never tied, never the leader, so a new event's zeros read as nothing yet rather than a tie for 1st. Each tied row draws its piece of a bracket in `--accent` that joins the run (`data-tie` `first`, `middle`, `last`; `solo` when not tied): a top cap on the first row, a straight line through the middle rows, a bottom cap on the last, each piece running the row's full height and across the gap to the next row. The rank number shows once, on the run's first row, centred on the whole run (`--tie-span` rows); the run's other rows keep the number for screen readers only, and every tied row reads `copy.cookies.tiedFor(rank)` ("tied for 1st", `ordinal` in `src/copy/copy.ts`) after its name, hidden. Where the panel's top five cuts a run, the last row shown leaves the bracket open (`data-cut`). The same `tiesOf` drives the cookie dialog's leaderboard views (10) and the live screen's tally (7.6).
- Renders nothing when `cookieTypes` is empty or `snapshot` is null.
- Counts update whenever a live object is applied, and the rows re-rank on that render; the section does not animate a change of order, the rows simply take their new places.
- `variant: "panel"` (top five visible, expand for all) and `variant: "full"` wherever a `leaderboard` section asks for them, `full` on the ended page in the starter content. `data.emptyText` renders when there are no types.
- The live screen does not use the panel variant: its cookie tally is the bare `CookieTally` column of 7.6, ranked by the same `rankCookieTypes`, with no animation. It has no total row: the total of every type sits beside the leave-a-cookie glyph in the tally's count style, outside the ranking, and still shown while the column is collapsed (7.6).
- The cookie dialog's leaderboard views (signed out, every cookie left, cookies closed while open) list the types by the same `rankCookieTypes`, re-ranked live, with the rank and the tie bracket on each row and every cookie tied for the lead tinted (10).

---

## 10. Cookie control

Rendered by the `cookie_control` section; the live screen opens the same dialog from its leave-a-cookie glyph (7.6). Outside `live.eventStatusId === 3` the section renders `data.closedCopy` and nothing else. While `snapshot.cookieLimitPerPerson === 0` cookies are closed: during status 3 the section renders its heading and `data.copy` with `copy.cookies.closed` ("Cookies are closed for now", `data-testid="cookie-control-closed"`) in place of its button, signed in or not, the live screen hides its leave-a-cookie glyph and the cookie total beside it (7.6), and the dialog never opens, so no `GET /me/cookies` is sent. The leaderboard and the live tally are unchanged. A dialog already open when the limit turns 0 shows the same copy (`data-testid="cookie-dialog-closed"`) above the live leaderboard rows (below) with a Close button on its next render and sends nothing more. Signed out: `data.signedOutCopy` and a sign-in button using the auth sign-in action with `returnTo` the current path. Signed in: a button opening the cookie dialog, a native `<dialog>` opened with `showModal` so it is centred in the viewport on every screen, the live screen included, over a dimmed backdrop; it closes on Close, on Escape, and on a tap outside it (not while a submission is running). Every control in it composes the shared button, field, and dialog recipes in `src/ui`.

**Order of the rows.** The dialog lists the types by `rankCookieTypes(cookieTypes, tally)` of section 9 (winner first; ties by `sort`, then `id`), in one of two ways:

- *Leaderboard views*, ranked live: the rows re-rank on every render from the current `live.cookieTally`, so a new live object reorders them while the dialog is open. There are three: signed out (below); signed in with `remaining` 0, whether `GET /me/cookies` already said 0 or the visitor's own submit just took it there; and cookies closed while the dialog is open. Each row starts with its rank (`data-testid="cookie-row-rank"`, mono tabular, `--text-dim`) and the 6 px tie bracket column before the icon, under the tie rules of section 9 (shared ranks, one number centred on a run, the bracket across its rows, unranked zeros, the hidden "tied for" words); every row ranked 1 with cookies, the leader or each cookie tied for the lead, takes the `--accent-soft` background with its rank in `--accent` bold. When the order changes the rows slide to their new places: `CookieRows` records each row's top in a `useLayoutEffect` after every order change, and on the next one sets each moved row to `translateY` from its old top to its new one, then transitions `transform` over 300 ms ease back to its place. A row's bracket piece is keyed by its place in a run, so when a tie forms or breaks the new piece fades in over the same 300 ms while the rows land. No package is involved, and like every animation on the site it runs whatever `prefers-reduced-motion` says (17).
- *The picking view* (signed in, ready, `remaining` above 0), ranked once per open: when the ready state first arrives in this open, the dialog takes `rankCookieTypes` and holds that id order in component state (set once, during the render that first sees the ready state), and the stepper rows keep it for the rest of the open, while the live tally changes the counts under the names and after a submit that leaves `remaining` above 0. A type in the current list the held order does not know goes at the end in rank order; a held id no longer in the list is skipped. The picking view shows no rank numbers and no leader tint and never moves a row, so a row never jumps away under the visitor's finger. The dialog unmounts on close, so the next open ranks afresh.

Flow:

1. On open: `GET /me/cookies` once. Render how many the visitor has left for Santa so far, `limit` minus `remaining`, out of `limit` in the heading row (`copy.cookies.left`, `data-testid="cookie-remaining"`): having given all ten it reads "10 of 10 left". It used to count the unused ones, so the same visitor read "0 of 10 left", and since "left" is the past tense of this dialog's own verb that looked like none had been left at all. The number counts up as cookies are left; the picking logic still works from `remaining`, one row per `snapshot.cookieTypes` entry (icon, then the name with the running tally under it, then a stepper: fewer, count, more), in the held order above. The note field is switched off for now (a note only travels with cookies, so after the last cookie it could be typed but never sent; the block is commented out in `CookieControl.tsx` to be reworked). Once `remaining` is 0, on load or after a submit or a `cookie_limit_reached` refusal, the dialog shows the all-left leaderboard view: the ranked rows with no steppers, then the thanks confirmation when there is one, then `copy.cookies.limitReached` ("You have left all your cookies for this year", `data-testid="cookie-all-left"`, `role="status"`) as the last line of the scroll area, and a single Close button (no Leave button); the heading row keeps its "N of M left". The tally is `live.cookieTally` for that type through `formatCount` (`data-testid="cookie-row-tally"`, in the dim mono with a visually hidden "left so far"), so a visitor sees how many of each cookie Santa has been left while choosing their own; it sits under the name rather than beside it because beside it the name lost its width and truncated on a 375 px phone. The stepper buttons are 36 px icon buttons written out in `CookieControl.module.css` rather than composed from the text-button recipe: composing it put `.btn`'s `padding: 0.4rem 1rem` after the override in the sheet, so the glyph was laid out in 36 px minus two 1 rem sides, a 4 px wide sliver, and the plus and the minus read as specks whatever size or colour they were given. The button carries its own `--line` border (the quiet fill is a few points off the panel in the dark scheme, so it did not read as a button either), sizes its glyph in CSS (`.stepBtn svg`, 20 px) so it never depends on the padding again, and draws it at a 2.5 stroke in `--text-bright`. A disabled stepper keeps full opacity and dims to `--text-dim` on a transparent fill instead of taking the shared 0.5 wash: disabled is the common state here, every plus once the visitor has none left and every minus at zero, and a dialog of 0.5 buttons read as a dialog of empty circles. The list itself is `flex: none`, so the dialog's scroll area scrolls rather than squashing it: as a shrinking flex child with `overflow: hidden` for its rounded corners it clipped its last row, cutting the last cookie in half on a short phone with no way to reach it (max 140 characters, counter shown). The visitor picks any mix of types; the more buttons disable once the picks reach `remaining`. Notes are never displayed anywhere on the site.
2. Submit ("Leave N cookies", disabled while nothing is picked and while a request is in flight; not rendered once `remaining === 0`): one `POST /cookies { items: [ { cookieTypeId, count } ], note }` carrying the whole pick, one entry per type with a count above zero, in type order. `note` is sent as `null` when empty (always, while the note field is off), and the same note goes on every cookie of the pick. One request per submit whatever the count; the site never posts cookies one at a time.
3. `201`: `remaining` is set from the response, the picks and the note clear, and a confirmation names `left`. The leaderboard changes when the next live object carries the new tally; the control does not touch the store.

| Response | Handling |
|---|---|
| `409 cookie_limit_reached` | Nothing was stored. `remaining` is set from `details.remaining` (0 when absent) and the picks clear; at 0 the dialog switches to the all-left view ending in "You have left all your cookies for this year" with Close alone, otherwise the copy asks for a smaller pick and the visitor picks again |
| `409 no_live_event` | Close the sheet, `pollNow()`; the screen switch follows the live object |
| `404 not_found` | Nothing was stored. The picks for the types in `details.cookieTypeIds` are dropped (every pick when the list is absent), the picker refreshes from the current snapshot, and the copy asks to pick again |
| `401 unauthenticated` | Attempt a silent renew; on failure show the sign-in link |
| `429 rate_limited` | The picks are kept; submit is disabled for `details.retryAfterSeconds` seconds with a countdown, then the visitor submits again |
| `400 validation_failed` | Show the note field error from `details.fields.note` |
| Network or `5xx` | Generic retry copy; `message` from the error body is never shown |

`GET /me/cookies` runs once per open of the sheet (a live poll never refetches it); the site keeps no cookie state between opens beyond what the last response said.

**Signed out in the dialog.** The dialog can open for a visitor who is not signed in (the live screen's glyph shows to everyone). While `auth.status` is `unknown` it shows its loading state. Once `auth.status` is known and not `signedIn` it renders the dialog chrome with "Sign in to leave cookies" as a tinted notice (`.signInNotice`, `data-testid="cookie-dialog-signed-out"`) above the cookie list as a live leaderboard (ranked on every render, rank numbers, the leader tinted, rows sliding to a new order; see Order of the rows), and two buttons: Close, and Sign in, which closes the dialog and calls the auth sign-in action with `returnTo` the current path and search, so under the takeover the auth dialog opens over the tracker (11.5). The list is one component, `CookieRows`, shared by both bodies: the icon, the name, and the running tally under it. The picking view passes its stepper as the row's trailing element and the leaderboard views pass none and set `ranked` and `animate`, so a visitor who cannot leave cookies yet still sees what there is to leave and how many of each Santa has, and the missing steppers with the notice above them are what say they have to sign in. `GET /me/cookies` is still not called until the visitor is signed in; signed in, the dialog is the flow above.

---

## 11. Accounts

The site never shows a Cognito page. Sign-up, confirmation, sign-in, and password reset are the site's own pages, themed like everything else, and talk to the people pool through the Cognito Identity Provider API with `amazon-cognito-identity-js` (SRP, so the password never leaves the browser in clear). No hosted UI, no redirect, no callback route.

### 11.1 The Cognito wrapper

```ts
// src/auth/cognito.ts (import()ed on demand; the auth chunk)
import { CognitoUserPool, CognitoUser, AuthenticationDetails, CognitoUserAttribute, CognitoRefreshToken } from "amazon-cognito-identity-js";
const pool = new CognitoUserPool({ UserPoolId: env.COGNITO_USER_POOL_ID, ClientId: env.COGNITO_CLIENT_ID, Storage: sessionStore });
export const cognito = {
  signUp(email, password): Promise<void>,                 // pool.signUp with the email attribute; UsernameExistsException maps to "already registered"
  confirm(email, code): Promise<void>,                    // CognitoUser.confirmRegistration
  resendCode(email): Promise<void>,                       // CognitoUser.resendConfirmationCode
  signIn(email, password): Promise<Tokens>,               // authenticateUser (USER_SRP_AUTH); UserNotConfirmedException routes to /auth/confirm
  forgot(email): Promise<void>,                           // CognitoUser.forgotPassword
  reset(email, code, password): Promise<void>,            // CognitoUser.confirmPassword
  refresh(): Promise<Tokens>,                             // CognitoUser.refreshSession with the stored refresh token
  revoke(): Promise<void>,                                // RevokeToken on the refresh token, best effort
};
type Tokens = { idToken: string; accessToken: string; refreshToken: string; email: string; sub: string; idExpiresAt: number };
```

`sessionStore` is the library's storage interface over `localStorage` (through `lib/storage.ts`, guarded), so a person who signs in before the event is still signed in on event night (refresh token 30 days on `wmsfo-site`). `session.ts` holds `Tokens`, exposes `getIdToken()` (below), `current()`, `set(tokens, reason)`, `restore()`, `clear()`, and `subscribe(listener)`. Only the ID token is ever sent anywhere, and only to `VITE_API_BASE_URL`. The only Cognito host the site contacts is `COGNITO_IDP_URL` (section 3); it is in the CSP `connect-src`.

Error mapping (never the SDK's message): `UserNotFoundException` and `NotAuthorizedException` on sign-in both read "Wrong email or password" (no account enumeration); `UserNotConfirmedException` sends the visitor to `/auth/confirm?email=` with a line that the account needs confirming; `UsernameExistsException` on sign-up reads "That email already has an account" with a sign-in link; `CodeMismatchException` and `ExpiredCodeException` name the code; `InvalidPasswordException` shows the pool's password rule (8 characters minimum, `copy.auth.signUp.invalidPassword`, "Password must be at least 8 characters"); `UserLambdaValidationException` on sign-up (a Pre sign-up trigger refused the address; Cognito's message carries the trigger's text after "PreSignUp failed with error") reads "This address cannot create an account here." (`copy.auth.signUp.blocked`) when that message contains "cannot sign up" (the block list's refusal, "This address cannot sign up here.") and otherwise "Sign-up on this site is by invitation. Ask the operator to add your address." (`copy.auth.signUp.byInvitation`, the dev gate's refusal), the message only matched and never shown, and on sign-in it is the generic line; `LimitExceededException` and `TooManyRequestsException` read "Too many attempts, wait a minute"; anything else is the generic line with a retry.

### 11.2 The pages

Five routes (section 4), every one a single centred form card on the site's shell (the frost recipe, the shared `src/ui` button and field recipes, labels in mono uppercase, errors in `--err`, a 44 px submit), each with the site name above and a line of links below (sign in, create account, forgot password, home) so a visitor never dead-ends:

| Page | Fields | On success |
|---|---|---|
| `/auth/sign-up` | email, password, confirm password (client checks: valid address shape, 8 characters minimum, both passwords equal, "Password must be at least 8 characters"), and the alerts box (below) | `cognito.signUp`, the alerts intent stored when the box is checked, then navigate to `/auth/confirm?email=<email>&returnTo=` with the line "We emailed you a code" |
| `/auth/confirm` | the six-digit code (`inputmode="numeric"`, `autocomplete="one-time-code"`), a Resend link (`resendCode`, disabled 30 s after each send) | `confirm`, then `signIn` is not possible without the password, so the page shows "Your account is ready" (`copy.auth.confirm.confirmed`; the alerts verify page of 13.2 reads "Your alerts are on", so the two pages read differently) and a Sign in button that keeps `returnTo`; when the visitor arrived here straight from sign-up in the same tab the page still holds the password in memory and signs in directly, awaits `completePendingSubscribe(email)` (below), and lands on `returnTo` |
| `/auth/sign-in` | email, password, a "Keep me signed in" note (always on; the refresh token is stored regardless) | `signIn`, store tokens, `AuthProvider` becomes `signedIn`, await `completePendingSubscribe(email)` (below), navigate to `returnTo` |
| `/auth/forgot` | email | `forgot`, navigate to `/auth/reset?email=` with "We emailed you a code" (the same copy whether or not the account exists) |
| `/auth/reset` | code, new password (8 characters minimum, as on sign-up), confirm | `reset`, then "Password changed" with a Sign in button |

**Alerts at sign-up.** Under the confirm-password field the sign-up form carries a checkbox in the field recipe's checkbox row (`.check` and `.checkInput` in `src/ui/Field.module.css`: the box beside its label, the accent colour and the inputs' focus ring), labelled `copy.auth.signUp.alerts` ("Email me when Santa is scheduled and when he lifts off", `data-testid="auth-sign-up-alerts"`), checked by default, and not rendered while `snapshot.subscriptionsOpen` is false (the rule of the alerts section, 13.1). After `cognito.signUp` succeeds and the held password is set, a checked box stores the intent through `setPendingSubscribe(address)` of `src/alerts/pendingSubscribe.ts` (the storage key of 7.7); an unchecked box clears any intent. The intent completes in `completePendingSubscribe(email)`, which runs after the confirm page's direct sign-in and after a hand sign-in on `/auth/sign-in` (so a visitor who lost the held password to a reload, a new tab, or the mail app opening one still gets the subscription asked for), never at boot restore or on a token refresh. When the stored address equals the signed-in email it calls `POST /me/subscriptions` with it: on `201` or `200` the subscription flag of 7.7 is written from the row (`flagFromRow`; the account's own verified address comes back verified at once, so the flag is `active` and no email is sent) and the intent is cleared; on `409 already_subscribed` the intent is cleared and one `GET /me` writes the flag from its `subscription`, as the alerts section does; on `409 address_taken`, `409 subscriptions_closed`, or a `400` the intent is cleared and nothing more happens; on a network failure (or any other failure) the intent stays for the next sign-in. A stored address that is not the signed-in email is left alone. It never throws and costs at most the one `POST` and, after `already_subscribed`, the one `GET`. The flag reaches `SubscriptionProvider` through `onFlagChange` (7.7). A visitor who left the box unchecked subscribes later from the alerts section exactly as before.

**Sign-ups closed.** While `snapshot.signUpsOpen === false` the `/auth/sign-up` route renders the auth card with its title, `copy.auth.closed` ("Sign-ups are closed for now", `data-testid="auth-sign-ups-closed"`), and a Sign in link keeping `returnTo` (`data-testid="auth-sign-ups-closed-sign-in"`) in place of the form, with Home as the only link below, and the sign-up links on the sign-in and forgot-password pages are not rendered. Sign-in, confirm, and reset are unchanged. Cognito enforces the switch on its side; the site only stops offering it.

**A blocked account.** A sign-up from a blocked address is refused by the Pre sign-up trigger and reads `copy.auth.signUp.blocked` (11.1). An account blocked after it was created is refused by the API (`403 blocked`, 11.4): the session ends and `/auth/sign-in` shows `copy.auth.blocked` ("This account cannot use the site.", `data-testid="auth-blocked"`, in the card's notice style above the fields) once, the next visit to the page not showing it again. When that refusal comes on the first request after a hand sign-in (the sign-up alerts intent's `POST`), the page stays put with the notice instead of navigating to `returnTo`.

Every form disables its submit while a request is in flight, announces errors with `aria-describedby`, trims the email and lowercases it, and never echoes the password. The pages are route-level `lazy()` in the `auth` chunk; the chunk also loads at boot when `localStorage` holds a session (a synchronous key check in `main.tsx`) so the signed-in state hydrates without a click.

### 11.3 Auth state for React

```ts
type AuthState =
  | { status: "unknown" }                             // chunk loading or hydrating
  | { status: "signedOut" }
  | { status: "signedIn"; email: string; expired: boolean };
```

`AuthProvider` subscribes to `session` changes and reads the stored session back at mount through `session.restore()` (loading the chunk only when a session is stored), and exposes `useAuth()` with the state plus `signIn(returnTo)` (navigates to `/auth/sign-in?returnTo=`) and `signOut()`. Every public page works in `signedOut`; nothing blocks on `unknown` except the alerts page content and the cookie control, which render their signed-out variants until `signedIn` arrives. The signed-in `email` is the id token's `email` claim; the alerts page shows it as the account and prefills its form with it, and the subscription flag (7.7) records it as the flag's `account`. Sign-out: `cognito.revoke()` best effort, `session.clear()`, state `signedOut` (which clears the subscription flag), stay on the current page. **Change reasons.** `session` tells its listeners why it changed: `"signIn"` (the sign-in page and the confirm page store tokens through `session.set`), `"refresh"` (`getIdToken` and the 401 retry store refreshed tokens through `session.set(tokens, "refresh")`), `"restore"` (the stored session read back at boot by `session.restore()`), or `"clear"` (sign-out, refresh failure). `SubscriptionProvider` acts on `"signIn"` only among these: a sign-in triggers the one `GET /me` of 6.1 step 4 at once; a restored session at boot reads through step 4 (b) after the first live object instead.

### 11.4 Bearer for API calls

```ts
export async function getIdToken(): Promise<string> {
  const s = session.current();
  if (!s) throw new SignInRequired();
  if (s.idExpiresAt - Date.now() < 60_000) { try { await cognito.refresh(); } catch { session.clear(); throw new SignInRequired(); } }
  return session.current()!.idToken;
}
```

Re-read before every call; never cached by the API client. A `401` from the API triggers one refresh and one retry, then `SignInRequired`: a failed refresh clears the session (`refreshNow`), and a second `401` on the retry clears it too, so a token whose user the API no longer knows (`401 unknown_user`) ends cleanly with no special case. A `403` whose body code is `blocked` (the API's answer to a blocked address, on its first request; contracts 89) makes no refresh and no retry: `session.block()` clears the session (change reason `"clear"`) and records the `blocked` notice (`session.notice()`, read once with `session.takeNotice()`, dropped by the next sign-in), and the call throws `SignInRequired` with `reason: "blocked"`. Callers take their sign-in path as for any `SignInRequired` (`surfaceFor` answers `unauthenticated` with the `copy.auth.blocked` line), and `AuthProvider`, seeing a clear with the notice pending while the current path is not an `/auth/` route, navigates to `/auth/sign-in?returnTo=` the current path and search, so a refusal from a background call (`GET /me`, `PUT /me/preferences`) lands on the same card (over the tracker while the takeover is on, 11.5). Any other `403` is an ordinary `ApiRequestError`.

### 11.5 Auth on the live screen

While the takeover is on (7.6) the five auth routes render their form card inside a centred dialog surface over the tracker (`ui/TakeoverSurface`: fixed over the map with the dialog backdrop, shared by the auth card and the status card of 7.1, which renders there for `/alerts/verify`, `/alerts/unsubscribe`, and `/preview` while live), so the person who taps Sign in in the cookie dialog signs in without leaving the map and lands back on it with the leave-a-cookie glyph ready. The tracker menu's account button (7.6) is the second way in: signed out, it closes the menu and opens the same sign-in card with the tracker as `returnTo`, and the card's links reach create an account, confirm, and reset in the same dialog; signed in, it signs out in place. Off the takeover they are ordinary pages.

---

## 12. API client

```ts
// src/api/client.ts
export type ApiError = { code: string; message: string; details: Record<string, unknown> | null; requestId: string };
export class ApiRequestError extends Error { constructor(public status: number, public body: ApiError | null, public retryAfterSeconds: number | null) { super(body?.code ?? `http_${status}`); } }
export class SignInRequired extends Error {}

export async function api<T>(path: string, opts: { method: "GET" | "POST" | "PUT" | "DELETE"; body?: unknown; auth: boolean; timeoutMs?: number }): Promise<T> {
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (opts.auth) headers["Authorization"] = `Bearer ${await getIdToken()}`;
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), opts.timeoutMs ?? 15000);
  try {
    const res = await fetch(`${env.API_BASE_URL}${path}`, { method: opts.method, headers, credentials: "omit",
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body), signal: ctl.signal });
    if (res.status === 204) return undefined as T;
    const json = res.headers.get("content-type")?.includes("application/json") ? await res.json() : null;
    if (!res.ok) {
      const ra = res.headers.get("Retry-After");
      throw new ApiRequestError(res.status, json, ra ? Number(ra) : (json?.details?.retryAfterSeconds ?? null));
    }
    return json as T;
  } finally { clearTimeout(t); }
}
```

Paths are bare (`/cookies`, `/me/subscriptions`), appended to `VITE_API_BASE_URL`. On a bearer call a `401` refreshes once and retries once and a `403 blocked` ends the session at once (11.4); both surface as `SignInRequired`. Clients switch on `body.code`; `body.message` is never rendered. `src/api/errors.ts` maps every code the site can meet to copy in `copy/copy.ts`; unknown codes map to a generic line. Request and response types come from `contracts/generated/openapi.ts`.

Endpoints the site calls, and nothing else:

| Call | Auth | Used by |
|---|---|---|
| `GET /me` | bearer | `SubscriptionProvider` (`getMe`; the answer is `{ subscription, seenUpToId, preferences }`), once on a sign-in during the page load and once per signed-in page load after the first live object, with or without a flag (6.1 step 4); the alerts form once after a `409 already_subscribed` (13.1) |
| `PUT /me/seen` | bearer | `AlertsProvider` (`putSeenUpTo`), once each time opening the bell advances the read marker for a signed-in visitor whose flag is the signed-in account (7.7); answers `204` |
| `PUT /me/preferences` | bearer | `src/account/preferences.ts` (`putPreferences` of `src/api/preferences.ts`, the whole `{ theme, tracker }` object): one per burst of theme or tracker changes, 1 s after the last, while signed in; once on the `GET /me` answer when the server has no preferences and the browser holds a choice (6.1 step 4, 7.7); answers `204`, a failure ignored |
| `POST /me/subscriptions` | bearer | Alerts page |
| `POST /me/subscriptions/{id}/resend-verification` | bearer | Alerts page |
| `DELETE /me/subscriptions/{id}` | bearer | Alerts page |
| `GET /me/cookies` | bearer | Cookie control |
| `POST /cookies` | bearer | Cookie control |
| `POST /subscriptions/verify` | none | `/alerts/verify` |
| `POST /subscriptions/unsubscribe` | none (JSON body form) | `/alerts/unsubscribe` |
| `POST /contact` | none | Contact page; answers `202 { receivedAt }` (contracts 78), which the client reads as success like any 2xx |

There is no `GET /me/subscriptions` and no alerts fetch: the alerts are `snapshot.event.alerts` (7.7), the subscription, the read marker, and the saved preferences come from `GET /me`, and the account email is the id token's (11.3). `409 subscriptions_closed` maps to `copy.alerts.closed`. The site settings come from the content document in the snapshot, not from a call: among them `settings.headerLinks` (contracts 52, up to three `Link` values) feeds the header links of 7.7.

---

## 13. Alerts pages

### 13.1 The `alerts_signup` section (signed in)

The section makes no API call on mount; a live poll or a new snapshot re-renders it and never calls. Renders:

- **The heading.** With a subscription flag for this account (7.7), pending or active: `data.subscribedHeading`, or `copy.alerts.subscribedHeading` ("Alerts") when the field is absent or null. Without a flag, and in the signed-out variant: `data.heading`, as before (none when it is null).
- `data.copy` (the editor's explanation of what alerts are sent), then the account line from `useAuth()`'s `email` (the id token's `email` claim, 11.3).
- With a subscription flag for this account (7.7): the one subscription as a row: `address`, the state ("Pending, check your email" for `pending`, "Active" for `active`), **Resend confirmation** while pending (`POST /me/subscriptions/{id}/resend-verification`, `202`), and **Unsubscribe** (`DELETE /me/subscriptions/{id}`, `204`). There is no "Add another address": the site holds one address per account.
- Without a flag: the subscribe form: address (prefilled with the account email, editable), submit `POST /me/subscriptions { channel: "email", address }`. The site trims the address; the API lowercases it. While the field, trimmed and lowercased, equals the account email, one line above the field in the field help style reads `copy.alerts.ownAddressHint` ("Your account address needs no confirmation email.", `data-testid="alerts-own-address-hint"`): the API verifies the account's own verified address at once (contracts, `POST /me/subscriptions`), so the `201` carries `verifiedAt` and no email is sent. A person who ticked the alerts box at sign-up (11.2) arrives with the flag already written and sees the row.
- **Closed.** While `snapshot.subscriptionsOpen` is false, or after a `409 subscriptions_closed` from the form or from Resend, `copy.alerts.closed` ("New alert sign-ups are closed for now", `data-testid="alerts-closed"`) stands in place of the form, and Resend is not offered; Unsubscribe stays on an existing flag.
- **Recent alerts**: the snapshot's alerts (`snapshot.event.alerts`) as in the dialog of 7.7, newest first: `createdAt` in the viewer's timezone, the event name from `snapshot.event.name`, the `subject`, the alert's `message` under it when non-null (body text at full length in `--text-dim`, one step quieter than the subject, line breaks kept through `white-space: pre-line`; nothing when null; an `event_message` alert whose `message` is non-null shows the message alone in the subject's place and tone, `.alertsSignupSentMessageLead`, as in the dialog), and a small kind label (`alertKindLabel` in `src/alerts/alertKind.ts`: the contract's `kind` `"event_message"` reads "update", `"event_status"` and any other kind read "status"); "No alerts yet" when the list is empty. Nothing here is a form.

| Response | Handling |
|---|---|
| `201` with `verifiedAt` null | Flag written as `pending`; the row shows Pending; copy says a confirmation email is on its way |
| `201` with `verifiedAt` set | Flag written as `active` (the account's own address, verified at once, or a re-activation); the row shows Active and the notice says "You are subscribed." |
| `200` (pending re-POST) | Flag written as `pending`; the row offers Resend |
| `202` (resend) | Flag rewritten with its state unchanged; copy says the confirmation was resent |
| `204` (unsubscribe) | Flag cleared; the form returns |
| `409 address_taken` | Field error: that address is attached to a different account; no flag |
| `409 already_subscribed` | One `GET /me`; the flag is written from its `subscription`, the row replaces the form, and the notice says "You are already subscribed." When `subscription` is null or the call fails: field error, already receiving alerts at that address; no flag |
| `409 already_verified` (resend) | Flag rewritten as `active`; the row is Active |
| `409 subscriptions_closed` | `copy.alerts.closed` in place of the form; no flag written |
| `400 validation_failed` | Field error from `details.fields.address` |
| `429 rate_limited` | Disable the form for `retryAfterSeconds` |
| `SignInRequired` | Render the signed-out variant |

Signed out: `data.signedOutCopy` and a sign-in link with `returnTo` the current path.

### 13.2 `/alerts/verify?token=wsv_...`

Every state renders on the status card (7.1). On mount, read `token`; when absent or not matching `^wsv_[A-Za-z0-9_-]{43}$` render "This link is not valid" (question icon, a Home link to `/`, `role="alert"`). Otherwise `POST /subscriptions/verify { token }` immediately; while it runs the card shows the bell and "Confirming your alerts" (`role="status"`).

| Response | Renders |
|---|---|
| `200 { verifiedAt }` | Bell, "Your alerts are on", "We will email you when Santa is scheduled and when he lifts off.", a Home link to `/` (idempotent for an already verified row); a pending subscription flag (7.7) becomes `active` |
| `404 not_found` | Question icon, "This link has expired or is not valid", a Home link to `/`, `role="alert"` |
| `400` or other | Same as `404` |
| Network | Question icon, "Could not reach the server", a Retry button, `role="alert"` |

### 13.3 `/alerts/unsubscribe?token=wsu_...`

Same shape with `^wsu_[A-Za-z0-9_-]{43}$` and the envelope icon; `POST /subscriptions/unsubscribe { token }` (JSON body) on mount. A malformed or absent token renders "This link is not valid" with a Home link; while the request runs the card shows "Processing" (`role="status"`).

| Response | Renders |
|---|---|
| `204` | Envelope, "You are unsubscribed", "We will not email you again.", a Home link to `/`; the subscription flag (7.7) is cleared |
| `404 not_found` or other | Question icon, "This link has expired or is not valid", a Home link to `/`, `role="alert"` |
| Network | Question icon, "Could not reach the server", a Retry button, `role="alert"` |

Both landing pages post on load: one click from the email is the whole action.

---

## 14. The `contact_form` section

`data.heading` and `data.copy` above the form; `data.successText` after a `202`. Form fields and client-side limits mirror the API: `name` 1 to 100, `email` 3 to 254 and a valid address shape, `message` 1 to 2000 (counter shown). Submit is enabled only when all three pass; whitespace is trimmed before the checks.

`POST /contact { name, email, message }`.

| Response | Handling |
|---|---|
| `202 { receivedAt }` | Clear the form, show `data.successText` |
| `400 validation_failed` | Field errors from `details.fields` |
| `429 rate_limited` | Disable submit for `retryAfterSeconds`, copy says to try later |
| Network or `5xx` | Keep the entered text, show a retry line |

Below the form: a mailto link for `settings.contactEmail` when set. Under `presentation.align` `center` the 560 px box sits in the middle of its card or content box and the Send button centres (7.2). Social links are whatever the editor put in the page or the footer.

---

## 15. Sponsor carousel

`SponsorCarousel` (the `sponsor_carousel` section and the live screen's overlay): starts at a uniformly random sponsor when the first non-empty `snapshot.sponsors` arrives, then plays snapshot order from there (pinned sponsors first in their pinned order, then largest gift first; never shuffled), shows one sponsor at a time for its `lingerMs`, wraps around, pauses while the document is hidden. A tap on the sponsor opens a small centred `<dialog>` with the logo, the name, one 44 px icon link per address the sponsor has (the website with the library `globe` icon, Facebook with `facebook`, Instagram with `instagram`, in that order, each opening in a new tab, the label as its accessible name and title, `data-testid` `sponsor-website`, `sponsor-facebook`, `sponsor-instagram`), and a Close button; the dialog closes on Close, on Escape, and on a tap outside it. Nothing in the carousel links to a sponsors page. `data.variant` is `card` (the section: the logo with the sponsor's name centred under it, then a centred row of short bars; no linger line) or `tile` (the live screen: the legacy tracker's bare logo tile, 70 px tall and at most 180 px wide on the glass surface, the name as text when there is no logo). A snapshot change keeps the current index when the sponsor at it is unchanged, else restarts at the first; the random start applies only to the first non-empty list. Input is every sponsor in `snapshot.sponsors`; a sponsor without a logo shows its name as text. Logos render through `Media` with `sizes` fixed at the section's `logoWidth` (480 for the overlay), and in the `card` variant the rendered logo box is a fixed size per breakpoint whatever `logoWidth` says (below; the live tile keeps the legacy 70 px height whatever the setting). The 480 px source covers the largest box (300 px) at 1.5x density.

The `card` variant with two or more sponsors has controls; the `tile` variant has none. At every width the slide row is a three-column grid (`44px 1fr 44px`, gap 12 px below 761 px and 16 px from it) with a Previous and a Next icon button (the icon button recipe, chevron glyphs, labelled by `copy.sponsors.previous` and `copy.sponsors.next`) either side of the slide; there is no swipe, and a tap on the slide opens the dialog. Under the slide an `<ol>` of bar buttons (18 by 4 px in `var(--line)`, the current one 28 px in `var(--accent)` with `aria-current="true"`, each labelled by its sponsor's name) jumps to a sponsor. Left and Right on the focused slide step back and forward. Any manual step (an arrow, a bar, a key) shows that sponsor and pauses the auto-advance for 30 s, restarted by each further manual step; after it the advance resumes from the shown sponsor with its own `lingerMs`. The advance also waits while the document is hidden. The card's slide is one fixed height per breakpoint whatever the sponsor, so stepping through sponsors never moves the page: the logo box is a fixed size the image fits inside (`object-fit: contain`, never cropped or stretched), the name is one line (24 px, ellipsis) 8 px under it, and the slide's height is the box plus 8 plus 24 px, with the arrows centred on the slide row:

| Viewport | Logo box (width x height) | Slide height |
|---|---|---|
| below 761 px | 112 x 112 px | 144 px |
| 761 px to 1099 px | 240 x 160 px | 192 px |
| from 1100 px | 300 x 200 px | 232 px |

The box is never wider than the slide. A sponsor without a logo shows its name centred in the same box. The dialog's logo is at most 140 px tall below 761 px and 200 px from 761 px. A filled `logoWidth` only picks the image size the browser fetches.

There are no fixed pages: about, sponsors, route, donate, contact, and alerts are ordinary pages in the starter content, built from the sections above, and editors change or replace them at will.


---

## 16. Analytics

```ts
// src/lib/analytics.ts
export function initAnalytics(): boolean {
  if (!env.ANALYTICS_ID || !env.ANALYTICS_ORIGINS.includes(window.location.origin)) return false;
  const s = document.createElement("script");
  s.async = true; s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(env.ANALYTICS_ID)}`;
  document.head.appendChild(s);
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  window.gtag("js", new Date());
  window.gtag("config", env.ANALYTICS_ID, { send_page_view: false });
  return true;
}
```

Enabled only when `settings.analyticsEnabled` is true in the current bundle (checked when the first snapshot is held; a later publish that turns it off stops page views at the next navigation), both `VITE_ANALYTICS_ID` and `VITE_ANALYTICS_ORIGINS` are set, and the page origin is in the list; both are set in the Production environment of each Vercel project only (the dev site with the dev property's id and its own origin, the production site with the production property's id and its origin), so preview deployments, PR previews, and local runs send nothing. `Shell` calls `usePageViews()`, so every route runs the gate and sends one `page_view` per navigation. Beyond the page view, three events go through `sendEvent(name, params)` behind the same gate, so none of them measures anything on a preview deployment or locally:

| Event | Sent when | Params |
|---|---|---|
| `map_error` | the map fails to load or throws (8.1) | `map_error_source` (`load` or `render`), `map_error_reason` (the error's description from `describeError`, at most 160 characters) |
| `map_renderer` | once per page, when a surface picks its renderer (8.1) | `surface` (`route` or `live`), `renderer` (`maplibre` or `google`), `reason` (`ok`, `no_map`, `no_theme`, `webgl2_unavailable`) |
| `map_renderer_fallback` | a MapLibre surface falls back to Google at runtime (8.1) | `surface`, `reason` (`context_lost`, `chunk_failed`, `style_failed`) |

Nothing else is carried. No user identifier, email, or location is ever sent.

---

## 17. Motion

The site ignores the `prefers-reduced-motion` preference by decision: every animation runs whatever the machine asks. The snow draws whenever it is on, the ornaments sway, the user marker pulses, MapLibre `panTo` and `fitBounds` animate, the Santa marker moves every frame while a fix plays and its heading arc turns the short way with a 300 ms transition (8.7), along the map while a twist turns it, and the north-up buttons ease the map back to north over 300 ms (7.6, 8.9), and the follow camera catches up with short eased pans, at most two a second and never per frame (8.3), with every overlay on whole pixels, and the menu panel, the alerts bell, the messages pill, the gauges, the funds ring, and the carousels all move. No stylesheet carries a reduced-motion media rule.

```ts
// src/lib/motion.ts
export function prefersReducedMotion(): boolean { return false; }
export function useReducedMotion(): boolean { return false; }
```

Both helpers return false and read no media query. Components that branch on motion call `useReducedMotion()`, so `src/lib/motion.ts` is the one place to restore the preference.

---

## 18. Performance budget and code splitting

Chunks (`build.rollupOptions.output.codeSplitting.groups`, 21.1):

| Chunk | Contents | Loaded when | Gzipped budget |
|---|---|---|---|
| `index` | React, router, store, shell, the page renderer, every section and block component except the map (`route_preview` adds only its choice and its `emptyText` fallback to it; MapLibre is in `routemap`) | First paint | 130 KB |
| `signalr` | `@microsoft/signalr` | After the first live object is applied (startup step 3) | 45 KB |
| `map` | `src/map/**`: the renderer choice and the WebGL 2 probe, the theme loader, the Google loader and controller; `@googlemaps/js-api-loader` | A `map` section mounts, or a `route_preview` mounts with a route map (the choice runs there too, and route mode on Google needs the controller) | 50 KB (Google's own script excluded) |
| `tracker-maplibre` | `src/mapHost/**` but the modules in `routemap`: the host (`MapHost.tsx`) with both of its branches, the controls, and the loader of the MapLibre controller | A `route_preview` section mounts with a route map, or a `map` section mounts with the `maplibre` renderer (8.1) | 60 KB |
| `routemap` | `maplibre-gl` and `pmtiles` (styles are data, so `@protomaps/basemaps` left the site), and the host modules that import them at run time: `handle.ts`, `maplibreController.ts`, `userLocation.ts`, `places.ts`, `routeLayers.ts`, `themeStyle.ts`, and `maplibre.css` (its `.maplibregl-map` rule sets no `position`: the host's own rule positions the element, and this sheet loads after the host's, so a position here would override it and collapse the host) | `tracker-maplibre` runs its `maplibre` branch (8.9, 8.10) | 250 KB (measured 240 KB brotli with the host's MapLibre modules inside it) |
| `maplibre-gl-worker` | MapLibre's worker, bundled by Vite as a separate file | A MapLibre map starts | 130 KB (measured 119 KB brotli) |
| `auth` | `amazon-cognito-identity-js`, `cognito.ts`, the five auth pages | An `/auth/*` route, a sign-in click, or a stored session at boot | 60 KB |
| `alerts` | The two token landing pages | Route mounts | 15 KB |
| CSS | all | First paint | 25 KB |

Budgets are enforced in CI with `size-limit` (`package.json` `"size-limit"` entries per chunk pattern); a failed budget fails the build.

**Import rule.** `routemap` is imported only by `tracker-maplibre`, through `import()` on the `maplibre` branch alone: nothing the host's Google branch runs imports `maplibre-gl`, `pmtiles`, or the handle statically (type-only imports aside), and the Map section reaches the MapLibre controller through the host's `loadMaplibreController`. `tracker-maplibre` is reached from the index chunk (where the route preview lives) through `import()` alone and by the Map section chunk; `map` is imported by both of those, and by `routemap` only where `tracker-maplibre` imports it too (the controller draws the shared overlays), and itself references neither `routemap` nor `tracker-maplibre`. So MapLibre is downloaded only on the `maplibre` branch and Google only on the `google` branch or after a fallback; a viewer never downloads both unless they fall back. The index chunk reaches every one of them through `import()` alone and carries none of MapLibre. `tests/unit/map/chunk.test.ts` and `tests/unit/mapHost/chunk.test.ts` encode exactly this rule against the built `dist/` (22.1).

Targets on a mid-range Android over 4G: LCP under 2.5 s on every non-live screen, map interactive under 4 s after the switch to the live screen, no long task over 200 ms on a fix.

Other rules:

- `index.html` carries `<link rel="preconnect" href="%VITE_CDN_BASE_URL%" crossorigin>` and a `modulepreload` for `index`.
- Every image goes through the `Media` primitive with `srcset` and `sizes`, so a phone downloads the 480 px variant; every `<img>` has `loading="lazy"` and `decoding="async"` except a hero background and the first carousel logo.
- Flight history redraws on zoom are debounced (150 ms); time-label markers are created once per redraw, not per point.
- The store publishes one state object per applied live object; components select fields, so a fix re-renders the data row and the live indicator and nothing else.
- No polyfills for browsers without WebSockets, `fetch`, or `AbortController`; `browserslist` is "defaults, not dead".

**iOS rendering budget.** Safari on iOS pays for compositing and paint far more than for script, so the decorative layers and the translucent surfaces follow these rules on every platform:

- A decorative canvas (snow) sizes its backing store at a device pixel ratio of at most 2 (`decorativeDpr` in `src/lib/decorativeLoop.ts`); a DPR 3 phone draws the same flakes at two thirds of the linear resolution, which is not visible at that flake size. At DPR 2 and under nothing changes.
- A decorative `requestAnimationFrame` loop runs through `startDecorativeLoop`: it paints its first frame at once, then runs only while `document.visibilityState` is not `hidden` and an `IntersectionObserver` reports the layer on screen, and resumes on the next frame when both hold again. Without `IntersectionObserver` the layer counts as on screen.
- No stylesheet or inline style uses `backdrop-filter`: translucent surfaces (the frost glass, the map glass, the icon buttons, the live screen's sponsor tile) are pre-blended fills of `--panel` at 90 to 94 percent. A sweep test fails on any `backdrop-filter` under `src/`. The card fill is a `color-mix` of the fill token and needs no filter.
- The fixed decorative layers (the ornaments layer and the snow canvas) are their own compositor layers (`transform: translateZ(0)`) with `contain: strict`, so page scroll and navigation never repaint them; the lights contain their own paint. `will-change` is not used on them.
- Touch listeners on the shell and the nav (the outside press that closes a menu) are registered `{ passive: true }`, as is the snow canvas's resize listener; none of them cancels the event.
- The frost halo (a static `filter: blur(12px)` on a pseudo-element) stays: it does not animate, and its cost on iOS is not measured. It is the first thing to replace with a pre-blended gradient if a profile shows it repainting during scroll.

---

## 19. Error and offline behaviour

| Situation | Behaviour |
|---|---|
| Live object or first snapshot never arrives | Loading page with retries forever (nothing for 300 ms, then the status card with the turning snowflake, then "Still trying to reach the server" after 15 s, 7.1); nothing else can render because the pages are in the snapshot |
| Unknown section or block kind in the document | Renders nothing, logged once per kind; the rest of the page renders |
| Media or icon id not in the bundle | Renders nothing (an empty box with alt text for media), logged once per id |
| Preview token rejected | "This preview link has expired" (on the status card at `/preview` with no token, 7.8); the panel mints a new one |
| `schemaVersion !== 1` on any object | `ReloadPrompt` covers the app on the status card (7.1): the sparkles icon, "A fresh update is ready", one line of copy, and a Reload button calling `location.reload()`; the loop stops applying objects |
| Poll failures | Store unchanged; after three consecutive failures the `updatesPaused` banner shows "Updates paused, retrying"; it clears on the next success |
| `navigator.onLine === false` | Same banner immediately |
| Hub never connects or keeps dropping | Live indicator shows "Polling" (and "Offline" once polls stop landing too); polling tightens while live; no banner |
| Snapshot fetch failing | Old snapshot keeps rendering; the page still switches on the live object; small "refreshing details" note |
| Maps script fails | "Map unavailable" panel with the reason and "Reload the page" (8.1); everything else on the live screen works |
| Geolocation error | Prompt reopens on the instructions section; distance chip hidden |
| API call fails | Inline copy per code (sections 10, 13, 14); never the server's `message` |
| Signed-in session the API no longer accepts | `401` (an expired token, or `unknown_user` for an account the API no longer knows): one refresh and one retry, then the session clears and the caller's sign-in path shows "Please sign in again." (11.4); `403 blocked`: the session clears with no refresh and the sign-in card shows "This account cannot use the site." (`copy.auth.blocked`, 11.2, 11.4) |
| Render error | Root `ErrorBoundary` renders a plain page with a Reload button; the data loop keeps running underneath |
| Unknown slug | `NotFound` on the status card (4, 7.1) |
| Site misconfigured (missing `VITE_` value) | Plain configuration error page naming the variable, before anything else runs |

Nothing retries less often than every 5 s and nothing ever gives up, matching the loop's backoff. The device clock drives every displayed duration; the site does not correct for clock skew.

---

## 20. Accessibility

- Page regions: `<header>`, `<nav aria-label="Site">`, `<main>`, and a skip link to `main`. The tracker map container is `<div role="region" aria-label="Santa tracker map">` with a visually hidden text alternative (position, speed, distance when known) updated at most every 10 s.
- Menu button: `aria-expanded`, `aria-controls`; the panel traps focus while open and closes on Escape.
- Dialogs (`LocationPrompt`, `RouteDisclaimer`, cookie sheet, the alerts and flight updates dialogs) use the native `<dialog>` element with `showModal()`, a labelled heading, and focus returned to the opener on close. Those on the shared recipe (`src/ui/Dialog.module.css`: the alerts, flight updates, and cookie dialogs) are at most 80 percent of the viewport tall (`80dvh`, with an `80vh` fallback) and never taller than the screen: the head (the title and a close X labelled by the dialog's own Close copy, `data-testid="<dialog>-close-x"`) and the action row stay put and only the content between them scrolls. They are 600 px wide on desktop; the cookie dialog composes `.dialogNarrow` and stays 440 px. Every width is capped at the viewport less 32 px. Escape and a backdrop press close them as the Close button does. Every dialog's buttons sit together at the right edge in one row (the shared `.actions`: flex, `justify-content: flex-end`, a gap, wrapping), the cancel, close, or back action first and the confirming action last, the Apple and Google convention; a dialog with one button keeps it on the right. `LocationPrompt` and `RouteDisclaimer` compose that row for their own button rows.
- Sponsor carousel controls: the Previous and Next arrows are icon buttons labelled by their copy, each bar is a `<button>` labelled by its sponsor's name with `aria-current` on the shown one, and the focused slide steps on Left and Right.
- Toggles are `<button aria-pressed>`; the theme picker is a `role="radiogroup"` with `role="radio"` items and arrow-key movement.
- Live regions: latest message and status-change announcements use `aria-live="polite"`; the live indicator is `role="status"`.
- Forms: visible labels, `aria-describedby` pointing at the field error, `aria-invalid` on failure, errors announced once.
- Images: content media use the reference's `alt` or the asset's; sponsor logos `alt={name}`; decorative icons and cookie type icons `alt=""` beside visible text; marker icons are `aria-hidden`. Editors see an alt field on every upload.
- Colour contrast of overlays (chips, time labels) meets 4.5:1 against each theme; each theme file carries the tested label colours.
- Touch targets at least 44 by 44 CSS pixels for map controls and menu items; every control is keyboard reachable, including zoom and recenter.
- Motion per section 17: every animation runs.

---

## 21. Build, Vercel, CI

### 21.1 Vite

```ts
// vite.config.ts
export default defineConfig({
  plugins: [react()],
  build: {
    target: "es2020",
    sourcemap: "hidden",
    rollupOptions: { output: { codeSplitting: { groups: [
      { name: "signalr", test: /@microsoft[\\/]signalr/, priority: 20 },
      { name: "auth", test: /amazon-cognito-identity-js|[\\/]src[\\/]auth[\\/]cognito|[\\/]src[\\/]pages[\\/]Auth[\\/]/, priority: 20 },
      { name: "theme", test: /* the shared helpers both index and map read */, priority: 30 },
      { name: "map", test: /@googlemaps[\\/]js-api-loader|[\\/]src[\\/]map[\\/]/, priority: 20 },
      { name: "alerts", test: /[\\/]src[\\/]pages[\\/]Alerts[\\/]/, priority: 20 },
      { name: "routemap", test: /[\\/]node_modules[\\/](maplibre-gl|pmtiles)[\\/]|[\\/]src[\\/]mapHost[\\/](handle|maplibreController|userLocation|places|routeLayers|themeStyle)\.ts$|[\\/]src[\\/]mapHost[\\/]maplibre\.css$/, priority: 15 },
      { name: "tracker-maplibre", test: /[\\/]src[\\/]mapHost[\\/](?!(handle|maplibreController|userLocation|places|routeLayers|themeStyle)\.ts$|maplibre\.css$)/, priority: 20 },
    ] } } },
  },
  server: { port: 5173, strictPort: true },
});
```

Each group takes the modules whose path its `test` matches (Vite's Rolldown build; a pattern on the path, so `src/mapHost/**` is one regular expression rather than a glob), and the higher priority wins where two match: `theme` pins the colour scheme, the Santa marker element (inline SVG, with no image asset), the renderer choice, and the small shared helpers so the index and map chunks import them rather than each other. `vite.config.ts` is the source of truth for the `theme` list.

The three families (IBM Plex Sans 400, 500, 600; IBM Plex Mono 400, 500; Bricolage Grotesque 600, 700) are self-hosted in the bundle through `@fontsource` (no third-party font host), so the site loads on networks that cannot reach Google. `index.html` uses Vite's `%VITE_*%` replacement for the CSP meta and preconnect, so no environment value is written into the repository. `media-src 'self' %VITE_CDN_BASE_URL%;` lets a media entry's video (7.3) load from the CDN, which `default-src 'self'` alone would block. The Cognito host is `https://cognito-idp.<region>.amazonaws.com` with the region taken from the pool id at build time (a small Vite plugin exposes it as `%COGNITO_IDP_URL%`). The map host's tiles, glyphs, sprites, and theme style bodies are all on the CDN origin, which `%VITE_CDN_BASE_URL%` already puts in `connect-src`, so no other origin is derived for them (8.10):

```html
<meta http-equiv="Content-Security-Policy" content="
  default-src 'self';
  script-src 'self' https://maps.googleapis.com https://www.googletagmanager.com;
  connect-src 'self' %VITE_CDN_BASE_URL% %VITE_API_BASE_URL% %VITE_HUB_URL% %COGNITO_IDP_URL%
              https://maps.googleapis.com https://*.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com;
  img-src 'self' data: blob: %VITE_CDN_BASE_URL% https://maps.googleapis.com https://maps.gstatic.com https://*.googleapis.com https://*.gstatic.com https://*.ggpht.com https://*.google-analytics.com https://*.googletagmanager.com;
  style-src 'self' 'unsafe-inline';
  font-src 'self';
  worker-src 'self' blob:;
  frame-src 'none'; object-src 'none'; base-uri 'self';
">
<link rel="preconnect" href="%VITE_CDN_BASE_URL%" crossorigin>
```

### 21.2 Vercel

One project. Framework preset Vite, build `npm run build`, output `dist`. Production branch `main` with `https://<site-domain>`; branch `dev` assigned the branch domain `https://<preview-site-domain>`; every other branch gets an ephemeral preview URL with the Preview environment values (those origins are not in the hub's allowed origins, so on them the hub join fails and the site runs on CDN polling alone; they are for visual review only).

Environment variables: the section 3 production set in Production; the preview set in Preview and Development.

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "framework": "vite",
  "trailingSlash": false,
  "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }],
  "headers": [
    { "source": "/assets/(.*)", "headers": [{ "key": "Cache-Control", "value": "public, max-age=31536000, immutable" }] },
    { "source": "/index.html", "headers": [{ "key": "Cache-Control", "value": "no-cache" }] },
    { "source": "/(.*)", "headers": [
      { "key": "X-Content-Type-Options", "value": "nosniff" },
      { "key": "Referrer-Policy", "value": "strict-origin-when-cross-origin" },
      { "key": "X-Frame-Options", "value": "DENY" },
      { "key": "Permissions-Policy", "value": "geolocation=(self), screen-wake-lock=(self), camera=(), microphone=(), payment=()" }
    ] }
  ]
}
```

Vercel serves files that exist before applying the rewrite, so `/assets/*` and `/favicon.svg` are never rewritten; every other path returns `index.html` and the router handles it, including the `/auth/*` pages and `/alerts/verify`.

### 21.3 GitHub Actions

`ci.yml` on every push and pull request: `npm ci`, `npm run contracts:check` (fetches `contracts/` at the commit in `CONTRACTS_SHA` from the API repository and fails on any difference), `npm run contracts:types` and fail when the generated files differ from the checked-in ones, `tsc --noEmit`, `oxlint`, `vitest run`, `vite build`, `size-limit`. Deploys are Vercel's git integration; CI deploys nothing.

`e2e.yml` on `deployment_status` success for the `dev` branch (and on manual dispatch): installs Playwright, runs `tests/e2e` against `https://<preview-site-domain>` with the `dev` environment secrets (section 22.2). Playwright runs the status walk serially in one worker; page specs run in parallel after it.

---

## 22. Tests

### 22.1 Vitest

Fixtures come from the vendored `contracts/fixtures/*.json`; schema validation of fixtures is the API repository's job, the site consumes them as-is. Fake timers (`vi.useFakeTimers`) and a stubbed `performance.now`.

| Area | Cases |
|---|---|
| `applyLive.shouldReplace` | null store; different event with greater and lesser `publishedAt`; same event lower `seq`; null `seq` after non-null; equal `seq` with equal and lesser `publishedAt`; both-null `seq` with greater `publishedAt`; higher `seq` |
| `applyLive` | `lastSeqChangeAt` set on first apply and on a `seq` change only; `snapshotUrlChanged` detection; `schemaVersion: 2` sets `schemaMismatch` and stores nothing |
| `fetchers` | `credentials: "omit"`; no query string; non-2xx throws; abort on timeout; `schemaVersion` check on the snapshot |
| `flightHistory` overlay | absent when `snapshot.event.flightHistory` is null; initial state from `data.flightHistoryDefault`; redraw on a changed `routeId`; label skipping on null `recordedAt` |
| `tokens.contrast.test` | every text token on every surface token in both palettes at or above 4.5:1; `--ok`, `--warn`, `--err` on `--panel` at or above 3:1; `--on-accent` on `--accent` at or above 4.5:1 |
| `colorScheme` | stored `light` or `dark` wins over the OS; no stored value follows the OS and its `change` events; the picker's Light and Dark store the choice; System removes the key; `subscribeChoice` fires on a persisted `setTheme` and on `clearTheme`, not on the `persist: false` override nor on `releaseTheme` |
| `trackerToggles` | the choices under one key, the content default until chosen, a blocked storage kept in memory; `readTrackerSettings` (known keys only), `replaceTrackerSettings` (the whole object, an absent key removed), `subscribeTrackerSettings` fired on each writer and silent once unsubscribed |
| `account/preferences` (fake timers, the API client mocked) | `localPreferences` for system, light, and dark and for an empty and a full tracker object, carrying `tracker.theme` only while a theme key is stored; `hasChoice` true for a tracker theme alone; `applyServerPreferences` sets the theme (null clears it), replaces the tracker object (a key absent on the server removed locally), writes `tracker.theme` to `wmsfo.tracker.theme` outside the settings object (absent removes it, a key the event does not enable kept), keeps a preview override on screen, and triggers no push; the sync pushes once 1 s after a burst of three changes with the full local object and once 1 s after a theme pick with `tracker.theme`, restarts the wait on a change during it, pushes nothing while signed out (a theme pick included), for a `setTheme(..., { persist: false })` override, or at boot, and swallows a rejected request |
| `Map`, `CookieTally`, `seasonalLayers` | a `replaceTrackerSettings` after mount changes what is rendered: the tracker menu's map type, gauge, history, time labels, and Snow; the tally open or collapsed; the live snow canvas. `Map`: a theme pick writes the stored theme key; a `writeThemeKey` after mount with an offered key calls the controller's `setTheme` and updates `data-theme-key`; a key that is not offered (another renderer's, one not enabled, or null) changes nothing; the map options carry `snapshot.event.trackerStartView` as `startView` (null when the event has none) and no `defaultCenter` or `defaultZoom` |
| `cadence` | quiet is false outside status 3; quiet on each of the three conditions; `max(1000, base / 2)`; base when not quiet |
| `loop` | startup backoff 1, 2, 3, 5, 5; timer re-armed after completion, never overlapping; `pollIntervalMs` change takes effect next arm; hidden stops polling and visible polls immediately; `online` triggers `pollNow`; failures keep the store and increment `consecutivePollFailures`; snapshot fetch on URL change with stale-result discard |
| `hub` (fake `HubConnection`) | handlers registered before `start`; `connected` only on `joined`; `reconnecting` and `disconnected` transitions; re-join and `pollNow` on `onreconnected`; `auth_expired` re-join then `pollNow`; `service_removed` retry every 5 s; denied join waits 10 s; throttled join uses the short backoff; `onclose` restarts the start loop; a second `startHub` is a no-op |
| `selectPage` | every `eventStatusId` (1, 2, 3, 4, 5, null) to its role page; an unknown id to `reload`; `reload` beats everything; `loading` before the first object or snapshot; a preview bundle wins over the snapshot; slug lookup, role slug redirect, unknown slug |
| `liveState` | live state at 29 s and 31 s; `timeReady` |
| `HomePage` (Testing Library) | applying objects in the order 1, 2, 3, 4, 5, null switches the rendered page each time without waiting for a new snapshot; time-shaped sections blank until the matching snapshot arrives |
| `registry` | every kind in `contracts/kinds.json` has a component; each renders its `defaults` and the fixture document without throwing; an unknown kind renders nothing and logs once |
| `inline/parse` | each token; nesting; unbalanced markers as text; placeholders with and without an event; the API fixture strings round-trip |
| `primitives/Media` | `srcset` from a full variant set, a partial set, and none; `sizes` per frame width; svg and gif use `src` only; missing id |
| `SectionFrame` | each width, background kind, spacing, decoration icons, anchor id |
| `nav` | home entry, hidden pages excluded, role pages excluded, extra links appended, order |
| `Leaderboard.rankCookieTypes` | zero fill; sort by count, then `sort`, then `id`; empty types renders nothing |
| `Leaderboard.tiesOf` | equal counts share a rank and the next skips (1, 1, 1, 4); places `first`, `middle`, `last`, `solo`; zeros unranked and never tied; a run's span counts only rows shown; the section, the dialog, and the tally each bracket a run, show its number once, and read "tied for" |
| `Countdown`, `EventTimes` | countdown format and hide at zero, nothing outside status 2; each field shown only when present; `airborneFor` ticks; formatting in the viewer's timezone |
| `time`, `units` | `formatElapsed`, `formatCountdown`, `mpsToMph`, feet under a mile and miles over, heading to cardinal |
| `Map` cookie total | the total beside the leave-a-cookie glyph: left of the glyph in `cookieTallyCount` like the ranked counts, `data-count` the sum with 0 shown, the hidden "cookies in all" label, updated by a tally change, present while the tally's rows are collapsed and with the tally panel off, absent with the glyph (outside status 3, at a limit of 0, while the menu is open); `CookieTally` renders no total row |
| `CookieControl` | each response row in section 10; at `cookieLimitPerPerson` 0 the closed line in place of the button, the live glyph hidden, an open dialog showing the closed line, and no `GET /me/cookies` |
| `AlertsSignup`, `VerifyPage`, `UnsubscribePage` | each response row in section 13 with the flag written or cleared per row, the `409 already_subscribed` adopt through `GET /me`; token regex gate; post on mount; no API call on mount of the alerts section; the flag's row in place of the form, and no "Add another address"; the closed copy from `snapshot.subscriptionsOpen` and from `409 subscriptions_closed`, Unsubscribe kept; the snapshot's alerts and "No alerts yet"; the heading: `subscribedHeading` with an active flag and with a pending flag, "Alerts" with a flag and no `subscribedHeading`, `heading` with no flag and when signed out |
| `AlertsBell` | shown for a signed-out visitor whenever the snapshot has an event, hidden with `event` null; the dialog from `snapshot.event.alerts` (newest first, the event name, the message, the kind label, the New markers); unread by the snapshot alert id against the read marker for every visitor, and the badge following a raise from elsewhere; opening sends `PUT /me/seen` once for a signed-in subscriber when the marker advances, nothing when it does not, nothing signed out or without a flag, a failure ignored, and the marker rises in every case |
| `seenMarker` | `read` (null when absent or unparsable, the removal of `wmsfo.alerts.seen`), `raise` only upward and its advanced answer, `subscribe` told of each advance and released |
| `SubscriptionProvider` | `GET /me` called once on a sign-in during the page load (with or without a flag) and not on a refresh; once per signed-in page load after the first live object (a restored session included, with or without a flag), never signed out, never on a route change; the flag written from `subscription` (active or pending) and cleared when it is null; the marker raised from `seenUpToId` and never lowered; SignInRequired and failures leave the flag and the marker; the clears on sign-out and on another account; a flag written through `setFlag` counts as checked; non-null `preferences` applied (a `tracker.theme` landing in the stored theme key, outside `wmsfo.tracker.settings`), the local copy pushed once with `PUT /me/preferences` when the server has none and the browser holds a choice, nothing sent when both are empty, and the flag and the marker still written |
| `api/subscriptions`, `api/preferences` | `getMe`, no `listAlerts`, no `listMySubscriptions`, and no `/me/notifications` path; `GET /me`, `PUT /me/seen { seenUpToId }`, and `PUT /me/preferences` with the whole object, each with the bearer against the contract fixtures (`me.json`, `me-seen.json`, `me-preferences.json`) |
| `SponsorGrid` | equal cards in one grid, name heading, logo box or name text, the bottom row's years line and icon links, the whole-card link rule |
| `OrnamentsLayer` | five ornaments with the setting on and the page not live, none otherwise; token classes; the ornaments sway under a matchMedia that reports reduced motion |
| `renderer` | `pickRenderer` on each combination of map, enabled MapLibre theme, and probe answer; the probe caches its answer for the page; one `map_renderer` event per page with `surface`, `renderer`, and `reason` |
| `themes` | the loader over `snapshot.trackerThemes`: the enabled list in snapshot order per renderer; `resolveInitialTheme` resolves the stored key (read through `readThemeKey`) when enabled on the active renderer, then the default flag for the appearance, then the first enabled; `readThemeKey` (null when nothing is stored, a memory copy for a blocked storage), `writeThemeKey` (null removes the key), `subscribeThemeKey` fired on each write and silent once unsubscribed; `getStyle` fetches `styleUrl` once and caches; the thumbnail resolves through the media map; no colour rule is tested here (the contrast rule is the API's, 8.4) |
| `mapController`, `maplibreController` (Google and MapLibre mocked) | every interface method on both implementations; `setTheme` awaits the body; `setMapType` puts the terrain layers in and out by `source`; bounds: `restriction` and `maxBounds` from the box, the fitted minimum zoom never below 5, `recenter` and `fitHistory` clamped; the first view: a start view opens at its centre and zoom, a null start view fits the box (`fitBounds(bbox, 0)` on Google, the constructor's `bounds` on MapLibre), a start zoom below the fitted minimum opens at the minimum (`FakeMap.fitBounds`, `FakeMlMap.fitBounds`); the place filter on the `wmsfo:places` layers, hidden on an empty list; the runtime fallback rebuilds on Google keeping the stored key; the Santa motion on both: the first fix placed at once, a second fix within the delay not yet at its target and gliding there, the marker's body never rotated, its heading arc's `data-heading` following the frame and its turn the short way, the marker placed on whole pixels (translated (-50%, -50%) on Google, anchored `center` on MapLibre), the signal-lost filter on the body only, the fill, the ring and the arc recoloured by `setTheme`, no `moveCamera` and no `jumpTo` ever; the follow rule on both: ten frames inside the central box make no camera call, a frame outside makes one pan (`panTo` on Google, `easeTo` of 300 ms with no zoom on MapLibre), two frames outside within 500 ms make one, a `wheel` or a two touch `touchstart` on the container turns Follow off and no pan follows (a running MapLibre pan `stop`ped), a pointer drag past 4 px and a `dblclick` turn it off, a `zoomstart` with an `originalEvent` turns it off and one without keeps it, `zoomBy` keeps Follow on, recenter's one pan holds the rule until `idle` or `moveend`, and `destroy` removes the container listeners; on MapLibre a `rotatestart` with an `originalEvent`, a second touch, and two-pointer movement keep Follow, a gesture drag that moves the centre 8 px keeps it and 20 px turns it off, a `zoomstart` with an `originalEvent` turns it off, `resetNorth` calls `easeTo({ bearing: 0, duration: 300 })` and keeps Follow, the follow pan carries no bearing, heading 90 at bearing 30 turns the arc 60 with `data-heading` 90 and `data-bearing` 30, a `rotate` applies the last heading again at the new bearing and fires `onBearingChange`; on Google `resetNorth` makes no camera call (`FakeMap.panTo`, `FakeOverlayView.shift` and `scale`, `FakeMlMap.easeTo`, `stop`, and `view`, the fake clock and frames of `tests/unit/map/fakeFrames.ts`) |
| `follow` | `needsPan` false at the middle and on each edge of the central box, true just past each edge and off the container, false in a container with no size; `followPanDue` at 500 ms; `watchGestures` calls back for a wheel (before a child sees it), a second touch, a double tap, and a pointer drag past 4 px once per press, not for one touch or a 4 px move, and removes its listeners; with `mapDecidesMultiTouch` it ignores a second touch and pointer movement while two pointers are down (also after one lifts) and still calls back for a one-pointer drag past 4 px, a wheel, and a double click; `isRotated` past 0.5 degrees either way |
| `viewpointsOverlay`, `santaMarker`, `routeMode` (Google mocked) | the viewpoint badges, the popover, the Santa marker, and the route mode elements take whole pixel `left` and `top` from a fractional projection |
| `santaPin`, `santaMarker` (Google mocked) | `createSantaPinElement` is a 28 px square wrapper holding the body SVG and then the heading SVG (60 px, at -16 px, centred on the circle); the body holds the circle (r 14, the fill, the ring stroked 3 px) and the hat's four shapes (the cone, the highlight, the brim, the pom) in their fixed red and white; the arc's two paths (the 5.5 px halo, then the 3.5 px colour, radius 19, `M -8.03 -17.22 A 19 19 0 0 1 8.03 -17.22`) and no id; the arc is hidden with no `data-heading` while the heading is null and shows the rounded heading, turns the short way from 350 to 10 (through 0) by rotating its SVG while the body never rotates, turns to the heading minus the bearing (heading 90 at bearing 30 turns 60, `data-heading` 90 and `data-bearing` 30), and `setColors` recolours the fill, the ring and the arc; `santaHeadingColor` is `overlay.headingColor`, else `overlay.arrowColor`, else `chrome.accent`; `santaMarkerColors` gives `chrome.bg` and `chrome.accent` for the fill and the ring, white and the heading colour for empty chrome fields; the Google marker is translated (-50%, -50%), turns the arc, never the body, filters only `santa-body` while the signal is lost, and recolours the fill, the ring and the arc on `setTheme`, the arc falling back to the arrow colour |
| `santaMotion` | with a fake clock and queued frames: steady 250 ms and 5 s fixes advance strictly every frame about 300 ms and 6 s behind and never pass the newest fix; a cadence change from 5 s to 250 ms and back moves the delay within eight fixes; a display left behind by a burst jumps to one delay behind; the first fix, a 31 s gap, a 6 km jump, a move over 250 m/s, a return from hidden, and the fix after `rest` snap; headings 350 then 10 pass through 0, 10 then 350 the other way, null headings hold the last known one; when fixes stop the marker rests exactly on the last one with no frame scheduled; `visible(false)` cancels the frames and `visible(true)` snaps to the newest |
| `QrPage` | the beacon is sent once with the tag and referrer; page, home, and forward resolutions; an absent tag goes home; a malformed tag renders NotFound and sends nothing |
| `auth/cognito` (mocked SDK) | each wrapper call maps to the SDK method; every error name in 11.1 maps to its copy (`UserLambdaValidationException` with the block's "cannot sign up" text to `copy.auth.signUp.blocked`, with the invitation text or none to `byInvitation`); sign-in stores tokens; `getIdToken` refreshes inside the last minute and throws `SignInRequired` when the refresh fails |
| Auth pages | client checks (address shape, 8 characters on sign-up and on reset, matching passwords); the sign-up alerts box checked by default, hidden while `subscriptionsOpen` is false, storing the intent only when checked and only after a successful sign-up; the confirm page's direct sign-in and a hand sign-in run `completePendingSubscribe`, the confirm page not when the password is gone; submit disabled in flight; `UserNotConfirmedException` routes to confirm with the email; confirm straight from sign-up signs in and lands on `returnTo`; forgot shows the same copy for unknown addresses; at `signUpsOpen` false the sign-up route shows the closed card and the sign-in and forgot pages carry no sign-up link; the sign-in page shows `copy.auth.blocked` once after `session.block()`, and stays put with it when the first request after a hand sign-in is refused; `AuthProvider` sends a clear with the `blocked` notice to `/auth/sign-in?returnTo=` the current path and leaves a plain sign-out on the page |
| Sign-up alerts intent | `pendingSubscribe.ts` against a mocked API client: an intent for another address or none makes no call; `201` and `200` write the flag (`active` when `verifiedAt` is set) and clear the intent; `409 already_subscribed` adopts the row through one `GET /me` and clears; `409 address_taken`, `409 subscriptions_closed`, and `400` clear and stop; a network failure keeps the intent; a value of another shape reads as none |
| `MapHost` in route mode (MapLibre and pmtiles mocked) | the style is the enabled MapLibre theme with the default flag for the appearance, light and dark at mount and a live switch that diffs the style on the same map; the sources carry `routeView.map`'s URLs and a null `terrainUrl` drops the terrain layers and the toggle; the box is `maxBounds` and the path still fits with its padding; each fallback of 8.9 (no route map, a MapLibre failure rebuilding on Google with the snapshot's Google theme or the built-in one, a Google failure) renders the heading and `emptyText` or the Google route, never an `<img>`, and logs once; with no `emptyText` the section renders nothing; the heading and disclaimer render above the map; a raw published section carrying `style: "viewer"` still mounts the map; the route line source is fed `routeMap.path`, the map fits its bounds with direct gestures (no `cooperativeGestures`), the map row's zoom range, and the OSM attribution; every config input resolves from the top-level `routeMapConfig`, else its default, and a null config renders the default map; a viewpoint from `settings.landmarks` is drawn and none from a raw config that still carries `landmarks`; display, controls, viewpoints, and POI kinds in the section data, or a route map block in the site settings, change nothing; the four display values reach the layers through the scale table (an interval of 0 removes the time labels); icon and description viewpoints stand the tracker's badge, the popover opens on a badge click and on a style dot click above its point in the map frame and closes by every documented path, and plain viewpoints stay unchanged; the section draws with `event` null from the top-level `routeMap`, renders `emptyText` with `routeMap` null, and hands the host `routeView.bbox` as its pan limit and `routeView.map` as its tiles (`RoutePreview.test.tsx`, on the vendored snapshot fixture); the built chunks follow the import rule of section 18 (`map/chunk.test.ts`, `mapHost/chunk.test.ts`); a `rotate` past 0.5 degrees stands the north-up button first in the control stack (alone with both switches off), a tap eases the bearing to 0 over 300 ms, and it leaves on a `rotateend` at north |
| `MapControls` | the north-up button ("Point north up") renders only while `rotated`, at the top of the column above the zoom pair or the recenter button, its needle turned against the bearing, and calls `onNorthUp` |
| `ContactForm` | limits, trimming, each response row in section 14 |
| `PreviewPage` | fetches with the token, stores the bundle, renders the named page, shows the banner, clears on navigation, handles `404` |
| `api/client` | bearer added only when `auth`; `Retry-After` and `details.retryAfterSeconds`; `204`; `SignInRequired` when no token; a `401` retried once after a refresh, `SignInRequired` when the refresh fails, and the session cleared on a second `401`; a `403 blocked` calls `session.block()` and throws `SignInRequired("blocked")` with no refresh and no retry, any other `403` an `ApiRequestError`; over the real session store (`clientSession.test.ts`): `403 blocked` clears the session (one `"clear"`), makes no refresh, leaves the `blocked` notice read once, and surfaces `copy.auth.blocked`; `401 unknown_user` clears after one failed refresh with no notice; a sign-in drops a pending notice |
| `analytics` | disabled with an empty id, with an origin not in the list, enabled otherwise |
| `motion` (`motion.test.ts`) | `prefersReducedMotion()` and `useReducedMotion()` are false while `matchMedia` reports reduce; no file under `src/` but `src/lib/motion.ts` names `prefers-reduced-motion` |
| `build` sweeps | no `backdrop-filter` under `src/` (18); `no-leftover-assets`: nothing under `public/` but the favicon, the manifest, and `robots.txt` (the theme thumbnails come from the media map, 8.4) and none of the starter template's files; `csp.test.ts`: the CSP meta carries the `%VITE_*%` and `%COGNITO_IDP_URL%` placeholders and no other origin (21.1) |
| `env` | each missing or malformed variable produces the configuration error |

### 22.2 Playwright against the preview site

Configuration: `baseURL = https://<preview-site-domain>`, Chromium desktop and Pixel 7 emulation, `E2E_API_BASE_URL` (the dev API), `E2E_CDN_BASE_URL`, and the secrets below from the `dev` GitHub environment. The harness refuses to run when `E2E_API_BASE_URL` does not contain `dev`, when `GET /admin/events` answers `403` for the admin token, or when any event in it has `statusId` 3 at start. When `E2E_BASE_URL` is set and is not `localhost`, Playwright runs at `workers: 1` with `fullyParallel: false`: the status walk and the home state screenshots drive the same dev event and must not run at once, and the deployed site sits behind a bot checkpoint that answers `403` with a challenge page when one address opens many pages at once. The home state screenshots cover planned, scheduled, live, ended, cancelled, and postponed; the off-season home is not captured, because no admin call leaves dev without a current event.

Global setup (`tests/e2e/globalSetup.ts`, wired through the config's `globalSetup`): when `E2E_ADMIN_ID_TOKEN` is unset and the required Cognito variables are present, mints one ID token through `getAdminIdToken()` and stores it in `process.env.E2E_ADMIN_ID_TOKEN` so every worker inherits the same token. TOTP codes are single use, so each worker minting its own token inside the same 30 second step gets `ExpiredCodeException` from Cognito. When the variables are absent (a `--list` run, a unit run) it does nothing.

Secrets: `E2E_ADMIN_EMAIL`, `E2E_ADMIN_PASSWORD`, `E2E_ADMIN_TOTP_SECRET`, `E2E_PERSON_EMAIL`, `E2E_PERSON_PASSWORD`. Variables: `E2E_ADMIN_CLIENT_ID` (the dev admin pool client that allows `USER_PASSWORD_AUTH`, contracts 3.1) and optionally `E2E_COGNITO_REGION` (default `us-east-1`). The walk creates and enrolls its own beacon per run and revokes it in its finally; no `E2E_BEACON_KEY` is required.

Harness (`tests/e2e/harness/`):

- `adminToken.ts`: obtains an ID token for the E2E admin: `E2E_ADMIN_ID_TOKEN` when set, otherwise `InitiateAuth` (`USER_PASSWORD_AUTH`) on `E2E_ADMIN_CLIENT_ID` with the `SOFTWARE_TOKEN_MFA` challenge answered by a TOTP computed from `E2E_ADMIN_TOTP_SECRET`; minted once per process. Global setup mints it once per run so all workers share it.
- `adminApi.ts`: typed wrappers for `GET /admin/events`, `POST /admin/events` (`createEvent`), `POST /admin/events/{id}/current`, `POST /admin/events/{id}/status`, `PATCH /admin/events/{id}`, `POST /admin/events/{id}/messages`, `GET /admin/contact-messages`, `DELETE /admin/contact-messages/{id}`, `GET /admin/snapshot`, `GET /admin/beacons` (`listBeacons()`), `POST /admin/beacons` (`createBeacon()`), `POST /admin/beacons/{id}/activate` (`activateBeacon(id)`), `POST /admin/beacons/{id}/revoke` (`revokeBeacon(id)`), and `POST /beacons/enroll` (`enrollBeacon(token)`, no admin auth; the enrollment token is the credential, contracts 3.3).
- `beacon.ts`: `replay(points, ratePerSecond, beaconKey)` posting fixes over `POST /locations` with `X-Beacon-Key`, `recordedAt = now`; `heartbeat(beaconKey)` posts one `POST /beacons/heartbeat` with `X-Beacon-Key` and `{ sentAt, health: { batteryPercent: 100 } }` so `lastSeenAt` is fresh (contracts 4.2). The caller passes the key of the beacon it is acting as.
- `personSignIn.ts`: clicks the visible sign-in control (the header action on wide viewports; the panel entry, opened through the Menu button, on narrow viewports; the cookie control's own button on the live page, which renders no shell), fills the E2E person's email and password on the site's own `/auth/sign-in` page, submits, and waits for the signed-in control the same way (Sign out in the header or panel, or the cookie control's open button); a second helper `personSignUp.ts` drives sign-up and confirmation for a throwaway `+tag` address whose code the harness reads through `AdminGetUser`-free means: the dev pool's test person is pre-confirmed, so the sign-up spec asserts only the "We emailed you a code" step and then deletes the unconfirmed user with `AdminDeleteUser` through the harness's AWS credentials.
- `site.ts`: helpers reading `data-testid` attributes and, on preview builds, `window.__wmsfo.getState()` (exposed only when `VITE_ENV !== "production"`).

Dedicated walk event: year `2100`, name `E2E walk`, with `inheritRoute: true`. The walk finds it by year and name in `GET /admin/events` or creates it (`POST /admin/events` with status 1, not current); the event is kept between runs, never deleted, and always left at status 1 and not current. Locations accumulate on it; that is accepted in dev.

`statusWalk.spec.ts`, serial:

1. Record the currently current event id (if any) and the currently active beacon id (if any) from `GET /admin/beacons`. Create a fresh beacon over `POST /admin/beacons` named `e2e-walk-<Date.now()>`, take the enrollment token from the response, and exchange it over `POST /beacons/enroll` (contracts 3.3, 3.4) to obtain a beacon key the walk uses for every heartbeat and fix. `POST /admin/events/{walk}/current`.
2. Ensure status 1 (`POST .../status { statusId: 1, notify: false }`, tolerating `409 event_status_unchanged`). Open `/`. Assert the planned page (the role page's first section is present), no countdown, the event name `E2E walk` rendered through a placeholder, no map element.
3. `PATCH { scheduledAt: now + 2 h }`, status 2 with `notify: false`. Assert the countdown appears within `pollIntervalMs + 2000` ms and decreases over 3 s; the scheduled time renders in the viewer's timezone.
4. Activate the walk's beacon (`POST /admin/beacons/{id}/activate`) and send one `heartbeat(beaconKey)` so the go-live rule is satisfied (contracts 4.5 Events, `409 no_healthy_beacon`; healthy = active, not revoked, seen within the stale window). Status 3 with `notify: false`. Assert the live page's map section renders within `pollIntervalMs + 2000` ms with the waiting-for-fix chip; the live indicator reaches "Live" within 20 s (hub joined) or the test records "polling only" and continues. The flight gauge is one dial above the sponsor tile at both widths, opening on speed, its arrows stepping and wrapping; nothing spans the bottom of the map on either page (7.6).
5. Read `snapshot.event.flightHistory.points` from the CDN snapshot; `replay(points.slice(0, 60), 2)`. Turn the flight history toggle on and assert the map root reports `data-flight-history="on"` (the overlay draws onto the Maps canvas, so the root attribute is the DOM-visible signal) and that it stays on while the marker moves. Assert the marker's `data-seq` increases and the data row shows a speed within `pollIntervalMs + 2000` ms of the first fix; log the observed latency from POST to marker update.
6. Sign in as the E2E person via the site link; open the cookie control; read `remaining`; leave one cookie of the first type; assert `201`, `remaining` decreased by one, and the leaderboard count for that type increases by one within `2 * pollIntervalMs + 2000` ms.
7. `POST .../messages { body: "E2E <run id>", notify: false }`. Assert the message reaches `snapshot.event.latestMessage` within `pollIntervalMs + 2000` ms (snapshot URL change path), the `messages-pill` shows with its `messages-dot` and no dialog open, and pressing it opens the messages dialog holding the body and clears the dot.
8. Stop replay for 35 s. Assert the signal-lost chip appears after 30 s and the marker keeps its position.
9. Status 4 with `notify: false`. Assert the ended page with the leaderboard showing the count from step 6 and the sponsor grid rendering at least one logo.
10. Status 5 with `notify: false`. Assert the cancelled page shows the message from step 7 and no countdown.
11. Status 6 with `notify: false`. Read the role pages of the document in the store: when it holds a `postponed` page, assert `main[data-page-role="postponed"]` renders with its heading; otherwise assert the `planned` fallback page renders with its heading (5.4). No countdown.
12. Restore: status 1 on the walk event (kept for the next run); `POST /admin/events/{previous}/current` when a previous current event existed; `POST /admin/beacons/{previous}/activate` when a previously active beacon existed and was not the walk beacon; `POST /admin/beacons/{walk-beacon}/revoke` on the beacon the walk minted. Every status change the walk makes keeps `notify: false`. A failure while revoking is logged and does not fail the test.

`pages.spec.ts` (parallel): each ordinary page in the published document (read from the CDN snapshot by the harness) renders its first section; an ordinary page holding a `route_preview` shows the route map or its `emptyText` and does not load the map chunk; the auth pages render at their five paths with the site's shell and no Cognito host in the document; the header theme control is a menu (`theme-toggle` opens `theme-menu` holding the `theme-light`, `theme-dark`, `theme-system` radio items): opening it and clicking `theme-dark` sets `data-theme="dark"` on `<html>`, the choice survives a reload, and opening it again and clicking `theme-light` sets `data-theme="light"`; screenshots of every page and every home state in both schemes are compared against checked-in baselines (the route page's baseline shows whichever event is current on dev at capture time, so the intended event is made current before a capture and kept current until the comparison); `/preview?token=<minted by the harness through POST /admin/content/preview-token>&page=ended` starts a preview session and lands on `/` with the preview banner, and Exit preview removes the banner; `/alerts/verify?token=wsv_<43 invalid chars>` and `/alerts/unsubscribe?token=wsu_<43 invalid chars>` render the invalid copy after one POST; `/alerts` signed in subscribes a unique address, asserts a Pending row, resends once, then deletes it; the contact form posts a message tagged with the run id and the harness finds and deletes it through the admin endpoints; the 404 page for `/nope`; under reduced-motion emulation no stylesheet carries a reduced-motion rule and the ornaments sway; at 320, 375, and 390 px wide `/` and every ordinary page has a `document.documentElement.scrollWidth` no wider than the viewport; at 800, 1024, and 1280 px the header nav's items sit on one line inside the nav, and when More shows it opens its menu and Escape closes it with focus back on More; the CSP meta is present and the hub WebSocket to `<gateway-domain>` opens (network log).

The manual pre-event rehearsal repeats the walk with Red-Nose's replay mode on the real phone in place of `beacon.ts`.

---

## 23. Cut-over

Site-specific steps within the overall cut-over:

1. Create the Vercel project, set the Preview environment to the dev set, push `dev`, run `e2e.yml`, and complete a full status walk against the dev stack.
2. Set the Production environment to the prod set (including `VITE_ANALYTICS_ID` and `VITE_ANALYTICS_ORIGINS`), assign `<site-domain>`, and confirm the domain is in the prod hub `realtimeAllowedOrigins`, the `wmsfo-site` client's callback and sign-out URLs, and the Maps key's referrers.
3. Merge to `main` only after the API cut-over steps have produced `live/location.json` and a snapshot on the prod CDN.
4. Path redirects for links that exist in the wild from the previous site, handled by the router with `<Navigate replace>`: `/santa` to `/`, `/funding` to `/donate`. Every other previous path is a page slug in the starter content (`about`, `sponsors`, `route`, `contact`, `donate`, `alerts`), and editors keep those slugs when they replace the copy.
5. The previous site's per-environment image URLs, route image, copy, and analytics inclusion are not carried; every page, image, and string is content in the panel, the route page renders the event's route map, and analytics follows section 16 plus the site setting.

---

## 24. Decisions made here

- Analytics fires only when `VITE_ANALYTICS_ID` is set and the page origin is in `VITE_ANALYTICS_ORIGINS`; both are set on each Vercel project's Production environment only, dev and production sending to separate GA4 properties.

- The Playwright harness obtains its admin ID token with `InitiateAuth` (`USER_PASSWORD_AUTH`) on the dev pool's `wmsfo-admin` client and answers the `SOFTWARE_TOKEN_MFA` challenge with a TOTP computed from a CI secret; a dedicated test admin user exists in the dev pool only.

- While `eventStatusId` is 3 every path renders the live page except the four site-coded paths (`/auth/callback`, `/alerts/verify`, `/alerts/unsubscribe`, `/preview`); the other pages come back when the status changes. The live page renders its `map` section alone, fixed to the viewport, with no shell and no scrolling: the tracker is the whole site during the event, as the legacy tracker was, and its menu is the only menu.
- The live screen keeps the legacy tracker's geometry (small pills top-left, the menu card top-right, the logo tile bottom-left, zoom or recenter bottom-right) on the site's tokens and glass surface; the sponsor tile opens a dialog rather than leaving the tracker; nothing on the live screen links to a sponsors page.

- `/` is the status-driven role page; `/santa` and `/funding` redirect to `/` and `/donate`; every other path is a page slug from the document.
- One Vercel project with `main` as Production and `dev` as the Preview branch domain, rather than two projects.
- The store is a framework-free module bound to React with `useSyncExternalStore`; the map subscribes to it directly and never re-renders through React on a fix.
- `Diagnostics` (`online`, `lastPollOkAt`, `consecutivePollFailures`, fetch-failing flags) sits beside the contract `Store`; the "updates paused" banner shows when offline or after three consecutive poll failures.
- A rejected hub join whose error text matches `/throttl|budget|rate/i` uses the 1, 2, 3, 5 s backoff; any other rejection waits 10 s first.
- The SignalR client is imported after the first live object is applied; the map module is imported when the live screen or route page mounts; the auth chunk loads on the callback route, on a sign-in click, or when a stored session key exists at boot.
- Classic `google.maps.Marker` and `Polyline` with in-repo JSON style arrays, no `mapId`; six themes in the registry, the `map` section chooses which to offer and the default; the chosen key persists in `localStorage["wmsfo.tracker.theme"]`.
- The map's default center and zoom are `map` section data; the initial view centres on the fix when one exists.
- The live map shows Santa's current position only. The flight history toggle draws the previous flight embedded in the snapshot as the projected route (off by default, admin-settable); arrow step and label interval tables as in section 8.5; history and time labels are separate toggles. The map style picker stays, independent of the site's light and dark schemes.
- The route the public sees is the site route (`snapshot.routeMap`, one site-wide setting, present in the off season too); `route_preview` draws it over the self-hosted basemap and never shows a picture. Nothing on the site fetches the route JSON; the tracker's flight history comes embedded in the snapshot.
- User location uses `watchPosition`, is never persisted, and shows distance in feet under one mile and miles otherwise.
- Wake lock is acquired only on the live screen and re-acquired on visibility.
- Snow follows `settings.theme.snowDefault` on every page except the live screen, where it is off by default.
- Countdown hides once `now >= scheduledAt`; the scheduled time stays and nothing implies liftoff. All scheduled and end times display in the viewer's timezone.
- The live indicator shows "Updated N s ago" from `publishedAt` on the device clock; no clock-skew correction anywhere.
- Every sponsor in the snapshot appears wherever a sponsor section is placed; sponsors that may not advertise are not in the snapshot at all.
- The carousel plays snapshot order (pinned first, then largest gift first) and honours `lingerMs`; nothing on the site re-sorts sponsors; `sponsor_grid` is the static alternative. There are no sponsor tiers.
- No screen components: pages are documents, kinds are components, `registry.ts` is the only wiring point, and an unknown kind renders nothing.
- The inline grammar is parsed in the site (mirroring the API's parser) into React elements; there is no `innerHTML` anywhere.
- Every image renders through one `Media` primitive with `srcset` from the variants; every icon through one `Icon` primitive: library ids inline as generated SVG components, media ids as `<img>`.
- One visual direction (North Pole Night) in a dark and a light rendering; the visitor picks light, dark, or system, stored in the browser, stamped before first paint; the site settings carry only the snow and lights defaults. Tokens live in one file with a contrast test; components are typed CSS modules with no UI library; fonts are self-hosted.
- Preview is a route that swaps the content bundle in the store and leaves the live data alone.
- Cookie control state is whatever the last `GET /me/cookies` or `POST /cookies` response said; the tally is never bumped locally.
- Both alert landing pages POST on load after a token regex check.
- Accounts are the site's own pages over the Cognito API with `amazon-cognito-identity-js` (SRP); tokens live in `localStorage`, renewal uses the refresh token, sign-out revokes it and stays on the page; the hosted UI is never shown and there is no callback route.
- API `message` text is never rendered; every code maps to copy in `copy/copy.ts`.
- Analytics is GA4 through gtag, gated by `VITE_ANALYTICS_ID` and an exact-origin list in `VITE_ANALYTICS_ORIGINS`: page views plus the three map events of section 16.
- CSP is a build-time `<meta>` in `index.html` from `VITE_` values; `vercel.json` carries only environment-free headers.
- No service worker and no PWA install prompt.
- No links, copy, or images are constants in the repository beyond the loading, error, and sign-in strings in `copy/copy.ts`.
- Playwright drives fixes over `POST /locations` with a dedicated dev beacon key in CI; the phone's replay mode is used in the manual rehearsal. A fixed dev event, year 2100, is the walk target and keeps its locations.
- Contact form limits follow the API (name 100, email 254, message 2000).
- Bundle budgets enforced with `size-limit`: 130 KB index, 45 KB signalr, 50 KB map, 60 KB auth, 15 KB alerts, 40 KB CSS, gzipped.
- Sponsor cards are equal cards in one responsive grid, the legacy layout in the site's style; nothing on a card hints at a gift's size.
- Background ornaments are a fixed layer of five inline SVGs behind every page but the live screen, coloured by tokens, swaying, switched by `settings.theme.ornaments`.
- The map overlay palettes are chosen per theme for contrast; the Google style arrays stay the legacy tracker's.
- The alerts page hides the form while a subscription is active and lists the alerts actually sent to the person.
- Printed codes resolve from the snapshot alone; the site's only call for them is the scan beacon.
- 2026-10-22: preferences are per account for signed-in people. The theme and the tracker menu's choices stay in localStorage, which remains the truth; the server copy (`preferences` on `GET /me`) is applied once per page load and wins on a device not yet used with the account, an account without one is seeded once from a browser that holds a choice, and a change is saved with one debounced `PUT /me/preferences` per burst. Anonymous visitors are unchanged.
- 2026-10-24: the tracker map theme is part of the synced tracker preferences (`tracker.theme`, the theme's key). The key stays under its own storage key, `wmsfo.tracker.theme`, and the sync module joins it with `wmsfo.tracker.settings`; a server copy without it removes the local key. A key the event does not enable is kept and ignored: the map starts from the appearance default until the key names an enabled theme again.
- 2026-10-24: the Santa pin plays the fixes back a short adaptive delay behind their arrival (the median of the last eight intervals times 1.25, 300 ms to 6 s) so it glides smoothly at any beacon cadence; the delay is accepted for the smoothness. It never predicts ahead of the newest fix and rests there when fixes stop. The timeline is the arrival time in the browser, not `recordedAt`, so a device's clock skew cannot matter. The follow camera moves with the displayed pin every frame instead of panning on each new `seq`.
- 2026-10-25: the tracker's start view is the event's (`snapshot.event.trackerStartView`, contracts 1.3, A142), passed to both controllers; without one the map opens on the whole event box, never a corner. The `map` section's `defaultCenter` and `defaultZoom` are ignored by the site (the contract still accepts them); their removal from the contract waits on Ben. A fix in hand at mount no longer picks the MapLibre first view; the follow camera brings Santa into view at the start zoom.
- 2026-10-25: following Santa no longer moves the camera on every frame, which fought the viewer's drags and zooms and made the overlays shimmer. The camera keeps up with one short eased pan (300 ms) when the displayed pin leaves the central box spanning 60 percent of each dimension, at most two pans a second, the zoom untouched, on both renderers. A drag past 4 px, a wheel, a pinch (a second touch), or a double tap turns Follow off before the renderer moves, and nothing re-centres until the Follow control is pressed; the tracker's own + and - buttons keep Follow on. Every overlay the site positions sits on whole pixels, with no `will-change: transform`.
- 2026-10-25: the Santa pin no longer spins with the heading (Ben). The pin stays upright on both renderers and its direction is a separate indicator around its base, a theme coloured ring with a chevron that turns the short way to the heading with a 300 ms transition, the way delivery apps show a driver. The colour is the theme's route arrow colour, falling back to its chrome accent, and the indicator hides while the heading is unknown.
- 2026-10-25: a blocked account ends cleanly (after A145). A `403 blocked` clears the session with no refresh (a refresh would only be refused again), and the sign-in card says "This account cannot use the site." once; a blocked sign-up reads "This address cannot create an account here.", told apart from the dev gate's invitation refusal by the trigger's "cannot sign up" text, the only part of Cognito's message the site reads. A second `401` after a successful refresh also clears the session, so `401 unknown_user` needs no code of its own.
- 2026-10-25: the cookie total lives beside the leave-a-cookie button (Ben). The total row under the tally's chevron is gone; the sum of every type sits to the left of the plus-cookie glyph in the tally's count style, 0 included, updated with every live object, shown while the tally's rows are collapsed, and rendered only while the glyph is. The per-type rows are unchanged.
- 2026-10-25: the tracker map may be twisted, and the heading reads along it (Ben). On MapLibre a two-finger twist rotates the map; the pin image stays upright and the heading indicator turns to the heading minus the map's bearing, so the chevron points where Santa is heading on the map as it is turned. The flight gauge's compass face turns with the map too (2026-10-31): its bezel, ticks, letters and needle turn to minus the bearing, so its N points where north is on the map and its needle agrees with the arc on Santa's rim, while the cardinal in the middle stays the true heading (7.6). A twist is not a drag: it keeps Follow, while a drag that moves the map's centre more than 12 px, a one-pointer drag past 4 px, a pinch, a wheel, or a double tap still turns it off. While the map is turned a north-up button (a compass needle, "Point north up") sits in the tracker's control column and first in the route map's control stack, the route page and the route preview alike, and eases the map back to north in 300 ms; it keeps Follow and leaves once the map is north-up. Google maps never turn, so none of it shows there.
- 2026-10-25: the heading indicator is a ground beam from the pin tip (Ben, after A148). The ring of S143 hid its chevron behind the pin for headings from about 320 through 40 degrees, so north was the one direction it could not show. Of the options (the ring, a ground beam, a needle above the hat, an orbit ring, a layer swap, a top-down sleigh), Ben chose the ground beam: a translucent 64 degree, 56 px wedge under the upright pin, stroked over a dark halo. It has its own theme colour, `overlay.headingColor` (contracts 90), never the route's; the arrow colour and then the accent are fallbacks only for a theme row older than the field. The pin image stays upright and is still the only thing the signal-lost filter touches; the beam keeps its colour and heading while the signal is lost.
- 2026-10-27: the Santa marker is a theme-coloured circle under the Santa hat with a rim arc for the heading (Ben, "lets go with rim arc and the vector hat"), chosen from an options page that showed the old marker at 1:1 beside a circle-and-hat marker with six heading indicators on every seeded theme. The beam of the previous entry was longer than the pin was tall. The circle is 28 css px (36 at first; Ben asked for smaller the same day, and every other size follows from the one constant), its centre on the fix on both renderers (translated (-50%, -50%) on Google, anchored `center` on MapLibre), filled in the theme's `chrome.bg` and ringed 3 px in its `chrome.accent`; the arc, 50 degrees at radius 19 above the body and the hat, takes the theme's heading colour; the hat is inline SVG, 1.15 times the circle's width, and stays red and white on every theme. The legacy pin image (`santa-pin.png`) and its loader leave the site, and the `theme` chunk carries no image (8.7, 8.10, 18).

## 25. Needs a decision

Nothing at the moment. Add here as it comes up.
