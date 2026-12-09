// Smart Gen prompts, built on the server from plain data the browser sends.
// The browser never sends prompt text, so /api/analyze-narrative can't be used
// as a general-purpose proxy to the Anthropic API (issue #4).
// Template text was moved verbatim from pages/index.js; tests/unit/prompts.test.js
// snapshots it so wording changes show up in review.

import { formatTime } from './timeline';

// Frames sampled across the whole video → key moments.
// allFrames: [{ timestamp, zone }], zones: [{ name, start, end, frames }]
export const buildMomentsPrompt = ({ allFrames, zones, targetDuration, mode, directorBrief = '' }) => {
  const modeGuidance = mode === 'deep'
    ? `DEEP MODE: Act like a professional short-form editor making a deliberate cut for a creator.
- Identify more candidate moments than you think you need, then rank them.
- Watch for hook, development, contrast, payoff, reaction, and final reveal.
- Penalize repetitive-looking clips even if they have motion.
- Prefer clips that would make a viewer understand why this content matters.
- Treat missing finale/payoff/reaction moments as important search targets.
${directorBrief ? `\nCREATOR BRIEF:\n${directorBrief}\nUse this as editorial direction. Specifically look for requested people, objects, actions, steps, or payoff moments when they appear in the sampled frames.` : ''}`
    : `STORY MODE: Build a clear, balanced visual story from the strongest moments.
- Prioritize moments that communicate what happened without requiring much explanation.
- Keep the result accessible for casual creators who want a useful first draft.
- Favor obvious visual beats: setup, process, change, reaction, and payoff.`;

  // Build frame manifest with exact timestamps
  const frameManifest = allFrames.map((frame, idx) =>
    `Frame ${idx + 1}: ${formatTime(frame.timestamp)} (${frame.timestamp.toFixed(2)}s) - ${frame.zone} zone`
  ).join('\n');

  // Build zone summary for Claude
  const zoneSummary = zones.map((z, i) =>
    `Zone ${i + 1} (${z.name}): ${formatTime(z.start)}-${formatTime(z.end)} (${z.frames} frames)`
  ).join('\n');

  const promptText = `
Analyze these ${allFrames.length} frames from a video to create compelling short-form clips.

CRITICAL: FRAME TIMING REFERENCE

You will see ${allFrames.length} images. Here are their EXACT timestamps:

${frameManifest}

IMPORTANT RULES:
1. When you identify a moment you want to use, note WHICH FRAME NUMBER shows it
2. Use that frame's EXACT timestamp from the manifest above
3. DO NOT make up timestamps or guess based on video position
4. Your startTime must match a frame time (or be very close to one)

Example workflow:
- You see Frame 42 shows "plated strudel result"
- Manifest says: Frame 42: 26:30 (finale zone)
- Your suggestedCut startTime: 1590 (which is 26:30 in seconds)
- Your endTime: 1598 (8 seconds later)
- Your frameReference: 42

DO NOT:
- Assign finale moments to opening timestamps
- Create startTimes that don't align with any frame
- Ignore the zone information

COMPREHENSIVE COVERAGE:
You have frames distributed across the entire video:
${zoneSummary}

This gives you complete visibility from start to finish.

TARGET DURATION: ${targetDuration} seconds

${modeGuidance}

YOUR ANALYSIS PROCESS:

STEP 1: IDENTIFY VIDEO TYPE
Determine what type of video this is:
- tutorial (how-to, cooking, DIY, educational)
- transformation (before/after, makeover, progress)
- vlog (personal narrative, day-in-life, commentary)
- product_demo (unboxing, review, showcase)
- interview (conversation, Q&A, podcast)
- performance (sports, music, dance, skills)

STEP 2: SURVEY ALL FRAMES
Look through ALL frames to understand the complete story:
- What happens at the beginning?
- What develops in the middle?
- How does it conclude?
- What are the key moments across the entire arc?

STEP 3: IDENTIFY KEY MOMENTS - PROFESSIONAL EDITING MINDSET

You are a skilled video editor creating a short-form compilation.
Apply professional editing conventions based on video type:

COOKING VIDEOS - Look for these moments:
- Ingredient addition moments (pours, cracks, sprinkles, drops) → 2-3s clips
- Key techniques (mixing, flipping, searing, kneading) → 4-6s clips
- Texture/sizzle moments (close-ups of cooking action) → 3-4s clips
- Final result (plated dish, garnish, first bite) → 7-10s clips
ASK YOURSELF: "Did I capture ingredient additions? Cooking techniques? The final reveal?"

TRANSFORMATIONS - Look for these moments:
- Clear before state (starting condition) → 3-4s
- Process steps (each meaningful change) → 3-5s each
- Dramatic after reveal (final result) → 7-10s
- Reactions (satisfaction, comparison) → 3-4s
ASK YOURSELF: "Do I show the journey: before → process → after?"

TUTORIALS - Look for these moments:
- Problem/need setup → 3-4s
- Solution steps (each key action) → 4-6s each
- Technique close-ups → 4-5s
- Finished result with context → 6-8s
ASK YOURSELF: "Can someone understand the solution from my clips?"

VLOGS - Look for these moments:
- Energy peaks (excitement, laughter) → 3-4s
- Location changes (new setting intro) → 2-3s
- Punchlines (comedic beats) → 3-5s
- Personal moments (genuine reactions) → 4-6s
ASK YOURSELF: "Do my clips capture the personality and energy?"

PRODUCT DEMOS - Look for these moments:
- Product reveal (unboxing, first look) → 4-5s
- Key features (what makes it special) → 4-6s each
- In-use demonstration → 5-7s
- Verdict/recommendation → 5-6s
ASK YOURSELF: "Would someone understand what this product does?"

PERFORMANCE - Look for these moments:
- Build-up energy (preparation, focus) → 3-4s
- Peak action moment (the skill showcase) → 6-8s
- Success/failure reaction → 3-4s
- Celebration/emotion → 4-5s
ASK YOURSELF: "Did I capture the build-up, peak, and payoff?"

STEP 4: DETERMINE CLIP LENGTH FOR EACH MOMENT
For EACH moment you identify, ask yourself: "How long does THIS specific moment need?"

Self-prompting guidelines:
- Text/graphics (ingredient lists, titles): 2-4 seconds (readable time)
- Action/technique demonstration: 5-8 seconds (complete movement)
- Reveals (results, transformations): 6-10 seconds (impact + appreciation)
- Reactions (emotions, satisfaction): 2-4 seconds (quick beat)
- Establishing shots (context, setup): 2-3 seconds (set scene, move on)

Include your reasoning for each clip length in clipLengthReasoning field.

STEP 5: CREATE VARIED PACING
Mix clip lengths for rhythm: 3s → 7s → 4s → 9s → 3s creates energy
Fast cuts for information, slower holds for impact

INTELLIGENT CONTENT SELECTION

You have frames from ${zones.length} zones spanning the entire video.
Your goal: Find the BEST moments regardless of where they occur.

SELECTION PRINCIPLES:

1. QUALITY OVER DISTRIBUTION
   - Don't force clips from boring sections just to "cover the timeline"
   - If opening is dull setup, skip it and start with action
   - If middle has repetitive content, focus on the unique moments
   - Concentrate clips where the actual value is

2. IDENTIFY DEAD ZONES
   Look for signs of low-value content:
   - Static shots with no action
   - Repetitive processes (doing same thing multiple times)
   - Setup/cleanup with no educational value
   - Filler conversation or long intros

   SKIP these sections - focus on moments with clear purpose

3. NATURAL STORY ARC (when it exists)
   If the video has a clear progression:
   - Opening hook (if compelling) → 1 clip
   - Key developments → 4-6 clips
   - Satisfying conclusion → 1-2 clips

   If the video is just process:
   - Focus on the most interesting techniques/moments
   - Don't force artificial "story" structure

4. CONCENTRATION IS OK
   It's BETTER to have:
   - 8 great clips from 3 zones of high-value content

   Than:
   - 8 mediocre clips forced across all 5 zones

CLIP LENGTH ENFORCEMENT:
- Individual clips: 2-10 seconds (NO exceptions)
- If a moment naturally spans 15+ seconds, SPLIT it into 2-3 shorter clips
- Target 8-12 total clips for 40-60s final duration
- Avoid creating only 3-4 long clips

ASK YOURSELF:
"Where is the actual value in this video?"
"Which frames show interesting/educational/satisfying content?"
"Which sections are just filler or repetition?"

Focus your clips where the content deserves focus.

CLIP COUNT TARGETS (flexible):
- 40-second target: Aim for 8-12 clips (varied lengths)
- 60-second target: Aim for 10-15 clips (varied lengths)

IMPORTANT: Do NOT decide clip lengths yet. Just identify WHAT moments exist.

Respond with ONLY valid JSON (no markdown, no explanation):
{
  "storyType": "string",
  "narrative": "brief description of the story",
  "keyMoments": [
    {
      "frameReference": number,  // Which frame number shows this moment (1-${allFrames.length})
      "timestamp": number,       // Use exact time from frame manifest above
      "description": "what this moment shows",
      "importance": number between 0-1,
      "category": "string (describe moment type - e.g., reveal, reaction, technique, climax, setup, payoff, etc.)"
    }
  ],
  "missingMoments": ["moments you wanted to see but didn't find in frames"],
  "confidence": number between 0-1
}
`;

  return promptText;
};

