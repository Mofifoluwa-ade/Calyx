import { encodeAbiParameters, encodeFunctionData, isAddress, keccak256, parseAbiParameters, parseAbi, zeroAddress,
  type Address, type ContractFunctionArgs, type Hex, type PublicClient } from 'viem';
import { createProofEnvelope, proofContextHash, proofLabelHash, type ProofContextInput } from '@usecalyx/shield-sdk/proofEnvelope';
import { checkSparkWitness, sparkNullifier, sparkScope, type SparkFunding, type SparkPool, type SparkWitness } from '@usecalyx/shield-sdk/sparkSpend';
import { poseidon8 } from '@usecalyx/shield-sdk/sparkPoseidon';
import { fieldToHex } from '@usecalyx/shield-sdk/sparkField';
import { readSparkSnapshot } from '@usecalyx/shield-sdk/sparkIndex';
import { migrationStep } from '@usecalyx/shield-sdk/sparkMigration';
import { workStatement, pairStatement } from '@usecalyx/shield-sdk/sparkWork';
import type { ReceiptChallenge } from '@usecalyx/shield-sdk/sparkKeys';
import { prepareSparkOutput, scanSparkWallet, sparkRecipient, sparkTree } from '@usecalyx/shield-sdk/sparkWallet';
import { paymentFromRequest, verifySparkRecipient, workDelivery, type PaymentRequest, type SignedRecipient, type SparkKeys } from '@usecalyx/shield-sdk/sparkKeys';

export function parseWorkRequest(text: string, block: Hex, pair: boolean) {
  if (text.length > 2048) throw Error('Oversized request.');
  const r = JSON.parse(text);
  if (r?.version !== 1 || r.block !== block || r.payouts !== (pair ? 2 : 1) ||
      typeof r.reader !== 'string' || !isAddress(r.reader) || !BigInt(r.reader) ||
      typeof r.nonce !== 'string' || !/^0x[0-9a-fA-F]{64}$/.test(r.nonce) || !BigInt(r.nonce) ||
      typeof r.minimum !== 'string' || !/^[1-9]\d{0,38}$/.test(r.minimum) ||
      BigInt(r.minimum) >= 1n << (pair ? 129n : 128n) ||
      !Number.isSafeInteger(r.expiry) || r.expiry <= 0) throw Error('Invalid request or different snapshot.');
  return { minimum: BigInt(r.minimum), challenge: {
    reader: r.reader as Address, nonce: r.nonce as Hex, expiry: BigInt(r.expiry),
  } };
}

const abi = parseAbi([
  'function approvedCount() view returns (uint256)',
  'function approvedPoolRoot() view returns (bytes32)',
  'function validUntil() view returns (uint256)',
  'function approvedRoot() view returns (bytes32)',
  'function rootSize(uint256) view returns (uint256)',
  'function depositWithDelivery(uint128 amount,uint256 commitment,bytes ciphertext)',
  'function spend((uint32,bytes32,bytes32,bytes32,bytes32,uint256,address,address,uint64,string,bytes32,uint32,bytes32[],bytes),bytes[],(address,uint256,uint128,uint256,uint64,address))',
  'function gifts() view returns (address)',
  'function escrow() view returns (address)',
  'function mature(uint256 index,uint256[24] path)',
  'function release(uint256 index)',
  'function milestones(uint256) view returns (bytes32,bytes32)',
  'function registerSession(bytes32,uint256[],bytes[])',
  'function submitMilestone(uint256,bytes32,bytes)',
  'function appoint(uint256,address,bytes)',
  'function rule(uint256,bool,bytes32)',
  'function arbitrator(uint256) view returns (address)',
  'function acknowledge((uint32,bytes32,bytes32,bytes32,bytes32,uint256,address,address,uint64,string,bytes32,uint32,bytes32[],bytes),bytes)',
  'function positions(uint256) view returns (address,uint64,bool,uint256,uint128)',
  'function workDelivery(uint256) view returns (bytes32)',
  'function acknowledged(uint256) view returns (bool)',
  'function refund(uint256 index)',
]);

