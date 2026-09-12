import test from 'node:test';
import assert from 'node:assert';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { SessionEngine } from '../dist/SessionEngine.js';

test('SessionEngine: EIP-191 Voucher signature generation & off-chain ecrecover verification', async () => {
  const privateKey = generatePrivateKey();
  const requesterAccount = privateKeyToAccount(privateKey);
  const escrowAddress = '0x1111111111111111111111111111111111111111';
  const chainId = 4663; // Tempo Chain ID
  const sessionId = '0x0000000000000000000000000000000000000000000000000000000000000001';
  const cumulativeAmount = 50000000n; // 50 USDC (6 decimals)

  // 1. Requester signs voucher off-chain
  const voucher = await SessionEngine.signVoucher(
    requesterAccount,
    sessionId,
    cumulativeAmount,
    escrowAddress,
    chainId,
    1
  );

  assert.strictEqual(voucher.sessionId, sessionId);
  assert.strictEqual(voucher.cumulativeAmount, cumulativeAmount);
  assert.strictEqual(voucher.sequenceNumber, 1);
  assert.ok(voucher.signature.startsWith('0x'));

  // 2. Off-chain verification of voucher signature
  const isValid = await SessionEngine.verifyVoucherSignature(
    voucher,
    escrowAddress,
    chainId,
    requesterAccount.address
  );

  assert.strictEqual(isValid, true, 'Voucher signature should verify against requester address');

  // 3. Verify invalid address rejection
  const isInvalidSigner = await SessionEngine.verifyVoucherSignature(
    voucher,
    escrowAddress,
    chainId,
    '0x2222222222222222222222222222222222222222'
  );

  assert.strictEqual(isInvalidSigner, false, 'Should reject invalid expected requester address');
});
