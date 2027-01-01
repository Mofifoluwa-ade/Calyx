# Two-operator Shield deployment

Build from the repository root:

```sh
docker build -f services/shield-relay/Dockerfile -t calyx-shield .
```

Use separate operators, infrastructure accounts, TLS termination, secrets
stores and monitoring. Disable access logs, request samples, tracing and
shared analytics. Use different network providers where possible. No
browser IP, cookies or forwarded headers should reach the gateway. Separate
hostnames alone do not establish independent operation.

1. Operator B runs `keygen` privately on its own machine, placing the key
   directly in a secret manager. Never send the keygen output to shared logs.
   Only publish `keyConfigList` and the public key ID. Launch the image with
   argument `gateway` on port 8788 behind HTTPS. Configure
   `CALYX_OHTTP_PRIVATE_KEY`, `CALYX_OHTTP_KEY_ID`, `CALYX_RELAY_TOKEN`,
   `CALYX_SHIELD_CHAINS=42431,46630,91342,99801`, and per-chain RPC URLs
   (`CALYX_TEMPO_RPC_URL`, `CALYX_ROBINHOOD_RPC_URL`, `CALYX_GIWA_RPC_URL`,
   `CALYX_ELYSIUM_RPC_URL`). Restrict gateway ingress to operator A. Use
   an authenticated private channel to share a random 32-byte token with A.
   Start read-only. Existing signed escrow actions require a separately
   funded relayer key and approved escrow addresses. This does not sponsor
   arbitrary v4 spends.
2. Operator A runs the image with argument `relay` on port 8787 behind
   HTTPS. Set only `CALYX_GATEWAY_URL=https://<B>/gateway`, the shared
   `CALYX_RELAY_TOKEN`, and optional port/body limits. Do not provision
   wallet, gateway or RPC keys. Keep forwarded-IP trust disabled unless
   the only ingress proxy overwrites all incoming forwarding headers.
3. Set the web build's `NEXT_PUBLIC_CALYX_SHIELD_RELAY_URL=https://<A>`,
   `NEXT_PUBLIC_CALYX_SHIELD_GATEWAY_ORIGIN=https://<B>` and
   `NEXT_PUBLIC_CALYX_SHIELD_GATEWAY_KEY_CONFIG` to B's public hex list
   obtained independently. Do not fetch an unpinned key from A for launch.
4. Exercise `/healthz`, `/ohttp-keys`, browser preflight, all four chain IDs,
   bounded log reads and an authorized test transaction. Check that B sees
   A's IP only and RPC sees B's IP only using disposable test clients.
   Verify invalid relay tokens, broken pins and outages fail closed. Test
   key rotation with parallel deployments and a pinned client rollout before
   retiring the old endpoint. Never route Shield through Nym; BSC testnet
   keeps its separate Nym mode.

The relay can correlate IP, time and size. The gateway sees decrypted
RPC data. Collusion or traffic analysis can link requests. No signing
material, note openings or proving witnesses belong on either server.
