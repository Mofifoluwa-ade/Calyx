import assert from 'node:assert/strict';
import test from 'node:test';
import { pickClaimableSession } from '../dist/agent.js';
import { loadE2EEnv } from '../dist/e2e.js';

const ZERO = '0x0000000000000000000000000000000000000000';
const WORKER = '0x00000000000000000000000000000000000000aa';

function session(overrides = {}) {
  return {
    sessionId: '0x' + '11'.repeat(32),
    requester: '0x00000000000000000000000000000000000000bb',
    worker: ZERO,
    token: '0x00000000000000000000000000000000000000cc',
    maxDeposit: 10_000_000n,
    claimedAmount: 0n,
    expiryTimestamp: 2_000_000_000n,
    state: 1,
    taskHash: '0x' + '22'.repeat(32),
    generation: 0,
    claimedAt: 0n,
    ...overrides,
  };
}

test('worker picks only open, unassigned, unexpired sessions', () => {
  const now = 1_900_000_000n;
  assert.equal(pickClaimableSession([session()], now)?.sessionId, session().sessionId);
  assert.equal(pickClaimableSession([session({ worker: WORKER })], now), null);
  assert.equal(pickClaimableSession([session({ state: 2 })], now), null);
  assert.equal(pickClaimableSession([session({ expiryTimestamp: now })], now), null);
  assert.equal(pickClaimableSession([], now), null);
});

test('E2E refuses mainnet chains and accepts BSC testnet config', () => {
  const base = {
    CALYX_TESTNET_CHAIN_ID: '56',
    CALYX_TESTNET_RPC_URL: 'https://bsc-dataseed.bnbchain.org',
    CALYX_ESCROW_ADDRESS: '0x00000000000000000000000000000000000000cc',
    CALYX_TEST_TOKEN_ADDRESS: '0x00000000000000000000000000000000000000dd',
    CALYX_REQUESTER_PRIVATE_KEY: '0x' + '01'.repeat(32),
    CALYX_WORKER_ADDRESS: WORKER,
  };
  assert.throws(() => loadE2EEnv(base), /supported testnets/);

  const testnet = loadE2EEnv({
    ...base,
    CALYX_TESTNET_CHAIN_ID: '97',
    CALYX_TESTNET_RPC_URL: 'https://data-seed-prebsc-1-s1.bnbchain.org:8545',
  });
  assert.equal(testnet.chainId, 97);
  assert.equal(testnet.mode, 'private');
  assert.equal(testnet.maxDeposit, 10_000_000n);
});
