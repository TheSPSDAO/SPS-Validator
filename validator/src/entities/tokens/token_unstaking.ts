import { UnstakingWatch } from '../../config';
import { EventLog, EventTypes } from '../event_log';
import { IAction } from '../../actions/action';
import { BlockRef } from '../block';
import { BaseRepository, Trx, TokenUnstakingEntity, Handle } from '../../db/tables';
import { getTableName } from '@wwwouter/typed-knex';
import * as utils from '../../utils';
import { LogLevel } from '../../utils';
import { ProcessResult, VirtualPayloadSource } from '../../actions/virtual';
import { PrefixOpts } from '../operation';

type TokenUnstakingEntry = {
    player: string;
    unstake_tx: string;
    unstake_start_date: Date;
    is_active: boolean;
    token: string;
    total_qty: number;
    next_unstake_date: Date;
    total_unstaked: number;
    unstaking_periods: number;
    unstaking_interval_seconds: number;
    cancel_tx: string | null;
};

type EnrichedTokenUnstakingEntry = TokenUnstakingEntry & {
    unstake_amount: number;
};

export type TokenUnstakingStatic = {
    table: string;
} & VirtualPayloadSource;

export class TokenUnstakingRepository extends BaseRepository implements TokenUnstakingStatic {
    public readonly table = getTableName(TokenUnstakingEntity);

    constructor(
        handle: Handle,
        private readonly watcher: UnstakingWatch,
        private readonly cfg: PrefixOpts,
        private readonly useExactUnstaking: (blockNum: number) => boolean = () => false,
    ) {
        super(handle);
    }

    trx_id(block: BlockRef): string {
        return `sl_${this.table}_${block.block_num}`;
    }

    private static into(row: TokenUnstakingEntity): TokenUnstakingEntry {
        return {
            ...row,
            total_qty: parseFloat(row.total_qty),
            total_unstaked: parseFloat(row.total_unstaked),
        };
    }

    private static from(entry: TokenUnstakingEntry): TokenUnstakingEntity {
        return {
            ...entry,
            total_qty: String(entry.total_qty),
            total_unstaked: String(entry.total_unstaked),
        };
    }

    private static installment(entry: TokenUnstakingEntry): number {
        const elapsedMs = entry.next_unstake_date.getTime() - entry.unstake_start_date.getTime();
        return Math.max(1, Math.min(entry.unstaking_periods, Math.floor(elapsedMs / (entry.unstaking_interval_seconds * 1000))));
    }

    private static targetUnits(total: number, periods: number, installment: number): number {
        return Math.floor(total / periods) * installment + Math.floor(((total % periods) * installment) / periods);
    }

    private static nextPayableDate(entry: TokenUnstakingEntry): Date {
        const total = Math.round(entry.total_qty * 1000);
        const paid = Math.round(entry.total_unstaked * 1000);
        const current = TokenUnstakingRepository.installment(entry);
        let next = current;
        let end = entry.unstaking_periods;
        // Find the next installment with an unpaid cumulative entitlement.
        while (next < end) {
            const mid = Math.floor((next + end) / 2);
            if (TokenUnstakingRepository.targetUnits(total, entry.unstaking_periods, mid) > paid) {
                end = mid;
            } else {
                next = mid + 1;
            }
        }
        return new Date(entry.next_unstake_date.getTime() + (next - current) * entry.unstaking_interval_seconds * 1000);
    }

    private static unstake_amount(entry: TokenUnstakingEntry, exact: boolean): EnrichedTokenUnstakingEntry {
        if (exact) {
            entry = { ...entry, next_unstake_date: TokenUnstakingRepository.nextPayableDate(entry) };
            const total = Math.round(entry.total_qty * 1000);
            const paid = Math.round(entry.total_unstaked * 1000);
            const periods = entry.unstaking_periods;
            const installment = TokenUnstakingRepository.installment(entry);
            // Compare cumulative payouts in thousandth-token units.
            const target = TokenUnstakingRepository.targetUnits(total, periods, installment);
            return { ...entry, unstake_amount: Math.max(0, target - paid) / 1000 };
        }

        // Calculate the total amount remaining to be unstaked
        const unstake_amount_remaining = +(entry.total_qty - entry.total_unstaked).toFixed(3);
        // Calculate the amount that should be unstaked each period
        const unstake_amount = Math.min(unstake_amount_remaining, +(entry.total_qty / entry.unstaking_periods).toFixed(3));
        return { ...entry, unstake_amount };
    }

    async lookup(player: string, token: string, trx?: Trx) {
        const record = await this.query(TokenUnstakingEntity, trx).where('player', player).where('token', token).where('is_active', true).getFirstOrNull();
        if (record) {
            return TokenUnstakingRepository.into(record);
        } else {
            return record;
        }
    }

