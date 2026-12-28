import { Fixture } from '../../../__tests__/action-fixture';
import { container } from '../../../__tests__/test-composition-root';
import { BlockRef } from '@steem-monsters/splinterlands-validator';
import seedrandom from 'seedrandom';
import { TransitionCfg, TransitionManager } from '../../features/transition';

const fixture = container.resolve(Fixture);
let transitionPoints: TransitionCfg;

beforeAll(async () => {
    await fixture.init();
});

beforeEach(async () => {
    await fixture.restore();
    await fixture.loader.load();
    transitionPoints = container.resolve(TransitionCfg);
});

afterAll(async () => {
    await fixture.dispose();
});

test.dbOnly('transition_recalculate_validator_votes repairs stale validator vote totals', async () => {
    await fixture.testHelper.insertDummyValidator('stale-empty', true, 100);
    await fixture.testHelper.insertDummyValidator('stale-under-count', true, 1);
    await fixture.testHelper.insertDummyVote('voter1', 'stale-under-count', 7);
    await fixture.testHelper.insertDummyVote('voter2', 'stale-under-count', 5);

    const block_num = transitionPoints.transition_points.validator_input_safety;
    await fixture.opsHelper.processVirtualOp('transition_recalculate_validator_votes', '$TRANSITIONS', { block_num }, { block_num });

    expect((await fixture.testHelper.validator('stale-empty'))?.total_votes).toBe(0);
    expect((await fixture.testHelper.validator('stale-under-count'))?.total_votes).toBe(12);
});

test('validator_input_safety emits the vote recalculation operation only at activation', async () => {
    const manager = container.resolve(TransitionManager);
    const activation = transitionPoints.transition_points.validator_input_safety;
    const block = (block_num: number): BlockRef => ({
        block_time: new Date(0),
        block_num,
        block_id: 'test-block',
        previous: 'previous-block',
        prng: seedrandom('transition'),
    });

    expect(await manager.process(block(activation - 1))).toHaveLength(0);
    const operations = await manager.process(block(activation));
    expect(operations).toHaveLength(1);
    expect(JSON.stringify(operations)).toContain('"action":"transition_recalculate_validator_votes"');
});
