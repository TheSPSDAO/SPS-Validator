import { OperationData, ValidatorRepository, Action, Trx, EventLog, HiveAccountRepository, ValidationError, ErrorType, Schema } from '@steem-monsters/splinterlands-validator';
import { update_validator } from '../schema';
import { MakeActionFactory, MakeRouter } from '../utils';
import { SpsValidatorLicenseManager } from '../../features/validator';
import { TransitionManager } from '../../features/transition';
import { ValidatorEntry } from 'validator/src/entities/validator/validator';

export class UpdateValidatorAction extends Action<typeof update_validator.actionSchema> {
    constructor(
        op: OperationData,
        data: unknown,
        index: number,
        private readonly validatorRepository: ValidatorRepository,
        private readonly accountRepository: HiveAccountRepository,
        private readonly licenseManager: SpsValidatorLicenseManager,
        private readonly transitions: TransitionManager,
    ) {
        super(update_validator, op, data, index);
    }

    async validate(trx?: Trx) {
        if (this.params.reward_account) {
            const valid = await this.accountRepository.onlyHiveAccounts([this.params.reward_account], trx);
            if (!valid) {
                throw new ValidationError('reward_account must be a valid hive account', this, ErrorType.AccountNotKnown);
            }

            if (this.params.reward_account === this.op.account) {
                throw new ValidationError('reward_account cannot be the same as the validator account', this, ErrorType.DuplicateAccount);
            }
        }
        const strict = this.transitions.isTransitioned('validator_input_safety', this.op.block_num);
        for (const field of ['post_url', 'api_url'] as const) {
            const url = this.params[field];
            if (!url) continue;
            const maximum = field === 'post_url' ? 1024 : undefined;
            if (!Schema.fitsDatabaseString(url, maximum)) {
                throw new ValidationError(`${field} contains a NUL character or exceeds its database limit.`, this, ErrorType.InvalidValidatorUrl);
            }
            if (strict && (!/^https?:\/\//i.test(url) || (field === 'api_url' && Array.from(url).length > 1024))) {
                throw new ValidationError(`${field} must be an HTTP(S) URL${field === 'api_url' ? ' of at most 1024 characters' : ''}.`, this, ErrorType.InvalidValidatorUrl);
            }
        }
        return true;
    }

    async process(trx?: Trx): Promise<EventLog[]> {
        // Insert or update the validators table
        const events: EventLog[] = [];

        // possibly have to update the reward pool
        const validator = await this.validatorRepository.lookup(this.op.account, this.op.block_num, trx);
        if (validator && !this.params.is_active) {
            // setting to inactive
            events.push(...(await this.removeFromLicenseRewardPool(validator, trx)));
        } else if (validator && this.params.reward_account !== validator.reward_account) {
            // updating the reward account
            events.push(...(await this.removeFromLicenseRewardPool(validator, trx)));
        }

        events.push(
            await this.validatorRepository.register(
                {
                    account: this.op.account,
                    is_active: this.params.is_active,
                    post_url: this.params.post_url ?? undefined,
                    api_url: this.params.api_url ?? undefined,
                    reward_account: this.params.reward_account ?? undefined,
                },
                this,
                trx,
            ),
        );

        return events;
    }

    private async removeFromLicenseRewardPool(validator: ValidatorEntry, trx?: Trx) {
        const events: EventLog[] = [];
        if (validator.reward_account) {
            // need to remove the reward account from the pool

            // check if any other validator is using this reward account, or if they have their own validator
            const { validators } = await this.validatorRepository.getValidators({ reward_account: validator.reward_account, is_active: true }, trx);
            const filtered = validators.filter((v) => v.account_name !== validator.account_name);
            const rewardAccountValidator = await this.validatorRepository.lookup(validator.reward_account, this.op.block_num, trx);
            if (filtered.length === 0 && (!rewardAccountValidator || !rewardAccountValidator.is_active)) {
                events.push(...(await this.licenseManager.expireCheckIn(validator.reward_account, this, trx)));
            }
        } else {
            // need to remove the validator

            // check if there are any validators that are using this validator as its reward account
            const { validators } = await this.validatorRepository.getValidators({ reward_account: validator.account_name, is_active: true }, trx);
            const filtered = validators.filter((v) => v.account_name !== validator.account_name);
            if (filtered.length === 0) {
                events.push(...(await this.licenseManager.expireCheckIn(validator.account_name, this, trx)));
            }
        }
        return events;
    }
}

const Builder = MakeActionFactory(UpdateValidatorAction, ValidatorRepository, HiveAccountRepository, SpsValidatorLicenseManager, TransitionManager);
export const Router = MakeRouter(update_validator.action_name, Builder);