    async insert(action: IAction, token: string, qty: number, trx?: Trx): Promise<EventLog[]> {
        //const pool = this.poolsHelper.poolByToken(token);
        //const validatedPoolSettings = pool && this.watcher.pools?.[pool.name];
        const unstakingSettings = this.watcher.unstaking?.get(token);
        if (!unstakingSettings) {
            utils.log(`Attempting to insert unstaking records while having misconfigured unstaking settings, ignoring.`, LogLevel.Error);
            return [];
        }

        const record = {
            player: action.op.account,
            unstake_tx: action.op.trx_op_id,
            unstake_start_date: action.op.block_time,
            is_active: true,
            token,
            total_qty: qty,
            next_unstake_date: new Date(action.op.block_time.getTime() + unstakingSettings.unstaking_interval_seconds * 1000),
            unstaking_periods: unstakingSettings.unstaking_periods,
            unstaking_interval_seconds: unstakingSettings.unstaking_interval_seconds,
            cancel_tx: null,
            // TODO: Missing in original code; where does this default come from?
            total_unstaked: 0,
        };
        const unstake_record = this.query(TokenUnstakingEntity, trx).insertItemWithReturning(TokenUnstakingRepository.from(record));
        return [new EventLog(EventTypes.INSERT, this, unstake_record)];
    }

    async cancel(action: IAction, token: string, trx?: Trx): Promise<EventLog> {
        const record = await this.query(TokenUnstakingEntity, trx).where('is_active', true).where('token', token).where('player', action.op.account).updateItemWithReturning({
            is_active: false,
            cancel_tx: action.op.trx_op_id,
        });
        if (record) {
            return new EventLog(EventTypes.UPDATE, TokenUnstakingEntity, TokenUnstakingRepository.into(record));
        } else {
            return new EventLog(EventTypes.UPDATE, TokenUnstakingEntity, record);
        }
    }

    async update(entry: EnrichedTokenUnstakingEntry, trx?: Trx, exact = false): Promise<EventLog> {
        const totalUnstaked = exact ? (Math.round(entry.total_unstaked * 1000) + Math.round(entry.unstake_amount * 1000)) / 1000 : entry.total_unstaked + entry.unstake_amount;
        const nextEntry = { ...entry, total_unstaked: totalUnstaked, next_unstake_date: new Date(entry.next_unstake_date.getTime() + entry.unstaking_interval_seconds * 1000) };
        let update: any = {
            total_unstaked: totalUnstaked,
            next_unstake_date: exact ? TokenUnstakingRepository.nextPayableDate(nextEntry) : nextEntry.next_unstake_date,
        };

        // Check if the unstaking is completed
        if (exact ? TokenUnstakingRepository.installment(entry) >= entry.unstaking_periods && totalUnstaked >= entry.total_qty : totalUnstaked + 0.01 >= entry.total_qty) {
            update = {
                is_active: false,
                total_unstaked: totalUnstaked,
            };
        }

        const record = await this.query(TokenUnstakingEntity, trx).where('unstake_tx', entry.unstake_tx).updateItemWithReturning(update);
        return new EventLog(EventTypes.UPDATE, TokenUnstakingEntity, record);
    }

    private async reschedule(unstakeTx: string, nextDate: Date, trx?: Trx): Promise<EventLog> {
        const record = await this.query(TokenUnstakingEntity, trx).where('unstake_tx', unstakeTx).updateItemWithReturning({ next_unstake_date: nextDate });
        return new EventLog(EventTypes.UPDATE, TokenUnstakingEntity, record);
    }

    async process(block: BlockRef, trx?: Trx): Promise<ProcessResult[]> {
        // Load all token unstaking records that need to be processed
        const unstaking_records = await this.query(TokenUnstakingEntity, trx)
            .where('is_active', true)
            .where('next_unstake_date', '<', block.block_time)
            .orderBy('next_unstake_date')
            .orderBy('unstake_tx')
            .getMany();

        // Create and return an array of Operations for each token unstaking record to be processed
        const exact = this.useExactUnstaking(block.block_num);
        const operations: ProcessResult[] = [];
        for (const unstaking_record of unstaking_records) {
            const params = this.bindInstallment(unstaking_record, exact, block.block_time);
            operations.push([
                'custom_json',
                {
                    required_auths: [unstaking_record.player],
                    required_posting_auths: [],
                    id: this.cfg.custom_json_id,
                    json: {
                        action: 'token_unstaking',
                        params,
                    },
                },
            ]);
        }
        return operations;
    }

    private readonly boundFn = this.update.bind(this);

    public boundParams(row: TokenUnstakingEntity, blockNum?: number) {
        return this.bindInstallment(row, blockNum !== undefined && this.useExactUnstaking(blockNum));
    }

    private bindInstallment(row: TokenUnstakingEntity, exact: boolean, blockTime?: Date) {
        const boundFn = this.boundFn;
        const original = TokenUnstakingRepository.into(row);
        const entry = TokenUnstakingRepository.unstake_amount(original, exact);
        if (exact && blockTime && entry.next_unstake_date >= blockTime) {
            return {
                ...original,
                unstake_amount: 0,
                update: (trx?: Trx) => this.reschedule(entry.unstake_tx, entry.next_unstake_date, trx),
            };
        }
        return {
            ...entry,
            update: (trx?: Trx) => {
                return boundFn(entry, trx, exact);
            },
        };
    }
}
