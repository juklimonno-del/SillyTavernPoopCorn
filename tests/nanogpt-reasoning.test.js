import { describe, test, expect } from '@jest/globals';
import { NANOGPT_REASONING_EFFORT_MAP } from '../src/constants.js';

describe('NANOGPT_REASONING_EFFORT_MAP', () => {
    test('maps each level to the matching NanoGPT effort', () => {
        expect(NANOGPT_REASONING_EFFORT_MAP).toEqual({ min: 'none', low: 'low', medium: 'medium', high: 'high', max: 'max' });
    });

    test('sends no effort for auto, so the model default applies', () => {
        expect(NANOGPT_REASONING_EFFORT_MAP.auto).toBeUndefined();
    });
});
