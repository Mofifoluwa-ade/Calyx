# @usecalyx/shield-sdk

**Unaudited testnet alpha.** ESM and TypeScript helpers for Calyx Shield:
key derivation, ERC-5564 stealth addresses, per-session worker accounts,
relayed authorizations, note formats, encrypted backups and OHTTP.
APIs may change between prereleases.

```sh
npm install @usecalyx/shield-sdk@0.1.0-alpha.1
```

## Bind a proof context

Use Node.js 22 or later. This example hashes public inputs locally. It
requires no wallet, private keys or network connection.

```ts
import { proofContextHash } from '@usecalyx/shield-sdk/proofEnvelope';

const contextHash = proofContextHash({
  chainId: 91342,
  pool: '0x1111111111111111111111111111111111111111',
  reader: '0x2222222222222222222222222222222222222222',
  expiry: 1_900_000_000,
  purpose: 'audit:settled-work',
  circuit: { id: 'spend', version: '1' },
  publicInputs: [1, 2, 3].map(n => `0x${n.toString(16).padStart(64, '0')}` as const),
});
```

The result is `0x45683a9f88b8f9ceba54a8648f81206f02d4ce5a4d59d251b36740c0b7ea0c5b`.
This is a context-hash test vector. It provides no evidence of a valid spend.

## Integration boundaries

- Treat key-derivation signatures, keys and note preimages as secrets. Never
  log or transmit them. Key recovery requires deterministic signing.
- `notes` targets the development Poseidon circuit. `pool` targets the
  deployed v2 testnet format. `poolV3` targets local, undeployed contracts.
  These formats are incompatible. The deployed pools have no Spend verifier.
  Do not accept a v2 Pass: it cannot be redeemed.
- `vault` encrypts backups at rest. There is no passphrase recovery service.
- `ohttp` requires a configured gateway and relay with separate operators
  for source-IP separation. Public blockchain activity remains observable.

This release includes no Spend prover, live private funding or hosted relay.
Use only test data and valueless testnet tokens.

## License

MIT.
