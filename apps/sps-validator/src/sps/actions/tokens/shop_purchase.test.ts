import { emoji_payload, garbage_payload } from '../../../__tests__/db-helpers';
import { Fixture as BaseFixture } from '../../../__tests__/action-fixture';
import { container } from '../../../__tests__/test-composition-root';
import { inject, injectable } from 'tsyringe';
import { BlockEntity, ErrorType, LastBlockCache, NBlock, RawPriceFeed, Shop, TransactionEntity } from '@steem-monsters/splinterlands-validator';
import { SignedTransactionInBlock } from 'splinterlands-dhive-sl';
import { TransitionManager } from '../../features/transition';
import { ValidatorShop } from '../../utilities/validator-shop';
import { SpsBlockProcessor } from '../../processor';

@injectable()
class Fixture extends BaseFixture {
    constructor(
        @inject(LastBlockCache) readonly lbc: LastBlockCache,
        @inject(RawPriceFeed) readonly priceFeed: RawPriceFeed,
        @inject(TransitionManager) readonly transitionManager: TransitionManager,
        @inject(ValidatorShop) readonly shop: ValidatorShop,
    ) {
        super();
    }

    override async restore() {
        this.lbc.clear();
        this.priceFeed.clear();
        await super.restore();
    }
}

const fixture = container.resolve(Fixture);

beforeAll(async () => {
    await fixture.init();
});

beforeEach(async () => {
    await fixture.restore();
    await fixture.handle.query(BlockEntity).insertItem({ block_num: 0, block_time: new Date(), block_id: '', prev_block_id: '', l2_block_id: '' });
    await fixture.loader.load();
});

afterAll(async () => {
    await fixture.dispose();
});

test.dbOnly('Garbage data for token_award does not crash.', () => {
    return expect(fixture.opsHelper.processOp('shop_purchase', 'hello', garbage_payload)).resolves.toBeUndefined();
});

test.dbOnly('Lots of emoji for token_award does not crash.', () => {
    return expect(fixture.opsHelper.processOp('shop_purchase', 'hello', emoji_payload)).resolves.toBeUndefined();
});

test.dbOnly('Simple shop purchase', async () => {
    const player = 'someplayer';
    const shop = '$SHOP';

    await fixture.testHelper.setHiveAccount(player);
    const initialSystemBalance = { SPS: 0, LICENSE: 100 };
    const initialPlayerBalance = { SPS: 10000000, LICENSE: 0 };

    await fixture.testHelper.setDummyToken(shop, initialSystemBalance.LICENSE, 'LICENSE');

    await fixture.testHelper.setDummyToken(player, initialPlayerBalance.SPS, 'SPS');

    const details = { block_num: 1, block_time: new Date() };
    fixture.lbc.update({ ...details, block_id: 'genesis-block-id' });
    await fixture.priceFeed.addPriceEntry({ ...details, validator: 'someValidator', token: 'SPS', token_price: 1 });

    await fixture.opsHelper.processOp('shop_purchase', player, {
        id: 'validator_tranche_info',
        qty: 5,
    });

    const licensePlayerAfter = (await fixture.testHelper.getDummyToken(player, 'LICENSE'))?.balance;
    const licenseShopAfter = (await fixture.testHelper.getDummyToken(shop, 'LICENSE'))?.balance;

    expect(licensePlayerAfter).toBe(5);
    expect(licenseShopAfter).toBe(95);

    const spsPlayerAfter = (await fixture.testHelper.getDummyToken(player, 'SPS'))?.balance;
    const spsShopAfter = (await fixture.testHelper.getDummyToken(shop, 'SPS'))?.balance;

    expect(spsPlayerAfter).toBe(initialPlayerBalance.SPS - 40000 * 5);
    expect(spsShopAfter).toBe(40000 * 5);
});

test.dbOnly('Wrong discount shop purchase is ignored', async () => {
    const player = 'someplayer';
    const shop = '$SHOP';

    await fixture.testHelper.setHiveAccount(player);
    const initialSystemBalance = { SPS: 0, LICENSE: 100 };
    const initialPlayerBalance = { SPS: 10000000, LICENSE: 0 };

    await fixture.testHelper.setDummyToken(shop, initialSystemBalance.LICENSE, 'LICENSE');

    await fixture.testHelper.setDummyToken(player, initialPlayerBalance.SPS, 'SPS');

    const details = { block_num: 1, block_time: new Date() };
    fixture.lbc.update({ ...details, block_id: 'genesis-block-id' });
    await fixture.priceFeed.addPriceEntry({ ...details, validator: 'someValidator', token: 'SPS', token_price: 1 });

    await fixture.opsHelper.processOp('shop_purchase', player, {
        id: 'validator_tranche_info',
        qty: 5,
        discount_token: {
            token: 'SOME_RANDOM_FAKE_TOKEN',
            qty: 12,
        },
    });

    const licensePlayerAfter = (await fixture.testHelper.getDummyToken(player, 'LICENSE'))?.balance;
    const licenseShopAfter = (await fixture.testHelper.getDummyToken(shop, 'LICENSE'))?.balance;

    expect(licensePlayerAfter).toBe(undefined);
    expect(licenseShopAfter).toBe(100);

    const spsPlayerAfter = (await fixture.testHelper.getDummyToken(player, 'SPS'))?.balance;
    const spsShopAfter = (await fixture.testHelper.getDummyToken(shop, 'SPS'))?.balance;

    expect(spsPlayerAfter).toBe(initialPlayerBalance.SPS);
    expect(spsShopAfter).toBe(undefined);
});

