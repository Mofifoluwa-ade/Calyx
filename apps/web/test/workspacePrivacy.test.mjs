import assert from 'node:assert/strict';
import test from 'node:test';
import { privateWorkspace } from '../src/lib/activityClient.ts';

test('integrated payment tools and old bookmarks stay out of analytics', () => {
  const excluded = path => privateWorkspace(new URL(path, 'https://usecalyx.xyz'));
  for (const path of ['/app/shield', '/app/shield/escrow', '/app/wallet?view=payouts',
    '/app/wallet?view=recovery', '/app/wallet?view=payments', '/app/new?view=milestones',
    '/app/work?chain=42431&view=proofs', '/app/work/0x123?chain=42431#voucher']) assert.ok(excluded(path), path);
  assert.equal(excluded('/app/work'), false);
  assert.equal(excluded('/app/wallet'), false);
});
