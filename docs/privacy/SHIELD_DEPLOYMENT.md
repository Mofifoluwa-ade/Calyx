# Calyx Shield deployment, relay/gateway operations and Vercel configuration

This document records the testnet Shield deployments and the two-operator
network configuration. Testnet only; tokens have no value. Scope: Tempo
Moderato (42431), Robinhood Chain Testnet (46630), Giwa Sepolia (91342) and
Elysium Testnet (99801). BNB Smart Chain Testnet (97) keeps Nym Private Agent
Mode and does not use Shield.

## 1. Deployed testnet contracts

### Shield-enabled escrow and verifier registry (Phase 1, 2026-12-28/29)

| Chain | `CalyxEscrow` | `VerifierRegistry` | Session token |
| --- | --- | --- | --- |
| Tempo (42431) | `0x29d93C432F1F7464D6113c9b20e00E3398796a55` | `0x1C78aD7A2cEdC152734a17C33ddf8aA0369dD882` | OUSD `0x20c0000000000000000000006a37DA5C996874BE` |
| Robinhood (46630) | `0x31392c90F9F5C6b8B5A55d2A709EBED167c65Ffc` | `0x559fF006D3A8A3459e932e35918B86531FD99C76` | USDG `0x7E955252E15c84f5768B83c41a71F9eba181802F` |
| Giwa (91342) | `0x63F4f22c18B9035Cd6f5D4A3d10C27F8D32955eF` | `0xd4663208101EA9af49A79580Cd43E64E91CF2517` | mock tUSD `0xE3Bc488Ae206A02ccF2892148eCaF915Ff505ef7` |
| Elysium (99801) | `0xBFc376563ebB0bd60fA2A4a4b98Cd7ED12Aca3a8` | `0x2c812238A548231E311F7f252169Bc5CFB5B90D2` | bridged USDC `0x7D29d8047B905000459c0E80c34a26CeedcB47b2` |

### Shielded pool and Calyx Passes (Phase 2 slice, 2026-12-29)

Deployed with `contracts/script/DeployShield.s.sol` using each chain's existing
session token. Owner and ASP manager are the deployer
`0x0ECD411c781A1917899F0b7a5F26823a22cace4e`; `ragequitDelay` is 3600 seconds.
No Spend verifier, ASP root or approved label was set at deployment. Contract
code was verified on-chain at every address below.

| Chain | `CalyxShieldedPool` | `CalyxPasses` |
| --- | --- | --- |
| Tempo (42431) | `0x7Be80D20cEAeB8301c4A9bA6efC9c4656725b634` | `0x713893b10f65B2455079829c86aef575028aC278` |
| Robinhood (46630) | `0xB94B66891EdB4514DEa92D97447A6Ae0AAe1A907` | `0xB47C8815db180134ffA39fc035c9a4C6fb298206` |
| Giwa (91342) | `0x86B6Cc98D11fE24C50dd08dFB6D6C9B783c1Aff5` | `0x31392c90F9F5C6b8B5A55d2A709EBED167c65Ffc` |
| Elysium (99801) | `0x6881Aa32f7B0A80FD159c0806Bb8380b175A411e` | `0xd4663208101EA9af49A79580Cd43E64E91CF2517` |

Status and limits:

- `CalyxPasses` can create value-backed Passes and ragequit unaccepted Passes
  after the pool's 3600-second ragequit delay while their label is unapproved.
  Pass kind is on-chain metadata only: Work Payment, Milestone Payout and
  Escrow Budget Passes are **not linked** to `CalyxEscrow`, a budget or a
  milestone (UI labels say `escrow link pending`).
- The Spend verifier is **not registered** on any pool, and `CalyxPasses` has
  **no redemption function** at all. An accepted Pass is therefore locked
  permanently in the current contract; unlocking it would need a new
  `CalyxPasses` version/redemption flow plus a registered Spend verifier.
  The `/app` Pass UI disables new funding and acceptance. Acceptance could still be called
  directly on-chain; do not accept a Pass.
- **Open contract gaps** (see [THREAT_MODEL.md](THREAT_MODEL.md)): the deployed
  pool's `deposit(amount, commitment, label)` does not bind `amount` to the
  off-chain commitment, so backing is not established; `verifyProof` does not
  receive the proof-envelope context hash/reader/expiry/purpose, so context is
  not bound inside the proof; owner/ASP powers (`setVerifier`,
  `setLabelApproved`, `setAspRoot`) are immediate with no timelock, pause or
  ASP root expiry; approving a label disables ragequit. Do not register a
  Spend verifier or hold value in this pool version. Local-only v3 contracts
  add contract-level fixes for later deployment but are deprecated,
  chain-31337-gated prototypes; they are not live and still require the real
  Spend verifier and audit.
