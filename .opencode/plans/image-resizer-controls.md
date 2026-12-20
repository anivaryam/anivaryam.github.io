# Original Image Resizer controls

## Authorized scope
- Port the investigated dropdown readability and preset-dialog fixes from Folio
  to the original `anivaryam/anivaryam.github.io` codebase.
- Preserve its existing page layout, light/dark themes, copy, processing,
  filenames, exports and `image-resizer-presets` storage key.
- Local implementation only: no commits, pushes, merges or deployment.

## Source and ownership
- Base: `f9d6e3b7e1dcf40c3d8216b7ac33a37b0c9fe7c8`; origin/main refreshed.
- Branch: `fix/image-resizer-controls`.
- Durable worktree:
  `/home/anivaryam/.local/share/opencode/worktree/1bd375/image-resizer-controls`.
- Original main checkout and existing linked worktrees contain unrelated
  unpublished files. Leave all of them untouched.
- Folio's local review server is pre-existing, user-requested work. Retain it.

## Implementation boundary
- Reuse the original Select and Dialog primitives and existing preset handlers.
- Port only the Resizer-local selection wrapper and preset management dialog;
  do not import Folio's navigation, theme, draft database or workspace redesign.
- Adapt background inert handling to the original locked Radix Select version.
  It uses legacy `aria-hidden`, unlike Folio's newer Radix internals; sharing
  that package's mixed-attribute counters would leave stale inert state.
- Keep form state mounted outside conditional sizing modes, pause image paste
  while the preset dialog owns focus, and preserve keyboard focus on close.
- Rollback: remove this isolated UI diff. No data/schema migration is needed.

## Gates
- Capture baseline focused tests, lint/types and original control behavior.
- Extend existing Resizer/preset tests for readable option names, empty lists,
  preserved drafts/CRUD, focus return, modal paste and output dimensions.
- Run affected checks, production build, and synthetic desktop/mobile browser
  checks in both original themes; verify dropdown/dialog accessibility.
- Record actual outcomes and blockers below. Stop task-owned check processes;
  leave the existing Folio review server running.

## Verification record
- Baseline: 26 focused component cases, Resizer-local ESLint and full app
  TypeScript checks passed. Receipt: `01MAABRG94JYZVWXV951SSTHS1`.
- Reused Select/Dialog and existing preset mutation functions; did not replace
  resize/export algorithms or import Folio's styling shell/persistence layer.
  Added one direct `@radix-ui/utils@0.0.6` package for independently owned inert
  locks. All pre-existing package-lock entries remain identical to the base.
  Rejected reusing the original Select's legacy `aria-hidden` counters for
  mixed aria-hidden/inert ownership, which would leave stale inert attributes.
- Preset management now lives in a bounded 600px dialog. Its form state remains
  mounted across closing and mode changes. Client/placement selectors remain
  in the original sidebar; processing, localStorage key/defaults, filenames,
  shared links, original page/header layout and both themes are unchanged.
- Real geometry inspection found the original popular/client grid wrappers
  could enlarge 214px grid tracks into 247.5px controls inside a 238px scroll
  region. Added zero-minimum wrappers and checked the actual inner scroller,
  not just the outside panel. Option names wrap; short trigger values retain
  complete title hints and selected sizes remain available.
- Browser focus checks initially raced the older dialog's opening lifecycle
  on immediate reopen/Escape. Awaiting its real animation/opacity readiness
  verified correct focus return without product event-handler workarounds.
- The light-dialog audit found the original green save button paired with
  white text at 2.9:1 contrast. The dialog alone now uses the existing light
  foreground token for primary-button text. Its green color and dark-theme
  appearance stay unchanged. Menu highlight colors use existing readable
  foreground/muted tokens. No audit rules were excluded.
- Final focused cases: **30 passed**, receipt
  `01MAACBYAJY8AT6G59MNWT2MXN`; `npx eslint src/components/tools/image-resizer`
  and `npx tsc --noEmit -p tsconfig.app.json` also pass.
- Full production `npm run build` (including static routes, sitemap, RSS and
  SEO verification) passes: `01MAACBYADFG3ZNDZZM8WSEWXB`. Its generator rewrites
  tracked `public/sitemap.xml`; restored only that task-generated side effect
  to its original content. It explains the source-change limitation on the
  concurrent build/unit receipts; no tested component input changed mid-run.
- Final production-browser check passes all **4 scenarios**:
  1440/390px in dark/light themes, receipt `01MAACCJ1WH61MN056CJXWTM8W`.
  The ready server owns port 4180; its route index matches the current build
  byte-for-byte. Checks cover keyboard choice, wrapping/menu bounds, inner
  scroller overflow, modal focus/CRUD/draft retention, legacy saved-client
  compatibility, fresh reload, exact Unicode filenames and real WebP bytes
  at 320 × 160px. New menu/dialog A/AA scans and background-focus checks pass.
- Reviewed synthetic screenshots retained in that receipt's artifact
  directory. Browser tools were reused from the existing Folio checkout, not
  added to this repository's older test stack. Temporary check harness:
  `/tmp/opencode/original-resizer-controls.{yml,mjs}`.
- `npm ci` succeeds. The original audit reports **43 existing advisories**
  (1 low, 24 moderate, 14 high, 4 critical), unchanged after this addition;
  no broad dependency upgrades were attempted. Existing Browserslist,
  bundle-size and WASM build warnings remain outside this UI change.
- All task-owned preview/browser/check processes have verified cleanup;
  port 4180 is released. Folio's pre-existing requested preview remains at
  `http://localhost:4173/folio/`, manager PID `25862` / Node PID `25885`.
  No external plan files were created. Original main and other worktrees,
  including their untracked work, remain untouched.
- No commits, pushes, merges or deployment. Full unrelated test/lint suites
  and additional browser matrices are deferred; no processing engine changed.

## Publication authorization — 2026-12-21
- User explicitly authorized committing, pushing and deploying both the
  original site and Folio. This supersedes the local-only publication boundary
  above; the original site's implementation scope remains Resizer controls.
- Refreshed origin: `main` is still
  `f9d6e3b7e1dcf40c3d8216b7ac33a37b0c9fe7c8`. No open PR or protected branch;
  publish with a normal fast-forward push to the existing Pages workflow.
- Fresh release check: all **30 focused cases** pass with verified cleanup,
  receipt `01MAACQYD77144907YVW6APPCN`. Existing lint/type/build and four
  production-browser scenario results remain current for this source.
- Release-local ESLint and application TypeScript checks pass again; no
  additional source changes were needed.
- Preserve all unrelated files in the original main checkout and retain this
  durable worktree. Verify the exact deployed commit, public asset bytes and
  the same desktop/mobile light/dark flows after the hosted deployment passes.
