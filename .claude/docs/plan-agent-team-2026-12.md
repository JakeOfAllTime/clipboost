# Plan: Review, sharpen, and ship ReelForge with a small agent team

Status: Phases 0 and 1 done (2026-12-09). Next: Phase 2.

## Decisions (2026-12-09)
- **Goal:** a learning project first, a portfolio piece, and a real product later if it earns it. The product idea: make short videos quickly without having to learn a video editor.
- **Canonical deploy:** Vercel project `clipboost`, production domain `clipboost-ten.vercel.app`, auto-deployed from `main`. Retire `clipboost-loupe-refactor`.
- **Consequence:** agent work lands on branches and only produces Vercel preview URLs. Production changes only when Jake merges to `main`.
- **Test media:** two tiers. Generated synthetic clips (Tier 1) run in CI; Jake's real footage (Tier 2) is used for manual judgement of AI quality.

## Where the project stands (checked 2026-12-09)

**Working:**
- `npm run build` passes. First load is 124 kB, which is small for an editor.
- The landing screen renders cleanly at 1440px and on iPhone 13, with no console errors and no horizontal scroll.
- `PROJECT_PRINCIPLES.md` is a strong spec ("the edit loop is sacred"). Agents should treat it as the bar for every change.
- The last ~50 commits (Feb–Jun 2026) show steady, well-scoped product work: dual-video Play Clips, the precision trimmer, Simple/Pro modes, and Story/Deep AI modes.

**Blocking agent-scale work:**
1. **One 7,586-line component** (`pages/index.js`, 80 `useState` calls, 27 `useEffect` calls). Parallel agents would all edit the same file. That leads to merge conflicts, and every agent has to re-read thousands of lines it doesn't need. Most agent slop comes from this.
2. **No tests or CI checks at all.** Today "done" means "someone clicked around." Agents need a pass/fail gate that doesn't depend on their own judgment.
3. **Stale, oversized context.** `CLAUDE.md` is 53 KB and gets some facts wrong: it says Next 13 (the app is on 14) and Sonnet 4.5 (the app uses Haiku 4.5 and Sonnet 4.6). It's also full of aspirational process. Agents read it as truth.
4. **The API route is an open proxy.** `/api/analyze-narrative` forwards whatever `messages` the browser sends, so anyone can spend the Anthropic key on any prompt. The rate limit lives in memory, per instance.
5. **Repo dead weight:** `clipboost-production/`, `api-archive/`, `GitHub/Workflows/` (a duplicate of `.github`), two 2.5 MB PNGs, the `.ps1` and snapshot `.txt` files, and the unused `multer` and `@supabase/supabase-js` deps (multer 1.x has known CVEs). `.github/workflows/claude.yml` pins an old model.
6. **Two production URLs** (`clipboost-ten.vercel.app`, `clipboost-loupe-refactor.vercel.app`). Pick one canonical project.

**UI nits spotted on the landing page:**
- Desktop: the hero gradient stops in a hard horizontal seam at about 400px and cuts through the upload card.
- Mobile: step chips truncate ("Choose mom…", "Preview and e…").
- One icon-only button has no accessible name.

## Operating principles (anti-slop)

These follow the "agents as careful engineers, not code firehoses" school:

- **Small, single-purpose PRs.** Aim for under ~300 changed lines and one reason to exist. Never "while I was in there…".
- **Evidence or it didn't happen.** Every PR carries the test it added or ran, plus before/after screenshots at 390px and 1440px for UI changes. A PR description is not evidence.
- **Fresh-context review.** The reviewer agent did not write the code. It reads the diff and the principles, not the implementer's summary.
- **Deterministic gates first, model judgment second.** Build, unit tests, and Playwright smoke tests must pass before any reviewer agent looks.
- **Delete more than you add.** No new docs, wrappers, or abstractions unless a task needs them.
- **Humans own taste and merges.** Agents open PRs. Jake merges after checking the Vercel preview.

## The team (keep it small)

