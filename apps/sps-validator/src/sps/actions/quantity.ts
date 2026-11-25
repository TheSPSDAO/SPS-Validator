import { OperationData, Schema } from '@steem-monsters/splinterlands-validator';
import BigNumber from 'bignumber.js';
import { AnyObjectSchema } from 'yup';
import { TransitionManager } from '../features/transition';

function isPreciseQuantity(value: unknown): boolean {
    if (typeof value !== 'number' && (typeof value !== 'string' || value.trim() === '')) return false;
    const amount = new BigNumber(value);
    return amount.isFinite() && amount.isEqualTo(amount.decimalPlaces(3));
}

export function hasPreciseQuantityField(value: unknown): boolean {
    return (
        value !== null &&
        typeof value === 'object' &&
        !Array.isArray(value) &&
        Object.prototype.propertyIsEnumerable.call(value, 'qty') &&
        'qty' in value &&
        isPreciseQuantity(value.qty)
    );
}

export const preciseQty = Schema.qty.test('balance-precision', 'Quantity must have at most three decimal places.', isPreciseQuantity);

export function quantitySchema<T extends AnyObjectSchema>(name: string, build: (qty: typeof Schema.qty, precise: boolean) => T) {
    const legacy = new Schema.Schema(name, build(Schema.qty, false));
    const precise = new Schema.Schema(name, build(preciseQty, true));

    return Object.assign(legacy, {
        forOperation(op: Pick<OperationData, 'isVirtual' | 'block_num'>, transitions: Pick<TransitionManager, 'isTransitioned'>): Schema.Schema<T> {
            return !op.isVirtual && transitions.isTransitioned('validator_security_fixes', op.block_num) ? precise : legacy;
        },
    });
}
