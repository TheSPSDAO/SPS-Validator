// This seems to be the most technically correct way to import convict.
import convict from 'convict';
import validators from 'convict-format-with-validator';
import { DB_Connection, LogLevel } from '@steem-monsters/splinterlands-validator';
import isURL from 'format-validator/lib/isURL';

export function validateWebSocketUrl(value: string): void {
    if (!isURL(value, { require_tld: false, require_protocol: true, protocols: ['ws', 'wss'] })) {
        throw new Error('must be a WebSocket URL (ws or wss)');
    }
}

convict.addFormat(validators.url);
convict.addFormat({
    name: 'websocket_url',
    coerce: (v) => v.toString(),
    validate: function (x) {
        validateWebSocketUrl(x);
    },
});

convict.addFormat({
    name: 'stringy-array',
    validate: function (val: string[], schema) {
        for (const element of val) {
            convict({ container: { default: '', format: schema.childFormat ?? String } })
                .load({ container: element })
                .validate();
        }
    },
    coerce: function (val: unknown) {
        if (typeof val === 'string') {
            return val.split(',');
        } else if (Array.isArray(val)) {
            for (const element of val) {
                if (typeof element !== 'string') {
                    return;
                }
            }
            return val;
        }
        return;
    },
});

convict.addFormat({
    name: 'stringy-object',
    validate: function (val: any, schema) {
        if (typeof val !== 'object') {
            throw Error('value does not seem to be an object. Please use a different format');
        }
        convict(schema.structure).load(val).validate();
    },
    coerce: function (val: unknown) {
        switch (typeof val) {
            case 'string': {
                return JSON.parse(val);
            }
            case 'object':
                return val;
            default:
                return null;
        }
    },
});

convict.addFormat({
    name: 'stringy-object-freeform',
    validate: function (val: any) {
        if (typeof val !== 'object') {
            throw Error('value does not seem to be an object. Please use a different format');
        }
    },
    coerce: function (val: unknown) {
        switch (typeof val) {
            case 'string':
                return JSON.parse(val);
            case 'object':
                return val;
            default:
                return null;
        }
    },
});

convict.addFormat({
    name: 'maybe-number',
    validate: function (val: any) {
        if (val !== null && typeof val !== 'number') {
            throw Error('value does not seem to be a number. Please use a different format');
        }
    },
    coerce: function (val: unknown) {
        if (val === null || val === undefined) {
            return null;
        } else if (typeof val === 'string' && val.trim() === '') {
            return null;
        }
        const parsed = Number(val);
        return isNaN(parsed) ? null : parsed;
    },
});

