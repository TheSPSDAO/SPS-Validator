import {
    BlockRepository,
    EventLog,
    PriceCalculator,
    PriceEntry,
    PriceFeedProducer,
    PriceHistoryRepository,
    RawPriceFeed,
    TopPriceFeedWrapper,
    Trx,
    ValidatorRepository,
    ValidatorWatch,
} from '@steem-monsters/splinterlands-validator';
import { inject, injectable, singleton } from 'tsyringe';
import { PriceFeedWatch } from '.';
import { TransitionManager } from '../transition';

@singleton()
export class SpsPriceFeed extends RawPriceFeed {
    constructor(
        @inject(PriceHistoryRepository) priceHistoryRepository: PriceHistoryRepository,
        @inject(PriceCalculator) calculator: PriceCalculator,
        @inject(BlockRepository) blockRepository: BlockRepository,
        @inject(TransitionManager) transitionManager: TransitionManager,
        @inject(ValidatorRepository) validatorRepository: ValidatorRepository,
        @inject(ValidatorWatch) watcher: ValidatorWatch,
    ) {
        super(priceHistoryRepository, calculator, blockRepository, {
            isActiveAt: async (block_time, trx, explicitBlockNum) => {
                if (explicitBlockNum !== undefined) {
                    return transitionManager.isTransitioned('token_quantity_precision', explicitBlockNum);
                }

                // The purchase block is not persisted yet. A later timestamp
                // identifies it as the next block.
                const latestBlockNum = await blockRepository.getLatestBlockNum(trx);
                let purchaseBlockNum = await blockRepository.getLastBlockNumBefore(new Date(block_time.getTime() + 1), trx);
                if (latestBlockNum !== null) {
                    const latestBlock = await blockRepository.getByBlockNum(latestBlockNum, trx);
                    if (latestBlock && block_time > latestBlock.block_time && purchaseBlockNum === latestBlockNum) {
                        purchaseBlockNum = latestBlockNum + 1;
                    }
                }
                return purchaseBlockNum !== null && transitionManager.isTransitioned('token_quantity_precision', purchaseBlockNum);
            },
            getTopValidators: async (trx) => {
                const limit = watcher.validator?.num_top_validators;
                if (!limit) {
                    return new Set<string>();
                }
                const { validators } = await validatorRepository.getValidators({ limit, is_active: true }, trx, 'canonical');
                return new Set(validators.map(({ account_name }) => account_name));
            },
        });
    }
}

@injectable()
export class SpsTopPriceFeedWrapper extends TopPriceFeedWrapper {
    constructor(
        @inject(PriceFeedProducer) source: PriceFeedProducer,
        @inject(ValidatorRepository) validatorRepository: ValidatorRepository,
        @inject(ValidatorWatch) watcher: ValidatorWatch,
        @inject(PriceFeedWatch) private readonly priceFeedWatch: PriceFeedWatch,
        @inject(PriceHistoryRepository) private readonly priceHistoryRepository: PriceHistoryRepository,
    ) {
        super(source, validatorRepository, watcher);
    }

    override async addPriceEntry(pe: PriceEntry, trx?: Trx): Promise<EventLog[]> {
        if (!this.priceFeedWatch.price_feed) {
            return [];
        }
        const lastEntry = await this.priceHistoryRepository.getLastPriceEntry(pe.validator, pe.token, trx);
        if (lastEntry && lastEntry.block_num + this.priceFeedWatch.price_feed.interval_blocks > pe.block_num) {
            return [];
        }
        return super.addPriceEntry(pe, trx);
    }
}
