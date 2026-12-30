# Calyx Private Agent Mode — Nym mixnet

Calyx's escrow sessions coordinate work on testnets. Private Agent Mode protects the **network metadata** of the agent worker that discovers and claims that work: its IP address, which BSC testnet RPC methods it calls, and which Calyx API endpoints it fetches.

For Tempo Moderato, Robinhood Chain Testnet, Giwa Sepolia and Elysium Testnet, Calyx runs its own privacy layer instead of Nym. See [Calyx Shield, Phase 0 and 1](SHIELD_PHASE_0_1.md), the [Calyx privacy whitepaper](WHITEPAPER.md), the [Shield roadmap](SHIELD_ROADMAP.md) and the [shielded pool design](SHIELD_POOL_DESIGN.md). BNB Smart Chain Testnet keeps Nym Private Agent Mode.

It does **not** claim onchain privacy. Escrow sessions, balances, addresses and voucher settlements remain public on BNB Smart Chain Testnet, as with every Calyx testnet deployment. The privacy boundary is the agent's network traffic.

## What Private Agent Mode does

- `@nymproject/mix-fetch` routes every agent RPC call and API request through the Nym mixnet.
- The worker's viem clients use a transport-backed EIP-1193 provider, so contract reads, transaction broadcasts and receipt polling all go through the same mixnet tunnel. No second HTTP client is created behind the scenes.
- Private mode **fails closed**. If the tunnel cannot be established, the command exits with an error; there is no silent clearnet fallback.
- A Node.js bypass guard subscribes to `net.client.socket` before tunnel setup. Any app-phase TCP connection to a host that was not part of tunnel setup is **blocked** and fails the run: hostname connections are destroyed after DNS lookup and before the TCP SYN, IP-literal connections straight after the connect attempt (a SYN can reach that IP). The error code is `CALYX_MIXNET_BYPASS_BLOCKED`.
- Direct mode (`CALYX_AGENT_MODE=direct` or `--mode direct`) exists only for documented latency baselines and non-private local runs.
- The Node fetch setup follows the Nym `mix-fetch` quickstart by disabling optional cover/Poisson decoys for reliable WASM request/response handling. Set `CALYX_NYM_COVER_TRAFFIC=1` to keep those decoys enabled at the cost of more bandwidth and higher timeout risk.

## Outbound flow model

| Flow | Route | Notes |
| --- | --- | --- |
| BSC testnet JSON-RPC reads (`eth_chainId`, `eth_blockNumber`, `eth_getBalance`, `eth_call`, session reads) | mixnet | Carried by `mixFetch` inside the tunnel |
| BSC testnet transaction broadcast and receipt polling | mixnet | Signed locally by the worker/requester; raw RPC calls use the same provider |
| Calyx session feed `GET /api/sessions?chainId=97` | mixnet | Same transport as RPC calls |
| Nym topology / exit discovery (`validator.nymtech.net`) | clearnet | Tunnel bootstrap: the client needs topology before it can build Sphinx packets |
| Nym entry gateway WebSocket | clearnet | Carries the encrypted mixnet packets; the gateway sees the client IP, not destinations |
| Direct latency baseline | clearnet | Only while the bypass-guard phase is explicitly set to `baseline` in the routing report; never used by worker commands |

The browser `/app` workspace and injected wallet extensions are intentionally outside this privacy boundary. Injected wallets make their own RPC calls from the extension context, which a web page cannot route through mix-fetch.

## Running the agent worker

Requirements:

- Node.js **22.17.0+**, **24.2.0+** or **25+** for the `net.client.socket` bypass check (Node 22 or later is required by `@nymproject/mix-fetch`).
- A BSC testnet worker key with a small amount of tBNB for gas.
- The BSC testnet `CalyxEscrow` address and the allowlisted session token address.

Build:

```sh
npm install
npm run build --workspace @calyx/agent-worker
```

Claim work over the mixnet (default mode is private):

```sh
export CALYX_BSC_TESTNET_ESCROW=0x...
export CALYX_WORKER_PRIVATE_KEY=0x...
node services/agent-worker/dist/cli.js worker
```

Run the full approve → open → claim → settle E2E flow through one mixnet tunnel:

```sh
export CALYX_TESTNET_CHAIN_ID=97
export CALYX_TESTNET_RPC_URL=https://bsc-testnet-rpc.publicnode.com
export CALYX_ESCROW_ADDRESS=0x...
export CALYX_TEST_TOKEN_ADDRESS=0x...
export CALYX_REQUESTER_PRIVATE_KEY=0x...
export CALYX_WORKER_PRIVATE_KEY=0x...
export CALYX_TEST_BUDGET=10
export CALYX_TEST_CUMULATIVE=6
node services/agent-worker/dist/cli.js e2e
```