type Action =
  | { type: 'payment'; recipient: PaymentRequest; signer: Address; amount: bigint }
  | { type: 'Gift' | 'Work Payment' | 'Payout'; recipient: SignedRecipient; signer: Address; amount: bigint;
      id: bigint; refund: Address; deadline: bigint }
  | { type: 'acknowledge'; requester: Address; amount: bigint; deadline: bigint; id: bigint; kind: bigint }
  | { type: 'redeem' }
  | { type: 'exit'; recipient: Address }
  | { type: 'withdraw'; recipient: Address; amount: bigint };

/** Confirmations to wait before proving against a snapshot. Only chain 31337
 * has a verifier today; public chains must use their own finality depth. */
export function shieldFinalityConfirmations(chainId: number): bigint {
  switch (chainId) {
    case 31337:
      return 1n;
    case 42431:
    case 46630:
    case 91342:
    case 99801:
      return 12n;
    default:
      return 12n;
  }
}

/** Development-only wallet. Keep the returned wallet in memory and discard
 * it on account/network changes. Only the prepared calldata leaves the tab. */
export async function openLocalShieldWallet(client: PublicClient, config: SparkPool, deployment: bigint,
  keys: SparkKeys, approved: readonly boolean[] | 'exit-only', signal: AbortSignal,
  options: { confirmations?: bigint; minApproved?: number } = {}) {
  if (config.chainId !== 31337) throw Error('No public verifier is configured.');
  if (keys.scope !== sparkScope(config)) throw Error('Wrong key deployment.');
  const minApproved = options.minApproved ?? 2;
  if (!Number.isSafeInteger(minApproved) || minApproved < 2) throw Error('Invalid approval floor.');
  const depth = shieldFinalityConfirmations(config.chainId);
  if ((options.confirmations ?? depth) < depth) throw Error('Insufficient confirmations.');
  const snapshot = await readSparkSnapshot(
    client, config, deployment, options.confirmations ?? shieldFinalityConfirmations(config.chainId), approved);
  const approvedCount = snapshot.approved.filter(Boolean).length;
  let review: { until: bigint; size: number; minimum: number } | undefined;
  if (approved !== 'exit-only') {
    const at = { address: config.pool, abi, blockNumber: snapshot.blockNumber };
    const [count, reviewed, until] = await Promise.all([
      client.readContract({ ...at, functionName: 'approvedCount' }),
      client.readContract({ ...at, functionName: 'approvedPoolRoot' }),
      client.readContract({ ...at, functionName: 'validUntil' }),
    ]);
    const size = await client.readContract({ ...at, functionName: 'rootSize', args: [BigInt(reviewed)] });
    if (count !== BigInt(approvedCount) || size > BigInt(snapshot.deliveries.length) ||
        snapshot.approved.slice(Number(size)).some(Boolean) ||
        sparkTree(snapshot.deliveries.slice(0, Number(size)).map(d => d.leaf)).root !== BigInt(reviewed) ||
        (await client.getBlock({ blockNumber: snapshot.blockNumber })).hash !== snapshot.hash) {
      throw Error('Screening snapshot mismatch.');
    }
    review = { until, size: Number(size), minimum: minApproved };
  }
  const scan = scanSparkWallet(config, keys, snapshot);
  const self = sparkRecipient(config, keys);
  async function checkReview() {
    signal.throwIfAborted();
    if (!review || approvedCount < minApproved) throw Error('Approved set is smaller than the configured privacy floor.');
    const head = await client.getBlock();
    const at = { abi, address: config.pool, blockNumber: head.number };
    const [root, until, confirmed] = await Promise.all([
      client.readContract({ ...at, functionName: 'approvedRoot' }),
      client.readContract({ ...at, functionName: 'validUntil' }),
      client.getBlock({ blockNumber: snapshot.blockNumber }),
    ]);
    signal.throwIfAborted();
    if (confirmed.hash !== snapshot.hash || head.timestamp >= review.until || until !== review.until ||
        root !== fieldToHex(snapshot.aspRoot)) {
      throw Error('Review changed or expired. Rescan before proving.');
    }
    return head.timestamp;
  }
  const meetsFloor = !!review && approvedCount >= minApproved;
  if (meetsFloor) await checkReview();
  signal.throwIfAborted();
  return {
    recipient: self,
    workBlock: snapshot.hash,
    mySettlements: snapshot.settlements.filter(s =>
      sparkNullifier(keys.scope, s.leaf, s.index, keys.spendingKey) === s.nullifier)
      .map(({ index, amount }) => ({ index, amount })),
    async proveWork(index: number, minimum: bigint, challenge: ReceiptChallenge, second?: number) {
      const now = (await client.getBlock()).timestamp;
      const pair = second !== undefined;
      const s = (pair ? pairStatement : workStatement)(config, snapshot, minimum, challenge, now);
      if (s.candidates < 2) throw Error('Too few qualifying settlements.');
      const position = (i: number) => snapshot.settlements.findIndex(item => item.index === i);
      const input = second !== undefined
        ? (s as ReturnType<typeof pairStatement>).witness(keys, [position(index), position(second)])
        : (s as ReturnType<typeof workStatement>).witness(keys, position(index));
      const f = s.fields;
      const response = poseidon8([pair ? 412n : 411n, f.scope, f.root, minimum, f.challengeHi, f.challengeLo, keys.spendingKey,
        pair ? 0n : snapshot.settlements[position(index)].nullifier]);
      const profile = pair ? 'calyx-pair-groth16-dev@1' : 'calyx-work-groth16-dev@1';
      signal.throwIfAborted();
      const worker = new Worker(pair ? '/shield/pair-worker.js' : '/shield/work-worker.js');
      const cancel = AbortSignal.any([signal, AbortSignal.timeout(240_000)]);
      try {
        const proof = await new Promise<unknown>((resolve, reject) => {
          const fail = () => reject(Error('Work Proof failed.'));
          cancel.addEventListener('abort', fail, { once: true });
          worker.onerror = fail;
          worker.onmessage = ({ data }) => data.proof ? resolve(data.proof) : fail();
          worker.postMessage({ input, expected: [response, ...Object.values(f)], profile });
        });
        if ((await client.getBlock()).timestamp >= challenge.expiry ||
            (await client.getBlock({ blockNumber: snapshot.blockNumber })).hash !== snapshot.hash) throw Error();
        cancel.throwIfAborted();
        return { version: 1, profile, proof, response: response.toString() };
      } finally { worker.terminate(); }
    },
    async migrate(source: Parameters<typeof migrationStep>[3]) {
      signal.throwIfAborted();
      const step = await migrationStep(client, config, keys, source);
      signal.throwIfAborted();
      return step;
    },
    async schedule(requester: Address, terms: Hex, indices: number[], signatures?: Hex[]) {
      signal.throwIfAborted();
      if (!indices.length || indices.length > 32 || new Set(indices).size !== indices.length) throw Error();
      const schedule = await Promise.all(indices.map(async i => {
        const lock = snapshot.locks.get(i);
        if (!lock?.kind || lock.consumed) throw Error();
        const index = BigInt(i);
        const at = { abi, blockNumber: snapshot.blockNumber, args: [index] as const };
        const [owner, deadline, released, id, amount] = await client.readContract({
          ...at, address: lock.lock, functionName: 'positions' });
        if (owner.toLowerCase() !== requester.toLowerCase() || released || id !== lock.lockId ||
            amount !== lock.amount || !await client.readContract({ ...at, address: config.pool, functionName: 'acknowledged' })) throw Error();
        const d = snapshot.deliveries[i];
        return { index, delivery: workDelivery(index, d.leaf, d.ciphertext, id, amount, lock.kind, deadline, owner),
          id: id >> 160n, amount, deadline };
      }));
      signal.throwIfAborted();
      if (!signatures) {
        if (indices.some(i => !scan.lockedNotes.some(n => n.index === i))) throw Error();
        const signed = await Promise.all(schedule.map(s => keys.signSchedule(s.id, requester, terms, schedule)));
        signal.throwIfAborted();
        return { signed, schedule };
      }
      return { to: config.pool, data: encodeFunctionData({ abi, functionName: 'registerSession',
        args: [terms, indices.map(BigInt), signatures] }) };
    },
    async consent(index: number, judge: Address) {
      signal.throwIfAborted();
      const note = scan.lockedNotes.find(n => n.index === index);
      if (!note?.input.lockId || !note.input.kind) throw Error();
      const [session, submission] = await client.readContract({ abi, address: config.pool, functionName: 'milestones',
        args: [BigInt(index)], blockNumber: snapshot.blockNumber });
      if (!BigInt(session) || BigInt(submission)) throw Error();
      const signature = await keys.signArbitrator(note.input.lockId >> 160n, session, BigInt(index), judge);
      signal.throwIfAborted();
      return signature;
    },
    appoint(index: number, judge: Address, signature: Hex) {
      signal.throwIfAborted();
      return { to: config.pool, data: encodeFunctionData({ abi, functionName: 'appoint', args: [BigInt(index), judge, signature] }) };
    },
    async rule(index: number, workerWins: boolean, decision: Hex) {
      const judge = await client.readContract({ abi, address: config.pool, functionName: 'arbitrator', args: [BigInt(index)] });
      signal.throwIfAborted();
      return { judge, to: config.pool, data: encodeFunctionData({ abi, functionName: 'rule', args: [BigInt(index), workerWins, decision] }) };
    },
    async submit(index: number, commitment: Hex) {
      signal.throwIfAborted();
      const note = scan.lockedNotes.find(n => n.index === index);
      if (!note?.input.lockId || !note.input.kind) throw Error();
      const [session] = await client.readContract({ abi, address: config.pool, functionName: 'milestones',
        args: [BigInt(index)], blockNumber: snapshot.blockNumber });
      if (!BigInt(session)) throw Error();
      const signature = await keys.signSubmission(note.input.lockId >> 160n, session, BigInt(index), commitment);
      signal.throwIfAborted();
      return { to: config.pool, data: encodeFunctionData({ abi, functionName: 'submitMilestone',
        args: [BigInt(index), commitment, signature] }) };
    },
    async signedRecipient(id: bigint) {
      signal.throwIfAborted();
      const card = await keys.recipient(id);
      signal.throwIfAborted();
      return card;
    },
    async paymentRequest(id: bigint, amount: bigint) {
      signal.throwIfAborted();
      const request = await keys.paymentRequest(id, amount);
      signal.throwIfAborted();
      return request;
    },
    async backup(password: string) {
      signal.throwIfAborted();
      const file = await keys.backup(password);
      signal.throwIfAborted();
      return file;
    },
    approvedCount, review, checkReview, meetsFloor,
    available: meetsFloor ? scan.available : 0n, belowFloor: meetsFloor ? 0n : scan.available,
    awaitingApproval: scan.awaitingApproval, locked: scan.locked, pending: scan.pending,
    exitCandidates: snapshot.maturity ? scan.exitCandidates.map(({ input, index }) =>
      ({ index, amount: input.amount, locked: !!input.lock, inserted: snapshot.matured.has(index) })) : [],
    insertMature(index: number) {
      signal.throwIfAborted();
      if (!snapshot.maturity || !scan.exitCandidates.some(n => n.index === index)) throw Error('Unknown exit candidate.');
      const path = snapshot.maturity.path(index, true);
      if (path.length !== 24) throw Error('Invalid maturity path.');
      return { to: config.pool, data: encodeFunctionData({ abi, functionName: 'mature',
        args: [BigInt(index), path as unknown as ContractFunctionArgs<typeof abi, 'nonpayable', 'mature'>[1]] }) };
    },
    manage(index: number, operation: 'release' | 'refund') {
      signal.throwIfAborted();
      const lock = snapshot.locks.get(index);
      if (!lock || lock.consumed || (operation === 'release' && !lock.kind)) throw Error('No matching open position.');
      return { to: config.pool, data: encodeFunctionData({ abi, functionName: operation, args: [BigInt(index)] }) };
    },
    notes: [...scan.notes, ...scan.lockedNotes].map(({ input, index }) =>
      ({ index, amount: input.amount, kind: input.kind, locked: !!input.lock })),
    async conditional(controller: Address, id: Hex, action: 'accept' | 'release' | 'refund',
      terms: { requester: Address; deadline: bigint; salt: Hex; amount: bigint; worker: Address }) {
      signal.throwIfAborted();
      const { conditionalAction } = await import('./conditionalEscrow');
      const tx = await conditionalAction(client, config, controller, deployment, keys, id, action, terms);
      signal.throwIfAborted();
      return tx;
    },
    async fundConditional(controller: Address, index: number, request: PaymentRequest, signer: Address,
      terms: { requester: Address; deadline: bigint; salt: Hex; amount: bigint; worker: Address }) {
      const { conditionalAbi, localController, conditionalDeadlineHash, conditionalPurpose } = await import('./conditionalEscrow');
      await localController(client, config, controller);
      const { requester, worker, deadline, salt, amount } = terms;
      const source = scan.notes.find(n => n.index === index);
      const now = await checkReview();
      if (!source || amount <= 0n || amount > source.input.amount || deadline <= now) throw Error('Invalid job terms.');
      const deadlineHash = conditionalDeadlineHash(deadline, salt);
      const payout = await paymentFromRequest(config, request, signer, amount);
      if (snapshot.deliveries.some(d => d.leaf === payout.delivery.leaf)) throw Error('Request already used.');
      const refund = prepareSparkOutput(config, self, amount);
      const change = amount < source.input.amount ? prepareSparkOutput(config, self, source.input.amount - amount) : null;
      const messages = [payout.delivery.ciphertext, refund.delivery.ciphertext, change?.delivery.ciphertext ?? '0x'] as const;
      const purpose = conditionalPurpose(requester, worker, deadlineHash, payout.delivery.leaf, refund.delivery.leaf, messages);
      const context = { reader: controller, expiry: Number(now + 900n), purpose };
      const branch = async (out: typeof payout) => {
        const words = [snapshot.root, BigInt(source.nullifier), snapshot.aspRoot, out.delivery.leaf,
          change?.delivery.leaf ?? 0n, 0n, 0n, 0n, 0n, 0n, 0n, 0n].map(fieldToHex);
        const e = await proveForReader(config, context, words, { ...source, spendingKey: keys.spendingKey,
          outputs: [out.note, change?.note ?? null] }, undefined, signal);
        if (await checkReview() >= deadline) throw Error('Deadline passed.');
        return [e.envelopeVersion, proofLabelHash(e.proofSystem.id), proofLabelHash(e.proofSystem.version),
          proofLabelHash(e.circuit.id), proofLabelHash(e.circuit.version), BigInt(config.chainId), config.pool,
          controller, BigInt(context.expiry), purpose, e.contextHash, e.noteVersion, words, e.proof] as const;
      };
      const data = encodeFunctionData({ abi: conditionalAbi, functionName: 'open',
        args: [await branch(payout), await branch(refund), worker, deadlineHash, messages] });
      return { to: controller, data, id: source.nullifier };
    },
    deposit(amount: bigint) {
      signal.throwIfAborted();
      const out = prepareSparkOutput(config, self, amount);
      return { to: config.pool, data: encodeFunctionData({ abi, functionName: 'depositWithDelivery',
        args: [amount, out.commitment, out.delivery.ciphertext] }) };
    },
    async prepare(index: number, action: Action) {
      signal.throwIfAborted();
      const exit = action.type === 'exit';
      const ack = action.type === 'acknowledge';
      const withdraw = action.type === 'withdraw' || exit;
      const candidate = exit && scan.exitCandidates.find(n => n.index === index);
      const source = exit ? candidate && snapshot.maturity && snapshot.matured.has(index) &&
        { ...candidate, siblings: snapshot.maturity.path(index), aspSiblings: undefined } :
        (action.type === 'redeem' || ack ? scan.lockedNotes : scan.notes).find(n => n.index === index);
      if (!source) throw Error('No eligible note at this position.');
      const amount = action.type === 'redeem' || exit ? source.input.amount : action.amount;
      if (amount <= 0n || amount > source.input.amount) throw Error('Amount exceeds this note.');
      const change = source.input.amount - amount;
      const now = exit ? (await client.getBlock()).timestamp : await checkReview();
      let receipt: Hex | undefined;
      if (ack) {
        const args = [BigInt(index)] as const;
        const at = { abi, args, blockNumber: snapshot.blockNumber };
        const wrapper = await client.readContract({ address: config.pool, abi, functionName: 'escrow', blockNumber: snapshot.blockNumber });
        const [requester, deadline, released, id, value] = await client.readContract({ ...at, address: wrapper, functionName: 'positions' });
        const kind = source.input.kind;
        if (source.input.lock?.toLowerCase() !== wrapper.toLowerCase() || !kind || action.kind !== kind ||
            source.input.lockId !== id || action.id !== id >> 160n || value !== amount || change !== 0n ||
            released || deadline <= now || action.deadline !== deadline || action.requester.toLowerCase() !== requester.toLowerCase() ||
            await client.readContract({ ...at, address: config.pool, functionName: 'acknowledged' })) throw Error('Wrong work terms.');
        const d = snapshot.deliveries[index];
        receipt = workDelivery(BigInt(index), d.leaf, d.ciphertext, id, amount, kind, deadline, requester);
        if (receipt !== await client.readContract({ ...at, address: config.pool, functionName: 'workDelivery' })) {
          throw Error('Wrong delivered work note.');
        }
      }
      let funding: SparkFunding | undefined;
      if ('refund' in action) {
        const recipientId = await verifySparkRecipient(config, action.recipient, action.signer);
        if (action.deadline <= now || action.refund === zeroAddress) throw Error('Invalid refund terms.');
        if (action.recipient.id !== action.id) throw Error('Wrong recipient ID.');
        const lock = await client.readContract({ address: config.pool, abi,
          functionName: action.type === 'Gift' ? 'gifts' : 'escrow' });
        funding = { lock, lockId: recipientId, amount, kind: action.type === 'Gift' ? 0n : action.type === 'Work Payment' ? 1n : 2n };
      }
      const first = withdraw ? null : action.type === 'payment' ?
        await paymentFromRequest(config, action.recipient, action.signer, amount) :
        prepareSparkOutput(config, action.type === 'redeem' || ack ? self : action.recipient, amount, funding);
      if (action.type === 'payment' && snapshot.deliveries.some(d => d.leaf === first?.delivery.leaf)) {
        throw Error('Payment request already used.');
      }
      const second = change ? prepareSparkOutput(config, self, change) : null;
      const messages = [first, second].flatMap(o => o ? [o.delivery.ciphertext] : []);
      const refund = 'refund' in action ? action.refund : zeroAddress;
      const deadline = 'deadline' in action ? action.deadline : 0n;
      const digest = keccak256(encodeAbiParameters(parseAbiParameters('bytes[],uint64,uint160'),
        [messages, deadline, BigInt(refund)]));
      const mode = exit ? 'shield:mature' : funding ? 'lock:fund' : !source.input.lock ? 'shield:spend' :
        source.input.kind === 0n ? 'gift:redeem' : 'escrow:settle';
      const context = { reader: config.pool, expiry: Number(now + 900n), purpose: ack ? 'work:ack:v1' : `${mode}:${digest}` };
      const words = [exit ? snapshot.maturity!.root : snapshot.root, BigInt(source.nullifier), exit ? 0n : snapshot.aspRoot,
        first?.delivery.leaf ?? 0n, second?.delivery.leaf ?? 0n, withdraw ? amount : 0n,
        withdraw ? BigInt(action.recipient) : 0n, 0n, 0n, BigInt(source.input.lock ?? 0n),
        source.input.lockId ?? 0n, source.input.lock ? BigInt(index) : 0n].map(fieldToHex);
      const e = await proveLocalSpend(config, context, words, { ...source, spendingKey: keys.spendingKey,
        outputs: [first?.note ?? null, second?.note ?? null] }, funding, signal);
      if (!exit) await checkReview();
      const envelope = [e.envelopeVersion,
        proofLabelHash(e.proofSystem.id), proofLabelHash(e.proofSystem.version), proofLabelHash(e.circuit.id),
        proofLabelHash(e.circuit.version), BigInt(config.chainId), config.pool, context.reader, BigInt(context.expiry),
        context.purpose, e.contextHash, e.noteVersion, words, e.proof] as const;
      const data = receipt ? encodeFunctionData({ abi, functionName: 'acknowledge',
        args: [envelope, await keys.acknowledge(source.input.lockId!, receipt, e.contextHash)] }) :
        encodeFunctionData({ abi, functionName: 'spend', args: [envelope, messages, [funding?.lock ?? zeroAddress,
        funding?.lockId ?? 0n, funding?.amount ?? 0n, funding?.kind ?? 0n, deadline, refund]] });
      signal.throwIfAborted();
      return { to: config.pool, data };
    },
  };
}

