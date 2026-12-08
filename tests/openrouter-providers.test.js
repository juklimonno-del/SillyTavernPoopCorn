import { describe, test, expect } from '@jest/globals';
import { groupOpenRouterEndpoints } from '../src/openrouter-providers.js';

describe('groupOpenRouterEndpoints', () => {
    test('lists each provider once with prices per 1M tokens', () => {
        const result = groupOpenRouterEndpoints([
            { provider_name: 'DeepInfra', pricing: { prompt: '0.0000006', completion: '0.0000025' } },
            { provider_name: 'Novita', pricing: { prompt: 0.0000005, completion: '0.000002' } },
        ]);
        expect(result).toEqual([
            { id: 'DeepInfra', price: { input: 0.6, output: 2.5 } },
            { id: 'Novita', price: { input: 0.5, output: 2 } },
        ]);
    });

    test('uses the lowest prices for a provider with several endpoints and flags them', () => {
        const result = groupOpenRouterEndpoints([
            { provider_name: 'DeepInfra', tag: 'deepinfra/bf16', pricing: { prompt: '0.0000009', completion: '0.000003' } },
            { provider_name: 'DeepInfra', tag: 'deepinfra/fp8', pricing: { prompt: '0.0000006', completion: '0.0000025' } },
        ]);
        expect(result).toEqual([{ id: 'DeepInfra', price: { input: 0.6, output: 2.5, from: true } }]);
    });

    test('does not flag identical prices across endpoints', () => {
        const pricing = { prompt: '0.000001', completion: '0.000002' };
        expect(groupOpenRouterEndpoints([{ provider_name: 'Chutes', pricing }, { provider_name: 'Chutes', pricing }]))
            .toEqual([{ id: 'Chutes', price: { input: 1, output: 2 } }]);
    });

    test('keeps providers without valid prices, priced as unknown', () => {
        expect(groupOpenRouterEndpoints([
            { provider_name: 'A', pricing: {} },
            { provider_name: 'B', pricing: { prompt: '-1', completion: '0.000001' } },
            { provider_name: 'C' },
            { provider_name: 'Free', pricing: { prompt: '0', completion: '0' } },
        ])).toEqual([
            { id: 'A', price: null },
            { id: 'B', price: null },
            { id: 'C', price: null },
            { id: 'Free', price: { input: 0, output: 0 } },
        ]);
    });

    test('ignores entries without a provider name and non-array input', () => {
        expect(groupOpenRouterEndpoints([null, {}, { provider_name: '' }])).toEqual([]);
        expect(groupOpenRouterEndpoints(undefined)).toEqual([]);
    });
});