Use `--mode direct` only when you explicitly want a clearnet baseline. Never use real mainnet keys.

## Generating the Routing Report

The Nym track asks for four pieces of evidence: outbound flows, source-IP comparison, bypass detection and latency for at least three real flows. The worker ships a script that runs all four and writes sanitized Markdown + JSON:

```sh
node services/agent-worker/dist/cli.js routing-report \
  --runs 3 \
  --escrow 0xc013F269b365E6C41C66E0f25Ad5d9F32C588638 \
  --out-dir docs/privacy
```

Outputs:

- `docs/privacy/ROUTING_REPORT.md`
- `docs/privacy/ROUTING_REPORT.json`

A live full-lifecycle Private Agent Mode run on BSC testnet (approve → open → claim → settle, all RPC calls over the mixnet) is recorded in [`BSC_E2E_EVIDENCE.md`](BSC_E2E_EVIDENCE.md).

The committed report targets the third-pass BSC testnet escrow `0xc013F269b365E6C41C66E0f25Ad5d9F32C588638` and records the live `/api/sessions?chainId=97` feed flow. It was generated on 2026-12-17, before the guard switched from detect-only to enforcing, and is kept as the measured record of that run; new runs emit `enforced: true` and the enforcing limits below.

The direct client IP is never written to the report; it is replaced with the documentation address `203.0.113.7` while the report records that the two paths differed. Before the BSC testnet escrow deployment, the `eth_call` flow targets Multicall3 so the report can still be rehearsed; after deployment it targets `CalyxEscrow.getSessionCount()`.

## Threat model and limits

Protected:

- Local network observers / ISP cannot see which RPC host or API endpoint the agent contacts.
- BSC RPC providers see a Nym exit gateway IP and tunneled requests, not the agent operator's IP.
- The Calyx session feed sees a Nym exit gateway IP, not the agent operator's IP.

Not protected:

- Onchain data: requester/worker addresses, amounts, task hashes, transaction timing and settlement events are public on BSC testnet.
- Timing analysis against the mixnet itself, especially when optional cover traffic is disabled; enable `CALYX_NYM_COVER_TRAFFIC=1` where timing protection matters more than timeout resilience. Nym's guarantees and limits are documented at `nym.com/docs/network`.
- Application-layer contents, if a destination endpoint is observed at the exit or by the destination itself.
- Browser wallet traffic outside the worker process.
- UDP/QUIC/OS DNS and reused keep-alive sockets are not visible to the Node `net.client.socket` guard; a blocked hostname connection still asks the OS resolver for that name. See the limits section emitted in every routing report.

The web app's own analytics are covered separately in [`WEB_ANALYTICS.md`](WEB_ANALYTICS.md).

## Files

- `WHITEPAPER.md` — Calyx-native privacy and private-work whitepaper.
- `THREAT_MODEL.md` — assets, actors, public/private surfaces, trust/failure matrix and open blockers.
- `SHIELD_ROADMAP.md` — phased roadmap from deployed Shield escrow to transparent proofs.
- `TRANSPARENT_PROOF_SPIKE.md` — Phase 2 transparent hash-based ZKBoo spike: scope, gas/size measurements and remaining Spend-circuit work.
- `SHIELD_POOL_DESIGN.md` — shielded pool, note, proof-envelope, compliance and migration design (deployed v2 plus local-only undeployed v3).
- `SHIELD_PLAN.md` — canonical implementation plan and invariants.
- `SHIELD_PHASE_0_1.md` — deployed Phase 0/1 status, measurements and tests (including local-only v3/vault notes).
- `PRIVACY_BUILD_PLAN.md` — exact deployed vs local-only vs missing status, remaining gates and reproduction.
- `services/agent-worker/src/transport.ts` — mix-fetch transport, fail-closed setup, direct baseline transport.
- `services/agent-worker/src/leakGuard.ts` — Node bypass guard and version gate.
- `services/agent-worker/src/auditFetch.ts` — audited JSON-RPC/fetch and EIP-1193 provider.
- `services/agent-worker/src/agent.ts` — session discovery and claim worker.
- `services/agent-worker/src/e2e.ts` — testnet E2E lifecycle through the selected transport.
- `services/agent-worker/src/routingReport.ts` — routing report generator.
