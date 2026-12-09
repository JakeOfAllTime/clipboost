# ReelForge (repo: clipboost)

Turns long raw footage into short social clips quickly, for people who have never learned a video editor. Everything runs in the browser; only AI analysis frames go to the server.

**Read [`PROJECT_PRINCIPLES.md`](PROJECT_PRINCIPLES.md) before changing anything user-facing.** It is the quality bar: the edit loop (create clips → play clips → tweak → export) must never make the user wait, guess, or re-learn.

Current plan and phase: [`.claude/docs/plan-agent-team-2026-12.md`](.claude/docs/plan-agent-team-2026-12.md).

## Stack (verify against package.json, not memory)

- Next.js 14, **Pages router** (not App router), React 18, function components + hooks only
- Tailwind CSS 3, plus design tokens as CSS variables in `styles/globals.css`
- `@ffmpeg/ffmpeg` 0.12 (FFmpeg.wasm) for all export and processing, client side
- `lucide-react` icons
- Anthropic Messages API, called only from `pages/api/analyze-narrative.js`
  - Story mode → `ANTHROPIC_STORY_MODEL` (default Haiku 4.5)
  - Deep mode → `ANTHROPIC_DEEP_MODEL` (default Sonnet 4.6)
  - Needs `ANTHROPIC_API_KEY` (set in Vercel; locally in `.env.local`)

## Commands

```bash
npm run dev     # localhost:3000
npm run build   # must pass before any commit
npm start       # serve the production build
npm test        # unit tests (Vitest): tests/unit, pure logic in lib/
npm run test:e2e  # browser tests (Playwright): needs `npm run build` first; runs at 390px and 1440px
npm run fixtures  # regenerate tests/fixtures/*.mp4 (needs ffmpeg)
```

CI (`.github/workflows/ci.yml`) runs unit tests, build and browser tests on every PR and push to `main`.
The browser tests fail on any console error or failed request.

## Deploy

- Vercel project `clipboost`. Production: https://clipboost-ten.vercel.app
- Pushes to `main` auto-deploy to production. Other branches get preview URLs.
- Work on a branch. Only the owner merges to `main`.

## Code map

| Path | What it is |
|---|---|
| `pages/index.js` | The entire app: one ~7,600-line `ReelForge` component. Splitting it is Phase 2. |
| `lib/timeline.js`, `lib/smartgen.js` | Pure logic pulled out of `index.js` (timeline math, frame nudge, clip resolver). Unit-tested. |
| `tests/` | `unit/` (Vitest), `e2e/` (Playwright edit loop), `fixtures/` (synthetic videos: every frame shows its scene, time and frame number) |
| `pages/api/analyze-narrative.js` | Smart Gen endpoint: validates a data-only request (`lib/analysisRequest.js`), builds the prompt (`lib/prompts.js`), calls Anthropic. Per-instance rate limit. |
| `pages/api/dev-testclip(s).js` | Local-only loaders for `~/Desktop/TestClips`; return 404 in production |
| `styles/globals.css` | Design tokens (`--bg-*`, `--accent-*`, `--text-*`, `--glow-*`) and shared classes |
| `.claude/agents/` | Sub-agent prompts: `design-reviewer`, `timeline-validator` |
| `.claude/docs/` | Plans and PRDs |
| `TASK.md`, `PROGRESS.md` | Handoff notes from the Feb–Jun 2026 work sessions (local Mac paths are historical) |

Rough layout of `pages/index.js` (find exact spots with grep; line numbers drift):
- **State, autosave, undo/redo, audio mixer:** top of the component
- **Auto-generate modes:** UI Fast / Story / Deep = `autoGenMode` `'quick'` / `'smart'` / `'pro'`
- **Analysis:** `analyzeVideo` (motion, Fast mode, no API), `gatherComprehensiveFrames`, `analyzeNarrativeComprehensive`, `seekMissingMoments`, `selectFinalClips`, `applyGentleBeatSync`. `resolveAndValidateClips` (the authority for clip times and zone balance) lives in `lib/smartgen.js`.
- **Upload:** `loadVideoFile`, `optimizeVideoForEditing`, `loadDevTestClip`
- **Play Clips:** dual-video hot swap. See `buildPreviewTimeline`, `startEnhancedPreview`, `markStandbyReadyAfterFrame`, and the "Architectural Decisions" section of the principles doc.
- **Timeline and precision editing:** `createAnchorAtTime`, `deleteAnchor`, `nudgeAnchor`, the boundary map, the rail puck, and the mouse/touch handlers
- **Export:** `exportVideo` (concat → music mix → aspect crop/pad, FFmpeg.wasm)
- **Known dead code:** `transcribeVideo` (calls a removed `/api/transcribe-audio`) and `analyzeMultiModal` are never called. Remove them during Phase 2.

## Rules

- Media never leaves the browser. Only downscaled analysis frames go to `/api/analyze-narrative`.
- Prompt text lives only in `lib/prompts.js` (server side). The browser sends data, never prompts. Prompt wording changes show up as snapshot diffs (`npx vitest run -u` to accept).
- Clip times come from the frame/moment inventory, never from the model's free-text timestamps.
- Clips must spread across the video, not cluster at 0:00.
- No `alert()` or `confirm()`; use `showToast`. No modals that pop in unprompted. Empty states occupy their space before content arrives.
- Touch targets ≥ 44px. Check 390px and 1440px widths. Animate only `transform` and `opacity`.
- Use the CSS variables for colors; don't introduce new hex values.
- Keep changes small and single-purpose. Delete dead code rather than working around it. Don't add new docs unless asked.

## Verifying a change

1. `npm test`, `npm run build` and `npm run test:e2e` pass. When fixing a bug, add a test that fails without the fix.
2. Run the app and exercise the changed flow at 390px and 1440px. Playwright is available (`require('playwright')`). Check the console for errors.
3. For UI changes, take before/after screenshots.
4. For Smart Gen changes, log each clip's start/end and confirm the spread across the timeline.

## Known issues (as of 2026-12-09)

- The `/api/analyze-narrative` rate limit is in memory per serverless instance. Keep a monthly spend limit set in the Anthropic console.
- Landing hero gradient ends in a hard seam on desktop. Mobile workflow step labels truncate.
- "Choose Video" can't be reached by keyboard: the file input is `display:none` inside a `<label>`. A `test.fixme` in `tests/e2e/edit-loop.spec.js` covers it.
- Landing copy says "Drop in raw footage", but there are no drag-and-drop handlers.
- Fast mode can return a shorter reel than the Length slider asks for (30 s fixture, 20 s requested → 12 s).
- On videos over 5 min with no finale clip, `resolveAndValidateClips` fills *every* empty zone, not just the finale, so the reel can grow. Is that intended?
- `.github/workflows/claude.yml` (the `@claude` GitHub agent) needs an `ANTHROPIC_API_KEY` repo secret to run.
