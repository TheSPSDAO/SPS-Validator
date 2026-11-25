import { OperationData, PromiseManager, Action, EventLog, Trx } from '@steem-monsters/splinterlands-validator';
import { cancel_promise_multi } from '../schema';
import { Result } from '@steem-monsters/lib-monad';
import { MakeActionFactory, MakeRouter } from '../utils';
import { TransitionManager } from '../../features/transition';

export class CancelPromisesAction extends Action<typeof cancel_promise_multi.actionSchema> {
    constructor(op: OperationData, data: unknown, index: number, private readonly promiseManager: PromiseManager, private readonly transitionManager: TransitionManager) {
        super(cancel_promise_multi, op, data, index);
    }

    override isSupported(): boolean {
        return this.transitionManager.isTransitioned('validator_security_fixes', this.op.block_num);
    }

    async validate(trx?: Trx): Promise<boolean> {
        const validateResult = await this.promiseManager.validateCancelPromises(
            {
                type: this.params.type,
                ids: this.params.ids,
            },
            this,
            trx,
        );

        if (Result.isErr(validateResult)) {
            throw validateResult.error;
        }

        return true;
    }

    async process(trx?: Trx): Promise<EventLog[]> {
        return this.promiseManager.cancelPromises(
            {
                type: this.params.type,
                ids: this.params.ids,
            },
            this,
            trx,
        );
    }
}

const Builder = MakeActionFactory(CancelPromisesAction, PromiseManager, TransitionManager);
export const Router = MakeRouter(cancel_promise_multi.action_name, Builder);
