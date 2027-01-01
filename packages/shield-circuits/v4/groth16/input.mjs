export function circomInput(fields, witness) {
  const statement = fields.statement;
  const notes = [witness.input, ...witness.outputs];
  return {
    root: statement[0], nullifier: statement[1], aspRoot: statement[2],
    outputLeaf0: statement[3], outputLeaf1: statement[4],
    withdrawAmount: statement[5], recipient: statement[6], fee: statement[7],
    relayer: statement[8], lock: statement[9], lockId: statement[10],
    depositLeafIndex: statement[11], scope: fields.scope,
    context0: fields.context[0], context1: fields.context[1], binding: fields.binding,
    fundingLock: fields.funding[0], fundingLockId: fields.funding[1],
    fundingAmount: fields.funding[2], fundingKind: fields.funding[3],
    spendingKey: witness.spendingKey, index: witness.index,
    siblings: witness.siblings, aspSiblings: witness.aspSiblings ?? Array(24).fill(0n),
    amounts: notes.map(n => n?.amount ?? 0n),
    blindings: notes.map(n => n?.blinding ?? 0n),
    kinds: notes.map(n => n?.kind ?? 0n),
    owners: witness.outputs.map(n => n?.ownerKey ?? 0n),
  };
}
