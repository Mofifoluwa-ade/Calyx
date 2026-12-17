# BSC testnet Private Agent Mode — live E2E evidence

Date: 2026-12-17
Network: BNB Smart Chain Testnet (chain ID 97)
Transport: Nym mixnet (`@nymproject/mix-fetch` 3.1.2, Node 24.22.2)
Contracts: third-pass audit-fixed stack (worker-only partial settlement, PR #24)

## Deployment

| Contract | Address |
| --- | --- |
| `CalyxEscrow` | `0xc013F269b365E6C41C66E0f25Ad5d9F32C588638` |
| Tidepool test USDC (no value, 6 decimals, plain transfer) | `0x38d81431B9f76d9699AF7517040D5221D9dEA252` |
| `VerifierRegistry` | `0x022dde2F8d50F88d9134e3Ad6C5525D9583cD7F0` |

Owner / fee recipient: `0x0ECD411c781A1917899F0b7a5F26823a22cace4e` (150 bps protocol fee). Tidepool test USDC is allowlisted with `memoSupport = false`; no mock USD token is used. Tidepool test USDT (`0xC15Cf5600225302675604310094f134e88705E62`) is available in the deployer wallet for manual import but Calyx sessions use USDC.

## Full lifecycle through one mixnet tunnel

Command: `node services/agent-worker/dist/cli.js e2e` with `CALYX_AGENT_MODE=private`, `CALYX_SKIP_MINT=1`, `CALYX_TEST_BUDGET=10`, `CALYX_TEST_CUMULATIVE=6`.

- Requester: `0x0ECD411c781A1917899F0b7a5F26823a22cace4e`
- Worker: `0x30F7368c1daBE21c4B584F247572BB4f9638dcb2`
- Session: `0x808734d8150a690cb9469556e96c442d5a407da17d5d2cf1470427489ba50c3a`
- Budget: 10 test USDC; final cumulative voucher: 6 test USDC; unused 4 test USDC refunded; worker net 5.91 test USDC after the 150 bps fee.
- Final on-chain session state: `SETTLED` (state `2`), claimed amount `6,000,000` raw (6 USDC), generation `0`.
- Worker test USDC balance after settlement: `5,910,000` raw (5.91 USDC); requester balance `94,090,000` raw (94.09 USDC, including the 0.09 fee returned to the same owner address); escrow balance `0`.
- Settlement was submitted by the worker, satisfying the third-pass fix that only the worker can settle a voucher below the full budget.

| Step | Transaction |
| --- | --- |
| Approve | `0x5cc02255e8432cfe2a31a95a55e9b55aa14a259fbd1ec9a7ec66f72cb063ae2a` |
| Open session | `0x5c60a059c575041c8cb828d673fac620eed8e6cf57ef3e2137f52d33edf26cd8` |
| Claim | `0xfce27d6af6932626ded4e04f32281d5185b1026ecdb9146b831e13ec5b8e8534` |
| Settle | `0x44a9679f78c90bfae099e2f5912e9db83bb56125ede954635b896af6059f0c61` |

Settlement block: `149074454`.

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
- Tunnel setup hosts: `validator.nymtech.net`, `nym-exit.ca13.bhsysmx.st`.
- App-phase connections outside tunnel hosts: none.
- Guard limits are listed in `docs/privacy/ROUTING_REPORT.md`.

Explorer: [open](https://testnet.bscscan.com/tx/0x5c60a059c575041c8cb828d673fac620eed8e6cf57ef3e2137f52d33edf26cd8) · [claim](https://testnet.bscscan.com/tx/0xfce27d6af6932626ded4e04f32281d5185b1026ecdb9146b831e13ec5b8e8534) · [settle](https://testnet.bscscan.com/tx/0x44a9679f78c90bfae099e2f5912e9db83bb56125ede954635b896af6059f0c61).
