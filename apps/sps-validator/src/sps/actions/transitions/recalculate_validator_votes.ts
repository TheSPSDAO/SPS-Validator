import { OperationData, Action, EventLog, Trx, ValidatorVoteRepository } from '@steem-monsters/splinterlands-validator';
import { transition_recalculate_validator_votes } from '../schema';
import { MakeActionFactory, MakeRouter } from '../utils';
import { TransitionManager } from '../../features/transition';

export class RecalculateValidatorVotesTransitionAction extends Action<typeof transition_recalculate_validator_votes.actionSchema> {
    constructor(op: OperationData, data: unknown, index: number, private readonly voteRepository: ValidatorVoteRepository, private readonly transitionManager: TransitionManager) {
        super(transition_recalculate_validator_votes, op, data, index);
    }

    override isSupported(): boolean {
        return this.op.account === this.transitionManager.transitionAccount && this.transitionManager.isTransitionPoint('validator_input_safety', this.op.block_num);
    }

    async validate() {
        return true;
    }

    process(trx?: Trx): Promise<EventLog[]> {
        return this.voteRepository.recalculateAllValidatorVotes(this.op.block_num, trx);
    }
}

const Builder = MakeActionFactory(RecalculateValidatorVotesTransitionAction, ValidatorVoteRepository, TransitionManager);
export const Router = MakeRouter(transition_recalculate_validator_votes.action_name, Builder);