// Until ceremony outputs are reviewed the only permitted profile is Anvil.
export async function proveLocalSpend(config: SparkPool, context: ProofContextInput, publicInputs: Hex[],
  witness: SparkWitness, funding: SparkFunding | undefined, signal: AbortSignal) {
  if (config.chainId !== 31337 || context.reader.toLowerCase() !== config.pool.toLowerCase()) throw Error('Unsupported pool.');
  return proveForReader(config, context, publicInputs, witness, funding, signal);
}

async function proveForReader(config: SparkPool, context: ProofContextInput, publicInputs: Hex[],
  witness: SparkWitness, funding: SparkFunding | undefined, signal: AbortSignal) {
  signal.throwIfAborted();
  checkSparkWitness(config, publicInputs, witness, funding);
  const circuit = { id: 'spend', version: '4-groth16-dev-2' };
  const { chainId, pool } = config;
  const digest = BigInt(proofContextHash({ ...context, chainId, pool, circuit, publicInputs }));
  const scope = sparkScope(config);
  const context0 = digest >> 128n;
  const context1 = BigInt.asUintN(128, digest);
  const [root, nullifier, aspRoot, outputLeaf0, outputLeaf1, withdrawAmount, recipient, fee, relayer,
    lock, lockId, depositLeafIndex] = publicInputs.map(BigInt);
  const binding = poseidon8([409n, scope, context0, context1, nullifier, recipient, relayer, 0n]);
  const fields = { root, nullifier, aspRoot, outputLeaf0, outputLeaf1, withdrawAmount, recipient, fee, relayer,
    lock, lockId, depositLeafIndex, scope, context0, context1, binding, fundingLock: BigInt(funding?.lock ?? 0),
    fundingLockId: funding?.lockId ?? 0n, fundingAmount: funding?.amount ?? 0n, fundingKind: funding?.kind ?? 0n };
  const notes = [witness.input, ...witness.outputs];
  const input = { ...fields, spendingKey: witness.spendingKey, index: witness.index, siblings: witness.siblings,
    aspSiblings: witness.aspSiblings ?? Array(24).fill(0n), amounts: notes.map(n => n?.amount ?? 0n),
    blindings: notes.map(n => n?.blinding ?? 0n), kinds: notes.map(n => n?.kind ?? 0n),
    owners: witness.outputs.map(n => n?.ownerKey ?? 0n) };
  const worker = new Worker('/shield/worker.js');
  const timeout = AbortSignal.timeout(240_000);
  const cancel = AbortSignal.any([signal, timeout]);
  try {
    const proof = await new Promise<Hex>((resolve, reject) => {
      const fail = () => reject(Error('Unable to verify the local Spend proof.'));
      cancel.addEventListener('abort', fail, { once: true });
      worker.onerror = fail;
      worker.onmessage = ({ data }) => {
        try {
          const { pi_a: a, pi_b: b, pi_c: c } = data.proof;
          resolve(encodeAbiParameters(parseAbiParameters('uint256[2],uint256[2][2],uint256[2]'), [
            [BigInt(a[0]), BigInt(a[1])], [[BigInt(b[0][1]), BigInt(b[0][0])], [BigInt(b[1][1]), BigInt(b[1][0])]],
            [BigInt(c[0]), BigInt(c[1])],
          ]));
        } catch { fail(); }
      };
      worker.postMessage({ input, expected: Object.values(fields), profile: 'calyx-groth16-dev@2' });
    });
    cancel.throwIfAborted();
    return createProofEnvelope({ proofSystem: { id: 'calyx-groth16-dev', version: '2' }, circuit,
      chainId, pool, context, noteVersion: 4, publicInputs, proof });
  } finally {
    worker.terminate();
  }
}
