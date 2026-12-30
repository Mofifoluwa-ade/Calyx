# @usecalyx/sdk

Compute, sign and verify cumulative payment vouchers for Calyx testnet escrow
sessions. This developer release includes TypeScript declarations. Use Node.js
22 or later for the example.

```sh
npm install @usecalyx/sdk@0.1.0
```

## Compute a voucher digest

```ts
import { SessionEngine, type VoucherParams } from '@usecalyx/sdk';

// Illustrative addresses and session ID. No transaction is sent.
const voucher: VoucherParams = {
  chainId: 91342,
  escrowAddress: '0x1111111111111111111111111111111111111111',
  sessionId: `0x${'ab'.repeat(32)}`,
  generation: 1,
  worker: '0x2222222222222222222222222222222222222222',
  cumulativeAmount: 500n,
  isFinal: false,
  tip20Memo: '0x',
};

const digest = SessionEngine.computeVoucherHash(voucher);
```

For a real testnet session, read the worker and generation from the escrow
and verify the chain and contract address. `cumulativeAmount` is the total
authorized so far in token base units. A final voucher closes the session
when settled. The memo hash is included in the EIP-712 message.

`SessionEngine.signVoucher(account, { ...voucher, sequenceNumber: 1 })` uses
a viem `PrivateKeyAccount` locally. Keep signing material private. The
sequence number and local timestamp are metadata outside the signed message.

`SessionEngine.verifyVoucherSignature(signed, escrowAddress, chainId, requester)`
checks an EOA signature. Contract requesters require on-chain EIP-1271
verification. Check the live session state and remaining budget separately.

## License

MIT. Testnet use only.
