import { test, expect } from '@playwright/test';
import { testSetup } from './frontent-test-utils.js';

const SELECT = '#openrouter_providers_chat';

/**
 * Restores saved providers, syncs against a mocked lookup, and returns the dropdown state.
 * @param {import('@playwright/test').Page} page
 * @param {object} options
 * @param {string} options.model Model ID to sync.
 * @param {string[]} [options.saved] Providers restored before the sync (null = leave as is).
 * @param {number} [options.status] Mocked HTTP status.
 * @param {any} [options.body] Mocked JSON body.
 */
async function syncWithMock(page, { model, saved = null, status = 200, body = [] }) {
    await page.route('**/api/openrouter/models/providers', route => route.fulfill({
        status,
        contentType: 'application/json',
        body: JSON.stringify(body),
    }));
    return page.evaluate(async ({ model, saved, select }) => {
        const { syncOpenRouterProvidersForModel, restoreOpenRouterProviderSelection } = await import('./scripts/textgen-models.js');
        if (saved) {
            restoreOpenRouterProviderSelection(select, saved);
        }
        await syncOpenRouterProvidersForModel(model, select);
        const $select = $(select);
        return {
            options: $select.find('option').toArray().map(o => ({ value: o.value, text: o.textContent, disabled: o.disabled })),
            selected: $select.find('option:selected').toArray().map(o => o.value),
            warning: !$('#openrouter_provider_warning_chat').hasClass('displayNone'),
        };
    }, { model, saved, select: SELECT });
}

test.describe('OpenRouter provider list', () => {
    test.beforeEach(testSetup.awaitST);

    test('lists only providers that serve the model, with prices', async ({ page }) => {
        const result = await syncWithMock(page, {
            model: 'moonshotai/kimi-k3.1',
            saved: [],
            body: [
                { id: 'DeepInfra', price: { input: 0.6, output: 2.5, from: true } },
                { id: 'Novita', price: { input: 0.5, output: 2 } },
                { id: 'NewHost', price: null },
            ],
        });
        expect(result.options).toEqual([
            { value: 'DeepInfra', text: 'DeepInfra (from $0.60 in / $2.50 out per 1M)', disabled: false },
            { value: 'Novita', text: 'Novita ($0.50 in / $2.00 out per 1M)', disabled: false },
            { value: 'NewHost', text: 'NewHost', disabled: false },
        ]);
        expect(result.warning).toBe(false);
    });

    test('keeps saved providers selected, in their saved order', async ({ page }) => {
        const result = await syncWithMock(page, {
            model: 'moonshotai/kimi-k3.1',
            saved: ['Novita', 'DeepInfra'],
            body: [{ id: 'DeepInfra', price: null }, { id: 'Novita', price: null }, { id: 'Chutes', price: null }],
        });
        expect(result.selected).toEqual(['Novita', 'DeepInfra']);
        expect(result.options.every(o => !o.disabled)).toBe(true);
    });

    test('keeps unavailable saved providers as disabled, in order, and warns', async ({ page }) => {
        await page.evaluate(() => $('#openrouter_allow_fallbacks').prop('checked', false));
        const result = await syncWithMock(page, {
            model: 'moonshotai/kimi-k3.1',
            saved: ['Fireworks', 'Together'],
            body: [{ id: 'DeepInfra', price: null }],
        });
        expect(result.selected).toEqual(['Fireworks', 'Together']);
        expect(result.options.filter(o => o.disabled).map(o => o.text)).toEqual([
            'Fireworks (not available for this model)',
            'Together (not available for this model)',
        ]);
        expect(result.warning).toBe(true);
    });

    test('keeps unavailable saved providers across repeated model switches', async ({ page }) => {
        await syncWithMock(page, { model: 'a/one', saved: ['Fireworks', 'Novita'], body: [{ id: 'Novita', price: null }] });
        const result = await syncWithMock(page, { model: 'b/two', body: [{ id: 'DeepInfra', price: null }] });
        expect(result.selected).toEqual(['Fireworks', 'Novita']);
    });

    test('adding a provider keeps an unavailable saved one in settings', async ({ page }) => {
        await syncWithMock(page, { model: 'a/one', saved: ['Fireworks'], body: [{ id: 'Novita', price: null }] });
        const saved = await page.evaluate(async () => {
            const { oai_settings } = await import('./scripts/openai.js');
            const $select = $('#openrouter_providers_chat');
            const $novita = $select.find('option[value="Novita"]');
            $novita.prop('selected', true).detach();
            $select.append($novita).trigger('change');
            return oai_settings.openrouter_providers;
        });
        expect(saved).toEqual(['Fireworks', 'Novita']);
    });

    test('shows the full list for router models and failed lookups', async ({ page }) => {
        const empty = await syncWithMock(page, { model: 'openrouter/auto', saved: [], body: [] });
        expect(empty.options.length).toBeGreaterThan(40);
        expect(empty.options.every(o => !o.disabled)).toBe(true);
        const failed = await syncWithMock(page, { model: 'a/one', status: 500 });
        expect(failed.options.length).toBeGreaterThan(40);
    });

    test('ignores a slow response for a model that is no longer selected', async ({ page }) => {
        await page.route('**/api/openrouter/models/providers', async route => {
            const { model } = route.request().postDataJSON();
            if (model === 'old/model') {
                await new Promise(resolve => setTimeout(resolve, 500));
            }
            await route.fulfill({
                contentType: 'application/json',
                body: JSON.stringify([{ id: model === 'old/model' ? 'Chutes' : 'Novita', price: null }]),
            });
        });
        const values = await page.evaluate(async select => {
            const { syncOpenRouterProvidersForModel, restoreOpenRouterProviderSelection } = await import('./scripts/textgen-models.js');
            restoreOpenRouterProviderSelection(select, []);
            const slow = syncOpenRouterProvidersForModel('old/model', select);
            await syncOpenRouterProvidersForModel('new/model', select);
            await slow;
            return $(select).find('option').toArray().map(o => o.value);
        }, SELECT);
        expect(values).toEqual(['Novita']);
    });
});

