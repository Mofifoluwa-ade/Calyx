// Anvil only. No private openings leave the test wallets.
import assert from 'node:assert/strict';
import { encodeAbiParameters, encodeFunctionData, keccak256, parseAbiParameters, size, zeroAddress, zeroHash } from 'viem';
import { newSparkSecret, sparkKeys, paymentFromRequest } from '@usecalyx/shield-sdk/sparkKeys';
import { fieldToHex } from '../../../shield-sdk/dist/sparkField.js';
import { readSparkSnapshot } from '../../../shield-sdk/dist/sparkIndex.js';
import { prepareSparkOutput, scanSparkWallet, sparkRecipient, sparkTree } from '../../../shield-sdk/dist/sparkWallet.js';
import { poolArguments } from '../forge.mjs';
import { artifact } from '../evm/anvil.mjs';
import { conditionalAction, conditionalDeadlineHash, conditionalPurpose, conditionalAbi } from '../../../../apps/web/src/lib/conditionalEscrow.ts';

export async function conditionalScenario({ config, client, from, relayer, outsider, pool, token }, prove) {
  const address = await pool.read('controller');
  const abi = artifact('ConditionalEscrow', 'ConditionalEscrow').abi;
  const bytes = size(await client.getCode({ address }));
  assert.ok(bytes > 0 && bytes <= 24576);
  console.log({ poolBytes: pool.bytes, controllerBytes: bytes });
  const call = async (functionName, args, sender = from, reject = false) => {
    const data = encodeFunctionData({ abi, functionName, args });
    const hash = await client.request({ method: 'eth_sendTransaction', params: [
      { from: sender, to: address, data, gas: '0x1000000' }] });
    const receipt = await client.waitForTransactionReceipt({ hash });
    assert.equal(receipt.status, reject ? 'reverted' : 'success', `${functionName} ${receipt.gasUsed}`);
    assert.ok(receipt.gasUsed < 16777216n);
    if (!reject) console.log(functionName, receipt.gasUsed, 'gas', size(data), 'bytes');
    return receipt;
  };
  const requester = sparkKeys(config, newSparkSecret());
  const workerSecret = newSparkSecret();
  const worker = sparkKeys(config, workerSecret);
  const other = sparkKeys(config, newSparkSecret());
  const output = (keys, amount) => prepareSparkOutput(config, sparkRecipient(config, keys), amount);
  const leaves = [];
  const start = await client.getBlockNumber({ cacheTime: 0 });
  await token.send('mint', [from, 200n]);
  await token.send('approve', [config.pool, 200n]);
  for (const who of [requester, other]) {
    const d = output(who, 100n);
    await pool.send('depositWithDelivery', [100n, d.commitment, d.delivery.ciphertext]);
    leaves.push(d.delivery.leaf);
  }
  async function review() {
    const args = [fieldToHex(sparkTree(leaves, 'asp').root), sparkTree(leaves).root, BigInt(leaves.length)];
    assert.equal(await pool.read('root'), args[1]);
    for (const reviewer of [from, relayer]) await pool.send('approveRoot', args, reviewer);
  }
  const scan = async keys => scanSparkWallet(config, keys,
    await readSparkSnapshot(client, config, start, 1n, leaves.map(() => true)));
  async function make(keys, note, first, change, reader, purpose) {
    const expiry = Number((await client.getBlock()).timestamp) + 3500;
    const words = [sparkTree(leaves).root, BigInt(note.nullifier), sparkTree(leaves, 'asp').root,
      first.delivery.leaf, change?.delivery.leaf ?? 0n, 0n, 0n, 0n, 0n, 0n, 0n, 0n].map(fieldToHex);
    const { envelope } = await prove(config, { reader, expiry, purpose }, words,
      { ...note, spendingKey: keys.spendingKey, outputs: [first.note, change?.note ?? null] });
    return poolArguments(envelope, [first.delivery, ...(change ? [change.delivery] : [])]);
  }
  await review();
  for (const pay of [true, false]) {
    const source = (await scan(requester)).notes[0];
    const amount = pay ? 37n : source.input.amount;
    const card = await worker.paymentRequest(pay ? 1n : 2n, amount);
    const signer = (await worker.recipient(card.id)).signer;
    const payout = await paymentFromRequest(config, card, signer, amount);
    const refund = output(requester, amount);
    const change = pay ? output(requester, source.input.amount - amount) : null;
    const messages = [payout.delivery.ciphertext, refund.delivery.ciphertext, change?.delivery.ciphertext ?? '0x'];
    const deadline = (await client.getBlock()).timestamp + 7200n;
    const salt = `0x${(pay ? 'ab' : 'cd').repeat(32)}`;
    const deadlineHash = conditionalDeadlineHash(deadline, salt);
    const digest = keccak256(encodeAbiParameters(parseAbiParameters('address,address,bytes32,uint256,uint256,bytes[3]'),
      [from, outsider, deadlineHash, payout.delivery.leaf, refund.delivery.leaf, messages]));
    assert.equal(conditionalPurpose(from, outsider, deadlineHash, payout.delivery.leaf, refund.delivery.leaf, messages),
      `escrow:choice:v2:${digest}`);
    const branch = first => make(requester, source, first, change, address, `escrow:choice:v2:${digest}`);
    const a = await branch(payout);
    const b = await branch(refund);
    const args = [a[0], b[0], outsider, deadlineHash, messages];
    assert.equal(encodeFunctionData({ abi: conditionalAbi, functionName: 'open', args }),
      encodeFunctionData({ abi, functionName: 'open', args }));
    const id = source.nullifier;
    await pool.refuse('spend', a);
    await pool.refuse('reserve', [a[0], b[0], messages[2]]);
    await call('open', args, relayer, true);
    await call('open', args.with(2, from), from, true);
    await call('open', args.with(2, zeroAddress), from, true);
    await call('open', args.with(3, zeroHash), from, true);
    await call('open', args.with(4, messages.toReversed()), from, true);
    await call('open', args.with(4, [messages[0].slice(0, -2), messages[1], messages[2]]), from, true);
    if (!change) await call('open', args.with(4, [messages[0], messages[1], '0x12']), from, true);
    await call('open', args.with(1, a[0]), from, true);
    await call('open', args.with(1, b[0].with(13, a[0][13])), from, true);
    assert.equal(await pool.read('reserved'), 0n);
    const funding = await call('open', args);
    assert.equal(pool.events(funding, 'Verification').length, 2);
    assert.equal(pool.events(funding, 'Delivery').length, change ? 1 : 0);
    assert.equal(await pool.read('reserved'), 1n);
    assert.equal(await pool.read('spent', [id]), true);
    assert.equal((await client.readContract({ address, abi, functionName: 'jobs', args: [id] }))[3], deadlineHash);
    assert.equal((await client.readContract({ address, abi, functionName: 'jobs', args: [id] }))[1].toLowerCase(),
      outsider.toLowerCase());
    await call('open', args, from, true);
    if (change) { leaves.push(change.delivery.leaf); await review(); }
    assert.equal((await scan(worker)).available, pay ? 0n : 37n);
    assert.equal((await scan(requester)).available, pay ? 63n : 0n);
    const release = [id, true, messages[0], deadline, salt];
    const cancel = [id, false, messages[1], deadline, salt];
    await call('finish', release, from, true);
    await call('finish', cancel, from, true);
    await call('finish', [id, true, messages[0], deadline + 1n, salt], from, true);
    await call('finish', [id, true, messages[0], deadline, `0x${'ef'.repeat(32)}`], from, true);
    const accept = [id, payout.delivery.leaf, keccak256(messages[0])];
    const terms = { requester: from, worker: outsider, amount, deadline, salt };
    const prepare = (keys, action, expected = terms) =>
      conditionalAction(client, config, address, start, keys, id, action, expected);
    await assert.rejects(prepare(other, 'accept'), /Unrecoverable/);
    await assert.rejects(prepare(worker, 'accept', { ...terms, amount: amount + 1n }), /Unrecoverable/);
    await assert.rejects(prepare(worker, 'accept', { ...terms, deadline: deadline + 1n }), /Wrong job/);
    await assert.rejects(prepare(worker, 'accept', { ...terms, salt: `0x${'ef'.repeat(32)}` }), /Wrong job/);
    assert.equal((await prepare(worker, 'accept')).data, encodeFunctionData({ abi, functionName: 'accept', args: accept }));
    await call('accept', accept, from, true);
    await call('accept', accept.with(1, refund.delivery.leaf), outsider, true);
    await call('accept', accept.with(2, keccak256(messages[1])), outsider, true);
    await call('accept', accept, outsider);
    await call('accept', accept, outsider, true);
    await call('finish', release, outsider, true);
    await call('finish', release.with(2, messages[1]), from, true);
    if (!pay) {
      await client.request({ method: 'evm_increaseTime', params: [7201] });
      await call('finish', release, from, true);
    }
    assert.equal((await prepare(requester, pay ? 'release' : 'refund')).data,
      encodeFunctionData({ abi, functionName: 'finish', args: pay ? release : cancel }));
    await call('finish', pay ? release : cancel, pay ? from : relayer);
    assert.equal((await client.readContract({ address, abi, functionName: 'jobs', args: [id] }))[0], zeroAddress);
    assert.equal(await pool.read('reserved'), 0n);
    leaves.push((pay ? payout : refund).delivery.leaf);
    await review();
    await client.request({ method: 'evm_increaseTime', params: [7201] });
    await call('finish', cancel, from, true);
    await call('finish', release, from, true);
    assert.equal((await scan(sparkKeys(config, workerSecret))).available, 37n);
    assert.equal((await scan(requester)).available, 63n);
  }
  // Spend both outcomes independently, then spend one received note again.
  for (const [keys, receiver, amount] of [[worker, other, 37n], [requester, other, 63n], [other, worker, 37n]]) {
    const note = (await scan(keys)).notes.find(n => n.input.amount === amount);
    const next = output(receiver, amount);
    const digest = keccak256(encodeAbiParameters(parseAbiParameters('bytes[],uint64,uint160'),
      [[next.delivery.ciphertext], 0n, 0n]));
    await pool.send('spend', await make(keys, note, next, null, config.pool, `shield:spend:${digest}`), relayer);
    leaves.push(next.delivery.leaf);
    await review();
  }
  assert.equal((await scan(worker)).available, 37n);
  assert.equal((await scan(requester)).available, 0n);
  assert.equal((await scan(other)).available, 163n);
  assert.equal(await token.read('balanceOf', [pool.address]), 200n);
  console.log('Conditional v2: release, expiry refund, recovery and onward spending passed.');
}
