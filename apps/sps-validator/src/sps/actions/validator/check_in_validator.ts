import { OperationData, Action, EventLog, Trx, ValidationError, ErrorType, ValidatorRepository, Schema } from '@steem-monsters/splinterlands-validator';
import { check_in_validator } from '../schema';
import { MakeActionFactory, MakeRouter } from '../utils';
import { SpsValidatorLicenseManager } from '../../features/validator';

export class CheckInValidatorAction extends Action<typeof check_in_validator.actionSchema> {
    constructor(
        op: OperationData,
        data: unknown,
        index: number,
        private readonly licenseManager: SpsValidatorLicenseManager,
        private readonly validatorRepository: ValidatorRepository,
    ) {
        super(check_in_validator, op, data, index);
    }

    async validate(trx?: Trx) {
        const validator = await this.validatorRepository.lookup(this.op.account, this.op.block_num, trx);
        if (!validator) {
            throw new ValidationError('Validator not found.', this, ErrorType.UnknownValidator);
        } else if (!validator.is_active) {
            throw new ValidationError('Validator is not active.', this, ErrorType.InactiveValidator);
        }

        const rewardAccount = validator.reward_account ?? this.op.account;
        const checkIn = await this.licenseManager.getCheckIn(rewardAccount, this.op.block_num, trx);
        if (!checkIn.can_check_in) {
            throw new ValidationError('Cannot check in at this block.', this, ErrorType.InvalidCheckIn);
        }

        const { block_num, hash } = this.params;
        const withinWindow = this.licenseManager.isCheckInBlockWithinWindow(this.op.block_num, block_num);
        if (!withinWindow) {
            throw new ValidationError('Check in block is too old.', this, ErrorType.InvalidCheckIn);
        }

        const expectedHash = await this.licenseManager.getCheckInHashForBlockNum(block_num, rewardAccount, trx);
        if (hash !== expectedHash) {
            throw new ValidationError('Invalid check in hash.', this, ErrorType.InvalidCheckIn);
        }

        return true;
    }

    async process(trx?: Trx): Promise<EventLog[]> {
        const results: EventLog[] = [];
        const validator = await this.validatorRepository.lookup(this.op.account, this.op.block_num, trx);
        // Checked before any write; storing this version would otherwise fail inside PostgreSQL and halt the node.
        if (!Schema.fitsDatabaseString(this.params.version)) {
            throw new ValidationError('Version must not contain NUL characters.', this, ErrorType.InvalidDatabaseString);
        }
        const rewardAccount = validator!.reward_account ?? this.op.account;
        results.push(...(await this.licenseManager.checkIn(this, rewardAccount, trx)));
        // update the validators version if needed
        if (validator!.last_version !== this.params.version) {
            results.push(...(await this.validatorRepository.updateVersion(this.op.account, this.params.version, this, trx)));
        }
        return results;
    }
}

const Builder = MakeActionFactory(CheckInValidatorAction, SpsValidatorLicenseManager, ValidatorRepository);
export const Router = MakeRouter(check_in_validator.action_name, Builder);
