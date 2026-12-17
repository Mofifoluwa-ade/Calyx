# Routing Report: Calyx Private Agent

Target: **BNB Smart Chain Testnet (chain ID 97)**, Nym mixnet Private Agent Mode

Generated: 2026-12-17T21:19:17.676Z
Node: v24.22.2
Tunnel setup: 33299 ms
Latency runs per flow: 3
Report status: **PASS**

## 1. Outbound flows

| Flow | Destination | Route | Reason for clearnet |
| --- | --- | --- | --- |
| BSC RPC eth_blockNumber (eth_blockNumber) | bsc-testnet-rpc.publicnode.com | mixnet | — |
| BSC RPC eth_getBalance (eth_getBalance) | bsc-testnet-rpc.publicnode.com | mixnet | — |
| CalyxEscrow.getSessionCount() eth_call (eth_call) | bsc-testnet-rpc.publicnode.com | mixnet | — |
| Calyx session feed GET /api/sessions?chainId=97 (GET) | calyx-pay.vercel.app/api/sessions | mixnet | — |
| HTTPS topology / exit discovery | validator.nymtech.net (nym-api) | clearnet | The Nym client must fetch network topology and exit gateway information before it can build Sphinx packets. |
| WebSocket tunnel | entry gateway (wss://<gateway>:9001) | clearnet | All mixnet packets travel inside this single encrypted gateway connection. The gateway sees the client IP address, not request destinations. |

The only clearnet flows are the two belonging to the Nym tunnel bootstrap itself. Every agent RPC and API flow listed above is carried by `@nymproject/mix-fetch` inside the mixnet tunnel.

## 2. Source IP seen by an echo service

Echo service: `https://api.ipify.org`

| Path | Source IP |
| --- | --- |
| Mixnet | `176.65.134.28` |
| Direct | `203.0.113.7` (documentation address; real client IP redacted) |

Result: **PASS**, the mixnet and direct source IPs differ.

## 3. Bypass check

Mechanism: `node:diagnostics_channel net.client.socket (started before Nym tunnel setup)`.

Result: **PASS**, no new TCP connection to a host outside the tunnel setup hosts during the app phase.

Tunnel setup hosts observed:

| Host | Phase |
| --- | --- |
| `validator.nymtech.net` | setup |
| `bwnymalpha.gutss.website` | setup |

Limits of the mechanism:

- Sees new TCP connections only; reused keep-alive sockets and UDP/QUIC or OS DNS lookups do not appear.
- Allows hosts contacted during tunnel setup after setup completes; direct app requests to those hosts must be listed in outbound flows manually.
- Sees one thread only; worker threads and child processes need their own subscriber.
- Detects rather than blocks: commands fail when a bypass is recorded.

## 4. Latency

Median of 3 runs per flow (milliseconds):

| Flow | Mixnet ms | Direct ms | Overhead ms |
| --- | ---: | ---: | ---: |
| BSC RPC eth_blockNumber | 1028 | 876.8 | 151.2 |
| BSC RPC eth_getBalance | 1102.3 | 221.3 | 881 |
| CalyxEscrow.getSessionCount() eth_call | 952.5 | 231.3 | 721.2 |
| Calyx session feed GET /api/sessions?chainId=97 | 1740.6 | 617.4 | 1123.2 |

Tunnel setup time: 33299 ms (one-time per process start). First request to each host includes its DNS/TCP/TLS handshake through the mixnet; the median includes that cold-start run.

## Raw run timings

| Flow | Mixnet runs (ms) | Direct runs (ms) |
| --- | --- | --- |
| eth_blockNumber | 16474.8, 1028, 867.6 | 876.8, 967.3, 238.9 |
| eth_getBalance | 974.4, 1638.8, 1102.3 | 221.3, 217.5, 845.1 |
| eth_call_calyx | 952.5, 723.6, 4799.2 | 260.2, 231.3, 210.5 |
| api_sessions | 10902.4, 1488.9, 1740.6 | 1108.9, 410.5, 617.4 |
