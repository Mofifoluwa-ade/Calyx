# BSC testnet Private Agent Mode — live E2E evidence

Date: 2026-12-17
Network: BNB Smart Chain Testnet (chain ID 97)
Transport: Nym mixnet (`@nymproject/mix-fetch` 3.1.2, Node 24.22.2)
Contracts: third-pass audit-fixed stack (worker-only partial settlement, PR #24)

## Deployment

| Contract | Address |
| --- | --- |
| `CalyxEscrow` | `0xc013F269b365E6C41C66E0f25Ad5d9F32C588638` |
| Testnet USDC (canonical BSC testnet token, 6 decimals, plain transfer) | `0xEC1C60D64a06896Df296438c12edD14E974FDE47` |
| `VerifierRegistry` | `0x022dde2F8d50F88d9134e3Ad6C5525D9583cD7F0` |

Owner / fee recipient: `0x0ECD411c781A1917899F0b7a5F26823a22cace4e` (150 bps protocol fee). USDC is allowlisted with `memoSupport = false`; no mock USD token is used.

## Full lifecycle through one mixnet tunnel

Command: `node services/agent-worker/dist/cli.js e2e` with `CALYX_AGENT_MODE=private`, `CALYX_SKIP_MINT=1`, `CALYX_TEST_BUDGET=10`, `CALYX_TEST_CUMULATIVE=6`.

Requester funded 1,000 testnet USDC through the canonical token's `faucet(uint256)` function (tx `0x9e436a3ea580c803eaaf849ae0e94eb37b35fc88e293773be9e01e99860126d0`).

- Requester: `0x0ECD411c781A1917899F0b7a5F26823a22cace4e`
- Worker: `0x30F7368c1daBE21c4B584F247572BB4f9638dcb2`
- Session: `0x82b5b72d0c4249ba09767744be2111d4e1fa926ba2495bc5bd98c90f3cddf393`
- Budget: 10 USDC; final cumulative voucher: 6 USDC; unused 4 USDC refunded; worker net 5.91 USDC after the 150 bps fee.
- Final on-chain session state: `SETTLED` (state `2`), claimed amount `6,000,000` raw (6 USDC), generation `0`.
- Worker USDC balance after settlement: `5,910,000` raw (5.91 USDC).
- Settlement was submitted by the worker, satisfying the third-pass fix that only the worker can settle a voucher below the full budget.

| Step | Transaction |
| --- | --- |
| Approve | `0xd4bb00411ce38c2a515f7ecdbe2541b4609e69b0a7d684bfb9a3ea888ec021a8` |
| Open session | `0x30ff1e2335a18ca73912883ee654a80f0fd2f62009bff230c3425a4b53b9340e` |
| Claim | `0x0dd0863bed61da7092898cd3dfeecb6f36c7ac060107b98e3e99441cad82a2fe` |
| Settle | `0x764e4796dc2570f7c38cfda3f39ee69d7a8b8123e53d6a476878cc956b8b7f5e` |

Settlement block: `149072482`.

## Route audit from the live run

Every RPC call in the lifecycle used `route: "mixnet"` through the single Nym tunnel:

| Method | Mixnet calls |
| --- | ---: |
| `eth_chainId` | 1 |
| `eth_fillTransaction` | 4 |
| `eth_sendRawTransaction` | 4 |
| `eth_getTransactionReceipt` | 4 |

Bypass guard result: **PASS**

- Mechanism: `node:diagnostics_channel net.client.socket`, subscribed before tunnel setup.
- Tunnel setup hosts: `validator.nymtech.net`, `nym-exit.norway.nymsupergateway.eu`.
- App-phase connections outside tunnel hosts: none.
- Guard limits are listed in `docs/privacy/ROUTING_REPORT.md`.

Explorer: [open](https://testnet.bscscan.com/tx/0x30ff1e2335a18ca73912883ee654a80f0fd2f62009bff230c3425a4b53b9340e) · [claim](https://testnet.bscscan.com/tx/0x0dd0863bed61da7092898cd3dfeecb6f36c7ac060107b98e3e99441cad82a2fe) · [settle](https://testnet.bscscan.com/tx/0x764e4796dc2570f7c38cfda3f39ee69d7a8b8123e53d6a476878cc956b8b7f5e).