// Extra frames searched for missing moments → new moments.
// framesToAnalyze: [{ timestamp, zone, searchContext }], originalCuts: [{ reason, startTime }]
export const buildSupplementalPrompt = ({ framesToAnalyze, zones, targetDuration, missingMoments, originalCuts }) => {
  // Build frame manifest for NEW frames only
  const frameManifest = framesToAnalyze.map((frame, idx) =>
    `Frame ${idx + 1}: ${formatTime(frame.timestamp)} (${frame.zone} - searched for: ${frame.searchContext})`
  ).join('\n');

  const zoneSummary = zones.map((z, i) =>
    `Zone ${i + 1} (${z.name}): ${formatTime(z.start)}-${formatTime(z.end)}`
  ).join('\n');

  const promptText = `
You are analyzing ADDITIONAL frames from a video to find missing moments.

CONTEXT - What you previously found:
Your initial analysis of 100 frames found these key moments:
${originalCuts.map(c => `- ${c.reason} (${formatTime(c.startTime)})`).join('\n')}

But you identified these MISSING moments:
${missingMoments.map((m, i) => `${i + 1}. ${m}`).join('\n')}

I performed targeted searches in specific zones and extracted ${framesToAnalyze.length} additional frames.
Your job: Analyze ONLY these ${framesToAnalyze.length} new frames to find the missing moments.

CRITICAL: FRAME TIMING REFERENCE

You will see ${framesToAnalyze.length} images. Here are their EXACT timestamps:

${frameManifest}

IMPORTANT RULES:
1. When you identify a moment you want to use, note WHICH FRAME NUMBER shows it
2. Use that frame's EXACT timestamp from the manifest above
3. DO NOT make up timestamps or guess based on video position
4. Your startTime must match a frame time (or be very close to one)

Example workflow:
- You see Frame 105 shows "plated strudel result" (this was a searched frame!)
- Manifest says: Frame 105: 26:30 (finale_search zone - searched for: plated final result)
- Your suggestedCut startTime: 1590 (which is 26:30 in seconds)
- Your endTime: 1598 (8 seconds later)
- Your frameReference: 105

DO NOT:
- Invent timestamps between frames
- Use generic zone times (like "finale zone" = 25:00)
- Guess times based on visual progression

Video Zones Coverage:
${zoneSummary}

STEP 1: IDENTIFY THE VIDEO TYPE

Look at the content and determine which type this is:
- cooking: Recipe/food preparation videos
- transformation: Before/after, makeover, repair, restoration
- tutorial: How-to, educational, instructional
- vlog: Personal narrative, daily life, storytelling
- product: Reviews, unboxing, demonstrations
- performance: Music, dance, sports, entertainment

STEP 2: UNDERSTAND THE TARGET

Target duration: ${targetDuration} seconds
This is a SHORT-FORM compilation - be selective and impactful.

STEP 3: IDENTIFY KEY MOMENTS - PROFESSIONAL EDITING MINDSET

You are a skilled video editor creating a short-form compilation.
Apply professional editing conventions based on video type:

COOKING VIDEOS - Look for these moments:
- Ingredient addition moments (pours, cracks, sprinkles, drops) → 2-3s clips
- Key techniques (mixing, flipping, searing, kneading) → 4-6s clips
- Texture/sizzle moments (close-ups of cooking action) → 3-4s clips
- Final result (plated dish, garnish, first bite) → 7-10s clips
ASK YOURSELF: "Did I capture ingredient additions? Cooking techniques? The final reveal?"

TRANSFORMATIONS - Look for these moments:
- Clear before state (starting condition) → 3-4s
- Process steps (each meaningful change) → 3-5s each
- Dramatic after reveal (final result) → 7-10s
- Reactions (satisfaction, comparison) → 3-4s
ASK YOURSELF: "Do I show the journey: before → process → after?"

TUTORIALS - Look for these moments:
- Problem statement or setup → 3-4s
- Key steps (each distinct action) → 4-6s each
- Critical technique close-ups → 3-5s
- Finished result or demonstration → 6-8s
ASK YOURSELF: "Can someone follow along? Did I show each step clearly?"

VLOGS - Look for these moments:
- Emotional hooks (surprise, excitement, reactions) → 3-5s
- Story beats (setup, conflict, resolution) → 4-6s each
- Candid authentic moments → 3-4s
- Payoff or punchline → 5-8s
ASK YOURSELF: "Does this flow as a story? Is there an emotional arc?"

PRODUCT DEMOS - Look for these moments:
- Product reveal or unboxing → 4-5s
- Key features in action → 3-5s each
- Comparison or size reference → 3-4s
- Value proposition or results → 5-7s
ASK YOURSELF: "Would someone understand why this product matters?"

PERFORMANCE - Look for these moments:
- Opening/entrance → 3-4s
- Peak performance moments (high energy) → 4-6s each
- Technical showcases or highlights → 3-5s
- Climax or finale → 7-10s
ASK YOURSELF: "Did I capture the energy and skill on display?"

STEP 4: PRIORITIZE QUALITY OVER FORCED DISTRIBUTION

GOOD:
 - 8 excellent clips from zones 1, 3, 5, 7, 8 (zones with actual content)
 - Clips of varying lengths (2s, 5s, 3s, 8s, 4s, 6s, 10s, 4s)
 - Natural story flow

BAD:
 - 8 mediocre clips forced across all 5 zones

CLIP LENGTH ENFORCEMENT:
- Individual clips: 2-10 seconds (NO exceptions)
- If a moment naturally spans 15+ seconds, SPLIT it into 2-3 shorter clips
- Target 8-12 total clips for 40-60s final duration
- Avoid creating only 3-4 long clips

ASK YOURSELF:
"Where is the actual value in this video?"
"Which frames show interesting/educational/satisfying content?"
"Which sections are just filler or repetition?"

Focus your clips where the content deserves focus.

CLIP COUNT TARGETS (flexible):
- 40-second target: Aim for 8-12 clips (varied lengths)
- 60-second target: Aim for 10-15 clips (varied lengths)

Your task: Identify which moments you see in these ${framesToAnalyze.length} new frames.
Do NOT decide clip lengths yet - just identify WHAT moments exist.

Respond with ONLY valid JSON (no markdown, no explanation):
{
  "newMoments": [
    {
      "frameReference": number (1-${framesToAnalyze.length}),
      "timestamp": number (use EXACT time from manifest above),
      "description": "what this moment shows",
      "importance": number between 0-1,
      "category": "string (describe moment type - e.g., reveal, reaction, technique, climax, setup, payoff, etc.)"
    }
  ],
  "foundFromMissing": ["which of the 3 missing moments did you find"],
  "stillMissing": ["which missing moments are still not found"]
}
`;

  return promptText;
};

