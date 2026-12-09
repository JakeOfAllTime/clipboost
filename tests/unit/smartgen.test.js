import { describe, expect, it, vi } from 'vitest';
import { resolveAndValidateClips } from '../../lib/smartgen';

vi.spyOn(console, 'log').mockImplementation(() => {});
vi.spyOn(console, 'warn').mockImplementation(() => {});

const ZONES = ['opening', 'early', 'middle', 'late', 'finale'];

// A 10-minute video with two moments per zone, evenly spaced.
const DURATION = 600;
const moments = Array.from({ length: 10 }, (_, i) => ({
  timestamp: i * 60 + 5,
  zone: ZONES[Math.floor(i / 2)],
  importance: 0.5 + (i % 2) * 0.2,
  description: `moment ${i + 1}`
}));

const zonesOf = clips => clips.map(c => c._zone);

// Same moments compressed into a 2-minute video: short enough (<= 5 min) that
// a missing finale does not trigger rebalancing.
const SHORT = 120;
const shortMoments = moments.map(m => ({ ...m, timestamp: m.timestamp / 5 }));

describe('resolveAndValidateClips', () => {
  it('takes start times from the moment inventory, not the model', () => {
    const clips = resolveAndValidateClips(
      [
        { momentIndex: 3, startTime: 0, clipLength: 4 },
        { momentIndex: 9, startTime: 0, clipLength: 6 }
      ],
      moments,
      DURATION
    );
    expect(clips.map(c => c.start)).toEqual([125, 485]);
    expect(clips.map(c => c.end)).toEqual([129, 491]);
  });

  it('does not pile clips at 0:00 when the model omits startTime (regression)', () => {
    const selected = [1, 3, 5, 7, 9].map(momentIndex => ({ momentIndex, clipLength: 4 }));
    const clips = resolveAndValidateClips(selected, moments, DURATION);
    expect(clips).toHaveLength(5);
    expect(clips.filter(c => c.start === 0)).toHaveLength(0);
    expect(new Set(zonesOf(clips))).toEqual(new Set(ZONES));
  });

  it('clamps clip length to 1.5–10 s', () => {
    const clips = resolveAndValidateClips(
      [
        { momentIndex: 1, clipLength: 0.2 },
        { momentIndex: 5, clipLength: 45 }
      ],
      shortMoments,
      SHORT
    );
    expect(clips[0].end - clips[0].start).toBe(1.5);
    expect(clips[1].end - clips[1].start).toBe(10);
  });

  it('keeps clips inside the video', () => {
    const late = [{ timestamp: 599.5, zone: 'finale', importance: 1 }];
    const [clip] = resolveAndValidateClips([{ momentIndex: 1, clipLength: 8 }], late, DURATION);
    expect(clip.start).toBe(599);
    expect(clip.end).toBe(600);
  });

  it('drops near-duplicate starts', () => {
    const clips = resolveAndValidateClips(
      [{ momentIndex: 2 }, { momentIndex: 2 }, { startTime: 13.04 }],
      shortMoments,
      SHORT
    );
    expect(clips).toHaveLength(1);
  });

  it('on long videos without a finale clip, fills every empty zone', () => {
    // Documents current behaviour: one clip in a 10-minute video becomes one per zone.
    const clips = resolveAndValidateClips([{ momentIndex: 1 }], moments, DURATION);
    expect(zonesOf(clips)).toEqual(ZONES);
  });

  it('adds a finale clip on videos over 5 minutes when none was picked', () => {
    const clips = resolveAndValidateClips(
      [1, 3, 5, 7].map(momentIndex => ({ momentIndex, clipLength: 4 })),
      moments,
      DURATION
    );
    expect(zonesOf(clips)).toContain('finale');
    // The strongest unused finale moment wins (moment 10, importance 0.7).
    expect(clips.at(-1).start).toBe(545);
  });

  it('does not force a finale clip on short videos', () => {
    const clips = resolveAndValidateClips([{ momentIndex: 1 }, { momentIndex: 3 }], shortMoments, SHORT);
    expect(zonesOf(clips)).not.toContain('finale');
  });

  it('swaps out the weakest clip of an overloaded zone instead of growing the reel', () => {
    const allOpening = [
      { timestamp: 2, zone: 'opening', importance: 0.9 },
      { timestamp: 8, zone: 'opening', importance: 0.1 },
      { timestamp: 14, zone: 'opening', importance: 0.8 },
      { timestamp: 290, zone: 'finale', importance: 0.6 }
    ];
    const clips = resolveAndValidateClips(
      [1, 2, 3].map(momentIndex => ({ momentIndex, clipLength: 3 })),
      allOpening,
      300
    );
    expect(clips).toHaveLength(3);
    expect(clips.map(c => c.start)).toEqual([2, 14, 290]);
  });

  it('returns clips sorted by start time', () => {
    const clips = resolveAndValidateClips([9, 1, 5].map(momentIndex => ({ momentIndex })), moments, DURATION);
    const starts = clips.map(c => c.start);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
  });

  it('returns [] for empty or invalid input', () => {
    expect(resolveAndValidateClips([], moments, DURATION)).toEqual([]);
    expect(resolveAndValidateClips(null, moments, DURATION)).toEqual([]);
  });
});
