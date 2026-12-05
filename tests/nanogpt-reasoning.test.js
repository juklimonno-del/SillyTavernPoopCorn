import { describe, test, expect, jest, beforeAll } from '@jest/globals';
import { NANOGPT_REASONING_EFFORT_MAP } from '../src/constants.js';

jest.unstable_mockModule('../src/util.js', () => ({
    getConfigValue: jest.fn((_key, defaultValue) => defaultValue),
    tryParse: (str) => { try { return JSON.parse(str); } catch { return undefined; } },
}));

/** @type {import('../src/prompt-converters.js').getNanoGptReasoningEffort} */
let getNanoGptReasoningEffort;

beforeAll(async () => {
    ({ getNanoGptReasoningEffort } = await import('../src/prompt-converters.js'));
});

describe('NANOGPT_REASONING_EFFORT_MAP', () => {
    test('maps each level to the matching NanoGPT effort', () => {
        expect(NANOGPT_REASONING_EFFORT_MAP).toEqual({ min: 'none', low: 'low', medium: 'medium', high: 'high', max: 'max' });
    });

    test('sends no effort for auto, so the model default applies', () => {
        expect(NANOGPT_REASONING_EFFORT_MAP.auto).toBeUndefined();
    });
});

describe('getNanoGptReasoningEffort', () => {
    const effortFor = (effort, model) => getNanoGptReasoningEffort(effort, model, NANOGPT_REASONING_EFFORT_MAP);

    test('sends xhigh for Max on Gemini 4 Hydrogen and Neon', () => {
        expect(effortFor('max', 'google/gemini-4-neon')).toBe('xhigh');
        expect(effortFor('max', 'gemini-4-hydrogen-preview')).toBe('xhigh');
    });

    test('sends high for Max on Gemini models without xhigh', () => {
        expect(effortFor('max', 'google/gemini-4-argon')).toBe('high');
        expect(effortFor('max', 'google/gemini-3.1-pro-preview')).toBe('high');
        expect(effortFor('max', 'gemini-2.5-pro')).toBe('high');
    });

    test('leaves other levels and non-Gemini models unchanged', () => {
        expect(effortFor('high', 'google/gemini-4-neon')).toBe('high');
        expect(effortFor('low', 'google/gemini-4-neon')).toBe('low');
        expect(effortFor('auto', 'google/gemini-4-neon')).toBeUndefined();
        expect(effortFor('max', 'moonshotai/kimi-k3.1-pro')).toBe('max');
    });
});
