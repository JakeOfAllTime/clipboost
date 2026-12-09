// Smart Gen timestamp resolver + zone-distribution guard.
// Root cause of the "clips pile at 0:00" bug: anchor code used `clip.startTime ?? 0`,
// so when Claude's response omitted/mangled startTime, every clip fell back to 0.
// Fix: resolve start from the moment inventory (allMoments[momentIndex-1].timestamp),
// then rebalance the result if any zone holds >40% or the finale zone is empty on
// longer videos (where gatherComprehensiveFrames already sampled it).
export const resolveAndValidateClips = (selectedClips, allMoments, videoDuration) => {
  if (!Array.isArray(selectedClips) || selectedClips.length === 0) return [];
  const clampStart = (t) => Math.max(0, Math.min(t, Math.max(0, videoDuration - 1)));
  const clampEnd = (t) => Math.max(1, Math.min(t, videoDuration));

  const resolveOne = (clip) => {
    const idx = (clip.momentIndex ?? 0) - 1;
    const moment = (idx >= 0 && idx < allMoments.length) ? allMoments[idx] : null;
    const rawStart = moment?.timestamp ?? clip.startTime ?? clip.start ?? 0;
    const rawLen =
      clip.clipLength ??
      ((clip.endTime ?? clip.end ?? 0) - (clip.startTime ?? clip.start ?? 0)) ??
      4;
    const len = Math.max(1.5, Math.min(10, Number.isFinite(rawLen) && rawLen > 0 ? rawLen : 4));
    const start = clampStart(rawStart);
    return {
      start,
      end: clampEnd(start + len),
      _narrativeReason: clip.reason || moment?.description || 'Selected moment',
      _importance: clip.importance ?? moment?.importance ?? 0.5,
      _zone: moment?.zone || 'unknown',
      _momentIndex: clip.momentIndex
    };
  };

  // Resolve and dedupe by rounded start time (Claude occasionally returns near-duplicates).
  const seen = new Set();
  let resolved = selectedClips.map(resolveOne).filter(c => {
    const key = Math.round(c.start * 10);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const zoneNames = ['opening', 'early', 'middle', 'late', 'finale'];
  const countZones = (clips) => zoneNames.reduce((acc, n) => {
    acc[n] = clips.filter(c => c._zone === n).length;
    return acc;
  }, {});

  const zoneCount = countZones(resolved);
  const total = resolved.length || 1;
  const overloadedZone = zoneNames.find(n => zoneCount[n] / total > 0.4 && zoneCount[n] >= 3);
  const finaleMissing = videoDuration > 300 && zoneCount.finale === 0;

  if (overloadedZone || finaleMissing) {
    console.warn(`⚠️ Smart Gen distribution failed: ${JSON.stringify(zoneCount)} — rebalancing`);

    const usedIndices = new Set(resolved.map(c => c._momentIndex).filter(Boolean));
    const emptyZones = zoneNames.filter(n => zoneCount[n] === 0);

    for (const zoneName of emptyZones) {
      const pick = allMoments
        .map((m, i) => ({ moment: m, idx: i + 1 }))
        .filter(({ moment, idx }) => moment.zone === zoneName && !usedIndices.has(idx))
        .sort((a, b) => (b.moment.importance || 0) - (a.moment.importance || 0))[0];
      if (!pick) continue;

      // Drop the weakest clip from the overloaded zone so we swap, not append.
      if (overloadedZone) {
        const dropIdx = resolved
          .map((c, i) => ({ c, i }))
          .filter(x => x.c._zone === overloadedZone)
          .sort((a, b) => (a.c._importance || 0) - (b.c._importance || 0))[0]?.i;
        if (dropIdx !== undefined) resolved.splice(dropIdx, 1);
      }

      const start = clampStart(pick.moment.timestamp);
      resolved.push({
        start,
        end: clampEnd(start + 4),
        _narrativeReason: pick.moment.description || 'Zone coverage',
        _importance: pick.moment.importance || 0.5,
        _zone: zoneName,
        _momentIndex: pick.idx
      });
      usedIndices.add(pick.idx);
    }

    console.log('✅ Smart Gen rebalanced:', countZones(resolved));
  } else {
    console.log('✅ Smart Gen zone distribution OK:', zoneCount);
  }

  resolved.sort((a, b) => a.start - b.start);
  return resolved;
};
