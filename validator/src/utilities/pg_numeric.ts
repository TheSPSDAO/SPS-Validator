import BigNumber from 'bignumber.js';

/**
 * Round a decimal to PostgreSQL NUMERIC(precision, scale).
 * Returns undefined for invalid input or overflow. Use a string to preserve
 * digits that a JavaScript number cannot represent.
 */
export function roundPgNumeric(value: unknown, precision: number, scale: number): BigNumber | undefined {
    if (!Number.isInteger(precision) || precision < 1 || precision > 1000 || !Number.isInteger(scale) || scale < -1000 || scale > 1000) {
        throw new RangeError(`Invalid PostgreSQL numeric(${precision},${scale}) declaration.`);
    }
    if (typeof value !== 'number' && (typeof value !== 'string' || value.trim() === '')) return;

    const decimal = new BigNumber(value);
    if (!decimal.isFinite()) return;

    // Check whether the rounded value fits the column's precision.
    const units = decimal.shiftedBy(scale).integerValue(BigNumber.ROUND_HALF_UP);
    if (units.abs().gte(new BigNumber(1).shiftedBy(precision))) return;
    return units.isZero() ? new BigNumber(0) : units.shiftedBy(-scale);
}
