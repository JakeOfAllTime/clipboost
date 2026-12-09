// Pure timeline math shared by the editor. No React, no DOM: unit-tested in
// tests/unit/timeline.test.js.

export const FRAME_STEP = 1 / 30;

export const formatTime = (seconds) => {
  if (seconds == null || isNaN(seconds)) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

// Lays anchors end to end in source order: the Play Clips / export timeline.
export const computePreviewTimeline = (anchors, musicStartTime = 0) => {
  const timeline = [];
  let previewTime = 0;
  const sortedAnchors = [...anchors].sort((a, b) => a.start - b.start);
  sortedAnchors.forEach((anchor, index) => {
    const segmentDuration = anchor.end - anchor.start;
    timeline.push({
      index,
      anchorId: anchor.id,
      previewStart: previewTime,
      previewEnd: previewTime + segmentDuration,
      sourceStart: anchor.start,
      sourceEnd: anchor.end,
      musicTime: musicStartTime + previewTime, // Music plays linearly through preview
      duration: segmentDuration
    });
    previewTime += segmentDuration;
  });
  return { timeline, totalDuration: previewTime };
};

// Segment containing a preview time; past the end, the last segment.
export const findSegmentAtTime = (timeline, time) =>
  timeline.find(seg => time >= seg.previewStart && time < seg.previewEnd) ||
  timeline[timeline.length - 1];

// Moves one boundary of the active anchor by `frames` frames. Adjacent clips may
// touch but never overlap, and a clip never shrinks below one frame.
// Returns { anchors, focusedTime } or null when nothing moved.
export const nudgeBoundary = (anchors, activeAnchorId, handle, direction, frames, duration) => {
  const sortedAnchors = [...anchors].sort((a, b) => a.start - b.start);
  const activeIndex = sortedAnchors.findIndex(a => a.id === activeAnchorId);
  if (activeIndex < 0) return null;
  const previousAnchor = activeIndex > 0 ? sortedAnchors[activeIndex - 1] : null;
  const nextAnchor = activeIndex < sortedAnchors.length - 1 ? sortedAnchors[activeIndex + 1] : null;
  const minStart = previousAnchor ? previousAnchor.end : 0;
  const maxEnd = nextAnchor ? nextAnchor.start : duration;

  let focusedTime = null;
  let changed = false;
  const updated = anchors.map(a => {
    if (a.id !== activeAnchorId) return a;
    const delta = direction * frames * FRAME_STEP;
    if (handle === 'start') {
      const newStart = Math.max(minStart, Math.min(a.start + delta, a.end - FRAME_STEP));
      if (newStart === a.start) return a;
      changed = true;
      focusedTime = newStart;
      return { ...a, start: newStart };
    }
    const newEnd = Math.max(a.start + FRAME_STEP, Math.min(a.end + delta, maxEnd));
    if (newEnd === a.end) return a;
    changed = true;
    focusedTime = newEnd;
    return { ...a, end: newEnd };
  });
  return changed ? { anchors: updated, focusedTime } : null;
};
