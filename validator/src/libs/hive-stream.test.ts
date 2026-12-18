import { mockDeep } from 'jest-mock-extended';
import fetch, { Response } from 'node-fetch';
import { Client } from 'splinterlands-dhive-sl';
import { HeadBlockObserver } from './head-block-observer';
import { HiveStream } from './hive-stream';

jest.mock('node-fetch', () => ({ ...jest.requireActual('node-fetch'), __esModule: true, default: jest.fn() }));

const options = {
    replay_batch_size: 1,
    stream_safe_mode: true,
    stream_safe_mode_retry_attempts: 2,
    stream_safe_mode_retry_delay_ms: 0,
};

test('a producer initialization failure rejects the waiting consumer', async () => {
    const client = mockDeep<Client>();
    const error = new Error('RPC node discovery unavailable');
    client.loadNodes.mockRejectedValueOnce(error);
    const stream = new HiveStream(client, options).stream(0, new HeadBlockObserver(1));
    await expect(stream.next()).rejects.toBe(error);
});

test('safe mode retries unsuccessful and missing RPC responses before yielding a block', async () => {
    const client = mockDeep<Client>({ options: { stream: { blocksBehindHead: 0 } } });
    client.fetch.hive.nodes = [1, 2, 3].map((id) => ({
        type: 'hive',
        name: `node-${id}`,
        endpoint: `https://node-${id}.example.test`,
        disabled: false,
        lastError: 0,
        errors: 0,
    }));
    const block = { block_id: 'block-1', transactions: [{ operations: [['custom_json', {}]] }], transaction_ids: ['trx-1'] };
    const rpc = jest.mocked(fetch);
    rpc.mockResolvedValueOnce(new Response('{}'))
        .mockResolvedValueOnce(new Response('{"result":null}'))
        .mockResolvedValueOnce(new Response(JSON.stringify({ result: { block } })))
        .mockResolvedValueOnce(new Response(JSON.stringify({ result: block }), { status: 503 }))
        .mockImplementation(async () => new Response(JSON.stringify({ result: block })));

    const stream = new HiveStream(client, options).stream(0, new HeadBlockObserver(1));
    await expect(stream.next()).resolves.toEqual({ done: false, value: { num: 1, block } });
    expect(rpc).toHaveBeenCalledTimes(6);
    expect(JSON.parse(rpc.mock.calls[0][1]!.body as string)).toMatchObject({ method: 'condenser_api.get_block', params: [1] });
    await stream.return();
});
