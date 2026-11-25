import {
    BlockRepository,
    MedianPriceCalculator,
    MINIMUM_FRESH_TOP_VALIDATOR_QUOTES,
    POSTGRES_PRICE_MAX_AGE_MS,
    PriceEntry,
    PriceFeedError,
    PriceHistoryRepository,
    RawPriceFeed,
    roundPriceForNumeric12_6,
    ValidatorRepository,
    ValidatorWatch,
} from '@steem-monsters/splinterlands-validator';
import { SpsPriceFeed } from '../features/price_feed/price-feed';
import { TransitionManager } from '../features/transition';
let feed: RawPriceFeed;

beforeAll(() => {
    feed = new RawPriceFeed({} as PriceHistoryRepository, new MedianPriceCalculator(), {} as BlockRepository);
});

beforeEach(() => {
    feed.clear();
});

test('Updating price entry from two validators', () => {
    const priceEntryA = { validator: 'steemmonsters', block_num: 0, token_price: 10, token: 'SPS', block_time: new Date() } as PriceEntry;
    feed.update(priceEntryA);
    expect(feed.value.get('SPS')).toEqual([priceEntryA]);
    const priceEntryB = { validator: 'tehbone', block_num: 1, token_price: 20, token: 'SPS', block_time: new Date() } as PriceEntry;
    feed.update(priceEntryB);
    expect(feed.value.get('SPS')?.length).toBe(2);
});

test('Updating price entry from one validator', () => {
    const priceEntryA = { validator: 'steemmonsters', block_num: 0, token_price: 10, token: 'SPS', block_time: new Date() } as PriceEntry;
    feed.update(priceEntryA);
    expect(feed.value.get('SPS')).toEqual([priceEntryA]);
    const priceEntryB = { validator: 'steemmonsters', block_num: 1, token_price: 20, token: 'SPS', block_time: new Date() } as PriceEntry;
    feed.update(priceEntryB);
    expect(feed.value.get('SPS')?.length).toBe(1);
    expect(feed.value.get('SPS')).toEqual([priceEntryB]);
});

test('Reload all price entries', () => {
    const priceEntryA = { validator: 'steemmonsters', block_num: 0, token_price: 10, token: 'SPS', block_time: new Date() } as PriceEntry;
    const priceEntryB = { validator: 'tehbone', block_num: 1, token_price: 20, token: 'SPS', block_time: new Date() } as PriceEntry;
    const priceMap = new Map();
    priceMap.set('SPS', [priceEntryA, priceEntryB]);
    feed.reload(priceMap);
    expect(feed.value.values).toEqual(priceMap.values);
    feed.reload(new Map());
    expect(feed.value).toEqual(new Map());
});

test('Getting multiple prices at once', async () => {
    const now = new Date();
    const priceEntryA = { validator: 'steemmonsters', block_num: 0, token_price: 10, token: 'SPS', block_time: now } as PriceEntry;
    const priceEntryB = { validator: 'tehbone', block_num: 1, token_price: 20, token: 'DEC', block_time: now } as PriceEntry;
    feed.update(priceEntryA);
    feed.update(priceEntryB);
    const prices = await feed.getPricesAtPoint(['XYZ', 'SPS'], now);
    expect(prices).toContainEqual({ token: 'XYZ', price: undefined });
    expect(prices).toContainEqual({ token: 'SPS', price: 10 });
    expect(prices).not.toContainEqual({ token: 'DEC', price: 20 });
});

test('rounds valid values to PostgreSQL numeric(12,6) and rejects rounded overflow', () => {
    expect(roundPriceForNumeric12_6('999999.9999994')).toBe(999999.999999);
    expect(roundPriceForNumeric12_6(1.2345675)).toBe(1.234568);
    expect(roundPriceForNumeric12_6('0.0000005')).toBe(0.000001);
    expect(roundPriceForNumeric12_6('0.0000004')).toBeUndefined();
    expect(roundPriceForNumeric12_6(999999.9999995)).toBeUndefined();
    expect(roundPriceForNumeric12_6('1000000')).toBeUndefined();
    expect(roundPriceForNumeric12_6('not-a-number')).toBeUndefined();
    expect(roundPriceForNumeric12_6(Number.POSITIVE_INFINITY)).toBeUndefined();
});

