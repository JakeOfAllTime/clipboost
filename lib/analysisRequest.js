// Validates a Smart Gen request from the browser and turns it into the
// Anthropic `messages` array. The browser sends data only (frames, zones,
// moments, mode); prompt text is always built here from lib/prompts.js.
// Limits sit just above what the app sends today (55 main frames, 4 searches
// x 5 frames, Length 5–180 s, 500-char brief).

import { buildMomentsPrompt, buildSelectionPrompt, buildSupplementalPrompt } from './prompts';

export const LIMITS = {
  momentFrames: 60,
  supplementalFrames: 25,
  zones: 10,
  moments: 150,
  missingMoments: 10,
  originalCuts: 40,
  imageBytes: 400 * 1024, // decoded JPEG; 640px frames are ~30–80 KB
  briefChars: 500,
  shortText: 120, // zone names, categories, story type
  longText: 500, // descriptions, reasons, missing moments
  maxSeconds: 24 * 60 * 60,
  minTarget: 5,
  maxTarget: 180
};

export class AnalysisRequestError extends Error {}

const fail = msg => {
  throw new AnalysisRequestError(msg);
};

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

const num = (v, name, min, max) => {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) fail(`${name} must be a number from ${min} to ${max}`);
  return v;
};

const str = (v, name, max, { optional = false } = {}) => {
  if (optional && (v === undefined || v === null)) return '';
  if (typeof v !== 'string' || v.length > max) fail(`${name} must be text of at most ${max} characters`);
  return v;
};

const list = (v, name, max, { optional = false } = {}) => {
  if (optional && (v === undefined || v === null)) return [];
  if (!Array.isArray(v) || v.length > max) fail(`${name} must be a list of at most ${max} items`);
  return v;
};

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

const jpeg = (v, name) => {
  if (typeof v !== 'string' || !BASE64.test(v)) fail(`${name} must be base64`);
  if (Math.floor((v.length * 3) / 4) > LIMITS.imageBytes) fail(`${name} is too large`);
  if (!v.startsWith('/9j/')) fail(`${name} must be a JPEG`); // base64 of FF D8 FF
  return v;
};

const zonesOf = v =>
  list(v, 'zones', LIMITS.zones).map((z, i) => {
    if (!isObject(z)) fail(`zones[${i}] must be an object`);
    return {
      name: str(z.name, `zones[${i}].name`, LIMITS.shortText),
      start: num(z.start, `zones[${i}].start`, 0, LIMITS.maxSeconds),
      end: num(z.end, `zones[${i}].end`, 0, LIMITS.maxSeconds),
      frames: num(z.frames ?? 0, `zones[${i}].frames`, 0, LIMITS.momentFrames)
    };
  });

const framesOf = (v, max, { withSearch = false } = {}) =>
  list(v, 'frames', max).map((f, i) => {
    if (!isObject(f)) fail(`frames[${i}] must be an object`);
    const frame = {
      timestamp: num(f.timestamp, `frames[${i}].timestamp`, 0, LIMITS.maxSeconds),
      zone: str(f.zone, `frames[${i}].zone`, LIMITS.shortText),
      image: jpeg(f.image, `frames[${i}].image`)
    };
    if (withSearch) frame.searchContext = str(f.searchContext, `frames[${i}].searchContext`, LIMITS.longText, { optional: true });
    return frame;
  });

const imageBlocks = frames =>
  frames.map(f => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: f.image } }));

const userMessage = (text, frames = []) => [
  { role: 'user', content: [{ type: 'text', text }, ...imageBlocks(frames)] }
];

// Returns { mode, kind, messages }. Throws AnalysisRequestError on bad input.
export const buildAnalysisMessages = body => {
  if (!isObject(body)) fail('Request body must be an object');
  const { kind } = body;
  const mode = body.mode === 'deep' ? 'deep' : body.mode === 'story' ? 'story' : fail('mode must be "story" or "deep"');
  const targetDuration = num(body.targetDuration, 'targetDuration', LIMITS.minTarget, LIMITS.maxTarget);
  const directorBrief = mode === 'deep' ? str(body.brief, 'brief', LIMITS.briefChars, { optional: true }).trim() : '';

  if (kind === 'moments') {
    const frames = framesOf(body.frames, LIMITS.momentFrames);
    if (frames.length === 0) fail('frames must not be empty');
    const text = buildMomentsPrompt({ allFrames: frames, zones: zonesOf(body.zones), targetDuration, mode, directorBrief });
    return { kind, mode, messages: userMessage(text, frames) };
  }

  if (kind === 'supplemental') {
    const frames = framesOf(body.frames, LIMITS.supplementalFrames, { withSearch: true });
    if (frames.length === 0) fail('frames must not be empty');
    const missingMoments = list(body.missingMoments, 'missingMoments', LIMITS.missingMoments).map((m, i) =>
      str(m, `missingMoments[${i}]`, LIMITS.longText)
    );
    const originalCuts = list(body.originalCuts, 'originalCuts', LIMITS.originalCuts, { optional: true }).map((c, i) => {
      if (!isObject(c)) fail(`originalCuts[${i}] must be an object`);
      return {
        reason: str(c.reason, `originalCuts[${i}].reason`, LIMITS.longText, { optional: true }),
        startTime: num(c.startTime ?? 0, `originalCuts[${i}].startTime`, 0, LIMITS.maxSeconds)
      };
    });
    const text = buildSupplementalPrompt({
      framesToAnalyze: frames,
      zones: zonesOf(body.zones),
      targetDuration,
      missingMoments,
      originalCuts
    });
    return { kind, mode, messages: userMessage(text, frames) };
  }

  if (kind === 'selection') {
    const allMoments = list(body.moments, 'moments', LIMITS.moments).map((m, i) => {
      if (!isObject(m)) fail(`moments[${i}] must be an object`);
      return {
        description: str(m.description, `moments[${i}].description`, LIMITS.longText, { optional: true }),
        timestamp: num(m.timestamp, `moments[${i}].timestamp`, 0, LIMITS.maxSeconds),
        zone: str(m.zone, `moments[${i}].zone`, LIMITS.shortText, { optional: true }),
        category: str(m.category, `moments[${i}].category`, LIMITS.shortText, { optional: true }),
        importance: num(m.importance ?? 0.5, `moments[${i}].importance`, 0, 1)
      };
    });
    if (allMoments.length === 0) fail('moments must not be empty');
    const storyType = str(body.storyType, 'storyType', LIMITS.shortText, { optional: true }) || 'video';
    const text = buildSelectionPrompt({ allMoments, targetDuration, storyType, mode, directorBrief });
    return { kind, mode, messages: userMessage(text) };
  }

  return fail('kind must be "moments", "supplemental" or "selection"');
};
