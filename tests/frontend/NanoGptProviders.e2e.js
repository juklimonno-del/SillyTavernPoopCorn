import { test, expect } from '@playwright/test';
import { testSetup } from './frontent-test-utils.js';

/**
 * Runs a provider sync for a model against a mocked lookup and returns the dropdown state.
 * @param {import('@playwright/test').Page} page
 * @param {object} options
 * @param {string} options.model Model ID to sync.
 * @param {string} [options.selected] Provider selected before the sync.
 * @param {number} [options.status] Mocked HTTP status.
 * @param {any} [options.body] Mocked JSON body.
 */
async function syncWithMock(page, { model, selected = '', status = 200, body = {} }) {
    await page.route('**/api/nanogpt/models/providers', route => route.fulfill({
        status,
        contentType: 'application/json',
        body: JSON.stringify(body),
    }));
    return page.evaluate(async ({ model, selected }) => {
        const { syncNanoGptProvidersForModel, restoreNanoGptProviderSelection } = await import('./scripts/textgen-models.js');
        restoreNanoGptProviderSelection('#nanogpt_provider', selected);
        await syncNanoGptProvidersForModel(model, '#nanogpt_provider');
        const $select = $('#nanogpt_provider');
        const all = $select.find('option').toArray();
        const isAuto = o => o.value === '' || o.value === 'auto:zdr';
        return {
            leading: all.filter(isAuto).map(o => ({ value: o.value, text: o.textContent, index: all.indexOf(o), disabled: o.disabled })),
            options: all.filter(o => !isAuto(o)).map(o => ({ value: o.value, text: o.textContent, disabled: o.disabled })),
            value: $select.find('option:selected').toArray().map(o => o.value)[0] ?? null,
            warning: !$('#nanogpt_provider_warning').hasClass('displayNone'),
        };
    }, { model, selected });
}

