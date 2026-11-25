import { inject, singleton } from 'tsyringe';
import { BalanceRepository, LastBlockCache, PriceFeedConsumer, ShopWatch } from '@steem-monsters/splinterlands-validator';
import { ValidatorShop } from './utilities/validator-shop';
import { TransitionManager } from './features/transition';

@singleton()
export class SpsValidatorShop extends ValidatorShop {
    constructor(
        @inject(LastBlockCache) lastBlockCache: LastBlockCache,
        @inject(BalanceRepository) balanceRepository: BalanceRepository,
        @inject(PriceFeedConsumer) consumer: PriceFeedConsumer,
        @inject(ShopWatch) watcher: ShopWatch,
        @inject(TransitionManager) transitionManager: TransitionManager,
    ) {
        super(lastBlockCache, balanceRepository, consumer, watcher, transitionManager);
    }
}
