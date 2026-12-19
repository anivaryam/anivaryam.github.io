# Image resizer usability and discovery

## Source and ownership
- Base: `7236f5390d7c65998678a97ea9c80b3deb14b662` (`main`).
- Branch: `feat/image-resizer-usability`.
- Durable worktree: `/home/anivaryam/.local/share/opencode/worktree/1bd375/image-resizer-usability`.
- Preserve unrelated untracked work in the primary checkout. The follow-up authorizes committing, fast-forwarding/pushing `main`, and the resulting automatic GitHub Pages deployment. Other external account changes remain out of scope.

## Acceptance
- Quick pixel/percentage resizing and aspect-ratio locking require no client setup.
- Common, explicitly named dimension presets coexist with existing browser-saved client placements.
- Fill has an adjustable, representative crop preview; fit/stretch remain available, with enlargement warnings.
- Single and ZIP downloads retain uploaded filenames (only a deliberate format conversion changes the extension); multiple placements/duplicate names use separate ZIP folders rather than overwrite.
- Batch files and all-client-placement exports have bounded memory/work, progress, cancellation, and per-file errors.
- Optional maximum KB is enforced without silently changing dimensions or reporting an oversized file as successful.
- Results, names, dimensions and formats describe the completed operation, never changed settings or stale asynchronous work.
- Mobile actions, accessible labels, result size comparison, local-only privacy messaging, and settings-only share links are present.
- The built direct route exists with matching SEO metadata, useful task guides, and relevant image-tool cross-links.
- No analytics or tracking is introduced. Search Console ownership and off-site promotion are explicit external follow-ups.

## Reuse and design
- Extend `src/lib/image-resizer/resizer.ts`; preserve the Blob-returning API used by image transforms.
- Reuse `downloadImage` from the image extractor and the existing clipboard hook.
- Keep the existing preset storage key/data; extract the editor rather than replace stored client work.
- Use installed JSZip via a lazy import. Keep filenames unchanged inside numbered/placement folders to avoid collisions and unsafe path names.
- Reject reuse of `formatImageName`/slugification for downloads: those intentionally rewrite names and violate the requested original-name contract.
- Do not copy ImageTool's separate canvas implementation; its aspect-ratio behavior informs the shared resize workflow.
- No new runtime dependencies, account system, server processing, mass SEO pages, or global configuration changes.

## Slices and proof
1. Core/workflow: validation, crop positioning, budget encoding, dimension calculation, filenames, sharing, batch/ZIP. Add focused regression coverage with real browser proof for canvas behavior.
2. UI: quick/common/client workflows, existing preset editor, batch/result lifecycle, mobile actions. Test high-risk state transitions and filename downloads.
3. Discovery: static route + SEO parity gate, page task guides, cross-links and privacy-aware measurement instructions.
4. Run scoped tests, changed-file lint, project TypeScript checking, and production build (required by route/SEO changes). Exercise representative desktop/mobile flows, actual output pixels/bytes/names, ZIP contents, settings links, and direct static access.
5. Review the final diff against acceptance, fix blockers, record actual results and deferred checks. Stop every task-owned process before sign-off.

## Validation log
- Implementation completed and verified in the durable worktree above. The follow-up authorizes delivery through `main`; the Git commit and GitHub Actions run record the final delivery state.
- Reused the existing resize engine, `downloadImage`, clipboard hook, client preset storage and CRUD functions. Slugification/`formatImageName` were deliberately not reused for original upload names.
- The resizer's first-visit update modal blocked the production browser's accessibility tree. Removed it only from this page to preserve immediate access; other pages retain their existing notifications.
- Added the related image-combiner static route too: otherwise the new related-tool link would point to another missing direct static page.
- Bounds: 20 files, 20 MB/file, 100 MB input, 100 outputs, 100 MB retained output, 10,000 px/side and 40 MP/canvas. Processing is sequential. Budget encoding keeps dimensions fixed and uses the existing 10% minimum quality.
- Fixed findings before acceptance: asynchronous initial-size race; empty pixel fields incorrectly blocking percentage mode; original-format JPEG padding preview mismatch; stale result/download cancellation; duplicate file-reader error assignment; hidden upload input's keyboard focus.
- `npm run test -- src/lib/image-resizer/workflow.test.ts src/components/tools/image-resizer/ImageResizerWorkspace.test.tsx src/components/tools/image-resizer/ClientPresets.test.tsx src/lib/image-transforms/transforms.test.ts src/components/tools/ImageExtractorTool.test.tsx`: **71 passed, 6 skipped**, five files. The six skips are the existing jsdom canvas-dependent transform tests; no skips were added.
- `npx tsc --noEmit -p tsconfig.app.json`: passed.
- Changed-file ESLint covering resizer libraries, hook, components/tests, tool pages and directory: passed.
- `npm run build`: passed, including direct-route generation and metadata/canonical/sitemap/guide-content parity checks. Non-blocking bundle-size/Browserslist/WASM-import warnings were observed; those unrelated surfaces were not changed.
- Production Chromium browser, desktop 1365×1000 and mobile-emulated 390×844: **12 gates passed**. Actual output bytes/pixels/dimensions and browser-suggested filenames were checked for PNG/JPG/WebP; ZIPs were read back to verify duplicate-name preservation and per-source ratios/client placements. Impossible JPG/PNG KB limits exposed no download. Shared settings restored in a fresh tab without private data. No page runtime errors or POST/PUT requests.
- Final browser attempt: `01MA7SKTNP0PAF0GS82Y32TR32`; manager receipt `/run/user/1000/pc-e8766141.d/attempts/01MA7SKTNP0PAF0GS82Y32TR32.json`. Readiness listener was owned, environment eligible, cleanup/child termination verified. Screenshots and synthetic downloads are in that attempt's manager-owned artifact directory.
- Initial harness failures were diagnosed rather than treated as app proof: standalone command used a not-yet-existing config directory; first browser run was blocked by the update dialog; fixture seeding initially accessed about:blank localStorage. Corrected invocation, page interruption and fixture respectively; final browser run has no runtime errors.
- Build-generated `public/sitemap.xml` churn is excluded from the source change; the existing generator remains authoritative and its `dist/sitemap.xml` passed verification.
- Final `git diff --check` passed; the primary `main` checkout's original untracked files were unchanged. All four task-owned preview ports were independently rechecked closed, and all four recorded service PIDs were absent after manager-verified shutdown.
- Deferred: full-repository test/lint suites (unrelated surfaces unchanged), real-device/Safari/Firefox matrices, field performance and traffic measurements. Representative real canvas and mobile-emulated behavior were exercised, not claimed from jsdom mocks.

## Owner-only launch follow-ups
- Commit/push/automatic Pages deployment were authorized in the follow-up. Preflight confirmed `origin/main`, local `main`, and the feature base all at `7236f53`; `.github/workflows/deploy.yml` deploys pushes to `main`.
- After deployment, use Search Console URL inspection for `/tools/image-resizer`, confirm the canonical HTTP 200 page and submit it for indexing. Account ownership/access is required; no account actions were performed.
- Record Search Console impressions, clicks and CTR for the page and relevant queries before comparing a four-week post-launch window. There is no traffic baseline or measured growth claim here.
- Run a five-person first-time mobile usability pilot: resize a photo, set a KB cap and download it under its original name. Proposed pass condition: at least four complete the task without help within 60 seconds. No usage analytics was added.
- Use the built-in sample as a demo and share settings-only links in relevant content-creator/product-image workflows. External posts/promotions require owner action.
