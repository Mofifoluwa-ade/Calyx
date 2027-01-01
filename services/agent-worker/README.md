# Calyx Agent Worker

Agent worker for Calyx escrow sessions, with **Nym Private Agent Mode** as the default transport on BNB Smart Chain Testnet (chain ID 97).

The worker routes every RPC call and API request through `@nymproject/mix-fetch`, fails closed if the mixnet tunnel cannot start, and runs a `net.client.socket` bypass guard so accidental clearnet requests fail the command.

## Requirements

- Node.js 22.17.0+, 24.2.0+ or 25+ (the bypass check requires a Node release that publishes every socket on `net.client.socket`).
- Testnet-only configuration. Mainnet chains are rejected.

## Build and test

```sh
npm install
npm run build --workspace @calyx/agent-worker
npm test --workspace @calyx/agent-worker
```

Tests cover the bypass guard, fail-closed transport, flow audit and routing report formatting. They do not need network access or funds.

## Commands

```sh
# Claim an open session on BSC testnet over the Nym mixnet
CALYX_BSC_TESTNET_ESCROW=0x... \
CALYX_WORKER_PRIVATE_KEY=0x... \
node services/agent-worker/dist/cli.js worker

# Claim a specific session
node services/agent-worker/dist/cli.js worker --session 0x<32-byte-hex>

# Full approve -> open -> claim -> settle lifecycle on a testnet
CALYX_TESTNET_CHAIN_ID=97 \
CALYX_TESTNET_RPC_URL=https://bsc-testnet-rpc.publicnode.com \
CALYX_ESCROW_ADDRESS=0x... \
CALYX_TEST_TOKEN_ADDRESS=0x... \
CALYX_REQUESTER_PRIVATE_KEY=0x... \
CALYX_WORKER_PRIVATE_KEY=0x... \
node services/agent-worker/dist/cli.js e2e

# Routing report for the Nym track
node services/agent-worker/dist/cli.js routing-report --runs 3 --escrow 0x...
```

Every command defaults to `--mode private`. Use `CALYX_AGENT_MODE=direct` or `--mode direct` only for an intentional clearnet latency baseline or local debugging; direct mode records flows as `clearnet` and prints no mixnet bypass guarantee.

## Calyx Shield mode (Tempo, Robinhood, Giwa and Elysium)

Tempo Moderato (42431), Robinhood Chain Testnet (46630), Giwa Sepolia (91342) and Elysium Testnet (99801) use Calyx Shield instead of Nym. BNB Smart Chain Testnet (97) keeps Nym mode. The worker routes every request through Oblivious HTTP (relay → gateway), derives a fresh gasless session address from one local signature, and submits claim/settle/withdraw through the relayer. The enforcing guard allows only the relay host.

```sh
export CALYX_SHIELD_CHAIN_ID=46630                       # or 42431 / 91342 / 99801
export CALYX_SHIELD_RELAY_URL=https://relay.example/ohttp
export CALYX_SHIELD_GATEWAY_KEY_CONFIG=0x...             # pinned, from gateway keygen
export CALYX_ROBINHOOD_ESCROW=0x...                      # CALYX_TEMPO_ESCROW / GIWA / ELYSIUM for the others
export CALYX_WORKER_PRIVATE_KEY=0x...                    # signs locally; needs no funds

node services/agent-worker/dist/cli.js shield-claim [--session 0x...]
node services/agent-worker/dist/cli.js shield-settle --session 0x... --amount 40000000 --voucher 0x... [--final]
node services/agent-worker/dist/cli.js shield-withdraw --session 0x... --token 0x... --to 0xFRESH...
```

See [`docs/privacy/SHIELD_PHASE_0_1.md`](../../docs/privacy/SHIELD_PHASE_0_1.md) for the threat model, relay/gateway setup and known limits.

## Environment

| Variable | Purpose |
| --- | --- |
| `CALYX_AGENT_MODE` | `private` (default) or `direct` |
| `CALYX_BSC_TESTNET_RPC_URL` | BSC testnet RPC, defaults to `https://bsc-testnet-rpc.publicnode.com` |
| `CALYX_API_BASE` | Calyx app origin, defaults to `https://usecalyx.xyz` |
| `CALYX_BSC_TESTNET_ESCROW` | `CalyxEscrow` address on BSC testnet |
| `CALYX_BSC_TESTNET_TOKEN` | Session token address (optional for reads) |
| `CALYX_WORKER_PRIVATE_KEY` | Worker EOA key; signs `claimSession` |
| `CALYX_AGENT_USE_FEED` | Set to `0` to skip the session feed API call in `worker` |
| `CALYX_NYM_COVER_TRAFFIC` | Set to `1` to enable optional Nym cover/Poisson decoy traffic (disabled by default for WASM fetch reliability) |
| `CALYX_AGENT_TRACE` | Set to `1` to log each RPC/API flow with duration to stderr |
| `CALYX_TESTNET_CHAIN_ID` | Testnet chain ID for `e2e` (97 for BSC testnet) |
| `CALYX_TESTNET_RPC_URL` | RPC URL for `e2e` |
| `CALYX_ESCROW_ADDRESS` | Escrow address for `e2e` and `routing-report` |
| `CALYX_TEST_TOKEN_ADDRESS` | MockTIP20 / ERC20 address for `e2e` |
| `CALYX_REQUESTER_PRIVATE_KEY` | Requester EOA key for `e2e` |
| `CALYX_WORKER_ADDRESS` | Alternative to `CALYX_WORKER_PRIVATE_KEY`: pre-assign a worker at `openSession` (claims are skipped) |
| `CALYX_TEST_BUDGET` / `CALYX_TEST_CUMULATIVE` | Token amounts in whole units (default `10` / `6`, 6 decimals) |
| `CALYX_SKIP_MINT` | Set to `1` for an existing token instead of minting `MockTIP20` |
| `CALYX_SHIELD_CHAIN_ID` | `42431` (Tempo), `46630` (Robinhood), `91342` (Giwa) or `99801` (Elysium) for `shield-*` commands |
| `CALYX_SHIELD_RELAY_URL` | HTTPS OHTTP relay endpoint (HTTP allowed only for localhost) |
| `CALYX_SHIELD_GATEWAY_KEY_CONFIG` | Pinned gateway key config list from `calyx-shield-relay keygen` |
| `CALYX_TEMPO_ESCROW` / `CALYX_ROBINHOOD_ESCROW` / `CALYX_GIWA_ESCROW` / `CALYX_ELYSIUM_ESCROW` | Shield-enabled escrow address for the selected chain |
| `CALYX_SHIELD_ESCROW` | Generic fallback escrow address when no per-chain variable is set |

## Routing Report

`routing-report` runs the same four evidence sections required by the Nym BNB Chain Privacy Hackathon track:

1. Outbound flow list, with the two clearnet Nym bootstrap exceptions explained.
2. Source-IP comparison using an echo service through the mixnet and directly (direct IP redacted).
3. Bypass check result from `net.client.socket` with its limits.
4. Median latency over at least three real flows (BSC JSON-RPC + Calyx API), plus one-time tunnel setup.

Reports are written to `docs/privacy/ROUTING_REPORT.md` and `.json` by default. See `docs/privacy/README.md` for the threat model and scope.
