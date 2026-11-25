import { emoji_payload, garbage_payload } from '../../../__tests__/db-helpers';
import { Fixture as BaseFixture } from '../../../__tests__/action-fixture';
import { inject, injectable } from 'tsyringe';
import { container } from '../../../__tests__/test-composition-root';
import {
    BlockEntity,
    ConfigEntity,
    NBlock,
    StakingRewardsRepository,
    TokenUnstakingEntity,
    TokenUnstakingRepository,
    TransactionEntity,
} from '@steem-monsters/splinterlands-validator';
import seedrandom from 'seedrandom';
import { TOKENS } from '../../features/tokens';
import { TransitionManager } from '../../features/transition';
import { SpsBlockProcessor } from '../../processor';

@injectable()
class Fixture extends BaseFixture {
    constructor(
        @inject(TokenUnstakingRepository) readonly tokenUnstakingRepository: TokenUnstakingRepository,
        @inject(TransitionManager) readonly transitionManager: TransitionManager,
    ) {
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
    await fixture.handle
        .query(ConfigEntity)
        .where('group_name', 'sps')
        .andWhere('name', 'staking_rewards')
        .updateItem({ value: JSON.stringify({ tokens_per_block: 1, start_block: 56186000, unstaking_interval_seconds: 1, unstaking_periods: 1 }) });

    await fixture.handle.query(ConfigEntity).where('group_name', 'sps').andWhere('name', 'staking_rewards_acc_tokens_per_share').updateItem({ value: '0' });

    await fixture.loader.load();
});

afterAll(async () => {
    await fixture.dispose();
});

test.dbOnly('Garbage data for token_unstaking does not crash.', () => {
    return expect(fixture.opsHelper.processOp('token_unstaking', 'steemmonsters', garbage_payload)).resolves.toBeUndefined();
});

test.dbOnly('Lots of emoji for token_unstaking does not crash.', () => {
    return expect(fixture.opsHelper.processOp('token_unstaking', 'steemmonsters', emoji_payload)).resolves.toBeUndefined();
});

test.dbOnly('Simple token_unstaking virtual operation of currently unstaked tokens.', async () => {
    await fixture.testHelper.setUnstakingRecord('steemmonsters', 137);
    const unstakingRow = await fixture.testHelper.getUnstakingRecord('steemmonsters');
    await expect(fixture.opsHelper.processVirtualOp('token_unstaking', 'steemmonsters', fixture.tokenUnstakingRepository.boundParams(unstakingRow!))).resolves.toBeUndefined();
    const unstaking = await fixture.testHelper.getUnstakingRecord('steemmonsters');
    const balance = await fixture.testHelper.getDummyToken('steemmonsters');
    expect(unstaking).toBeNull();
    expect(balance?.balance).toBe(137);
});

test.dbOnly('Simple token_unstaking on-chain operation of currently unstaked tokens should fail.', async () => {
    await fixture.testHelper.setUnstakingRecord('steemmonsters', 121);
    await expect(
        fixture.opsHelper.processVirtualOp('token_unstaking', 'steemmonsters', {
            player: 'steemmonsters',
            unstake_amount: 121,
            token: TOKENS.SPS,
        }),
    ).resolves.toBeUndefined();
    const unstaking = await fixture.testHelper.getUnstakingRecord('steemmonsters');
    const balance = await fixture.testHelper.getDummyToken('steemmonsters');
    expect(Number(unstaking?.total_qty)).toBe(121);
    // 0 or undefined are both fine
    expect(balance?.balance).toBeFalsy();
});

test.dbOnly('Simple token_unstaking virtual operation before fix_vote_weight transition does not update vote weight.', async () => {
    await fixture.testHelper.insertDummyValidator('validator', true, 137);
    await fixture.testHelper.insertDummyVote('steemmonsters', 'validator', 137);
    await fixture.testHelper.setUnstakingRecord('steemmonsters', 137);
    const unstakingRow = await fixture.testHelper.getUnstakingRecord('steemmonsters');
    await expect(fixture.opsHelper.processVirtualOp('token_unstaking', 'steemmonsters', fixture.tokenUnstakingRepository.boundParams(unstakingRow!))).resolves.toBeUndefined();
    const unstaking = await fixture.testHelper.getUnstakingRecord('steemmonsters');
    const balance = await fixture.testHelper.getDummyToken('steemmonsters', TOKENS.SPS);
    expect(unstaking).toBeNull();
    expect(balance?.balance).toBe(137);

    const [voteWeight] = await fixture.testHelper.votesForValidator('validator');
    expect(voteWeight.vote_weight).toBe(137);
    const validator = await fixture.testHelper.validator('validator');
    expect(validator).toBeTruthy();
    expect(validator!.total_votes).toBe(137);
});

