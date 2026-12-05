import { describe, test, expect } from '@jest/globals';
import { toPerMillionPrice } from '../src/nanogpt-pricing.js';

describe('toPerMillionPrice', () => {
    test('converts USD per 1K tokens to USD per 1M tokens', () => {
        expect(toPerMillionPrice({ inputPer1kTokens: 0.0006, outputPer1kTokens: 0.0025 })).toEqual({ input: 0.6, output: 2.5 });
    });

    test('accepts numeric strings and zero', () => {
        expect(toPerMillionPrice({ inputPer1kTokens: '0.001', outputPer1kTokens: 0 })).toEqual({ input: 1, output: 0 });
    });

    test('returns null for missing, partial, negative or non-numeric prices', () => {
        expect(toPerMillionPrice(undefined)).toBeNull();
        expect(toPerMillionPrice(null)).toBeNull();
        expect(toPerMillionPrice({})).toBeNull();
        expect(toPerMillionPrice({ inputPer1kTokens: 0.001 })).toBeNull();
        expect(toPerMillionPrice({ inputPer1kTokens: null, outputPer1kTokens: 0.001 })).toBeNull();
        expect(toPerMillionPrice({ inputPer1kTokens: '', outputPer1kTokens: 0.001 })).toBeNull();
        expect(toPerMillionPrice({ inputPer1kTokens: -1, outputPer1kTokens: 0.001 })).toBeNull();
        expect(toPerMillionPrice({ inputPer1kTokens: 'cheap', outputPer1kTokens: 0.001 })).toBeNull();
    });
});
