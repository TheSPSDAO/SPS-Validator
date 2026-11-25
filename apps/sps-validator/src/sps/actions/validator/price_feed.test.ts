import { emoji_payload, garbage_payload } from '../../../__tests__/db-helpers';
import { Fixture as BaseFixture } from '../../../__tests__/action-fixture';
import { inject, injectable } from 'tsyringe';
import { container } from '../../../__tests__/test-composition-root';
import { BlockEntity, ConfigEntity, PriceFeedConsumer, ValidatorRepository } from '@steem-monsters/splinterlands-validator';
import seedrandom from 'seedrandom';
import { SpsConfigLoader } from '../../config';
import { TransitionManager } from '../../features/transition';

@injectable()
class Fixture extends BaseFixture {
    constructor(@inject(PriceFeedConsumer) readonly consumer: PriceFeedConsumer, @inject(TransitionManager) readonly transitionManager: TransitionManager) {
        super();
    }
}

const fixture = container.resolve(Fixture);

beforeAll(async () => {
    await fixture.init();
});

beforeEach(async () => {
    await fixture.restore();

    await fixture.testHelper.insertDefaultConfiguration();
    await fixture.handle.query(ConfigEntity).where('group_name', 'validator').andWhere('name', 'num_top_validators').updateItem({
        value: '2',
    });
    await fixture.handle.query(BlockEntity).insertItem({ block_num: 0, block_time: new Date(), block_id: '', prev_block_id: '', l2_block_id: '' });
    await fixture.testHelper.insertExistingAdmins(['steemmonsters']);
    await fixture.loader.load();
});

afterAll(async () => {
    await fixture.dispose();
});

test.dbOnly('Garbage data for price_feed does not crash.', () => {
    return expect(fixture.opsHelper.processOp('price_feed', 'steemmonsters', garbage_payload)).resolves.toBeUndefined();
});

test.dbOnly('Lots of emoji for price_feed does not crash.', () => {
    return expect(fixture.opsHelper.processOp('price_feed', 'steemmonsters', emoji_payload)).resolves.toBeUndefined();
});

test.dbOnly('Legacy price_feed', async () => {
    await fixture.opsHelper.processOp(
        'price_feed',
        'steemmonsters',
        {
            sps_price: 3.2,
        },
        { block_num: SpsConfigLoader.DEFAULT.validator.reward_start_block - 1 },
    );
    const calculated = await fixture.consumer.getPriceAtPoint('SPS', new Date());
    expect(calculated).toBe(3.2);
});

test.dbOnly('Legacy price_feed with paused_until_block set', async () => {
    await fixture.handle.query(ConfigEntity).where('group_name', 'validator').andWhere('name', 'paused_until_block').updateItem({
        value: '60963790',
    });
    await fixture.loader.load();
    await fixture.opsHelper.processOp(
        'price_feed',
        'steemmonsters',
        {
            sps_price: 3.2,
        },
        { block_num: 60963789 },
    );
    const calculated = await fixture.consumer.getPriceAtPoint('SPS', new Date());
    expect(calculated).toBe(3.2);
});

test.dbOnly('validator price_feed with paused_until_block set', async () => {
    await fixture.handle.query(ConfigEntity).where('group_name', 'validator').andWhere('name', 'paused_until_block').updateItem({
        value: '60963790',
    });
    await fixture.loader.load();

    await fixture.testHelper.insertDummyValidator('steemmonsters', true, 10);
    await fixture.testHelper.insertDummyValidator('steemmonsters1', true, 8);
    await fixture.opsHelper.processOp(
        'price_feed',
        'steemmonsters',
        {
            updates: [
                {
                    token: 'SPS',
                    price: 3.2,
                },
            ],
        },
        { block_num: 60963791 },
    );
    const calculated = await fixture.consumer.getPriceAtPoint('SPS', new Date());
    expect(calculated).toBe(3.2);
});

test.dbOnly('Active validator price_feed', async () => {
    await fixture.testHelper.insertDummyValidator('steemmonsters', true, 10);
    await fixture.testHelper.insertDummyValidator('steemmonsters1', true, 8);
    await fixture.opsHelper.processOp(
        'price_feed',
        'steemmonsters',
        {
            updates: [
                {
                    token: 'SPS',
                    price: 3.2,
                },
            ],
        },
        { block_num: SpsConfigLoader.DEFAULT.validator.reward_start_block + 1 },
    );
    const calculated = await fixture.consumer.getPriceAtPoint('SPS', new Date());
    expect(calculated).toBe(3.2);
});

