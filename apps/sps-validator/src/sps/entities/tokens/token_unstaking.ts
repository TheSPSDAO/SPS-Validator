import { inject, injectable } from 'tsyringe';
import { Handle, PrefixOpts, TokenUnstakingRepository, UnstakingWatch } from '@steem-monsters/splinterlands-validator';
import { TransitionManager } from '../../features/transition';

@injectable()
export class SpsTokenUnstakingRepository extends TokenUnstakingRepository {
    constructor(
        @inject(Handle) handle: Handle,
        @inject(UnstakingWatch) watcher: UnstakingWatch,
        @inject(PrefixOpts) cfg: PrefixOpts,
        @inject(TransitionManager) transitionManager: TransitionManager,
    ) {
        super(handle, watcher, cfg, (blockNum) => transitionManager.isTransitioned('validator_security_fixes', blockNum));
    }
}
