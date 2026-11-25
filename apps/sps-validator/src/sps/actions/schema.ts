import { EventLog, Schema, Trx } from '@steem-monsters/splinterlands-validator';
import { BaseSchema, array, boolean, date, mixed, number, object, string } from 'yup';
import { AnyObject } from 'yup/lib/types';
import { hasPreciseQuantityField, preciseQty, quantitySchema } from './quantity';

const token_award = quantitySchema('token_award', (qty) =>
    object({
        to: Schema.hiveUsernameOrSystemAccount.required(),
        from: Schema.hiveUsernameOrSystemAccount.required(),
        token: Schema.token,
        qty: qty.positive(),
    }),
);

// we cant use any schema validations here because there could be a payload in the past with
// a key field. we will validate in the actions instead. the alternative is creating a seperate
// action, but that would require a lot of code duplication and we want to avoid that if possible.
const tokenTransferKey = mixed().optional();
const token_transfer = new Schema.Schema(
    'token_transfer',
    object({
        to: Schema.hiveUsernameOrSystemAccount.required(),
        token: Schema.token,
        qty: preciseQty.positive(),
        key: tokenTransferKey,
    }),
);

const burn = quantitySchema('burn', (qty) =>
    object({
        account: Schema.hiveUsernameOrSystemAccount.required(),
        to: Schema.systemAccount.required(),
        token: Schema.token,
        qty: qty.positive(),
    }),
);

// Precision is enforced at every block: sub-precision amounts round up for the recipient and mint tokens.
const token_transfer_multi = new Schema.Schema(
    'token_transfer_multi',
    object({
        type: string().strict().optional(),
        multi: array(
            object({
                token: Schema.token,
                to: array(
                    object({
                        name: Schema.hiveUsernameOrSystemAccount.required(),
                        qty: preciseQty.positive(),
                        memo: string().strict().optional(),
                        type: string().strict().optional(),
                        key: tokenTransferKey,
                    }),
                ).required(),
            }),
        ).required(),
    }),
);

const delegate_tokens = quantitySchema('delegate_tokens', (qty) =>
    object({
        token: Schema.token,
        to: Schema.hiveUsernameOrSystemAccount.required(),
        qty: qty.positive(),
        player: Schema.hiveAccount.optional(),
    }),
);

const undelegate_tokens = quantitySchema('undelegate_tokens', (qty) =>
    object({
        token: Schema.token,
        from: Schema.hiveUsernameOrSystemAccount.required(),
        qty: qty.positive(),
        player: Schema.hiveAccount.optional(),
    }),
);

const return_tokens = quantitySchema('return_tokens', (qty) =>
    object({
        token: Schema.token,
        from: Schema.hiveUsernameOrSystemAccount.required(),
        qty: qty.positive(),
        player: Schema.hiveAccount.optional(),
    }),
);

const undelegate_tokens_multi = quantitySchema('undelegate_tokens_multi', (qty) =>
    object({
        token: Schema.token,
        data: array(object({ from: Schema.hiveUsernameOrSystemAccount.required(), qty: qty.positive() }))
            .required()
            .min(1),
        player: Schema.hiveAccount.optional(),
    }),
);

// Precision is enforced at every block: sub-precision amounts round up the staked balance without debiting the staker.
const stake_tokens = new Schema.Schema(
    'stake_tokens',
    object({
        token: Schema.token,
        to_player: Schema.hiveUsernameOrSystemAccount,
        from_player: Schema.systemAccount.optional(),
        qty: preciseQty.positive(),
    }),
);

const stake_tokens_multi = quantitySchema('stake_tokens_multi', (qty) =>
    object({
        token: Schema.token,
        to_player: Schema.hiveUsernameOrSystemAccount,
        multi: array(
            object({
                from: Schema.systemAccount.required(),
                qty: qty.positive(),
            }),
        )
            .min(1)
            .required(),
    }),
);

const unstake_tokens = quantitySchema('unstake_tokens', (qty) =>
    object({
        token: Schema.token,
        qty: qty.positive(),
    }),
);

const cancel_unstake_tokens = new Schema.Schema(
    'cancel_unstake_tokens',
    object({
        token: Schema.token,
    }),
);

const claim_staking_rewards = new Schema.Schema('claim_staking_rewards', object({}));

const update_validator = new Schema.Schema(
    'update_validator',
    object({
        is_active: boolean().strict().required(),
        post_url: string().strict().optional().nullable(),
        api_url: string().strict().optional().nullable(),
        reward_account: Schema.hiveAccount.optional().nullable(),
    }),
);

// TODO: technically allows any function to be passed.
const updateFn: BaseSchema<any, AnyObject, (trx?: Trx) => Promise<EventLog>> = mixed()
    .required()
    .test('function', 'The following input is not a function', (f) => typeof f === 'function');

const token_unstaking = new Schema.Schema(
    'token_unstaking',
    object({
        player: Schema.hiveUsernameOrSystemAccount.required(),
        unstake_amount: Schema.qty.positive(),
        token: Schema.token,
        update: updateFn,
    }),
);