test.dbOnly('Inactive validator price_feed', async () => {
    await fixture.testHelper.insertDummyValidator('steemmonsters', false, 10);
    await fixture.testHelper.insertDummyValidator('steemmonsters1', true, 8);
    await fixture.testHelper.insertDummyValidator('steemmonsters2', true, 5);
    await fixture.opsHelper.processOp(
        'price_feed',
        'steemmonsters',
        {
            updates: [
                {
                    token: 'SPS',
                    price: 3.2,
                },
            ],
        },
        { block_num: SpsConfigLoader.DEFAULT.validator.reward_start_block },
    );
    const result = await fixture.testHelper.lookupPriceFeedRecord('steemmonsters', 'SPS');
    expect(result).toBeNull();
});

test.dbOnly('Not top validator price_feed', async () => {
    await fixture.testHelper.insertDummyValidator('steemmonsters', true, 10);
    await fixture.testHelper.insertDummyValidator('steemmonsters1', true, 12);
    await fixture.testHelper.insertDummyValidator('steemmonsters2', true, 15);
    await fixture.opsHelper.processOp(
        'price_feed',
        'steemmonsters2',
        {
            updates: [
                {
                    token: 'SPS',
                    price: 3.2,
                },
            ],
        },
        { block_num: SpsConfigLoader.DEFAULT.validator.reward_start_block },
    );
    const result = await fixture.testHelper.lookupPriceFeedRecord('steemmonsters', 'SPS');
    expect(result).toBeNull();
});

test.dbOnly('tied validators switch from database collation to byte order for election, quote admission and quorum', async () => {
    const activation = fixture.transitionManager.transitionPoints.validator_security_fixes;
    // Ignore punctuation for the legacy order (abca before abc-zzz), unlike COLLATE "C".
    await fixture.knex.raw(`CREATE COLLATION review_ignore_punctuation (provider = icu, locale = 'und-u-ka-shifted')`);
    await fixture.knex.raw('ALTER TABLE validators ALTER COLUMN account_name TYPE varchar(20) COLLATE review_ignore_punctuation');
    await fixture.handle.query(ConfigEntity).where('group_name', 'validator').whereIn('name', ['num_top_validators', 'min_validators']).updateItem({ value: '3' });
    await fixture.loader.load();
    for (const [account, votes] of [
        ['alpha', 3],
        ['bravo', 2],
        ['abc-zzz', 1],
        ['abca', 1],
    ] as const) {
        await fixture.testHelper.insertDummyValidator(account, true, votes);
    }

    const repo = container.resolve(ValidatorRepository);
    const time = new Date();
    const submit = (account: string, price: number, block_num: number) =>
        fixture.opsHelper.processOp('price_feed', account, { updates: [{ token: 'SPS', price }] }, { block_num, block_time: time });
    for (const [block_num, expected] of [
        [activation - 1, 'abca'],
        [activation, 'abc-zzz'],
    ] as const) {
        expect(await repo.isTopValidator(expected, 3, undefined, block_num)).toBe(true);
        expect((await repo.getBlockValidator({ block_num, prng: seedrandom('abc') }))?.account_name).toBe(expected);
        await submit('abc-zzz', 3, block_num);
        const entry = await fixture.testHelper.lookupPriceFeedRecord('abc-zzz', 'SPS');
        expect(entry?.block_num ?? null).toBe(block_num < activation ? null : activation);
    }
    await submit('alpha', 1, activation);
    await submit('bravo', 2, activation);
    await expect(fixture.consumer.getPriceAtPoint('SPS', time, undefined, activation)).resolves.toBe(2);
});

test.dbOnly('Rejects an overflowing update before writing any price-feed updates after activation', async () => {
    const activationBlock = fixture.transitionManager.transitionPoints.validator_security_fixes;
    await fixture.testHelper.insertDummyValidator('steemmonsters', true, 10);

    await fixture.opsHelper.processOp(
        'price_feed',
        'steemmonsters',
        {
            updates: [
                { token: 'SPS', price: 3.2 },
                { token: 'DEC', price: '1000000' },
            ],
        },
        { block_num: activationBlock },
    );

    expect(await fixture.testHelper.lookupPriceFeedRecord('steemmonsters', 'SPS')).toBeNull();
    expect(await fixture.testHelper.lookupPriceFeedRecord('steemmonsters', 'DEC')).toBeNull();
});
