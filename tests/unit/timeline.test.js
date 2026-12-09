import { describe, expect, it } from 'vitest';
import {
  FRAME_STEP,
  computePreviewTimeline,
  findSegmentAtTime,
  formatTime,
  nudgeBoundary
} from '../../lib/timeline';

describe('formatTime', () => {
  it('formats minutes and zero-padded seconds', () => {
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(9.99)).toBe('0:09');
    expect(formatTime(75)).toBe('1:15');
    expect(formatTime(3600)).toBe('60:00');
  });

  it('treats missing values as 0:00', () => {
    expect(formatTime(null)).toBe('0:00');
    expect(formatTime(undefined)).toBe('0:00');
    expect(formatTime(NaN)).toBe('0:00');
  });
});

describe('computePreviewTimeline', () => {
  const anchors = [
    { id: 'b', start: 20, end: 24 },
    { id: 'a', start: 5, end: 8 },
    { id: 'c', start: 40, end: 42.5 }
  ];

  it('plays clips back to back in source order', () => {
    const { timeline, totalDuration } = computePreviewTimeline(anchors);
    expect(timeline.map(s => s.anchorId)).toEqual(['a', 'b', 'c']);
    expect(timeline.map(s => [s.previewStart, s.previewEnd])).toEqual([[0, 3], [3, 7], [7, 9.5]]);
    expect(totalDuration).toBe(9.5);
  });

  it('keeps source times so preview and export cut at the same frames', () => {
    const { timeline } = computePreviewTimeline(anchors);
    expect(timeline[1]).toMatchObject({ sourceStart: 20, sourceEnd: 24, duration: 4 });
  });

  it('runs music linearly from its start offset', () => {
    const { timeline } = computePreviewTimeline(anchors, 12);
    expect(timeline.map(s => s.musicTime)).toEqual([12, 15, 19]);
  });

  it('does not reorder the caller\'s array', () => {
    const copy = anchors.map(a => ({ ...a }));
    computePreviewTimeline(anchors);
    expect(anchors).toEqual(copy);
  });

  it('handles no clips', () => {
    expect(computePreviewTimeline([])).toEqual({ timeline: [], totalDuration: 0 });
  });
});

describe('findSegmentAtTime', () => {
  const { timeline } = computePreviewTimeline([
    { id: 'a', start: 0, end: 2 },
    { id: 'b', start: 10, end: 13 }
  ]);

  it('finds the segment playing at a preview time', () => {
    expect(findSegmentAtTime(timeline, 0).anchorId).toBe('a');
    expect(findSegmentAtTime(timeline, 1.99).anchorId).toBe('a');
    expect(findSegmentAtTime(timeline, 2).anchorId).toBe('b');
  });

  it('falls back to the last segment past the end', () => {
    expect(findSegmentAtTime(timeline, 99).anchorId).toBe('b');
  });

  it('returns undefined for an empty timeline', () => {
    expect(findSegmentAtTime([], 0)).toBeUndefined();
  });
});

describe('nudgeBoundary', () => {
  const anchors = [
    { id: 'a', start: 1, end: 3 },
    { id: 'b', start: 5, end: 8 },
    { id: 'c', start: 8, end: 10 }
  ];
  const DURATION = 30;

  it('moves a boundary by whole frames', () => {
    const result = nudgeBoundary(anchors, 'b', 'start', -1, 3, DURATION);
    expect(result.anchors.find(a => a.id === 'b').start).toBeCloseTo(5 - 3 * FRAME_STEP, 10);
    expect(result.focusedTime).toBeCloseTo(5 - 3 * FRAME_STEP, 10);
  });

  it('lets clips touch but never overlap the previous clip', () => {
    const result = nudgeBoundary(anchors, 'b', 'start', -1, 300, DURATION);
    expect(result.anchors.find(a => a.id === 'b').start).toBe(3);
  });

  it('returns null when the next clip already touches', () => {
    expect(nudgeBoundary(anchors, 'b', 'end', 1, 1, DURATION)).toBeNull();
  });

  it('stops at the start and end of the video', () => {
    expect(nudgeBoundary(anchors, 'a', 'start', -1, 300, DURATION).anchors[0].start).toBe(0);
    expect(nudgeBoundary(anchors, 'c', 'end', 1, 3000, DURATION).anchors[2].end).toBe(DURATION);
  });

  it('never shrinks a clip below one frame', () => {
    const result = nudgeBoundary(anchors, 'a', 'end', -1, 3000, DURATION);
    expect(result.anchors[0].end).toBeCloseTo(1 + FRAME_STEP, 10);
  });

  it('leaves other clips untouched and returns null for an unknown clip', () => {
    const result = nudgeBoundary(anchors, 'b', 'end', -1, 1, DURATION);
    expect(result.anchors[0]).toBe(anchors[0]);
    expect(result.anchors[2]).toBe(anchors[2]);
    expect(nudgeBoundary(anchors, 'zzz', 'end', 1, 1, DURATION)).toBeNull();
  });
});
