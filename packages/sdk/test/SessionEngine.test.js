import test from 'node:test';
import assert from 'node:assert';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { toHex } from 'viem';
import { SessionEngine } from '../dist/SessionEngine.js';

test('SessionEngine: EIP-712 Voucher signature generation & off-chain ecrecover verification', async () => {
  const privateKey = generatePrivateKey();
  const requesterAccount = privateKeyToAccount(privateKey);
  const escrowAddress = '0x1111111111111111111111111111111111111111';
  const chainId = 42431; // Tempo Moderato testnet
  const sessionId = '0x0000000000000000000000000000000000000000000000000000000000000001';
  const cumulativeAmount = 50000000n; // 50 test USD (6 decimals)
  const tip20Memo = toHex('CALYX_TESTNET_VERIFIED');

  // 1. Requester signs voucher off-chain
  const voucher = await SessionEngine.signVoucher(requesterAccount, {
    sessionId,
    generation: 0,
    worker: '0x3333333333333333333333333333333333333333',
    cumulativeAmount,
    isFinal: true,
    escrowAddress,
    chainId,
    sequenceNumber: 1,
    tip20Memo
  });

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