- The `/app` reads `passCount` and `getPass` through the OHTTP read transport
  when relay configuration is present. Pass history is public on-chain.
- Pass kind, amount, creator, recipient hash, accepter and ragequit are public.
  The note preimage and recipient salt stay off-chain (the salt is carried in a
  URL fragment and is never sent to Calyx servers). The wallet build encrypts
  stored Pass records and migrates matching plaintext records on Shield unlock.
  Export an encrypted backup on each network; restore needs the same wallet
  keys and the backup passphrase.

### Local-only successors (not deployed)

`CalyxShieldedPoolV3`, `CalyxPassesV3` and `CalyxPrivateEscrow` are built and
tested locally only, using `MockContextVerifier`; their constructors now
require `block.chainid == 31337` and they are deprecated prototypes. The local
v4 Groth16 custody pool and its Gift/Work Payment Pass registries are also
chain-31337-only development prototypes with a disposable setup. There are no
testnet addresses for any of them. They are not used by `/app`, have no public
Spend verifier and are not audited. See [PRIVACY_BUILD_PLAN.md](PRIVACY_BUILD_PLAN.md),
[SHIELD_V4_HANDOFF.md](SHIELD_V4_HANDOFF.md) and
[SHIELD_POOL_DESIGN.md](SHIELD_POOL_DESIGN.md). The deployed v2 pool and Pass
contracts above stay unchanged.

## 2. Relay and gateway: separate operators

The OHTTP privacy property requires **two different operators** for the relay
and gateway. One operator controlling both can link client IP to content.
Both processes are in `services/shield-relay`; build once:

```sh
export PATH="$HOME/.nvm/versions/node/v20.20.2/bin:$PATH"   # or Node >= 22.17
npm run build --workspace @usecalyx/shield-sdk
npm run build --workspace @calyx/shield-relay
```

Generate the gateway OHTTP key pair on the gateway operator's machine. The
private key never leaves that machine; publish only the `keyConfigList`.

```sh
node services/shield-relay/dist/cli.js keygen
# outputs: CALYX_OHTTP_PRIVATE_KEY (secret), keyId, publicKey, keyConfigList (public hex)
```

### Gateway operator environment

The gateway decrypts OHTTP requests. It reaches only its configured upstream
RPC URLs and its internal relayer. It must be reachable by the relay over TLS
(or a private network) and accepts encapsulated requests only with the shared
`CALYX_RELAY_TOKEN`.

```sh
CALYX_OHTTP_PRIVATE_KEY=0x...          # secret, from keygen
CALYX_RELAY_TOKEN=...                  # shared with the relay; use a long random value
CALYX_RELAYER_PRIVATE_KEY=0x...        # secret, funded test gas; signs and pays for BySig calls
CALYX_SHIELD_CHAINS=42431,46630,91342,99801
CALYX_TEMPO_RPC_URL=https://rpc.moderato.tempo.xyz
CALYX_ROBINHOOD_RPC_URL=https://rpc.testnet.chain.robinhood.com
CALYX_GIWA_RPC_URL=https://sepolia-rpc.giwa.io
CALYX_ELYSIUM_RPC_URL=https://testnet-rpc.elysium.kinetiq.xyz
CALYX_TEMPO_ESCROW=0x29d93C432F1F7464D6113c9b20e00E3398796a55
CALYX_ROBINHOOD_ESCROW=0x31392c90F9F5C6b8B5A55d2A709EBED167c65Ffc
CALYX_GIWA_ESCROW=0x63F4f22c18B9035Cd6f5D4A3d10C27F8D32955eF
CALYX_ELYSIUM_ESCROW=0xBFc376563ebB0bd60fA2A4a4b98Cd7ED12Aca3a8
CALYX_RELAYER_MAX_DELAY_MS=15000      # optional random delay before submission
CALYX_MAX_BODY_BYTES=524288           # optional, must match or be >= the relay limit
PORT=8788
node services/shield-relay/dist/cli.js gateway
```

