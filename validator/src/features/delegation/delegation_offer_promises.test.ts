import { Result } from '@steem-monsters/lib-monad';
import { mock } from 'jest-mock-extended';
import { IAction } from '../../actions';
import { PromiseEntity } from '../../db/tables';
import { ActionError, ErrorType, ValidationError } from '../../entities/errors';
import { OperationData } from '../../entities/operation';
import { DelegationOfferPromiseHandler } from './delegation_offer_promises';
import { HiveAccountRepository } from '../../entities/account/hive_account';

function setup() {
    const handler = new DelegationOfferPromiseHandler(
        { delegation_promise_account: '$DELEGATION_PROMISES', disableBatchFills: (blockNum) => blockNum >= 100 },
        mock(),
        mock(),
        mock(),
        mock<HiveAccountRepository>(),
    );
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const validateFill = jest.spyOn(handler as any, 'validateFill').mockResolvedValue(Result.OkVoid());
    const first = mock<PromiseEntity>({ ext_id: 'first' });
    const second = mock<PromiseEntity>({ ext_id: 'second' });
    const at = (block_num: number) => mock<IAction>({ op: mock<OperationData>({ block_num }) });
    return { handler, validateFill, first, second, at };
}

test('legacy batches can fill one offer only, and the transition disables even single-offer batches', async () => {
    const { handler, validateFill, first, second, at } = setup();
    const request = { ids: ['first'], type: 'delegation_offer', metadata: { rental_id: 'rental' } };

    expect(Result.isOk(await handler.validateFulfillPromises(request, [first], at(99)))).toBe(true);
    expect(Result.isErr(await handler.validateFulfillPromises({ ...request, ids: ['first', 'second'] }, [first, second], at(99)))).toBe(true);
    validateFill.mockClear();
    expect(Result.isErr(await handler.validateFulfillPromises(request, [first], at(100)))).toBe(true);
    expect(validateFill).not.toHaveBeenCalled();
});

test('legacy batches keep earlier per-offer errors ahead of the rental_id length check', async () => {
    const { handler, validateFill, first, second, at } = setup();
    const request = { ids: ['first', 'second'], type: 'delegation_offer', metadata: { rental_id: 'r'.repeat(101) } };
    const secondOfferError = new ValidationError('not a controller', at(99), ErrorType.NoAuthority);
    validateFill.mockResolvedValueOnce(Result.OkVoid()).mockResolvedValueOnce(Result.Err(secondOfferError));

    const result = await handler.validateFulfillPromises(request, [first, second], at(99));
    expect(Result.isErr(result) && result.error).toBe(secondOfferError);
    const single = await handler.validateFulfillPromises({ ...request, ids: ['first'] }, [first], at(99));
    expect(Result.isErr(single) && (single.error as ActionError).log_obj.code).toBe(ErrorType.InvalidDatabaseString);
});
