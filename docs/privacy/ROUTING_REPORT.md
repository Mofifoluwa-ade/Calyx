# Routing Report: Calyx Private Agent

Target: **BNB Smart Chain Testnet (chain ID 97)**, Nym mixnet Private Agent Mode

Generated: 2026-12-17T20:48:25.363Z
Node: v24.22.2
Tunnel setup: 34062 ms
Latency runs per flow: 3
Report status: **PASS**

## 1. Outbound flows

| Flow | Destination | Route | Reason for clearnet |
| --- | --- | --- | --- |
| BSC RPC eth_blockNumber (eth_blockNumber) | bsc-testnet-rpc.publicnode.com | mixnet | — |
| BSC RPC eth_getBalance (eth_getBalance) | bsc-testnet-rpc.publicnode.com | mixnet | — |
| CalyxEscrow.getSessionCount() eth_call (eth_call) | bsc-testnet-rpc.publicnode.com | mixnet | — |
| Calyx session feed GET /api/sessions?chainId=42431 (GET) | calyx-pay.vercel.app/api/sessions | mixnet | — |
| HTTPS topology / exit discovery | validator.nymtech.net (nym-api) | clearnet | The Nym client must fetch network topology and exit gateway information before it can build Sphinx packets. |
| WebSocket tunnel | entry gateway (wss://<gateway>:9001) | clearnet | All mixnet packets travel inside this single encrypted gateway connection. The gateway sees the client IP address, not request destinations. |

The only clearnet flows are the two belonging to the Nym tunnel bootstrap itself. Every agent RPC and API flow listed above is carried by `@nymproject/mix-fetch` inside the mixnet tunnel.

## 2. Source IP seen by an echo service

Echo service: `https://api.ipify.org`

| Path | Source IP |
| --- | --- |
| Mixnet | `185.246.188.205` |
| Direct | `203.0.113.7` (documentation address; real client IP redacted) |

Result: **PASS**, the mixnet and direct source IPs differ.

## 3. Bypass check

Mechanism: `node:diagnostics_channel net.client.socket (started before Nym tunnel setup)`.

Result: **PASS**, no new TCP connection to a host outside the tunnel setup hosts during the app phase.

Tunnel setup hosts observed:

| Host | Phase |
| --- | --- |
| `validator.nymtech.net` | setup |
| `exit-node.finland-21.nym.cat` | setup |

Limits of the mechanism:

- Sees new TCP connections only; reused keep-alive sockets and UDP/QUIC or OS DNS lookups do not appear.
- Allows hosts contacted during tunnel setup after setup completes; direct app requests to those hosts must be listed in outbound flows manually.
- Sees one thread only; worker threads and child processes need their own subscriber.
- Detects rather than blocks: commands fail when a bypass is recorded.

## 4. Latency

Median of 3 runs per flow (milliseconds):

| Flow | Mixnet ms | Direct ms | Overhead ms |
| --- | ---: | ---: | ---: |
| BSC RPC eth_blockNumber | 910.4 | 1156.1 | -245.7 |
| BSC RPC eth_getBalance | 718.6 | 313.1 | 405.5 |
| CalyxEscrow.getSessionCount() eth_call | 723.1 | 216 | 507.1 |
| Calyx session feed GET /api/sessions?chainId=42431 | 2798.2 | 818.2 | 1980 |

Tunnel setup time: 34062 ms (one-time per process start). First request to each host includes its DNS/TCP/TLS handshake through the mixnet; the median includes that cold-start run.

## Raw run timings

| Flow | Mixnet runs (ms) | Direct runs (ms) |
| --- | --- | --- |
| eth_blockNumber | 14118.4, 737.5, 910.4 | 2797.7, 1156.1, 183.8 |
| eth_getBalance | 988.1, 718.6, 581.8 | 226.6, 313.1, 374.6 |
| eth_call_calyx | 894.5, 723.1, 576.1 | 216, 214.2, 388.8 |
| api_sessions | 6891.2, 1999.8, 2798.2 | 1435, 818.2, 594.1 |
