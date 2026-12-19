# Image resizer: comparison and grouped side panels

## Scope
- Base: deployed `3333e660aebe4c56ba2e1817f124fd93c7c394fa`.
- Branch: `feat/image-resizer-comparison`.
- Durable checkout: `/home/anivaryam/.local/share/opencode/worktree/1bd375/image-resizer-usability`.
- UI implementation followed by the user's explicit authorization to commit, fast-forward/push `main`, and trigger the automatic GitHub Pages deployment.

## Acceptance
- Original stays visible beside live preview or encoded result. Switching the output view never hides the original.
- Desktop panels are Size & presets (left), Comparison (center), and Framing & export (right).
- Common controls fit without panel scrolling at 1365×768 and 1365×1000; advanced preset management/help can scroll. Both images and primary actions remain visible.
- Narrow layouts retain simultaneous comparison and independently collapsible, state-preserving setting groups, with correct focus recovery.
- Preserve filenames, crop behavior, batch/ZIP, byte limits, sharing, local processing and stale-result invalidation.

## Reuse / limits
- Reuse existing image preview, controls, preset editor, workflow and Collapsible primitives.
- Extract one local SettingsPanel shell for both groups instead of duplicating the previous sidebar or introducing global navigation Sidebar cookies/shortcuts.
- Extend the existing mobile hook with an optional breakpoint; retain its 768 px default for existing callers, and test compatibility. Three desktop columns start at 1024 px.
- No encoder/workflow/dependency changes, no unrelated global layout work, no new image-editing capabilities.

## Proof
- Baseline: 69 existing scoped tests passed.
- Extend existing workspace tests for simultaneous comparison, field grouping, independent collapse/drafts/focus, and default/custom breakpoint compatibility.
- Run scoped tests, lint, TypeScript, production build/SEO and diff checks.
- Extend the existing browser harness: panel order/grouping, no common-control scrolling, side-by-side original and preview/result on desktop/tablet/mobile, original unchanged during real crop edits, existing pixel/byte/filename/ZIP proof.
- Review screenshots, remove only generated sitemap churn, stop every owned process, record actual results and leave unrelated work untouched.

## Validation
- Implementation completed and verified on `feat/image-resizer-comparison`. The subsequent user request authorizes delivery through `main`; Git history and the matching Pages Actions run record the final delivery state.
- `npm run test -- src/components/tools/image-resizer/ImageResizerWorkspace.test.tsx src/components/tools/image-resizer/ClientPresets.test.tsx src/lib/image-resizer/workflow.test.ts` — **73 passed**, no skips (22 workspace/breakpoint, 4 preset editor, 47 workflow).
- Extended the existing workspace tests for both comparison images across live/result switches and invalid settings, one instance of each grouped field, independent panel collapse/draft retention, focus recovery for each group, and real-hook default/custom breakpoint boundaries and listener cleanup.
- `npx tsc --noEmit -p tsconfig.app.json` — passed.
- Scoped ESLint for workspace, workspace tests, SettingsPanel, ClientPresets and use-mobile — passed without warnings. No repository format script exists; diff whitespace checks also passed.
- `npm run build` — passed, including direct-route, metadata, canonical, sitemap and guide-parity checks. Existing non-blocking Browserslist, WASM-module externalization and large-chunk warnings remain outside this task.
- Extended the existing production Chromium harness — **19 gates passed**, covering desktop 1365×1000 and 1365×768, the 1023/1024×768 collapse boundary, tablet 820×1000 and mobile-emulated 390×844.
- Verified left/center/right geometry, framing/export subgroups, all four common size modes and three framing options without panel scrolling in the short desktop, both images above the action bar, real live crop changes with unchanged original pixels, result/download invalidation, independent help scrolling without document/preview movement, state/focus recovery and mobile filenames.
- Preserved actual encoded pixel/byte/format proof, JPG/PNG unattainable-limit failures, percentage/placement ZIP contents, filename/Unicode preservation, private-data-free settings sharing, no upload requests and no browser runtime errors.
- Final receipt: `/run/user/1000/pc-abbd68c0.d/attempts/01MA7X0GRD5WNXRQ9PZ0M3M948.json`. Environment eligible, readiness listener owned, cleanup passed with service/child termination verified. Artifacts are in the matching `artifacts/01MA7X0GRD5WNXRQ9PZ0M3M948/` directory.
- Reviewed desktop editor/short-height, tablet, mobile-collapse and advanced preset-editor screenshots. The narrower preset editor now wraps names/buttons and stacks entry fields without horizontal scrolling; its existing add/rename/storage tests remain passing.
- Diagnosed the first short-height failure: the right panel had 542 px of content in 469 px. Browser element measurements showed excess inline label/control line boxes; switched those groups to grid spacing, preserving control sizes and the no-scroll gate.
- The additional advanced-preset browser gate then reproduced horizontal overflow from the old fixed-width/flex forms in the narrower panel. Adjusted only ClientPresets layout classes and retained the regression gate, including readable placement dimensions.
- Reuse decision: retained ImagePreview, ClientPresets, Collapsible and useIsMobile. Rejected the global navigation Sidebar because its navigation state/cookies/shortcuts do not belong in this editor; the local SettingsPanel owns only shared collapse/layout/focus behavior.
- Encoder, workflow, global navigation, dependencies and lockfile unchanged. Excluded only this task's generated `public/sitemap.xml` churn; final sitemap diff is empty. Primary checkout and its unrelated untracked work were untouched.
- All five task-owned preview-service PIDs (51425, 51627, 52953, 53265, 54637) independently absent; their ports (40485, 41623, 39851, 43387, 41225) independently released. No server retained.
- No out-of-codebase plan file was created. Deferred: unrelated repository-wide suites, real-device/Safari/Firefox coverage and arbitrary very-short/zoomed viewport matrices. Overflow remains available for advanced content and unusually constrained windows.
- Delivery preflight fetched origin and confirmed feature base, local `main` and `origin/main` at `3333e66`. Rechecked all 73 focused tests, TypeScript and diff checks with unchanged product code; retained the matching lint/build/19-browser-gate proof above. The existing Pages workflow deploys pushes to `main`.
