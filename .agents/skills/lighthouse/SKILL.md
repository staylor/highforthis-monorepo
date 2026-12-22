---
name: lighthouse
description: >-
  Audits and fixes web performance, Core Web Vitals (LCP, INP, CLS, TTFB), WCAG 2.2 AA
  accessibility, SEO, Best Practices, and Agentic Browsing using Lighthouse 13 and Playwright
  axe-core. Use whenever asked to run Lighthouse, check site speed or scores, investigate LCP/CLS
  or accessibility regressions, audit public or admin pages, or verify UI changes before a PR.
---

# Lighthouse & Web Quality Audits

`@highforthis/e2e` ships automated **Lighthouse 13** and **Playwright + axe-core** suites that share Playwright's bundled Chromium and run automatically on pull requests in [`.github/workflows/ci.yml`](../../../.github/workflows/ci.yml).

## 1. Automated Local Production Audit (Recommended)

Spins up an ephemeral seeded PostgreSQL database, starts `graphql` and `web` (`NODE_ENV=production`), discovers seeded detail pages from `/sitemap.xml`, loads each page once so the audit is of a cold browser on a warm server (a venue's map preview is drawn on its first request), audits core public routes, enforces score & Core Web Vitals budgets, writes `.json` + `.html` reports to `e2e/lighthouse-report/`, and drops the temporary database on exit:

```bash
pnpm test:lighthouse
```

Pass flags through to `e2e/lighthouse.ts` when needed:

```bash
# Desktop throttling preset instead of mobile, or both (what CI runs)
pnpm --filter @highforthis/e2e lighthouse --preset desktop
pnpm --filter @highforthis/e2e lighthouse --preset all
```

## 2. Audit Live Production or a Running Dev Server (No Postgres Needed)

Use `lighthouse:url` to audit `https://highforthis.com` or an already-running server (`pnpm dev` at `http://localhost:3000`) without creating a local test database:

```bash
# Sample core routes + one of each detail route from <origin>/sitemap.xml
pnpm --filter @highforthis/e2e lighthouse:url --origin https://highforthis.com

# Desktop preset or exploratory run without failing exit code
pnpm --filter @highforthis/e2e lighthouse:url --origin https://highforthis.com --preset desktop --no-assert

# Audit specific URL(s) and emit structured JSON
pnpm --filter @highforthis/e2e lighthouse:url --url http://localhost:3000/posts --url http://localhost:3000/shows --json
```

## 3. Fast WCAG 2.2 AA Accessibility Check (Light, Dark, Menus & Admin)

 Lighthouse only audits initial light-mode public loads. To check WCAG 2.0/2.1/2.2 A & AA rules across public routes, dark mode (`<html class="dark">`), open header/mobile navigation popovers, `/login`, and authenticated `/admin` screens in a few seconds:

```bash
pnpm --filter @highforthis/e2e e2e tests/accessibility.spec.ts
```

## 4. Deep-Dive Failing Audits & Insights

Raw Lighthouse JSON files are ~300–500 KB each; never read them whole into context. Instead, pass `--inspect` to extract non-1.0 audits, LCP discovery checklists, wasted image bytes, DOM selectors, and contrast explanations from `e2e/lighthouse-report/`:

```bash
pnpm --filter @highforthis/e2e lighthouse:url --inspect
# Filter to one route slug:
pnpm --filter @highforthis/e2e lighthouse:url --inspect posts
```

## 5. Budgets & Project Architecture Notes

- **CI Budgets (`e2e/lighthouse.ts`):**
  - `Performance`: **100** · `Accessibility`: **100** · `Best Practices`: **100** · `SEO`: **100** · `Agentic Browsing`: **100** (enforced on both mobile and desktop in CI via `--preset all`)
  - `CLS`: **<= 0.05** · `TBT`: **<= 200 ms**
- **Real-User Field Metrics (RUM):** Production 7-day p75 Core Web Vitals (`LCP`, `INP`, `CLS`, `TTFB`) from `@openobserve/browser-rum-slim` are queried in [`web/app/actions/admin/dashboard/performance.ts`](../../../web/app/actions/admin/dashboard/performance.ts) and shown on `/admin`.
- **How an image's LCP is scored:** Lighthouse loads the page unthrottled and simulates a slow connection afterwards. An LCP image painted in the same frame as first paint is timed by its own request (~1.0–1.5 s). One painted later is timed by every request that finished before it, on localhost's six HTTP/1.1 connections (2–3 s), so critical public CSS is inlined in production and hero images are served from memory via same-origin WebP and AVIF routes (`/img/*path`, `/maps/venue/*`, `/maps/shows/*`) with `<link rel="preload" as="image" fetchPriority="high">` and `decoding="sync"`.
- **Where key web optimizations live:**
  - **Inlined critical CSS:** `web/app/assets.ts` (`inlineSiteCss`) pre-reads compiled `base.css` + `site.css` in production/test and `web/app/actions/document.tsx` inlines `<style>` so public routes have zero render-blocking stylesheet requests.
  - **Same-origin WebP image optimizer:** `web/app/actions/image.ts` serves allowlisted YouTube thumbnails (`/img/yt/...`), Apple Music artwork (`/img/am/...`), and GCS uploads (`/img/u/...`) as immutable resized WebP with SSR pre-warming (`warmOptimizedImage`).
  - **Server-rendered map previews:** `shared/src/venue-map.ts` and `web/app/lib/shows-map-drawing.ts` render OpenFreeMap previews (`VenueMap`, `ShowsMap`) so MapLibre GL JS and its tiles (~1 MB) only load once a reader goes to use the map.
  - **Self-hosted fonts:** `.woff2` subsets in `web/app/styles/public/fonts/`, declared in `web/app/styles/public/base.css`, served immutably via `files.extensions` in `web/app/assets.ts`, and preloaded in `web/app/actions/document-parts.tsx`.
  - **LCP & lazy loading:** Set `fetchPriority="high"` + `decoding="sync"` (and omit `loading="lazy"`) on the above-the-fold hero/first image of a route (`PostContent`, `PostsPage`, `Videos`, `ArtistPage`, `VenuePage`, `StatsPage`, `ShowsMap`); keep off-screen grids `loading="lazy"`.
  - **GCS upload caching:** `graphql/src/uploads/adapter.ts` sets `Cache-Control: public, max-age=31536000, immutable` on write-once random upload filenames.