const schema = {
    env: {
        doc: 'The application environment',
        format: ['production', 'development', 'test', 'QA'],
        default: 'development',
        env: 'NODE_ENV',
    },
    logging_level: {
        doc: 'The application logging level',
        format: [LogLevel.Debug, LogLevel.Info, LogLevel.Warning, LogLevel.Error],
        default: LogLevel.Warning,
        env: 'LOGGING_LEVEL',
    },
    custom_json_id: {
        doc: 'Additional operations we are interested in',
        format: String,
        default: 'sps',
        env: 'CUSTOM_JSON_ID',
    },
    custom_json_prefix: {
        doc: 'The prefix for custom_json transactions that should be handled by the application',
        format: String,
        default: 'sm_',
        env: 'CUSTOM_JSON_PREFIX',
    },
    start_block: {
        doc: "The block number on which the application will start processing blocks, or 'HEAD'",
        format: String, // stringy number or 'HEAD', or null for default
        nullable: true,
        default: null as null | string,
        env: 'START_BLOCK',
    },
    blocks_behind_head: {
        doc: 'The amount of blocks to lag behind HEAD',
        format: 'nat',
        default: 5,
        env: 'BLOCKS_BEHIND_HEAD',
    },
    blocks_head_mode: {
        doc: 'The mode to use for the blocks head',
        format: ['latest', 'irreversible'],
        default: 'irreversible',
        env: 'BLOCKS_HEAD_MODE',
    },
    rpc_nodes: {
        doc: 'The Hive RPC nodes to connect to, in failover order',
        format: 'stringy-array',
        childFormat: 'url',
        default: ['https://api.hive.blog', 'https://anyx.io', 'https://api.openhive.network'],
        env: 'RPC_NODES',
    },
    hive_engine_rpc_nodes: {
        doc: 'The Hive Engine RPC nodes to connect to, in failover order',
        format: 'stringy-array',
        childFormat: 'url',
        default: [
            'https://api.hive-engine.com/rpc',
            'https://engine.rishipanthee.com',
            'https://herpc.dtools.dev',
            'https://ha.herpc.dtools.dev',
            'https://api.primersion.com',
            'https://herpc.kanibot.com',
            'https://ctpmain.com',
            'https://herpc.actifit.io',
        ],
        env: 'HIVE_ENGINE_RPC_NODES',
    },
    rpc_timeout: {
        doc: 'The timeout in ms for RPC requests',
        format: 'nat',
        default: 5000,
        env: 'RPC_TIMEOUT',
    },
    replay_batch_size: {
        doc: 'The amount of blocks to fetch in parallel when the application is behind on blocks',
        format: 'nat',
        default: 25,
        env: 'REPLAY_BATCH_SIZE',
    },
    stream_safe_mode: {
        doc: 'Enable safe mode for streaming blocks',
        format: Boolean,
        default: false,
        env: 'STREAM_SAFE_MODE',
    },
    stream_safe_mode_retry_attempts: {
        doc: 'Number of retry attempts in safe mode for streaming blocks',
        format: 'nat',
        default: 5,
        env: 'STREAM_SAFE_MODE_RETRY_ATTEMPTS',
    },
    stream_safe_mode_retry_delay_ms: {
        doc: 'Delay in milliseconds between retry attempts in safe mode for streaming blocks',
        format: 'nat',
        default: 1500,
        env: 'STREAM_SAFE_MODE_RETRY_DELAY_MS',
    },
    validator_account: {
        format: String,
        nullable: true,
        default: null as null | string,
        env: 'VALIDATOR_ACCOUNT',
    },
    validator_key: {
        format: String,
        nullable: true,
        default: null as null | string,
        env: 'VALIDATOR_KEY',
    },
    socket_url: {
        doc: 'WebSocket endpoint (ws:// or wss://) for socket notifications',
        format: 'websocket_url',
        nullable: true,
        default: null as null | string,
        env: 'SOCKET_URL',
    },
    socket_key: {
        format: String,
        nullable: true,
        default: null as null | string,
        env: 'SOCKET_KEY',
        sensitive: true,
    },
    api: {
        port: {
            doc: 'The port the API server will listen on',
            format: 'port',
            default: 3000,
            env: 'API_PORT',
        },
        helmetjs: {
            doc: 'Enable helmetjs security middleware',
            format: Boolean,
            default: false,
            env: 'API_HELMETJS',
        },
        health_checker: {
            doc: 'Enable health checker http routes',
            format: 'Boolean',
            default: false,
            env: 'HEALTH_CHECKER',
        },
        detailed_errors: {
            doc: 'Enable detailed error messages in the API responses',
            format: Boolean,
            default: false,
            env: 'API_DETAILED_ERRORS',
        },
    },
    db_connection: {
        format: 'stringy-object',
        env: 'DB',
        default: {} as Partial<DB_Connection>,
        sensitive: true, // HACK: actually a property of password, but can currently not be propagated
        structure: {
            database: {
                doc: 'Database name',
                format: String,
                default: 'steemmonsters',
            },
            user: {
                doc: 'Username',
                format: String,
                default: 'postgres',
            },
            password: {
                doc: 'Password',
                format: String,
                default: 'password',
                sensitive: true, // HACK: not automatically propagated to the enclosing object, so ignored!
            },
            host: {
                doc: 'Database host name/IP',
                format: 'url',
                default: 'localhost',
            },
            port: {
                doc: 'Database port',
                format: 'port',
                default: 5432,
            },
        },
    },
    sm_api_url: {
        doc: 'Url of SteemMonsters API',
        nullable: true,
        format: 'url',
        default: null as null | string,
        env: 'SM_API_URL',
    },
    block_processing: {
        doc: 'Enable block processing',
        format: 'Boolean',
        default: true,
        env: 'BLOCK_PROCESSING',
    },
    db_schema: {
        doc: 'Database schema (PSQL only)',
        nullable: true,
        format: String,
        default: null as null | string,
        env: 'DB_SCHEMA',
    },
    burn_account: {
        doc: 'Default hive account to clear all tokens from periodically',
        nullable: false,
        default: 'null',
        env: 'BURN_ACCOUNT',
    },
    burned_ledger_account: {
        doc: 'Default system account to track all permanently burned tokens on',
        nullable: false,
        default: '$BURNED',
        env: 'BURNED_LEDGER_ACCOUNT',
    },
    staking_account: {
        doc: 'Default system account to track all staking and unstaking transactions',
        nullable: false,
        default: '$TOKEN_STAKING',
        env: 'STAKING_ACCOUNT',
    },
    dao_account: {
        doc: 'SPS dao account',
        nullable: false,
        default: 'sps.dao',
        env: 'DAO_ACCOUNT',
    },
    dao_reserve_account: {
        doc: 'SPS dao reserve account',
        nullable: false,
        default: 'sps.dao.reserves',
        env: 'DAO_RESERVE_ACCOUNT',
    },
    dao_delegation_account: {
        doc: 'SPS dao delegation account',
        nullable: false,
        default: 'spsdaodelegation',
        env: 'DAO_DELEGATION_ACCOUNT',
    },
    reward_pool_accounts: {
        doc: 'SPS reward pool accounts',
        nullable: false,
        format: 'stringy-array',
        default:
            '$REWARD_POOLS_BRAWL,$REWARD_POOLS_LAND,$REWARD_POOLS_LICENSE,$VALIDATOR_REWARDS,$REWARD_POOLS_SOULKEEP,$REWARD_POOLS_MODERN,$REWARD_POOLS_WILD,$REWARD_POOLS_SURVIVAL,$UNCLAIMED_UNISWAP_REWARDS,$TOURNAMENTS_DISTRIBUTION,$SPS_STAKING_REWARDS,$REWARD_POOLS_FOCUS,$REWARD_POOLS_SEASON,$REWARD_POOLS_SURVIVAL_BRACKET',
        env: 'REWARD_POOL_ACCOUNTS',
    },
    missed_blocks_account: {
        doc: 'Default system account to track all missed blocks',
        nullable: false,
        default: '$MISSED_BLOCKS',
        env: 'MISSED_BLOCKS_ACCOUNT',
    },
    enable_check_ins: {
        doc: 'Enable check ins. Must have validator account and validator key set as well.',
        format: Boolean,
        default: true,
        env: 'ENABLE_CHECK_INS',
    },
    price_feed_dao: {
        api_url: {
            doc: 'The URL of the DAO price feed API',
            format: 'url',
            default: 'https://prices.splinterlands.workers.dev',
            env: 'PRICE_FEED_DAO_API_URL',
        },
    },
    price_feed_coin_gecko: {
        api_url: {
            doc: 'The URL of the CoinGecko price feed API',
            format: 'url',
            default: 'https://pro-api.coingecko.com',
            env: 'PRICE_FEED_COIN_GECKO_API_URL',
        },
        demo_api_url: {
            doc: 'The URL of the CoinGecko price feed API',
            format: 'url',
            default: 'https://coingecko.com',
            env: 'PRICE_FEED_COIN_GECKO_DEMO_API_URL',
        },
        demo: {
            doc: 'Use the demo API',
            format: Boolean,
            default: false,
            env: 'PRICE_FEED_COIN_GECKO_DEMO',
        },
        api_key: {
            doc: 'The API key for the CoinGecko price feed API',
            nullable: true,
            format: String,
            default: null as null | string,
            env: 'PRICE_FEED_COIN_GECKO_API_KEY',
        },
    },
    price_feed_coin_market_cap: {
        api_url: {
            doc: 'The URL of the CoinMarketCap price feed API',
            format: 'url',
            default: 'https://pro-api.coinmarketcap.com',
            env: 'PRICE_FEED_COIN_MARKET_CAP_API_URL',
        },
        api_key: {
            doc: 'The API key for the CoinMarketCap price feed API',
            nullable: true,
            format: String,
            default: null as null | string,
            env: 'PRICE_FEED_COIN_MARKET_CAP_API_KEY',
        },
        token_map: {
            doc: 'The mapping of tokens to CoinMarketCap ids',
            format: 'stringy-object-freeform',
            default: {
                HIVE: '5370',
            } as Record<string, string>,
            env: 'PRICE_FEED_COIN_MARKET_CAP_TOKEN_MAP',
        },
    },
    version: {
        doc: 'The application version',
        format: String,
        default: 'development',
        env: 'VERSION',
    },
    db_block_retention: {
        doc: 'The amount of blocks to keep in the database',
        format: 'maybe-number',
        nullable: true,
        default: null as null | number,
        env: 'DB_BLOCK_RETENTION',
    },
    eth: {
        rpc_node: {
            doc: 'The Ethereum JSON RPC node to connect to',
            format: 'url',
            default: 'https://eth-mainnet.public.blastapi.io',
            env: 'ETH_RPC_NODE',
        },
        contract_address: {
            doc: 'The Ethereum SPS contract address',
            format: String,
            default: '0x00813E3421E1367353BfE7615c7f7f133C89df74',
            env: 'ETH_CONTRACT_ADDRESS',
        },
    },
    bsc: {
        rpc_node: {
            doc: 'The Binance Smart Chain JSON RPC node to connect to',
            format: 'url',
            default: 'https://bsc-dataseed.binance.org',
            env: 'BSC_RPC_NODE',
        },
        contract_address: {
            doc: 'The Binance Smart Chain SPS contract address',
            format: String,
            default: '0x1633b7157e7638C4d6593436111Bf125Ee74703F',
            env: 'BSC_CONTRACT_ADDRESS',
        },
    },
    base: {
        rpc_node: {
            doc: 'The Base JSON RPC node to connect to',
            format: 'url',
            default: 'https://mainnet.base.org',
            env: 'BASE_RPC_NODE',
        },
        contract_address: {
            doc: 'The Base SPS contract address',
            format: String,
            default: '0x578661e9a09eee6b2cd97d4ded1ccbae7b8516b9',
            env: 'BASE_CONTRACT_ADDRESS',
        },
    },
    bridge_accounts_by_chain: {
        eth: {
            hive_accounts: {
                doc: 'Hive accounts that hold SPS bridged from Ethereum',
                format: 'stringy-array',
                default: ['spsoneth', 'deconeth'],
                env: 'ETH_BRIDGE_HIVE_ACCOUNTS',
            },
            excluded_addresses: {
                doc: 'Addresses to exclude from the circulating supply calculation',
                format: 'stringy-array',
                default: [
                    '0xC5465A401c8722fFcC0706EA0001a16DC9Da94f3',
                    '0xde38b4681f7d0634182d032474fb72e47e9aa2d2',
                    '0xb4a84042F9Da14A4C46d704203f808A0B9FC93FA',
                    '0xe434f06f44700a41fa4747be53163148750a6478',
                    '0x0B8A76f88AF5fffDc42c6e8dC521bca8d8edC838',
                ],
                env: 'ETH_BRIDGE_EXCLUDED_ADDRESSES',
            },
        },
        bsc: {
            hive_accounts: {
                doc: 'Hive accounts that hold SPS bridged from BSC',
                format: 'stringy-array',
                default: ['spsonbsc', 'deconbsc'],
                env: 'BSC_BRIDGE_HIVE_ACCOUNTS',
            },
            excluded_addresses: {
                doc: 'Addresses to exclude from the circulating supply calculation',
                format: 'stringy-array',
                default: [
                    '0xec93875c65476437bd56e3eaaa0b799a5c69e5f6',
                    '0xdf5Fd6B21E0E7aC559B41Cf2597126B3714f432C',
                    '0x000000000000000000000000000000000000dead',
                    '0xE434F06f44700a41FA4747bE53163148750a6478',
                    '0x61eB2237a1657fBeCa7554aa1b10908dE326918F',
                    '0x30636788a272D377501c8ca95c0F3B0b400aa7a9',
                ],
                env: 'BSC_BRIDGE_EXCLUDED_ADDRESSES',
            },
        },
        base: {
            hive_accounts: {
                doc: 'Hive accounts that hold SPS bridged from Base',
                format: 'stringy-array',
                default: ['spsonbase', 'deconbase'],
                env: 'BASE_BRIDGE_HIVE_ACCOUNTS',
            },
            excluded_addresses: {
                doc: 'Addresses to exclude from the circulating supply calculation',
                format: 'stringy-array',
                default: ['0x30636788a272D377501c8ca95c0F3B0b400aa7a9', '0x84598829B7AC6eF8bf3494730CF06F8Ff237645a'],
                env: 'BASE_BRIDGE_EXCLUDED_ADDRESSES',
            },
        },
        hive: {
            hive_accounts: {
                doc: 'Hive accounts that hold SPS bridged from Hive',
                format: 'stringy-array',
                default: ['sl-hive'],
                env: 'HIVE_BRIDGE_HIVE_ACCOUNTS',
            },
            excluded_addresses: {
                doc: 'Accounts to exclude from the circulating supply calculation',
                format: 'stringy-array',
                default: ['steemmonsters', 'sl-hive'],
                env: 'HIVE_BRIDGE_EXCLUDED_ACCOUNTS',
            },
        },
    },
    transition_points: {
        fix_vote_weight: {
            doc: 'Block number for the fix_vote_weight transition',
            format: 'nat',
            default: 95026480,
            env: 'FIX_VOTE_WEIGHT_TRANSITION_POINT',
        },
        bad_block_96950550: {
            doc: 'Block number for the bad_block_96950550 transition',
            format: 'nat',
            default: 96950550,
            env: 'BAD_BLOCK_96950550_TRANSITION_POINT',
        },
        bad_block_101201159: {
            doc: 'Block number for the bad_block_101201159 transition',
            format: 'nat',
            default: 101201159,
            env: 'BAD_BLOCK_101201159_TRANSITION_POINT',
        },
        bad_block_101387262: {
            doc: 'Block number for the bad_block_101387262 transition',
            format: 'nat',
            default: 101387262,
            env: 'BAD_BLOCK_101387262_TRANSITION_POINT',
        },
        validator_transition_cleanup: {
            doc: 'Block number for the validator_transition_cleanup transition',
            format: 'nat',
            default: 100342741,
            env: 'VALIDATOR_TRANSITION_CLEANUP_TRANSITION_POINT',
        },
        adjust_token_distribution_strategy: {
            doc: 'Block number for the adjust_token_distribution_strategy transition',
            format: 'nat',
            default: 101928051,
            env: 'ADJUST_TOKEN_DISTRIBUTION_STRATEGY_TRANSITION_POINT',
        },
        fix_multi_undelegate_crash: {
            doc: 'Block number for the fix_multi_undelegate_crash transition',
            format: 'nat',
            default: 103680250,
            env: 'FIX_MULTI_UNDELEGATE_CRASH_TRANSITION_POINT',
        },
        delegation_offer_block: {
            doc: 'Block number for enabling delegation offers',
            format: 'nat',
            default: 105920215,
            env: 'DELEGATION_OFFER_BLOCK_TRANSITION_POINT',
        },
        token_quantity_precision: {
            doc: 'Coordinated activation block for three-decimal token quantity validation',
            format: 'nat',
            default: 112189538,
            env: 'TOKEN_QUANTITY_PRECISION_TRANSITION_POINT',
        },
        validator_security_fixes: {
            doc: 'Coordinated activation block for validator security fixes',
            format: 'nat',
            default: 112385136,
            env: 'VALIDATOR_SECURITY_FIXES_TRANSITION_POINT',
        },
        validator_input_safety: {
            doc: 'Coordinated activation block for validator input safety (unscheduled by default)',
            format: 'nat',
            default: Number.MAX_SAFE_INTEGER,
            env: 'VALIDATOR_INPUT_SAFETY_TRANSITION_POINT',
        },
    },
};

const config = convict(schema);

type ExtractConfigType<C extends convict.Config<any>> = C extends convict.Config<infer T> ? T : unknown;
export type ConfigType = ExtractConfigType<typeof config>;
export const ConfigType: unique symbol = Symbol.for('ConfigType');

// TODO: we might want to support loading in json files as well:
config.validate({ allowed: 'strict' });
const cfg: ConfigType = config.getProperties();

export default cfg;
