// Snapshots the Smart Gen prompt text so any wording change is visible in review.
// After an intended prompt change, update with: npx vitest run -u
import { expect, it } from 'vitest';
import { buildMomentsPrompt, buildSelectionPrompt, buildSupplementalPrompt } from '../../lib/prompts';

const zones = [
  { name: 'opening', start: 0, end: 60, frames: 2 },
  { name: 'finale', start: 540, end: 600, frames: 1 }
];
const allFrames = [{ timestamp: 1.5, zone: 'opening' }, { timestamp: 590, zone: 'finale' }];
const allMoments = [
  { description: 'chop', timestamp: 12, zone: 'opening', category: 'technique', importance: 0.7 },
  { description: 'plate', timestamp: 590, zone: 'finale', category: 'payoff', importance: 0.9 }
];

it('moments prompt (story, deep with brief)', () => {
  expect(buildMomentsPrompt({ allFrames, zones, targetDuration: 40, mode: 'story' })).toMatchSnapshot();
  expect(buildMomentsPrompt({ allFrames, zones, targetDuration: 40, mode: 'deep', directorBrief: 'find the plated dish' })).toMatchSnapshot();
});

it('supplemental prompt', () => {
  expect(
    buildSupplementalPrompt({
      framesToAnalyze: [{ timestamp: 580, zone: 'finale_search', searchContext: 'plated dish' }],
      zones,
      targetDuration: 40,
      missingMoments: ['plated dish'],
      originalCuts: [{ reason: 'chop', startTime: 12 }]
    })
  ).toMatchSnapshot();
});

it('selection prompt (story, deep with brief)', () => {
  expect(buildSelectionPrompt({ allMoments, targetDuration: 40, storyType: 'tutorial', mode: 'story' })).toMatchSnapshot();
  expect(buildSelectionPrompt({ allMoments, targetDuration: 40, storyType: 'tutorial', mode: 'deep', directorBrief: 'find the plated dish' })).toMatchSnapshot();
});
