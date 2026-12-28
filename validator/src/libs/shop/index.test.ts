import seedrandom from 'seedrandom';
import { ErrorType } from '../../entities/errors';
import { PriceFeedError } from '../../utilities/price_feed';
import { Shop } from './index';
import { PriceConsumer, PriceEntry, SaleError } from './types';

const activation = 112700000;
const discount = { token: 'VOUCHER', qty: 1 };
const cachedTime = new Date('2025-01-01T00:00:00Z');
const actionTime = new Date('2025-01-01T00:00:03Z');

function offer(price: PriceEntry[], rate = 3, discountRate = 4, getPriceAtPoint: PriceConsumer['getPriceAtPoint'] = async () => rate) {
    const shop = new Shop(
        { current: () => cachedTime },
        {
            getBalance: async () => 100,
            getBalances: async (player) => ['SPS', 'DEC', 'VOUCHER'].map((token) => ({ player, token, balance: 100 })),
        },
        { getPriceAtPoint },
        (blockNum) => blockNum >= activation,
    );
    shop.registerSale(
        'offer',
        Shop.from({
            type: 'token',
            token: 'LICENSE',
            item_details_name: 'license',
            balance_account: '$SHOP',
            max: 10,
            price,
            discount: { currency: discount.token, max_amount: 1, discount_rate: discountRate },
        }),
    );
    return (block_num?: number, claimDiscount = false, qty = 1) =>
        shop.precalculateSale(
            'buyer',
            { id: 'offer', qty, discount_token: claimDiscount ? discount : undefined },
            { id: 'sale', op: block_num === undefined ? undefined : { block_num, block_time: actionTime } },
            seedrandom('offer'),
        );
}

test('one voucher uses one discount budget even when the first same-currency price is fully discounted', async () => {
    const purchase = offer([
        { currency: 'SPS', amount: 3, discountable: true },
        { currency: 'SPS', amount: 10, discountable: true },
    ]);
    expect((await purchase(activation - 1, true)).result.map(({ amount }) => amount)).toEqual([1, 0, 6, 1]);
    expect((await purchase(activation, true)).result.map(({ amount }) => amount)).toEqual([1, 9, 1]);
});

test('discounts across different eligible currencies are rejected only at activation', async () => {
    const purchase = offer([
        { currency: 'SPS', amount: 10, discountable: true },
        { currency: 'DEC', amount: 11, discountable: true },
    ]);
    expect((await purchase(activation - 1, true)).result.map(({ amount }) => amount)).toEqual([1, 6, 7, 1]);
    await expect(purchase(activation, true)).rejects.toMatchObject({ log_obj: { code: ErrorType.SaleDiscountMismatch } });
    expect((await purchase(activation)).result.map(({ amount }) => amount)).toEqual([10, 11, 1]);
});

test('a single eligible USD price retains its discount and ineligible prices are unchanged', async () => {
    const purchase = offer([
        { currency: 'USD', accepted_currency: 'SPS', amount: 10 },
        { currency: 'DEC', amount: 11 },
    ]);
    const before = await purchase(activation - 1, true);
    const after = await purchase(activation, true);
    expect(after).toEqual(before);
    expect(after.result.map(({ amount }) => amount)).toEqual([1, 2, 11, 1]);
});

test('USD conversion rounds up once on the total at activation', async () => {
    const purchase = offer([{ currency: 'USD', accepted_currency: 'SPS', amount: 1 }]);
    expect((await purchase(activation - 1)).result[0].amount).toBe(1 / 3);
    expect((await purchase(activation)).result.map(({ amount }) => amount)).toEqual([0.334, 1]);
    expect((await purchase(activation, false, 3)).result.map(({ amount }) => amount)).toEqual([1, 3]);
});

test('price lookup switches from the cached time to the action time and height at activation', async () => {
    const getPriceAtPoint = jest.fn(async () => 3);
    const purchase = offer([{ currency: 'USD', accepted_currency: 'SPS', amount: 1 }], 3, 4, getPriceAtPoint);
    await purchase(activation - 1);
    await purchase(activation);
    await purchase();
    expect(getPriceAtPoint.mock.calls).toEqual([
        ['SPS', cachedTime, undefined],
        ['SPS', actionTime, undefined, activation],
        ['SPS', cachedTime, undefined],
    ]);
});

test.each([undefined, 0, -1, Infinity, new PriceFeedError('Insufficient fresh quotes')])('missing quote %p rejects the sale without halting legacy replay', async (price) => {
    const purchase = offer([{ currency: 'USD', accepted_currency: 'SPS', amount: 1 }], 3, 4, async () => {
        if (price instanceof Error) throw price;
        return price;
    });
    if (price !== Infinity) await expect(purchase(activation - 1)).rejects.toBeInstanceOf(SaleError);
    await expect(purchase(activation)).rejects.toMatchObject({ log_obj: { code: ErrorType.SaleOfferMismatch } });
});

test.each([
    [-0.1, 0.1],
    [Infinity, 0],
    [0.55, 0.55],
])('invalid distribution fractions %p and %p reject the sale', async (first, second) => {
    const purchase = offer([
        {
            currency: 'SPS',
            amount: 0.001,
            distributions: [
                { account: '$DAO', fraction: first },
                { account: '$DAO', fraction: second },
            ],
        },
    ]);
    await expect(purchase(activation)).rejects.toMatchObject({ log_obj: { code: ErrorType.SaleOfferMismatch } });
});

test('decimal discount and distribution arithmetic preserves exact ledger units', async () => {
    const purchase = offer([{ currency: 'SPS', amount: 0.7, discountable: true, distribution: { account: '$DAO', fraction: 0.5 } }], 3, 0.1);
    expect((await purchase(activation, true)).result.map(({ amount }) => amount)).toEqual([1, 0.3, 0.3, 1]);
});