The relayer key only pays gas for `claimSessionBySig`, `settleSessionBySig`,
`releaseClaimBySig` and `withdrawClaimableBySig` on the configured escrows.
Fund it with a small amount of each chain's test gas token:
- Tempo: testnet stablecoin gas (OUSD or the chain's gas token via faucet)
- Robinhood: testnet ETH
- Giwa: testnet ETH
- Elysium: testnet HYPE

Do **not** fund it with value-bearing assets and do not reuse a deployer key.

### Relay operator environment

The relay sees client IPs and ciphertext only. It forwards to one gateway with
fixed headers and does not log bodies.

```sh
CALYX_GATEWAY_URL=https://gateway.internal.example/gateway
CALYX_RELAY_TOKEN=...                  # same value as the gateway operator's
# Optional if the gateway keys endpoint differs from <gateway origin>/ohttp-keys:
# CALYX_GATEWAY_KEYS_URL=https://gateway.internal.example/ohttp-keys
CALYX_TRUST_FORWARDED_FOR=0            # set to 1 only behind a proxy you control
CALYX_MAX_BODY_BYTES=524288
CALYX_RELAY_PER_MINUTE=300             # requests per client IP per minute; people behind one NAT share it
PORT=8787
node services/shield-relay/dist/cli.js relay
```

Expose the relay publicly at a stable HTTPS origin (for example
`https://relay.example`). The browser calls `https://relay.example/ohttp` for
encapsulated requests. Remote builds never fetch the gateway key from the
relay; only loopback development uses `/ohttp-keys`. Expose the gateway to the **relay only**
(firewall/private network or mTLS at the proxy); the gateway origin string used
inside binary HTTP (`NEXT_PUBLIC_CALYX_SHIELD_GATEWAY_ORIGIN`) is the logical
origin, not the public relay origin.

### Hosted deployment status

Hosted relay/gateway deployment is **pending**: this workspace has no hosting
provider CLI or credentials (`vercel`, `flyctl`, `railway`, `wrangler`, `gh`)
and no gateway/relayer keys have been generated for a public endpoint. Until
two operators publish an endpoint, keep
`NEXT_PUBLIC_CALYX_SHIELD_RELAY_URL` and
`NEXT_PUBLIC_CALYX_SHIELD_GATEWAY_ORIGIN` unset: `/app` then uses direct RPC and
direct wallet settlement, and the UI says the relay is not configured. If both
are set, `/app` fails closed on key/transport errors instead of silently
falling back to direct RPC.

## 3. Vercel environment variables

Set these on the Vercel project for **Production** (and Preview if desired).
`NEXT_PUBLIC_*` values are inlined at build time, so redeploy after changing
them. All addresses below are public; the app also has them as documented
fallback defaults in `apps/web/src/lib/deployments.ts`, but setting them
explicitly makes the deployment auditable.

### Public build-time variables (exact list)

```dotenv
# Tempo Moderato (42431)
NEXT_PUBLIC_CALYX_TEMPO_TESTNET_ESCROW=0x29d93C432F1F7464D6113c9b20e00E3398796a55
NEXT_PUBLIC_CALYX_TEMPO_TESTNET_TOKEN=0x20c0000000000000000000006a37DA5C996874BE
NEXT_PUBLIC_CALYX_TEMPO_TESTNET_SHIELD_POOL=0x7Be80D20cEAeB8301c4A9bA6efC9c4656725b634
NEXT_PUBLIC_CALYX_TEMPO_TESTNET_PASSES=0x713893b10f65B2455079829c86aef575028aC278

# Robinhood Chain Testnet (46630)
NEXT_PUBLIC_CALYX_RHC_TESTNET_ESCROW=0x31392c90F9F5C6b8B5A55d2A709EBED167c65Ffc
NEXT_PUBLIC_CALYX_RHC_TESTNET_TOKEN=0x7E955252E15c84f5768B83c41a71F9eba181802F
NEXT_PUBLIC_CALYX_RHC_TESTNET_SHIELD_POOL=0xB94B66891EdB4514DEa92D97447A6Ae0AAe1A907
NEXT_PUBLIC_CALYX_RHC_TESTNET_PASSES=0xB47C8815db180134ffA39fc035c9a4C6fb298206

# Giwa Sepolia (91342)
NEXT_PUBLIC_CALYX_GIWA_TESTNET_ESCROW=0x63F4f22c18B9035Cd6f5D4A3d10C27F8D32955eF
NEXT_PUBLIC_CALYX_GIWA_TESTNET_TOKEN=0xE3Bc488Ae206A02ccF2892148eCaF915Ff505ef7
NEXT_PUBLIC_CALYX_GIWA_TESTNET_SHIELD_POOL=0x86B6Cc98D11fE24C50dd08dFB6D6C9B783c1Aff5
NEXT_PUBLIC_CALYX_GIWA_TESTNET_PASSES=0x31392c90F9F5C6b8B5A55d2A709EBED167c65Ffc

# Elysium Testnet (99801)
NEXT_PUBLIC_CALYX_ELYSIUM_TESTNET_ESCROW=0xBFc376563ebB0bd60fA2A4a4b98Cd7ED12Aca3a8
NEXT_PUBLIC_CALYX_ELYSIUM_TESTNET_TOKEN=0x7D29d8047B905000459c0E80c34a26CeedcB47b2
NEXT_PUBLIC_CALYX_ELYSIUM_TESTNET_SHIELD_POOL=0x6881Aa32f7B0A80FD159c0806Bb8380b175A411e
NEXT_PUBLIC_CALYX_ELYSIUM_TESTNET_PASSES=0xd4663208101EA9af49A79580Cd43E64E91CF2517

# BNB Smart Chain Testnet (97) — Nym Private Agent Mode, no Shield pool
NEXT_PUBLIC_CALYX_BSC_TESTNET_ESCROW=0xc013F269b365E6C41C66E0f25Ad5d9F32C588638
NEXT_PUBLIC_CALYX_BSC_TESTNET_TOKEN=0x38d81431B9f76d9699AF7517040D5221D9dEA252

# OHTTP read/action transport. Leave both URLs unset until two operators publish
# a relay and gateway. Set all three to enable OHTTP in the browser bundle.
NEXT_PUBLIC_CALYX_SHIELD_RELAY_URL=
NEXT_PUBLIC_CALYX_SHIELD_GATEWAY_ORIGIN=
NEXT_PUBLIC_CALYX_SHIELD_GATEWAY_KEY_CONFIG=
```

When relay operators are live, fill:

```dotenv
NEXT_PUBLIC_CALYX_SHIELD_RELAY_URL=https://relay.example
NEXT_PUBLIC_CALYX_SHIELD_GATEWAY_ORIGIN=https://gateway.example
NEXT_PUBLIC_CALYX_SHIELD_GATEWAY_KEY_CONFIG=0x...   # keyConfigList hex from keygen
```

Pin `NEXT_PUBLIC_CALYX_SHIELD_GATEWAY_KEY_CONFIG`. If it is omitted, the
app rejects the relay configuration and Shield reads and actions stop, because
a relay that supplied the key could substitute its own. Only loopback
development may leave it out.

### Optional server-side variables on Vercel

```dotenv
CALYX_ADMIN_ADDRESSES=                 # optional comma-separated admin override
KV_REST_API_URL=                       # Vercel KV / Upstash Redis for activity
KV_REST_API_TOKEN=
# or
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=
```

`CALYX_ACTIVITY_FILE` is for local development only; Vercel serverless has no
durable local filesystem.

### Secrets that must NOT be set on Vercel

Do not put any of these in the Vercel project; they belong only on the gateway
or deployment machine:

- `PRIVATE_KEY` (deployer)
- `CALYX_FEE_RECIPIENT` is non-secret but only used by deployment scripts
- `CALYX_OHTTP_PRIVATE_KEY` (gateway only)
- `CALYX_RELAY_TOKEN` (gateway and relay only)
- `CALYX_RELAYER_PRIVATE_KEY` (gateway only)
- `CALYX_WORKER_PRIVATE_KEY`, `CALYX_REQUESTER_PRIVATE_KEY`
- `CALYX_EXISTING_TOKEN` (deployment script only, not a secret but not needed)

The web app never holds a private key; wallet actions are signed in the user's
wallet.

## 4. Public vs private boundary

### On-chain and therefore public

- `CalyxEscrow`: requester address, worker/session address, token, maximum
  budget, claimed/settled amounts, timing, task hash, voucher generation and
  settlement memos. Public sessions and escrows are fully visible.
- `CalyxShieldedPool`: every deposit commitment, amount transferred into the
  pool, label, depositor (for ragequit), tree roots, nullifiers, ASP roots and
  verifier registrations. Deposits are not private.
- `CalyxPasses`: Pass kind, amount, creator, recipient hash, commitment leaf,
  expiry, metadata hash, accepter, ragequit/cancel. The Pass is a public wrapper
  around a pool note.
- Public exits from the pool (not live yet; described for the deployed `spend`
  code path): the `spend` call reveals recipient, withdrawal amount, relayer
  fee and relayer address. Privacy ends at the pool boundary when value exits
  to a transparent address.
- Public token transfers (including escrow withdrawals) reveal sender,
  recipient and amount.
- The chain, public RPC providers and block explorers see all of the above.

### Not public / kept off-chain

- Shield spending key, note-viewing key, session seed, owner key and note
  blinding: derived in the browser from a wallet signature and held in memory
  only (never sent to Calyx servers).
- Note preimages and Pass recipient salts: stored in browser storage / URL
  fragments. The salt is never sent to Calyx servers; URL fragments are not
  sent in HTTP requests.
- Requester settlement vouchers: EIP-712 signed off-chain and transported in a
  URL fragment or copyable message; not sent to Calyx servers. The worker still
  submits a settlement transaction, so settlement itself is public on-chain.
- Browser chain reads and Shield worker actions when OHTTP is configured: the
  relay sees client IP/ciphertext size/timing, the gateway sees request
  content but only the relay's IP, and upstream RPC sees only the gateway IP.
  Chain data itself is still public; OHTTP hides who asked for which public
  data.

### Still visible to infrastructure

- **Vercel / Calyx web host:** sees IP, user agent and URLs for page loads,
  `/api/sessions`, `/api/activity`, `/api/faucet`, `/admin` and other normal
  HTTP requests. OHTTP does not carry page loads or Next.js API calls.
- **OHTTP relay:** sees client IP and timing. Messages use power-of-two
  size-bucket padding, but there is no batching, so timing and bucket sizes
  remain observable.
- **OHTTP gateway:** sees decrypted RPC/action content and the relay IP. Run by
  a different operator from the relay.
- **Relayer inside gateway:** sees each signed worker/requester action before
  it lands on-chain (equivalent to public chain data a few seconds later).
- **Injected wallet RPC provider:** sees wallet transaction submissions,
  account addresses and chain switching; outside Calyx's OHTTP transport. If
  OHTTP is configured, `waitForTransactionReceipt` reads also go through the
  OHTTP read client.
- **Admin console:** uses direct RPC from the owner's browser and is not routed
  through OHTTP.
- **Faucet and activity API:** go to Calyx's Next.js server, not OHTTP.

## 5. Live E2E status

- Contract/unit coverage: `forge test --match-path test/CalyxPasses.t.sol`
  passes 8/8; pool/pass contracts are deployed and bytecode-verified on all
  four chains.
- `services/shield-relay/test/e2e-anvil.test.mjs` passes end-to-end on Anvil:
  requester voucher signature → worker `settleSessionBySig` through OHTTP
  relay/gateway/relayer, claim, withdraw and replay/foreign-escrow rejection.
- Shield SDK tests pass 63/63 and relay/gateway/relayer tests pass 14/14 after
  latest builds. Web public tests (`npm test --workspace=@calyx/web`) pass 17/17,
  including the local v4 wallet finality/approved-count floor checks.
- Live testnet smoke (2026-12-29): on Giwa Sepolia, the SDK commitment was
  checked against `CalyxShieldedPool.computeCommitment`, then `CalyxPasses.createPass`
  was called from the deployer for a 1 tUSD Gift Pass. Tx
  `0x9b023f601f2fb29524ece36b0de6c7ab0b6ce921fe79a16caf668d3d51160a02`
  succeeded in block `45202610`, `PassCreated` emitted `passId=0`, `leafIndex=0`,
  and `passCount()` / `nextLeafIndex()` read back `1`. The Pass is unaccepted;
  creator ragequit unlocks one hour after creation while its label is unapproved.
- Hosted live OHTTP E2E and browser Pass acceptance/redemption against the newly
  deployed testnet pools remain pending: no hosting credentials/endpoint and no
  Spend verifier yet.
- Privacy is **not end to end** on the deployed pools: no Spend verifier, no
  deposit-to-commitment binding, no context binding inside the verified
  statement, no ASP membership tree/timelock, no Pass escrow linkage and no
  live in-pool private escrow. Local-only undeployed `CalyxShieldedPoolV3`,
  `CalyxPassesV3` and `CalyxPrivateEscrow` are deprecated chain-31337-gated
  mock-tested prototypes; the v4 Groth16 custody pool is a chain-31337-only
  development prototype with a disposable setup. None changes this. The
  browser OHTTP path is built with power-of-two padding and response caps, but
  unconfigured builds use direct RPC and page loads/API routes/wallet
  submission stay outside OHTTP. See [WHITEPAPER.md](WHITEPAPER.md),
  [THREAT_MODEL.md](THREAT_MODEL.md) and
  [PRIVACY_BUILD_PLAN.md](PRIVACY_BUILD_PLAN.md).
