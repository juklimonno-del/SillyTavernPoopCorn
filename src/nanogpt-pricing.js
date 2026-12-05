/**
 * Converts a NanoGPT price object (USD per 1K tokens) to USD per 1M tokens.
 * @param {any} price Object with inputPer1kTokens and outputPer1kTokens.
 * @returns {{ input: number, output: number } | null} Prices, or null if missing or invalid.
 */
export function toPerMillionPrice(price) {
    const toNumber = (/** @type {any} */ value) => {
        if (typeof value !== 'number' && (typeof value !== 'string' || value.trim() === '')) {
            return NaN;
        }
        const number = Number(value);
        return number >= 0 ? number : NaN;
    };
    const input = toNumber(price?.inputPer1kTokens);
    const output = toNumber(price?.outputPer1kTokens);
    if (!Number.isFinite(input) || !Number.isFinite(output)) {
        return null;
    }
    // Round away float noise from the unit conversion (0.0006 * 1000 = 0.6000000000000001).
    return { input: Number((input * 1000).toPrecision(12)), output: Number((output * 1000).toPrecision(12)) };
}