| Role | What it does | Gate it must pass |
|---|---|---|
| Implementer | One issue, one branch/worktree, one PR | Build + tests + screenshots attached |
| Reviewer | Adversarial read of the diff against `PROJECT_PRINCIPLES.md` | Must list concrete defects or say "none found" with reasons |
| Verifier | Drives the Vercel preview with Playwright: upload fixture → Make Clips → Play Clips → export | Scripted flow passes; screenshots at 390 and 1440 |
| Jake | Product taste, priorities, merge | Clicks the preview on his phone |

Three agent roles, not ten. Add more only when a real bottleneck appears.

## Phases

### Phase 0: Decide and clean up (done 2026-12-09)
- Decide the goal (portfolio piece, niche product, or learning project). It sets the bar for everything below.
- Pick the canonical Vercel project and retire the other.
- Delete the dead weight listed above. Remove the unused deps.
- Rewrite `CLAUDE.md` into a short, true file (~150 lines): stack, file map, commands, principles link, how to verify. Move the process essays into `.claude/docs/` or delete them.

### Phase 1: Build the safety net (done 2026-12-09)
Shipped: `lib/` extraction of four pure helpers, 27 Vitest unit tests, a 30 s synthetic fixture, Playwright edit-loop tests at 390px/1440px (landing, make clips, Play Clips, Fast Original export) and a CI workflow.
Deferred: the recorded-response Smart Gen eval. It needs real footage and real API responses to record, so it moves to the Phase 3 Smart Gen lane.
Found: the keyboard-unreachable upload, the missing drag-and-drop, Fast mode under-filling the Length, and the empty-zone fill behaviour (see CLAUDE.md "Known issues").

Original scope:
- Add a tiny generated video fixture (ffmpeg testsrc, ~10s, a few hundred KB) checked into `tests/fixtures/`.
- Add unit tests (Vitest) for pure logic: `resolveAndValidateClips`, timeline math, frame/time rounding, and overlap clamping.
- Add a Playwright smoke test for the core loop: load fixture → manual clip → Play Clips → export starts. Run it at 390px and 1440px.
- Add a Smart Gen eval that uses recorded API responses, so the clip-distribution checks run without spending tokens.
- Add a GitHub Actions workflow on PRs: build, unit tests, and Playwright against `next start`.

### Phase 2: Split the monolith (several small PRs, sequential, behavior-preserving)
Order matters. Each step is its own PR and has to pass Phase 1's gates.
1. Extract pure functions into `lib/` (timeline, smartgen, export, audio/beat).
2. Extract hooks (`usePlayClips` dual-video engine, `useAnchors` + undo, `useSmartGen`, `useExport`).
3. Extract components (Upload, Workflow strip, Player, ClipsBar, Timeline, PrecisionTrimmer, ExportPanel).

Target: no file over ~800 lines. Each later lane then owns different files.

### Phase 3: Parallel lanes (agents in separate worktrees)
- **Security:** move prompt construction server-side so the route accepts only frames and params; validate input; use a durable rate limit; set a spend cap.
- **Smart Gen quality:** run the eval suite on real clips and tune the prompts/resolver against it.
- **UX polish:** fix the hero seam, mobile chip truncation, and a11y names, then work through `PROJECT_PRINCIPLES.md`'s checklist screen by screen.
- **Performance/mobile:** lazy-load FFmpeg.wasm, measure Play Clips transition time on mobile emulation, and track export time.

### Phase 4: Ship rhythm
PR → CI green → reviewer agent → verifier on the Vercel preview → Jake checks it on his phone → merge → production. Done weekly or per lane, not in big-bang releases.

## Is it worth it?

The tech isn't the risk. The bundle is lean, the build is clean, and the principles are good. The market is: auto-clippers (Opus Clip, CapCut, Descript) are crowded and well funded.

The defensible angles are privacy (footage never leaves the device) and a fast edit loop that feels great on mobile. Those fit a niche, such as barbers, cooks, or artists making clips from phone footage, better than a general tool.

Phases 0–2 are worth doing whatever the goal. They are cheap, they make every later change safer, and they turn the repo into something agents (and people) can work in. Commit to Phase 3+ once the goal is chosen.

## Open questions for Jake
1. Goal: portfolio, product with users, or learning?
2. Which Vercel project and URL is canonical?
3. Is there a monthly budget for agent runs and Anthropic API spend?
4. Are there real test videos you can share (or should we use generated fixtures only)?
