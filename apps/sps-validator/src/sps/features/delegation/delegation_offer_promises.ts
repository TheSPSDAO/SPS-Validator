import {
    DelegationManager,
    DelegationOfferPromiseHandler,
    DelegationOfferPromiseHandlerOpts,
    HiveAccountRepository,
    PromiseRepository,
    RentalDelegationRepository,
} from '@steem-monsters/splinterlands-validator';
import { inject, injectable } from 'tsyringe';
import { SpsConfigLoader } from '../../config';
import { TransitionManager } from '../transition';

@injectable()
export class SpsDelegationOfferPromiseHandler extends DelegationOfferPromiseHandler {
    constructor(
        @inject(DelegationManager) delegationManager: DelegationManager,
        @inject(RentalDelegationRepository) rentalDelegationRepository: RentalDelegationRepository,
        @inject(PromiseRepository) promiseRepository: PromiseRepository,
        @inject(HiveAccountRepository) hiveAccountRepository: HiveAccountRepository,
        @inject(SpsConfigLoader) configLoader: SpsConfigLoader,
        @inject(TransitionManager) transitions: TransitionManager,
    ) {
        const opts: DelegationOfferPromiseHandlerOpts = {
            delegation_promise_account: '$DELEGATION_PROMISES',
            useStrictRentalMetadata: (blockNum) => transitions.isTransitioned('validator_security_fixes', blockNum),
            disableBatchFills: (blockNum) => transitions.isTransitioned('validator_input_safety', blockNum),
            useInputSafety: (blockNum) => transitions.isTransitioned('validator_input_safety', blockNum),
        };
        super(opts, delegationManager, rentalDelegationRepository, promiseRepository, hiveAccountRepository, configLoader);
    }
}