test.dbOnly('Simple token_unstaking virtual operation after fix_vote_weight transition does update vote weight.', async () => {
    await fixture.testHelper.insertDummyValidator('validator', true, 137);
    await fixture.testHelper.insertDummyVote('steemmonsters', 'validator', 137);
    await fixture.testHelper.setUnstakingRecord('steemmonsters', 137);
    const unstakingRow = await fixture.testHelper.getUnstakingRecord('steemmonsters');
    await expect(
        fixture.opsHelper.processVirtualOp('token_unstaking', 'steemmonsters', fixture.tokenUnstakingRepository.boundParams(unstakingRow!), {
            block_num: fixture.transitionManager.transitionPoints.fix_vote_weight,
        }),
    ).resolves.toBeUndefined();
    const unstaking = await fixture.testHelper.getUnstakingRecord('steemmonsters');
    const balance = await fixture.testHelper.getDummyToken('steemmonsters', TOKENS.SPS);
    expect(unstaking).toBeNull();
    expect(balance?.balance).toBe(137);

    const [voteWeight] = await fixture.testHelper.votesForValidator('validator');
    expect(voteWeight.vote_weight).toBe(0);
    const validator = await fixture.testHelper.validator('validator');
    expect(validator).toBeTruthy();
    expect(validator!.total_votes).toBe(0);
});

async function setUnstakingSchedule(amount: number, periods: number) {
    const player = 'steemmonsters';
    // Create a valid record, then set it to an older schedule below today's minimum.
    await fixture.testHelper.setUnstakingRecord(player, 1);
    const start = new Date('2025-01-01T00:00:00Z');
    await fixture.handle
        .query(TokenUnstakingEntity)
        .where('player', player)
        .updateItem({
            total_qty: String(amount),
            unstake_start_date: start,
            next_unstake_date: new Date(start.getTime() + 1000),
            unstaking_interval_seconds: 1,
            unstaking_periods: periods,
        });
    return async (block_num: number, period: number, expectedAmount: number, rescheduleFromPeriod?: number) => {
        const block_time = new Date(start.getTime() + period * 1000 + 1);
        const block = { block_num, block_time, block_id: 'test-block', previous: 'previous', prng: seedrandom('test-block') };
        const operations = await fixture.tokenUnstakingRepository.process(block);
        const activation = fixture.transitionManager.transitionPoints.validator_security_fixes;
        if (block_num >= activation && expectedAmount === 0 && rescheduleFromPeriod === undefined) {
            expect(operations).toHaveLength(0);
        } else {
            expect(operations).toHaveLength(1);
            const [, operation] = operations[0];
            expect({ period, amount: operation.json.params.unstake_amount, due: operation.json.params.next_unstake_date.toISOString() }).toEqual({
                period,
                amount: expectedAmount,
                due: new Date(start.getTime() + (rescheduleFromPeriod ?? period) * 1000).toISOString(),
            });
            await fixture.opsHelper.processVirtualOp(operation.id, player, operation.json, {
                block_num,
                block_time,
                transaction: fixture.tokenUnstakingRepository.trx_id(block),
            });
        }
        return fixture.handle.query(TokenUnstakingEntity).where('player', player).getFirstOrNull();
    };
}

test.dbOnly('An active dust schedule pays all units without changing its original end date', async () => {
    const activation = fixture.transitionManager.transitionPoints.validator_security_fixes;
    const process = await setUnstakingSchedule(0.012, 28);
    expect(await process(activation - 1, 1, 0)).toMatchObject({
        is_active: true,
        total_unstaked: '0.000',
        next_unstake_date: new Date('2025-01-01T00:00:01Z'),
    });
    expect((await fixture.testHelper.getDummyToken('steemmonsters', TOKENS.SPS))?.balance ?? 0).toBe(0);

    const paidUnits = [0, 0, 1, 1, 2, 2, 3, 3, 3, 4, 4, 5, 5, 6, 6, 6, 7, 7, 8, 8, 9, 9, 9, 10, 10, 11, 11, 12];
    for (let period = 2; period <= 28; period++) {
        const units = paidUnits[period - 1];
        const payout = (units - paidUnits[period - 2]) / 1000;
        expect(await process(activation + period - 2, period, payout, period === 2 ? 1 : undefined)).toMatchObject({
            is_active: period < 28,
            total_unstaked: (units / 1000).toFixed(3),
        });
    }
    expect((await fixture.testHelper.getDummyToken('steemmonsters', TOKENS.SPS))?.balance).toBe(0.012);
    expect((await fixture.testHelper.getDummyToken('steemmonsters', TOKENS.SPSP))?.balance).toBe(0.988);
    await process(activation + 27, 29, 0);
});