test.dbOnly('At activation a 50/50 split rounds down and credits the remainder to the shop', async () => {
    const player = 'someplayer';
    const activation = fixture.transitionManager.transitionPoints.validator_security_fixes;
    const previousTime = new Date('2025-01-01T00:00:00Z');
    const purchaseTime = new Date('2025-01-01T00:00:03Z');
    await fixture.testHelper.setHiveAccount(player);
    await fixture.testHelper.setDummyToken(player, 10, 'SPS');
    await fixture.testHelper.setDummyToken('$SHOP', 10, 'LICENSE');
    fixture.lbc.update({ block_num: activation - 1, block_time: previousTime, block_id: 'prior-block' });
    fixture.shop.registerSale(
        'precision_offer',
        Shop.from({
            type: 'token',
            token: 'LICENSE',
            item_details_name: 'license',
            start_date: purchaseTime,
            balance_account: '$SHOP',
            price: [{ currency: 'SPS', amount: 1.001, distribution: { account: '$DAO', fraction: 0.5 } }],
        }),
    );
    const purchase = { id: 'precision_offer', qty: 1 };
    await fixture.opsHelper.processOp('shop_purchase', player, purchase, { block_num: activation - 1, block_time: purchaseTime, transaction: 'legacy-clock' });
    expect((await fixture.testHelper.getDummyToken(player, 'SPS'))?.balance).toBe(10);

    await fixture.opsHelper.processOp('shop_purchase', player, purchase, { block_num: activation, block_time: purchaseTime });
    expect((await fixture.testHelper.getDummyToken(player, 'SPS'))?.balance).toBe(8.999);
    expect((await fixture.testHelper.getDummyToken('$DAO', 'SPS'))?.balance).toBe(0.5);
    expect((await fixture.testHelper.getDummyToken('$SHOP', 'SPS'))?.balance).toBe(0.501);
    expect((await fixture.testHelper.getDummyToken(player, 'LICENSE'))?.balance).toBe(1);
});

test.dbOnly('A shop purchase with insufficient price quotes is recorded as rejected without aborting the block', async () => {
    const player = 'someplayer';
    const blockNum = fixture.transitionManager.transitionPoints.validator_security_fixes;
    const parent = { block_num: blockNum - 1, block_time: new Date('2025-01-01T00:00:00Z'), block_id: 'prior-block' };
    await fixture.handle.query(BlockEntity).insertItem({ ...parent, prev_block_id: 'earlier-block', l2_block_id: 'prior-hash' });
    fixture.lbc.update(parent);
    await fixture.testHelper.setHiveAccount(player);
    await fixture.testHelper.setDummyToken(player, 10, 'SPS');
    await fixture.testHelper.setDummyToken('$SHOP', 10, 'LICENSE');
    fixture.shop.registerSale(
        'oracle_offer',
        Shop.from({
            type: 'token',
            token: 'LICENSE',
            item_details_name: 'license',
            balance_account: '$SHOP',
            price: [{ currency: 'USD', accepted_currency: 'SPS', amount: 1 }],
        }),
    );
    const block = new NBlock(
        blockNum,
        {
            timestamp: '2025-01-01T00:00:03.000',
            transactions: [
                new SignedTransactionInBlock({
                    ref_block_num: 0,
                    ref_block_prefix: 0,
                    expiration: '2025-01-01T00:01:00',
                    operations: [
                        [
                            'custom_json',
                            {
                                required_auths: [player],
                                required_posting_auths: [],
                                id: `${fixture.cfg.custom_json_prefix}shop_purchase`,
                                json: JSON.stringify({ id: 'oracle_offer', qty: 1 }),
                            },
                        ],
                        ['account_create', { new_account_name: 'createdlater' }],
                    ],
                    extensions: [],
                    signatures: [],
                    block_num: blockNum,
                    transaction_id: 'no-quorum-purchase',
                    transaction_num: 0,
                }),
            ],
            transaction_ids: ['no-quorum-purchase'],
            block_id: 'purchase-block',
            previous: parent.block_id,
        },
        { l2_block_id: 'prior-hash' },
    );

    await expect(container.resolve(SpsBlockProcessor).process(block, blockNum)).resolves.toHaveProperty('block_hash');
    const rejected = await fixture.handle.query(TransactionEntity).where('block_num', blockNum).where('type', 'shop_purchase').getSingle();
    expect(rejected.success).toBe(false);
    expect(rejected.error).toBe(String(ErrorType.SaleOfferMismatch));
    expect(await fixture.testHelper.getHiveAccount('createdlater')).not.toBeNull();
    expect((await fixture.testHelper.getDummyToken(player, 'SPS'))?.balance).toBe(10);
    expect((await fixture.testHelper.getDummyToken('$SHOP', 'LICENSE'))?.balance).toBe(10);
});

