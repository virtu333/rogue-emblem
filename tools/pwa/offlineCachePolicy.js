// Service-worker cache policy — the single source for vite.config.js (workbox options)
// and the tests that prove every runtime asset is covered (tests/OfflineCachePolicy.test.js,
// tests/e2e/offline-atlas.spec.js). Pure data + helpers: no Vite, no workbox imports.
//
// Two tiers:
//
// 1. PRECACHE (installed atomically with each service worker, served cache-first):
//    the small app shell (hashed JS/CSS/fonts, index.html, data/*.json, icons,
//    manifest) PLUS every texture atlas — the atlas image and its frame data together.
//    An atlas is a versioned SET: fx_atlas.png + fx_atlas.json, and the node / traced /
//    crit / PC-98 atlas pages whose frame tables are compiled into the (precached) JS bundle.
//    Precaching all halves in one worker means a page only ever sees the image and the
//    frames from the same deploy: an update installs the new pair beside the old one and
//    swaps both (and the JS) on activation; offline, the installed pair is served.
//    About 10.5 MB in all: the JS bundles (~5.6 MB, every chunk, so a page still open
//    across a deploy can load a later scene), data (~1.4 MB) and atlases (~3.6 MB).
//
// 2. RUNTIME: stable image filenames use StaleWhileRevalidate; immutable,
//    content-addressed audio uses CacheFirst. Never precached (well over 100 MB).
//
// Revisions: vite-plugin-pwa defaults `dontCacheBustURLsMatching` to /^assets\//
// (Vite's hashed output dir) — but the game's own media also lives under assets/, so
// with that default a precached atlas gets `revision: null` and an update would KEEP
// the old bytes forever (workbox skips URLs already cached without a revision). Only
// Vite's flat, content-hashed files may skip revisioning.

/**
 * Small, revisioned app shell. Fonts as woff2 only: every browser the build targets
 * (vite.config.js BUILD_TARGET) reads woff2, so the .woff copies are never fetched.
 */
export const APP_SHELL_GLOBS = Object.freeze([
  '**/*.{js,css,html,woff2}',
  'data/*.json',
  'icons/*.png',
  'manifest.webmanifest',
]);

/**
 * Every texture atlas (image + frame data) the game loads. Relative to the build root.
 * Keep in sync with BootScene / assetWarmup; tests fail if an atlas escapes this list.
 */
export const ATLAS_PRECACHE_GLOBS = Object.freeze([
  // Combat FX: PNG + JSON frame table (Phaser atlas loaded from two URLs).
  'assets/sprites/fx/fx_atlas.{png,json}',
  // Node-map medals: frames are NODE_ART_RECTS in the JS bundle (also a CSS sprite).
  'assets/sprites/nodes/weathered-nodes.png',
  // The Event medal + its Dark Omen (CSS sprite only: NodeArt.js, frames 9-10).
  'assets/sprites/nodes/event-nodes.png',
  // Traced unit sprites: pages; frames in the bundled TracedSpriteManifest.json.
  'assets/sprites/traced/*.webp',
  // Poses of the critical hits: colour numbers, whose colours are in the bundled casts.json.
  'assets/sprites/crits/*.webp',
  // PC-98 portrait atlases (one per size); frames from the bundled Pc98PortraitManifest.
  'assets/portraits/pc98/atlas/*.png',
]);

export const PRECACHE_GLOB_PATTERNS = Object.freeze([...APP_SHELL_GLOBS, ...ATLAS_PRECACHE_GLOBS]);

/**
 * Files whose URL already carries a content hash: Vite's flat build output
 * (`assets/<name>-<8 char hash>.<ext>`). Game media sits in subdirectories of assets/
 * and never matches, so it always gets an md5 revision.
 */
export const HASHED_BUILD_OUTPUT = /^assets\/[^/]+-[A-Za-z0-9_-]{8}\.[a-z0-9]+$/;

/** Runtime routes, in match order. `urlPattern` is tested against the absolute URL. */
export const RUNTIME_CACHE_ROUTES = Object.freeze([
  {
    // Sprites / portraits / weathered terrain sheets. StaleWhileRevalidate (not
    // CacheFirst) because these filenames are stable, not content-hashed: serve
    // instantly from cache (and offline), but revalidate in the background so a
    // replaced asset refreshes on the next online load. maxAge bounds cache GC, not
    // staleness. Atlas pages also match this pattern but are served by the precache
    // route, which workbox registers first. assets/ui holds the item art (icon atlases,
    // painted heroes, blessing cards, service vignettes); those URLs carry ?v=<content
    // hash>, so a regenerated file is a new URL and refreshes on its own.
    urlPattern: /\/assets\/(sprites|portraits|terrain|ui)\/.*\.(png|jpe?g|webp|gif)(\?.*)?$/i,
    cacheName: 'er-image-assets',
    // ~2450 image files ship under assets/{sprites,portraits,terrain} (2126 of them
    // PC-98 portrait renders: 6 sizes per face incl. the variant faces, plates, baked),
    // plus ~180 item-art files under assets/ui (3 atlases, 139 heroes, 39 paintings).
    // maxEntries must stay above the whole shipped set so LRU eviction never silently
    // drops a file from the offline cache (tests/OfflineCachePolicy.test.js enforces
    // it); purgeOnQuotaError is the real safety valve if disk quota is hit.
    maxEntries: 3200,
  },
  {
    // Immutable audio recordings; changed bytes get a new physical URL.
    urlPattern: /\/assets\/audio\/.*\.(mp3|ogg|wav|m4a)$/i,
    cacheName: 'er-audio-assets-v2',
    handler: 'CacheFirst',
    // Two complete generations of the 258-file soundtrack fit (98 music,
    // 142 stingers, 18 SFX), with headroom. Quota pressure can still evict
    // warmed files; a missing version never substitutes a legacy recording.
    maxEntries: 800,
  },
]);

const SIXTY_DAYS = 60 * 24 * 60 * 60;

/** Workbox `runtimeCaching` entries built from RUNTIME_CACHE_ROUTES. */
export function workboxRuntimeCaching() {
  return RUNTIME_CACHE_ROUTES.map((route) => ({
    urlPattern: route.urlPattern,
    handler: route.handler || 'StaleWhileRevalidate',
    options: {
      cacheName: route.cacheName,
      expiration: {
        maxEntries: route.maxEntries,
        maxAgeSeconds: SIXTY_DAYS,
        purgeOnQuotaError: true,
      },
      cacheableResponse: { statuses: [0, 200] },
    },
  }));
}

/**
 * The runtime cache that would serve `url` (absolute, or relative to the site root),
 * or null. Mirrors workbox's RegExpRoute, which tests the pattern against the full href.
 */
export function runtimeCacheFor(url) {
  const href = new URL(url, 'https://offline.invalid/').href;
  const route = RUNTIME_CACHE_ROUTES.find((r) => r.urlPattern.test(href));
  return route ? route.cacheName : null;
}
