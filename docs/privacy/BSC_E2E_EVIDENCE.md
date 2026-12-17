# BSC testnet Private Agent Mode — live E2E evidence

Date: 2026-12-17
Network: BNB Smart Chain Testnet (chain ID 97)
Transport: Nym mixnet (`@nymproject/mix-fetch` 3.1.2, Node 24.22.2)

## Deployment

| Contract | Address |
| --- | --- |
| `CalyxEscrow` | `0xE6Fd8A3E53a2b9BE8723e70FAc0D9E906ef84eB8` |
| Mock `tUSD` (6 decimals, memo enabled) | `0x4e9103FE69309AFdDc3b8dA7db05FBA1567112A2` |
| `VerifierRegistry` | `0x8c59fa73F59CE1F6cf631b202861233043d7C982` |

Owner / fee recipient: `0x0ECD411c781A1917899F0b7a5F26823a22cace4e` (150 bps protocol fee).

## Full lifecycle through one mixnet tunnel

Command: `node services/agent-worker/dist/cli.js e2e` with `CALYX_AGENT_MODE=private`.

- Requester: `0x0ECD411c781A1917899F0b7a5F26823a22cace4e`
- Worker: `0x30F7368c1daBE21c4B584F247572BB4f9638dcb2`
- Session: `0x7342fc2d6decadcdf6c3f19d973cf5269d069f35f659900aa189bf8314daef71`
- Budget: 10 tUSD; final cumulative voucher: 6 tUSD; unused 4 tUSD refunded; worker net 5.91 tUSD after the 150 bps fee.
- Final on-chain session state: `SETTLED` (state `2`), claimed amount `6,000,000` raw (6 tUSD), generation `0`.
- Worker tUSD balance after settlement: `5,910,000` raw (5.91 tUSD).

| Step | Transaction |
| --- | --- |
| Approve | `0x94229505db8b3e71fae0ca8509e6b54b2aaa8f126456e6f72c3c4fa734dd0d67` |
| Open session | `0xb99e76b67252c757d80a463c96da6868b0906bf4da97af56b6ea8406674bb176` |
| Claim | `0xcd1b6727ca3ce642de0f8bb89917926a5c331092af2bbfa7a7ef9c68431b5770` |
| Settle | `0xc393c79368ac0e3c84d2129e907096d5dbddad0d993f563b97bb28efa646eb14` |

Settlement block: `149068019`.

## Route audit from the live run

Every RPC call in the lifecycle used `route: "mixnet"` through the single Nym tunnel:

| Method | Mixnet calls |
| --- | ---: |
| `eth_chainId` | 1 |
| `eth_fillTransaction` | 5 |
| `eth_sendRawTransaction` | 5 |
| `eth_getTransactionReceipt` | 6 |
| `eth_blockNumber` | 1 |
| `eth_getTransactionByHash` | 1 |

Bypass guard result: **PASS**

- Mechanism: `node:diagnostics_channel net.client.socket`, subscribed before tunnel setup.
- Tunnel setup hosts: `validator.nymtech.net`, `nym-exit.nl-2.silentriver.foo`.
- App-phase connections outside tunnel hosts: none.
- Guard limits are listed in `docs/privacy/ROUTING_REPORT.md`.

Explorer: [session settlement](https://testnet.bscscan.com/tx/0xc393c79368ac0e3c84d2129e907096d5dbddad0d993f563b97bb28efa646eb14).
