/**
 * Converts an OpenRouter per-token price (USD, number or numeric string) to USD per 1M tokens.
 * @param {any} value Price per token.
 * @returns {number} Price per 1M tokens, or NaN if missing or invalid.
 */
function toPerMillion(value) {
    if (typeof value !== 'number' && (typeof value !== 'string' || value.trim() === '')) {
        return NaN;
    }
    const number = Number(value);
    if (!Number.isFinite(number) || number < 0) {
        return NaN;
    }
    // Round away float noise from the unit conversion.
    return Number((number * 1_000_000).toPrecision(12));
}

/**
 * Groups OpenRouter model endpoints by provider, with input/output prices per 1M tokens.
 * A provider with several endpoints (e.g. different quantizations) gets its lowest prices,
 * flagged with `from` when its endpoints are priced differently.
 * @param {any[]} endpoints Endpoints from GET /api/v1/models/{author}/{slug}/endpoints
 * @returns {{ id: string, price: { input: number, output: number, from?: boolean } | null }[]}
 */
export function groupOpenRouterEndpoints(endpoints) {
    /** @type {Map<string, { input: number, output: number }[]>} */
    const byProvider = new Map();
    for (const endpoint of Array.isArray(endpoints) ? endpoints : []) {
        const name = endpoint?.provider_name;
        if (typeof name !== 'string' || !name) {
            continue;
        }
        if (!byProvider.has(name)) {
            byProvider.set(name, []);
        }
        byProvider.get(name).push({
            input: toPerMillion(endpoint.pricing?.prompt),
            output: toPerMillion(endpoint.pricing?.completion),
        });
    }

    return [...byProvider].map(([id, prices]) => {
        const valid = prices.filter(p => Number.isFinite(p.input) && Number.isFinite(p.output));
        if (valid.length === 0) {
            return { id, price: null };
        }
        const input = Math.min(...valid.map(p => p.input));
        const output = Math.min(...valid.map(p => p.output));
        const from = valid.some(p => p.input !== input || p.output !== output);
        return { id, price: from ? { input, output, from: true } : { input, output } };
    });
}