const token_unstaking_with_reschedule = new Schema.Schema(token_unstaking.action_name, token_unstaking.actionSchema.shape({ unstake_amount: Schema.qty.min(0) }));

const approve_validator = new Schema.Schema(
    'approve_validator',
    object({
        account_name: Schema.hiveUsernameOrSystemAccount.required(),
    }),
);

const unapprove_validator = new Schema.Schema(
    'unapprove_validator',
    object({
        account_name: Schema.hiveUsernameOrSystemAccount.required(),
    }),
);

const validate_block = new Schema.Schema(
    'validate_block',
    object({
        block_num: number().integer().required(),
        hash: string().strict().required(),
        version: string().strict().required(),
    }),
);

const config_update = new Schema.Schema(
    'config_update',
    object({
        updates: array()
            .of(
                object({
                    group_name: string().strict().required(),
                    name: string().strict().required(),
                    value: mixed().required(),
                }).unknown(true),
            )
            .required(),
    }),
);

const price_feed = new Schema.Schema(
    'price_feed',
    object({
        updates: array()
            .of(
                object({
                    token: Schema.token,
                    price: Schema.qty.positive().required(),
                }),
            )
            .required(),
        metadata: object().unknown(true).optional(),
    }),
);

const shop_purchase = new Schema.Schema(
    'shop_purchase',
    object({
        id: string().strict().required(),
        qty: Schema.qty.positive().required(),
        discount_token: object({
            token: Schema.token,
            qty: Schema.qty.integer().positive().required(),
        })
            .optional()
            .default(undefined),
        bonus_token: object({
            token: Schema.token,
            qty: Schema.qty.integer().positive().required(),
        })
            .optional()
            .default(undefined),
        hash: string().strict().optional(),
    }),
);

const update_pool = new Schema.Schema(
    'update_pool',
    object({
        name: string().strict().required(),
        token: string().strict().optional(),
        beneficiary: string().strict().optional(),
        tokensPerNormalizedDay: Schema.qty.min(0).optional(),
        start: date().optional(),
        lastPayout: date().optional(),
    }),
);

const disable_pool = new Schema.Schema(
    'disable_pool',
    object({
        name: string().strict().required(),
    }),
);

const add_pool = new Schema.Schema(
    'add_pool',
    object({
        name: string().strict().required(),
        token: string().strict().required(),
        beneficiary: string().strict().required(),
        tokensPerNormalizedDay: Schema.qty.min(0).required(),
        start: date().required(),
        lastPayout: date().optional(),
    }),
);

const claim_pool = new Schema.Schema(
    'claim_pool',
    object({
        now: date().required(),
    }),
);

const mint_tokens = quantitySchema('mint_tokens', (qty) =>
    object({
        mint: array(
            object({
                entry: object({
                    token: Schema.token,
                    transferable: boolean().strict().required(),
                    precision: number().integer().min(0).optional(),
                    awardable: boolean().strict().optional(),
                    stakes: string().strict().optional(),
                    unstakes: string().strict().optional(),
                    delegation: object({
                        in_token: string().strict().required(),
                        out_token: string().strict().required(),
                    }).optional(),
                }).required(),
                payout: object({
                    beneficiary: Schema.hiveUsernameOrSystemAccount.required(),
                    qty: qty.positive().required(),
                })
                    .optional()
                    .default(undefined),
            }),
        ).required(),
    }),
);

const set_authority = new Schema.Schema(
    'set_authority',
    object({
        delegation: array(Schema.hiveAccount.required()).required(),
    }).unknown(true), // allow unknown keys because there is overlap with SM's set_authority
);

const claim_rewards = new Schema.Schema('claim_rewards', object({}));

const increment_reward_pools = new Schema.Schema(
    'increment_reward_pools',
    object({
        now: date().required(),
    }),
);

/**
 * Legacy create_promise schema - requires ID, used by admins before the transition.
 */
const delegationPromiseParams = object().unknown(true).optional();
const preciseDelegationPromiseParams = delegationPromiseParams.test(
    'balance-precision',
    'Promise quantity must have at most three decimal places.',
    (params, { parent }) => (parent.type !== 'delegation' && parent.type !== 'delegation_offer') || hasPreciseQuantityField(params),
);

const create_promise_legacy = quantitySchema('create_promise', (_qty, precise) =>
    object({
        controllers: array(string().strict().required()).min(1).required(),
        type: string().strict().required(),
        id: string().strict().required(),
        fulfill_timeout_seconds: number().strict().required(),
        params: precise ? preciseDelegationPromiseParams : delegationPromiseParams,
    }),
);

/**
 * New create_promise schema - allows null ID (auto-generated), used after the transition.
 * Non-admins can use this for certain promise types (e.g., delegation_offer).
 */