test.skip('shop purchase is properly discounted - VOUCHERS REMOVED', async () => {
    const player = 'someplayer';
    const shop = '$SHOP';

    await fixture.testHelper.setHiveAccount(player);
    const initialSystemBalance = { SPS: 0, LICENSE: 100 };
    const initialPlayerBalance = { SPS: 10000000 };

    await fixture.testHelper.setDummyToken(shop, initialSystemBalance.LICENSE, 'LICENSE');

    await fixture.testHelper.setDummyToken(player, initialPlayerBalance.SPS, 'SPS');

    const details = { block_num: 1, block_time: new Date() };
    fixture.lbc.update({ ...details, block_id: 'genesis-block-id' });
    await fixture.priceFeed.addPriceEntry({ ...details, validator: 'someValidator', token: 'SPS', token_price: 1 });

    await fixture.opsHelper.processOp('shop_purchase', player, {
        id: 'validator_tranche_info',
        qty: 5,
        vouchers_used: 500,
    });

    const licensePlayerAfter = (await fixture.testHelper.getDummyToken(player, 'LICENSE'))?.balance;
    const licenseShopAfter = (await fixture.testHelper.getDummyToken(shop, 'LICENSE'))?.balance;

    expect(licensePlayerAfter).toBe(5);
    expect(licenseShopAfter).toBe(95);

    const spsPlayerAfter = (await fixture.testHelper.getDummyToken(player, 'SPS'))?.balance;
    const spsShopAfter = (await fixture.testHelper.getDummyToken(shop, 'SPS'))?.balance;

    const expectedPrice = 5 * 40000 - 40 * 500;
    expect(spsPlayerAfter).toBe(initialPlayerBalance.SPS - expectedPrice);
    expect(spsShopAfter).toBe(expectedPrice);
});

test.skip('shop purchase applies bonus - VOUCHERS REMOVED', async () => {
    const player = 'someplayer';
    const shop = '$SHOP';

    await fixture.testHelper.setHiveAccount(player);
    const initialSystemBalance = { SPS: 0, LICENSE: 100, VOUCHER: 0 };
    const initialPlayerBalance = { SPS: 10000000, VOUCHER: 1000 };

    await fixture.testHelper.setDummyToken(shop, initialSystemBalance.LICENSE, 'LICENSE');

    await fixture.testHelper.setDummyToken(player, initialPlayerBalance.SPS, 'SPS');

    const details = { block_num: 1, block_time: new Date() };
    fixture.lbc.update({ ...details, block_id: 'genesis-block-id' });
    await fixture.priceFeed.addPriceEntry({ ...details, validator: 'someValidator', token: 'SPS', token_price: 1 });

    await fixture.opsHelper.processOp('shop_purchase', player, {
        id: 'nice_sale',
        qty: 10,
        bonus_token: {
            token: 'VOUCHER',
            qty: 1,
        },
    });

    const licensePlayerAfter = (await fixture.testHelper.getDummyToken(player, 'LICENSE'))?.balance;
    const licenseShopAfter = (await fixture.testHelper.getDummyToken(shop, 'LICENSE'))?.balance;

    expect(licensePlayerAfter).toBe(11);
    expect(licenseShopAfter).toBe(89);

    const voucherPlayerAfter = (await fixture.testHelper.getDummyToken(player, 'VOUCHER'))?.balance;
    const voucherShopAfter = (await fixture.testHelper.getDummyToken(shop, 'VOUCHER'))?.balance;

    expect(voucherPlayerAfter).toBe(999);
    expect(voucherShopAfter).toBe(1);

    const spsPlayerAfter = (await fixture.testHelper.getDummyToken(player, 'SPS'))?.balance;
    const spsShopAfter = (await fixture.testHelper.getDummyToken(shop, 'SPS'))?.balance;

    const expectedPrice = 10;
    expect(spsPlayerAfter).toBe(initialPlayerBalance.SPS - expectedPrice);
    expect(spsShopAfter).toBe(expectedPrice);
});
