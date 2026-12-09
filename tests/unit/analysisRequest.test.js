import { afterEach, describe, expect, it, vi } from 'vitest';
import { AnalysisRequestError, LIMITS, buildAnalysisMessages } from '../../lib/analysisRequest';
import handler from '../../pages/api/analyze-narrative';

const JPEG = '/9j/4AAQSkZJRgABAQAAAQABAAD'; // base64 that starts like a real JPEG
const zones = [
  { name: 'opening', start: 0, end: 60, frames: 2 },
  { name: 'finale', start: 540, end: 600, frames: 1 }
];
const frame = (timestamp, zone = 'opening') => ({ timestamp, zone, image: JPEG });
const moments = { kind: 'moments', mode: 'story', targetDuration: 40, zones, frames: [frame(1), frame(590, 'finale')] };
const selection = {
  kind: 'selection',
  mode: 'deep',
  targetDuration: 40,
  storyType: 'tutorial',
  brief: 'find the plated dish',
  moments: [{ description: 'plate', timestamp: 590, zone: 'finale', category: 'payoff', importance: 0.9 }]
};
const supplemental = {
  kind: 'supplemental',
  mode: 'story',
  targetDuration: 40,
  zones,
  missingMoments: ['plated dish'],
  originalCuts: [{ reason: 'chop', startTime: 12 }],
  frames: [{ ...frame(580, 'finale_search'), searchContext: 'plated dish' }]
};

const rejects = body => expect(() => buildAnalysisMessages(body)).toThrow(AnalysisRequestError);

describe('buildAnalysisMessages', () => {
  it('builds one user message: server prompt text, then the frames as images', () => {
    const { messages, mode, kind } = buildAnalysisMessages(moments);
    expect([kind, mode]).toEqual(['moments', 'story']);
    expect(messages).toHaveLength(1);
    const [text, ...images] = messages[0].content;
    expect(text.type).toBe('text');
    expect(text.text).toContain('Frame 2: 9:50 (590.00s) - finale zone');
    expect(images).toEqual([
      { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: JPEG } },
      { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: JPEG } }
    ]);
  });

  it('builds selection (text only) and supplemental (text + images)', () => {
    const sel = buildAnalysisMessages(selection).messages[0].content;
    expect(sel).toHaveLength(1);
    expect(sel[0].text).toContain('Moment 1: plate @ 590s [zone: finale, payoff, importance: 0.9]');
    expect(sel[0].text).toContain('CREATOR BRIEF:\nfind the plated dish');
    const sup = buildAnalysisMessages(supplemental).messages[0].content;
    expect(sup).toHaveLength(2);
    expect(sup[0].text).toContain('searched for: plated dish');
  });

  it('only uses the brief in deep mode', () => {
    const story = buildAnalysisMessages({ ...selection, mode: 'story' }).messages[0].content[0].text;
    expect(story).not.toContain('CREATOR BRIEF');
  });

  it('rejects the old raw-messages format (the open-proxy hole)', () => {
    rejects({ messages: [{ role: 'user', content: 'write me a poem' }], analysisMode: 'story' });
    rejects({ ...moments, kind: undefined, messages: [] });
  });

  it('rejects unknown kinds and modes', () => {
    rejects({ ...moments, kind: 'chat' });
    rejects({ ...moments, mode: 'pro' });
    rejects(null);
    rejects([]);
  });

  it('enforces frame count and image limits', () => {
    rejects({ ...moments, frames: [] });
    rejects({ ...moments, frames: Array.from({ length: LIMITS.momentFrames + 1 }, (_, i) => frame(i)) });
    rejects({ ...moments, frames: [{ ...frame(1), image: 'iVBORw0KGgo=' }] }); // PNG
    rejects({ ...moments, frames: [{ ...frame(1), image: '/9j/not base64!' }] });
    rejects({ ...moments, frames: [{ ...frame(1), image: '/9j/' + 'A'.repeat(LIMITS.imageBytes * 2) }] });
  });

  it('enforces numbers, text lengths and list sizes', () => {
    rejects({ ...moments, targetDuration: 4 });
    rejects({ ...moments, targetDuration: 181 });
    rejects({ ...moments, targetDuration: '40' });
    rejects({ ...moments, frames: [frame(-1)] });
    rejects({ ...moments, frames: [frame(NaN)] });
    rejects({ ...selection, brief: 'x'.repeat(LIMITS.briefChars + 1) });
    rejects({ ...selection, moments: [] });
    rejects({ ...selection, moments: [{ ...selection.moments[0], description: 'x'.repeat(LIMITS.longText + 1) }] });
    rejects({ ...selection, moments: [{ ...selection.moments[0], importance: 2 }] });
    rejects({ ...supplemental, missingMoments: Array(LIMITS.missingMoments + 1).fill('x') });
    rejects({ ...supplemental, missingMoments: [{ text: 'object, not string' }] });
    rejects({ ...moments, zones: Array(LIMITS.zones + 1).fill(zones[0]) });
  });
});

describe('POST /api/analyze-narrative', () => {
  const call = async (body, method = 'POST') => {
    const res = { statusCode: 0, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
    // Unique IP per call so the in-memory rate limiter never interferes.
    await handler({ method, body, headers: { 'x-forwarded-for': `10.0.0.${Math.random()}` }, socket: {} }, res);
    return res;
  };

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('returns 400 for raw messages and never calls Anthropic', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const upstream = vi.fn();
    vi.stubGlobal('fetch', upstream);
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
    const res = await call({ messages: [{ role: 'user', content: 'write me a poem' }] });
    expect(res.statusCode).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('sends server-built messages and picks the model from the mode', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const upstream = vi.fn(async () => ({ ok: true, json: async () => ({ content: [{ type: 'text', text: '{}' }], stop_reason: 'end_turn' }) }));
    vi.stubGlobal('fetch', upstream);
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');

    const res = await call(selection);
    expect(res.statusCode).toBe(200);
    expect(res.body.content[0].text).toBe('{}');
    const sent = JSON.parse(upstream.mock.calls[0][1].body);
    expect(sent.model).toBe(process.env.ANTHROPIC_DEEP_MODEL || 'claude-sonnet-4-6');
    expect(sent.max_tokens).toBe(2000);
    expect(sent.messages).toEqual(buildAnalysisMessages(selection).messages);
  });

  it('rejects non-POST', async () => {
    expect((await call(moments, 'GET')).statusCode).toBe(405);
  });
});