const create_promise = quantitySchema('create_promise', (_qty, precise) =>
    object({
        controllers: array(string().strict().required()).min(1).required(),
        type: string().strict().required(),
        id: string().strict().nullable().optional(),
        fulfill_timeout_seconds: number().strict().optional(),
        params: precise ? preciseDelegationPromiseParams : delegationPromiseParams,
    }),
);

const cancel_promise = new Schema.Schema(
    'cancel_promise',
    object({
        type: string().strict().required(),
        id: string().strict().required(),
    }),
);

const cancel_promise_multi = new Schema.Schema(
    'cancel_promise_multi',
    object({
        type: string().strict().required(),
        ids: array(string().strict().required()).strict().min(1).required(),
    }),
);

const reverse_promise = new Schema.Schema(
    'reverse_promise',
    object({
        type: string().strict().required(),
        id: string().strict().required(),
    }),
);

const complete_promise = new Schema.Schema(
    'complete_promise',
    object({
        type: string().strict().required(),
        id: string().strict().required(),
    }),
);

const fulfillmentMetadata = object().unknown(true).optional();
const preciseFulfillmentMetadata = fulfillmentMetadata.test(
    'balance-precision',
    'Fill quantity must have at most three decimal places.',
    (metadata, { parent }) => parent.type !== 'delegation_offer' || hasPreciseQuantityField(metadata),
);

const fulfill_promise = quantitySchema('fulfill_promise', (_qty, precise) =>
    object({
        type: string().strict().required(),
        id: string().strict().required(),
        metadata: precise ? preciseFulfillmentMetadata : fulfillmentMetadata,
    }),
);

const fulfill_promise_multi = quantitySchema('fulfill_promise_multi', (_qty, precise) =>
    object({
        type: string().strict().required(),
        ids: array(string().strict().required()).min(1).required(),
        metadata: precise ? preciseFulfillmentMetadata : fulfillmentMetadata,
    }),
);

const expire_promises = new Schema.Schema(
    'expire_promises',
    object({
        now: date().required(),
    }),
);

const expire_rental_delegations = new Schema.Schema(
    'expire_rental_delegations',
    object({
        block_num: number().integer().positive().required(),
    }),
);

const activate_license = new Schema.Schema(
    'activate_license',
    object({
        qty: number().integer().positive().min(1).strict().required(),
    }),
);

const deactivate_license = new Schema.Schema(
    'deactivate_license',
    object({
        qty: number().integer().positive().min(1).strict().required(),
    }),
);

const check_in_validator = new Schema.Schema(
    'check_in_validator',
    object({
        block_num: number().integer().positive().required(),
        hash: string().strict().required(),
        version: string().strict().required(),
    }),
);

const expire_check_ins = new Schema.Schema('expire_check_ins', object({}));

const update_missed_blocks = new Schema.Schema(
    'update_missed_blocks',
    object({
        account: Schema.hiveAccount.required(),
        checked_block: number().integer().positive().required(),
        missed_blocks: number().integer().positive().required(),
    }),
);

const transition_fix_vote_weight = new Schema.Schema(
    'transition_fix_vote_weight',
    object({
        block_num: number().integer().positive().required(),
    }),
);

const transition_cleanup_lite_accounts = new Schema.Schema(
    'transition_cleanup_lite_accounts',
    object({
        block_num: number().integer().positive().required(),
    }),
);

const transition_balance_token_staking_spsp = new Schema.Schema(
    'transition_balance_token_staking_spsp',
    object({
        block_num: number().integer().positive().required(),
    }),
);

const transition_adjust_token_distribution_strategy = new Schema.Schema(
    'transition_adjust_token_distribution_strategy',
    object({
        block_num: number().integer().positive().required(),
    }),
);

const transition_cancel_delegation_promises = new Schema.Schema(
    'transition_cancel_delegation_promises',
    object({
        block_num: number().integer().positive().required(),
    }),
);

export {
    token_award,
    token_transfer,
    burn,
    token_transfer_multi,
    delegate_tokens,
    undelegate_tokens,
    undelegate_tokens_multi,
    stake_tokens,
    stake_tokens_multi,
    unstake_tokens,
    cancel_unstake_tokens,
    claim_staking_rewards,
    update_validator,
    token_unstaking,
    token_unstaking_with_reschedule,
    approve_validator,
    unapprove_validator,
    validate_block,
    config_update,
    price_feed,
    shop_purchase,
    update_pool,
    disable_pool,
    add_pool,
    claim_pool,
    mint_tokens,
    set_authority,
    claim_rewards,
    increment_reward_pools,
    create_promise,
    create_promise_legacy,
    cancel_promise,
    cancel_promise_multi,
    reverse_promise,
    complete_promise,
    fulfill_promise,
    fulfill_promise_multi,
    expire_promises,
    expire_rental_delegations,
    activate_license,
    deactivate_license,
    check_in_validator,
    expire_check_ins,
    return_tokens,
    update_missed_blocks,
    transition_fix_vote_weight,
    transition_cleanup_lite_accounts,
    transition_balance_token_staking_spsp,
    transition_adjust_token_distribution_strategy,
    transition_cancel_delegation_promises,
};
