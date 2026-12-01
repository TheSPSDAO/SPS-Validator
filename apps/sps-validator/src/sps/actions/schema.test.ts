import { Result } from '@steem-monsters/lib-monad';
import {
    create_promise,
    create_promise_legacy,
    fulfill_promise,
    fulfill_promise_multi,
    mint_tokens,
    stake_tokens,
    stake_tokens_multi,
    token_transfer,
    token_transfer_multi,
    undelegate_tokens_multi,
    validate_block,
} from './schema';

describe('schema validation', () => {
    it.each`
        schema            | isValid  | params
        ${validate_block} | ${true}  | ${{ block_num: 12345, hash: 'abc123', version: 'abc' }}
        ${validate_block} | ${true}  | ${{ block_num: 12345, hash: 'abc123', version: 'abc' }}
        ${validate_block} | ${true}  | ${{ block_num: '12345', hash: 'abc123', version: 'abc' }}
        ${validate_block} | ${false} | ${{ block_num: 12345, hash: 12345, version: 'abc' }}
        ${validate_block} | ${false} | ${{ hash: 'abc123', version: 'abc' }}
        ${validate_block} | ${false} | ${{ block_num: 12345, version: 'abc' }}
        ${validate_block} | ${false} | ${{ block_num: '12345', hash: 'abc123' }}
    `(`verifies [$schema.action_name] schema requirements are [$isValid] for $params ($#) `, ({ schema, params, isValid }) => {
        const result = schema.validate(params);
        expect(Result.isOk(result)).toBe(isValid);
    });

    describe('activation-gated quantity precision', () => {
        const activation = 100;
        const transitions = { isTransitioned: (name: string, blockNum: number) => name === 'token_quantity_precision' && blockNum >= activation };

        it.each([
            [0.001, true],
            [1.234, true],
            [1e-3, true],
            [0.0005, false],
            [1.2345, false],
            [1e-7, false],
        ])('accepts quantity %s: %s', (qty, valid) => {
            const multi = {
                multi: [
                    {
                        token: 'SPS',
                        to: [
                            { name: 'bob', qty: 0.001 },
                            { name: 'alice', qty },
                        ],
                    },
                ],
            };
            for (const [schema, params] of [
                [token_transfer, { token: 'SPS', to: 'alice', qty }],
                [token_transfer_multi, multi],
                [stake_tokens, { token: 'SPS', qty }],
            ] as const) {
                expect(Result.isOk<unknown, Error>(schema.forOperation({ block_num: activation - 1 }, transitions).validate(params))).toBe(true);
                expect(Result.isOk<unknown, Error>(schema.forOperation({ block_num: activation }, transitions).validate(params))).toBe(valid);
            }
        });

        it.each([
            [stake_tokens_multi, { token: 'SPS', multi: [{ from: '$SOURCE', qty: 0.0005 }] }],
            [undelegate_tokens_multi, { token: 'SPSP', data: [{ from: 'alice', qty: 0.0005 }] }],
            [
                mint_tokens,
                {
                    mint: [
                        {
                            entry: { token: 'SPS', transferable: true, delegation: { in_token: 'SPSI', out_token: 'SPSO' } },
                            payout: { beneficiary: 'alice', qty: 0.0005 },
                        },
                    ],
                },
            ],
            [create_promise_legacy, { type: 'delegation', id: 'one', controllers: ['alice'], fulfill_timeout_seconds: 30, params: { qty: '0.0005' } }],
            [create_promise, { type: 'delegation_offer', controllers: ['alice'], params: { qty: '0.0005' } }],
            [fulfill_promise, { type: 'delegation_offer', id: 'one', metadata: { qty: '0.0005' } }],
            [fulfill_promise_multi, { type: 'delegation_offer', ids: ['one'], metadata: { qty: '0.0005' } }],
        ] as const)('rejects subprecision after activation but preserves historical and virtual behavior (%#)', (schema, params) => {
            expect(schema.forOperation({ block_num: activation - 1 }, transitions).validate(params)).toEqual(schema.validate(params));
            expect(Result.isOk<unknown, Error>(schema.forOperation({ block_num: activation - 1 }, transitions).validate(params))).toBe(true);
            expect(Result.isOk<unknown, Error>(schema.forOperation({ block_num: activation }, transitions).validate(params))).toBe(false);
            expect(schema.forOperation({ block_num: activation, isVirtual: true }, transitions).validate(params)).toEqual(schema.validate(params));
        });

        it.each([
            [stake_tokens_multi, { token: 'SPS', multi: [{ from: '$SOURCE', qty: '1.001' }] }],
            [mint_tokens, { mint: [{ entry: { token: 'SPS', transferable: true, delegation: { in_token: 'SPSI', out_token: 'SPSO' } } }] }],
            [create_promise, { type: 'delegation_offer', controllers: ['alice'], params: { qty: '1.001' } }],
            [fulfill_promise, { type: 'delegation', id: 'one' }],
        ] as const)('leaves accepted payloads unchanged', (schema, params) => {
            const result = schema.forOperation({ block_num: activation }, transitions).validate(params);
            expect(Result.isOk<unknown, Error>(result)).toBe(true);
            expect(JSON.stringify(result)).toBe(JSON.stringify(schema.validate(params)));
        });
    });
});