test.describe('OpenRouter reasoning effort', () => {
    test.beforeEach(testSetup.awaitST);

    test('fits the effort to the levels each model supports', async ({ page }) => {
        const results = await page.evaluate(async () => {
            const { fitOpenRouterReasoningEffort: fit } = await import('./scripts/openai.js');
            const gemini = { supported_efforts: ['high', 'medium', 'low', 'minimal'], mandatory: true };
            const glm = { supported_efforts: ['max', 'high', 'low'], mandatory: true };
            const neon = { supported_efforts: ['xhigh', 'high', 'medium', 'low'], mandatory: true };
            const optional = { supported_efforts: ['high', 'medium', 'low', 'none'], mandatory: false };
            return {
                maxGemini: fit('high', 'max', gemini),
                maxGlm: fit('high', 'max', glm),
                maxNeon: fit('high', 'max', neon),
                maxOpen: fit('high', 'max', { supported_efforts: null }),
                mediumGlm: fit('medium', 'medium', glm),
                noneMandatory: fit('none', 'min', glm),
                noneOptional: fit('none', 'min', optional),
                lowGemini: fit('low', 'low', gemini),
                noInfo: fit('high', 'max', undefined),
                noField: fit('high', 'max', { mandatory: false }),
                auto: fit(undefined, 'auto', glm),
            };
        });
        expect(results).toEqual({
            maxGemini: 'high',
            maxGlm: 'max',
            maxNeon: 'xhigh',
            maxOpen: 'max',
            mediumGlm: 'high',
            noneMandatory: 'low',
            noneOptional: 'none',
            lowGemini: 'low',
            noInfo: 'high',
            noField: 'high',
            auto: undefined,
        });
    });
});
