# Image resizer: results-first editor

## Scope and source
- Base: deployed `d3c28727c4852eb787d2cb8007ba7572991331fd`.
- Branch: `feat/image-resizer-sidebar`.
- Durable checkout: `/home/anivaryam/.local/share/opencode/worktree/1bd375/image-resizer-usability`.
- Implement the UI update and preserve unrelated work. The subsequent user request authorizes committing, fast-forwarding/pushing `main`, and the resulting automatic GitHub Pages deployment.

## Acceptance
- Desktop: a bounded configuration sidebar beside a larger preview/results workspace, with independent native scrolling; no page-level up/down travel between settings and image.
- Resize/download actions stay available in the workspace. Original, live framing and encoded result are distinguishable; completed output becomes the main view.
- Changing settings returns to live framing without exposing stale downloads.
- Mobile: settings collapse by default, with an accessible toggle and preserved settings/drafts across collapse and viewport changes.
- The live crop preview remains responsive. In a single-output workflow, unavailable crop axes are disabled and explained; batch alignment controls remain usable for other images/placements.
- Preserve upload/paste, presets, encoding, KB limits, ZIPs, filename behavior, privacy and SEO.

## Reuse and non-goals
- Keep the existing resize engine, workflow hook, preset editor, controls and download handling.
- Reuse the existing Collapsible and mobile-breakpoint hook; do not use the site Sidebar provider (global navigation layout, cookie persistence and shortcut are inappropriate for a local image editor).
- Reuse the existing `data-lenisignore` native-scroll boundary rather than starting nested smooth-scroll providers.
- Extend the existing image preview and its test/browser coverage; no dependencies, global layout changes, engine refactor or new image-editing capabilities.

## Proof and stop condition
1. Baseline workspace/preset tests.
2. Extend existing workspace tests for layout landmarks, view switching, mobile state/draft preservation and crop-axis feedback.
3. Scoped tests, changed-file lint, TypeScript, production build/SEO.
4. Extend the existing production browser check for desktop sidebar geometry, independent scrolling without moving the image, actual live-preview pixel changes before encoding, tablet/mobile layout, collapse persistence and original-name downloads.
5. Review screenshots and the final diff; stop all owned services, record results and leave unrelated work untouched. Exclude generated sitemap churn.

## Validation
- Implementation completed and verified on the branch above. The subsequent user request authorizes delivery through `main`; the Git commit and GitHub Actions run record the final delivery state.
- Baseline: 16 existing workspace/preset tests passed before edits.
- Final scoped command: `npm run test -- src/components/tools/image-resizer/ImageResizerWorkspace.test.tsx src/components/tools/image-resizer/ClientPresets.test.tsx src/lib/image-resizer/workflow.test.ts` — **69 passed**, no skips. Added six workspace regressions for panel ownership, original/live/result views, crop-axis feedback, batch controls, mobile draft retention and breakpoint focus recovery.
- `npx tsc --noEmit -p tsconfig.app.json` — passed.
- Scoped ESLint for `ImageResizerWorkspace.tsx`, its existing test file, `ImagePreview.tsx` and `src/pages/tools/ImageResizer.tsx` — passed with no warnings.
- `npm run build` — passed, including existing direct-route/metadata/canonical/sitemap/guide-content checks. No dependencies or encoder/workflow changes. Non-blocking existing build warnings remain outside this UI task.
- Extended production Chromium proof — **14 gates passed** across desktop 1365×1000, tablet 820×1000 and mobile-emulated 390×844. Verified sidebar/main geometry, independent wheel scrolling without document/image movement, unclipped images above persistent actions, actual horizontal/vertical live-preview screenshot differences before encoding, desktop/mobile focus and state retention, actual output pixels/bytes/names, ZIP contents, KB limits, sharing and no upload requests/runtime errors.
- Final browser receipt: `/run/user/1000/pc-f22a1c62.d/attempts/01MA7VCJC1SAWSMNWKW6MZZ774.json`. Environment eligible, readiness listener owned, service/child cleanup verified.
- Reviewed `desktop-editor.png`, `tablet-editor.png` and `mobile-collapsed.png` in that attempt's artifact directory. Screenshot review caught action-bar clipping; tightened preview sizing and added explicit non-overlap checks before the final pass.
- Diagnosed failed scroll gate: editor bottom exceeded the desktop viewport by four pixels, and Playwright's hover scrolled the document three pixels. Reserved sufficient header space rather than weakening the stationary-preview assertion. Also fixed a duplicate variable in the extended browser harness during syntax preflight.
- Kept one mounted set of fields using Collapsible `forceMount` and explicit visibility, so configuration/preset drafts survive collapse. Reused existing `data-lenisignore` behavior for native scrolling; did not introduce nested Lenis instances or the navigation Sidebar's cookies/shortcuts.
- Excluded build-generated `public/sitemap.xml` churn. `git diff --check` passed. The primary `main` checkout and unrelated untracked files were unchanged.
- All four task-owned service PIDs were independently absent after shutdown; ports 39279, 42397, 39101 and 45987 were independently rechecked released. No preview server is retained.
- Deferred: unrelated repository-wide suites, real-device/Safari/Firefox matrices and field performance measurements.
- Delivery preflight fetched origin and confirmed the feature base, local `main` and `origin/main` all at `d3c2872`. Rechecked the 69 focused tests, TypeScript and diff checks with unchanged product code. The existing Pages workflow deploys pushes to `main`.