test.describe('NanoGPT provider list', () => {
    test.beforeEach(testSetup.awaitST);

    test('lists only the providers NanoGPT reports for the model', async ({ page }) => {
        const result = await syncWithMock(page, {
            model: 'moonshotai/kimi-k2.6',
            body: { supportsProviderSelection: true, providers: ['novita', 'deepinfra', 'brandnewhost'] },
        });
        expect(result.options.map(o => o.value)).toEqual(['novita', 'deepinfra', 'brandnewhost']);
        expect(result.options.find(o => o.value === 'novita').text).toBe('Novita');
        expect(result.options.find(o => o.value === 'brandnewhost').text).toBe('brandnewhost');
        expect(result.options.every(o => !o.disabled)).toBe(true);
        expect(result.warning).toBe(false);
    });

    test('lists no providers for a model without provider selection', async ({ page }) => {
        const result = await syncWithMock(page, {
            model: 'kimi-abliterated',
            body: { supportsProviderSelection: false, providers: [] },
        });
        expect(result.options).toEqual([]);
        expect(result.warning).toBe(false);
    });

    test('keeps an unavailable saved provider as disabled and warns', async ({ page }) => {
        const result = await syncWithMock(page, {
            model: 'kimi-abliterated',
            selected: 'chutes',
            body: { supportsProviderSelection: false, providers: [] },
        });
        expect(result.options).toEqual([{ value: 'chutes', text: 'Chutes (not available for this model)', disabled: true }]);
        expect(result.value).toBe('chutes');
        expect(result.warning).toBe(true);
    });

    test('keeps an available saved provider selected', async ({ page }) => {
        const result = await syncWithMock(page, {
            model: 'moonshotai/kimi-k2.6',
            selected: 'deepinfra',
            body: { supportsProviderSelection: true, providers: ['novita', 'deepinfra'] },
        });
        expect(result.value).toBe('deepinfra');
        expect(result.options.map(o => o.value)).toEqual(['novita', 'deepinfra']);
        expect(result.warning).toBe(false);
    });

    test('falls back to the built-in list when the lookup fails', async ({ page }) => {
        const result = await syncWithMock(page, { model: 'any', status: 500 });
        expect(result.options.length).toBeGreaterThan(40);
        expect(result.options.every(o => !o.disabled)).toBe(true);
    });

    test('ignores a slow response for a model that is no longer selected', async ({ page }) => {
        await page.route('**/api/nanogpt/models/providers', async route => {
            const { model } = route.request().postDataJSON();
            if (model === 'old-model') {
                await new Promise(resolve => setTimeout(resolve, 500));
            }
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify(model === 'old-model'
                    ? { supportsProviderSelection: true, providers: ['chutes'] }
                    : { supportsProviderSelection: true, providers: ['novita'] }),
            });
        });
        const values = await page.evaluate(async () => {
            const { syncNanoGptProvidersForModel } = await import('./scripts/textgen-models.js');
            const slow = syncNanoGptProvidersForModel('old-model', '#nanogpt_provider');
            await syncNanoGptProvidersForModel('new-model', '#nanogpt_provider');
            await slow;
            return $('#nanogpt_provider option').toArray().map(o => o.value);
        });
        expect(values).toEqual(['', 'auto:zdr', 'novita']);
    });

    test('shows input/output prices per 1M tokens next to each provider', async ({ page }) => {
        const result = await syncWithMock(page, {
            model: 'moonshotai/kimi-k2.6',
            body: {
                supportsProviderSelection: true,
                providers: [
                    { id: 'novita', price: { input: 0.6, output: 2.5 } },
                    { id: 'deepinfra', price: { input: 0.0005, output: 12 } },
                    { id: 'brandnewhost', price: null },
                    'chutes',
                ],
            },
        });
        expect(result.options.map(o => o.text)).toEqual([
            'Novita ($0.60 in / $2.50 out per 1M)',
            'DeepInfra ($0.0005 in / $12.00 out per 1M)',
            'brandnewhost',
            'Chutes',
        ]);
    });

    test('ignores malformed price data', async ({ page }) => {
        const result = await syncWithMock(page, {
            model: 'moonshotai/kimi-k2.6',
            body: {
                supportsProviderSelection: true,
                providers: [{ id: 'novita', price: { input: 'cheap', output: -1 } }, { id: 'deepinfra', price: {} }],
            },
        });
        expect(result.options.map(o => o.text)).toEqual(['Novita', 'DeepInfra']);
    });

    test('keeps an unavailable saved provider across repeated model switches', async ({ page }) => {
        await syncWithMock(page, {
            model: 'kimi-abliterated',
            selected: 'chutes',
            body: { supportsProviderSelection: false, providers: [] },
        });
        const result = await syncWithMock(page, {
            model: 'other-abliterated',
            body: { supportsProviderSelection: false, providers: [] },
        });
        expect(result.value).toBe('chutes');
        expect(result.warning).toBe(true);
    });

    test('always lists Auto and Auto (ZDR) first', async ({ page }) => {
        const expected = [
            { value: '', text: 'Auto', index: 0, disabled: false },
            { value: 'auto:zdr', text: 'Auto (Zero Data Retention only)', index: 1, disabled: false },
        ];
        const listed = await syncWithMock(page, {
            model: 'moonshotai/kimi-k2.6',
            body: { supportsProviderSelection: true, providers: ['novita'] },
        });
        expect(listed.leading).toEqual(expected);
        const none = await syncWithMock(page, { model: 'kimi-abliterated', body: { supportsProviderSelection: false, providers: [] } });
        expect(none.leading).toEqual(expected);
        const failed = await syncWithMock(page, { model: 'any', status: 500 });
        expect(failed.leading).toEqual(expected);
    });

    test('defaults to Auto when nothing is saved', async ({ page }) => {
        const result = await syncWithMock(page, {
            model: 'moonshotai/kimi-k2.6',
            body: { supportsProviderSelection: true, providers: ['novita'] },
        });
        expect(result.value).toBe('');
        expect(result.warning).toBe(false);
    });

    test('keeps Auto (ZDR) selected across model switches, without a warning', async ({ page }) => {
        await syncWithMock(page, {
            model: 'moonshotai/kimi-k2.6',
            selected: 'auto:zdr',
            body: { supportsProviderSelection: true, providers: ['novita'] },
        });
        const result = await syncWithMock(page, { model: 'kimi-abliterated', body: { supportsProviderSelection: false, providers: [] } });
        expect(result.value).toBe('auto:zdr');
        expect(result.warning).toBe(false);
        const saved = await page.evaluate(async () => {
            const { oai_settings } = await import('./scripts/openai.js');
            $('#nanogpt_provider').val('auto:zdr').trigger('change');
            return oai_settings.nanogpt_provider;
        });
        expect(saved).toBe('auto:zdr');
    });
});