test('keeps the legacy price calculation before activation and fails closed on thin fresh sets after activation', async () => {
    const activationTime = new Date('2025-01-02T00:00:00.000Z');
    const legacyTime = new Date(activationTime.getTime() - POSTGRES_PRICE_MAX_AGE_MS * 10);
    const activeFeed = new RawPriceFeed({} as PriceHistoryRepository, new MedianPriceCalculator(), {} as BlockRepository, {
        isActiveAt: async (blockTime) => blockTime >= activationTime,
        getTopValidators: async () => new Set(['validator-1', 'validator-2', 'validator-3', 'validator-4']),
    });
    const quote = (validator: string, token_price: number, block_time: Date): PriceEntry => ({
        validator,
        token: 'SPS',
        token_price,
        block_num: 1,
        block_time,
    });

    activeFeed.update(quote('validator-1', 10, legacyTime));
    activeFeed.update(quote('validator-2', 20, legacyTime));
    await expect(activeFeed.getPriceAtPoint('SPS', new Date(activationTime.getTime() - 1))).resolves.toBe(15);
    await expect(activeFeed.getPriceAtPoint('SPS', activationTime)).rejects.toThrow(PriceFeedError);

    activeFeed.update(quote('validator-1', 10, activationTime));
    activeFeed.update(quote('validator-2', 20, activationTime));
    activeFeed.update(quote('validator-3', 30, new Date(activationTime.getTime() - POSTGRES_PRICE_MAX_AGE_MS)));
    await expect(activeFeed.getPriceAtPoint('SPS', activationTime)).resolves.toBe(20);

    activeFeed.update(quote('validator-3', 30, legacyTime));
    await expect(activeFeed.getPriceAtPoint('SPS', activationTime)).rejects.toThrow(
        `Need at least ${MINIMUM_FRESH_TOP_VALIDATOR_QUOTES} fresh top-validator price entries for SPS`,
    );
    activeFeed.dispose();
});

test('an explicit activation block overrides a pre-activation purchase timestamp', async () => {
    const activationBlock = 112700000;
    const activationTime = new Date('2025-01-02T00:00:00.000Z');
    const priorBlockTime = new Date(activationTime.getTime() - 1);
    const oldQuoteTime = new Date(activationTime.getTime() - POSTGRES_PRICE_MAX_AGE_MS * 10);
    const blockRepository = {
        getLatestBlockNum: async () => activationBlock - 1,
        getLastBlockNumBefore: async () => activationBlock - 1,
        getByBlockNum: async () => ({ block_num: activationBlock - 1, block_time: priorBlockTime }),
    };
    const transitionManager = {
        isTransitioned: (_name: string, blockNum: number) => blockNum >= activationBlock,
    };
    const validatorRepository = {
        getValidators: async () => ({
            validators: ['validator-1', 'validator-2', 'validator-3'].map((account_name) => ({ account_name })),
        }),
    };
    const activeFeed = new SpsPriceFeed(
        {} as PriceHistoryRepository,
        new MedianPriceCalculator(),
        blockRepository as unknown as BlockRepository,
        transitionManager as unknown as TransitionManager,
        validatorRepository as unknown as ValidatorRepository,
        { validator: { num_top_validators: 3 } } as unknown as ValidatorWatch,
    );

    activeFeed.update({
        validator: 'validator-1',
        token: 'SPS',
        token_price: 10,
        block_num: activationBlock - 10,
        block_time: oldQuoteTime,
    });
    activeFeed.update({
        validator: 'validator-2',
        token: 'SPS',
        token_price: 20,
        block_num: activationBlock - 10,
        block_time: oldQuoteTime,
    });

    await expect(activeFeed.getPriceAtPoint('SPS', priorBlockTime)).resolves.toBe(15);
    await expect(activeFeed.getPriceAtPoint('SPS', priorBlockTime, undefined, activationBlock)).rejects.toThrow(PriceFeedError);
    activeFeed.dispose();
});

test('post-activation price calculation ignores future and non-top quotes', async () => {
    const purchaseTime = new Date('2025-01-02T00:00:00.000Z');
    const activeFeed = new RawPriceFeed({} as PriceHistoryRepository, new MedianPriceCalculator(), {} as BlockRepository, {
        isActiveAt: async () => true,
        getTopValidators: async () => new Set(['validator-1', 'validator-2', 'validator-3']),
    });
    const quote = (validator: string, token_price: number, block_time: Date): PriceEntry => ({
        validator,
        token: 'SPS',
        token_price,
        block_num: 1,
        block_time,
    });

    activeFeed.update(quote('validator-1', 10, purchaseTime));
    activeFeed.update(quote('validator-2', 20, purchaseTime));
    activeFeed.update(quote('validator-3', 30, new Date(purchaseTime.getTime() + 1)));
    activeFeed.update(quote('not-top', 1000, purchaseTime));
    await expect(activeFeed.getPriceAtPoint('SPS', purchaseTime)).rejects.toThrow(PriceFeedError);
    activeFeed.dispose();
});