test.dbOnly('A zero-payout virtual action records its reschedule and removes the row from the due query without changing balances or rewards', async () => {
    const blockNum = fixture.transitionManager.transitionPoints.validator_security_fixes;
    const player = 'steemmonsters';
    const nextPayableDate = new Date('2025-01-01T00:00:03Z');
    await setUnstakingSchedule(0.012, 28);
    await fixture.handle.query(BlockEntity).insertItem({
        block_num: blockNum - 1,
        block_time: new Date('2025-01-01T00:00:01Z'),
        block_id: 'prior-block',
        prev_block_id: 'earlier-block',
        l2_block_id: 'prior-hash',
    });
    const block = new NBlock(
        blockNum,
        { timestamp: '2025-01-01T00:00:01.100', transactions: [], transaction_ids: [], block_id: 'reschedule-block', previous: 'prior-block' },
        { l2_block_id: 'prior-hash' },
    );
    const claimAll = jest.spyOn(StakingRewardsRepository.prototype, 'claimAll');
    try {
        await expect(container.resolve(SpsBlockProcessor).process(block, blockNum)).resolves.toHaveProperty('block_hash');
        expect(claimAll).not.toHaveBeenCalled();
    } finally {
        claimAll.mockRestore();
    }

    const transaction = await fixture.handle.query(TransactionEntity).where('block_num', blockNum).where('type', 'token_unstaking').getSingle();
    expect(transaction.success).toBe(true);
    expect(JSON.parse(transaction.result!)).toEqual({
        events: [
            expect.objectContaining({
                event_type: 'update',
                object_type: fixture.tokenUnstakingRepository.table,
                data: expect.objectContaining({ next_unstake_date: nextPayableDate.toISOString(), total_unstaked: '0.000' }),
            }),
        ],
    });
    expect(await fixture.testHelper.getUnstakingRecord(player)).toMatchObject({ next_unstake_date: nextPayableDate, total_unstaked: '0.000' });
    expect((await fixture.testHelper.getDummyToken(player, TOKENS.SPS))?.balance ?? 0).toBe(0);
    expect((await fixture.testHelper.getDummyToken(player, TOKENS.SPSP))?.balance).toBe(1);

    const nextBlock = { ...block, block_num: blockNum + 1, block_time: new Date('2025-01-01T00:00:02Z') };
    expect(await fixture.handle.query(TokenUnstakingEntity).where('is_active', true).where('next_unstake_date', '<', nextBlock.block_time).getMany()).toEqual([]);
    await expect(fixture.tokenUnstakingRepository.process(nextBlock)).resolves.toEqual([]);
});

test.dbOnly('Before activation, the legacy completion threshold still leaves a residual', async () => {
    const process = await setUnstakingSchedule(0.02, 3);
    const activation = fixture.transitionManager.transitionPoints.validator_security_fixes;
    expect(await process(activation - 2, 1, 0.007)).toMatchObject({ is_active: true, total_unstaked: '0.007' });
    expect(await process(activation - 1, 2, 0.007)).toMatchObject({ is_active: false, total_unstaked: '0.014' });
});

test.dbOnly('At activation, the final installment settles the residual rather than discarding it', async () => {
    const process = await setUnstakingSchedule(0.022, 3);
    const activation = fixture.transitionManager.transitionPoints.validator_security_fixes;
    expect(await process(activation - 1, 1, 0.007)).toMatchObject({ is_active: true, total_unstaked: '0.007' });
    expect(await process(activation, 2, 0.007)).toMatchObject({ is_active: true, total_unstaked: '0.014' });
    expect(await process(activation + 1, 3, 0.008)).toMatchObject({ is_active: false, total_unstaked: '0.022' });
    expect((await fixture.testHelper.getDummyToken('steemmonsters', TOKENS.SPS))?.balance).toBe(0.022);
});