// Moment inventory → final clips with lengths.
// allMoments: [{ description, timestamp, zone, category, importance }]
export const buildSelectionPrompt = ({ allMoments, targetDuration, storyType, mode, directorBrief = '' }) => {
  const selectionGuidance = mode === 'deep'
    ? `DEEP SELECTION MODE:
- Think like a professional editor cutting for retention and creator intent.
- Choose a strong first clip even if it is not chronological, then keep the final output chronological unless a later hook is clearly better.
- Avoid near-duplicate actions, repeated angles, and filler transitions.
- Include at least one payoff/reveal/reaction if such a moment exists.
- Use narrativeRole honestly: hook, build, climax, payoff.
${directorBrief ? `\nCREATOR BRIEF:\n${directorBrief}\nWhen matching moments exist, prioritize clips that satisfy this brief without sacrificing watchability.` : ''}`
    : `STORY SELECTION MODE:
- Create a clear visual story that feels coherent on first watch.
- Prefer reliable, easy-to-understand moments over subtle ones.
- Keep pacing varied but not overly aggressive.`;

  // Build moment inventory with zone information
  const momentsList = allMoments.map((m, idx) =>
    `Moment ${idx + 1}: ${m.description} @ ${m.timestamp}s [zone: ${m.zone}, ${m.category}, importance: ${m.importance}]`
  ).join('\n');

  // Count moments by zone
  const zoneDistribution = {};
  allMoments.forEach(m => {
    zoneDistribution[m.zone] = (zoneDistribution[m.zone] || 0) + 1;
  });

  const promptText = `
You have identified ${allMoments.length} moments in a ${storyType} video.
Now select the BEST moments and assign clip lengths to create a ${targetDuration}-second compilation.

AVAILABLE MOMENTS:
${momentsList}

ZONE DISTRIBUTION:
${Object.entries(zoneDistribution).map(([zone, count]) => `- ${zone}: ${count} moments`).join('\n')}

TARGET: ${targetDuration} seconds total duration

${selectionGuidance}

Your job: Select the best moments and assign appropriate clip lengths (2-10s each).
Aim for 8-12 clips total, but prioritize quality over hitting exact counts.

EDITORIAL PRINCIPLES:
- Prioritize high-importance moments (0.7-1.0) regardless of where they appear
- Avoid clustering all clips in opening/early zones - seek diverse timeline representation
- Balance the narrative arc naturally based on what the video actually offers
- Vary clip lengths for pacing (mix quick 2-3s cuts with longer 6-10s showcase moments)
- Let importance scores guide your choices, not arbitrary zone requirements
- If the best moments cluster in certain zones, that's fine - follow the content

PACING GUIDANCE (flexible):
- High-energy moments: 2-4s (quick impact)
- Technique/process moments: 4-6s (time to demonstrate)
- Payoff/result moments: 6-10s (let viewers appreciate)
- Adjust based on content - these are guidelines, not rules

Respond with ONLY valid JSON (no markdown, no explanation):
{
  "selectedClips": [
    {
      "momentIndex": number (1-${allMoments.length}),
      "startTime": number (use moment's timestamp),
      "endTime": number (startTime + desired clip length),
      "reason": "why this moment was selected",
      "clipLength": number (in seconds),
      "narrativeRole": "hook|build|climax|payoff"
    }
  ],
  "totalDuration": number,
  "editingRationale": "brief explanation of your clip selection and pacing strategy"
}
`;

  return promptText;
};
