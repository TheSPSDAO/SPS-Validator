import { Result } from '@steem-monsters/lib-monad';
import { DelegationManager, DelegationPromiseHandler, DelgationPromiseHandlerOpts, ErrorType, IAction, Trx, ValidationError } from '@steem-monsters/splinterlands-validator';
import { inject, injectable } from 'tsyringe';
import { PromiseEntity } from 'validator/src/db/tables';
import { HandlerFulfillPromiseRequest, HandlerFulfillPromisesRequest } from 'validator/src/features/promises';
import { hasPreciseQuantityField } from '../../actions/quantity';
import { TransitionManager } from '../transition';

@injectable()
export class SpsDelegationPromiseHandler extends DelegationPromiseHandler {
    constructor(@inject(DelegationManager) delegationManager: DelegationManager, @inject(TransitionManager) private readonly transitionManager: TransitionManager) {
        const opts: DelgationPromiseHandlerOpts = {
            delegation_promise_account: '$DELEGATION_PROMISES',
        };
        super(opts, delegationManager);
    }

    override async validateFulfillPromise(request: HandlerFulfillPromiseRequest, promise: PromiseEntity, action: IAction, trx?: Trx): Promise<Result<void, Error>> {
        if (this.transitionManager.isTransitioned('validator_security_fixes', action.op.block_num) && !hasPreciseQuantityField(promise.params)) {
            return Result.Err(new ValidationError('Delegation promise quantity must have at most three decimal places.', action, ErrorType.InvalidPromiseParams));
        }
        return super.validateFulfillPromise(request, promise, action, trx);
    }

    override async validateFulfillPromises(request: HandlerFulfillPromisesRequest, promises: PromiseEntity[], action: IAction, trx?: Trx): Promise<Result<void, Error>> {
        if (this.transitionManager.isTransitioned('validator_security_fixes', action.op.block_num) && promises.some((p) => !hasPreciseQuantityField(p.params))) {
            return Result.Err(new ValidationError('Delegation promise quantity must have at most three decimal places.', action, ErrorType.InvalidPromiseParams));
        }
        return super.validateFulfillPromises(request, promises, action, trx);
    }
}
