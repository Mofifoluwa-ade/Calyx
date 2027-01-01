pragma circom 2.2.2;

include "circomlib/circuits/poseidon.circom";
include "circomlib/circuits/bitify.circom";
include "circomlib/circuits/comparators.circom";

// LOCAL DEVELOPMENT RESEARCH ONLY.
//
// Circom port of packages/shield-circuits/v4/src/main.nr. It uses the same
// domain tags, Poseidon(8) inputs, Poseidon width 9 and public 20-field
// statement. This relation does NOT change the existing profile 4 build.
// Its development Groth16 setup is throwaway and must never be deployed.
//
// Public signal order:
//   root, nullifier, aspRoot, outputLeaf0, outputLeaf1, withdrawAmount,
//   recipient, fee, relayer, lock, lockId, depositLeafIndex,
//   scope, context0, context1, binding,
//   fundingLock, fundingLockId, fundingAmount, fundingKind
//
// Private signals:
//   spendingKey, index, siblings[24], aspSiblings[24],
//   amounts[3], blindings[3], kinds[3], owners[2]

template SparkHash() {
    signal input in[8];
    signal output out;
    component p = Poseidon(8);
    for (var i = 0; i < 8; i++) {
        p.inputs[i] <== in[i];
    }
    out <== p.out;
}

template SparkLeaf() {
    signal input scope;
    signal input amount;
    signal input owner;
    signal input blind;
    signal input kind;
    signal input lock;
    signal input id;
    signal output out;

    component commitment = SparkHash();
    commitment.in[0] <== 403;
    commitment.in[1] <== scope;
    commitment.in[2] <== amount;
    commitment.in[3] <== owner;
    commitment.in[4] <== blind;
    commitment.in[5] <== kind;
    commitment.in[6] <== lock;
    commitment.in[7] <== id;

    component commitmentZero = IsZero();
    commitmentZero.in <== commitment.out;
    commitmentZero.out === 0;

    component leafHash = SparkHash();
    leafHash.in[0] <== 404;
    leafHash.in[1] <== scope;
    leafHash.in[2] <== amount;
    leafHash.in[3] <== commitment.out;
    leafHash.in[4] <== lock;
    leafHash.in[5] <== id;
    leafHash.in[6] <== 0;
    leafHash.in[7] <== 0;

    component leafZero = IsZero();
    leafZero.in <== leafHash.out;
    leafZero.out === 0;
    out <== leafHash.out;
}

template SparkRoot(depth) {
    signal input leaf;
    signal input pathElements[depth];
    signal input pathBits[depth];
    signal output root;

    signal nodes[depth + 1];
    component h[depth];
    nodes[0] <== leaf;
    for (var i = 0; i < depth; i++) {
        pathBits[i] * (pathBits[i] - 1) === 0;
        h[i] = SparkHash();
        h[i].in[0] <== 405;
        h[i].in[1] <== i;
        h[i].in[2] <== nodes[i] + pathBits[i] * (pathElements[i] - nodes[i]);
        h[i].in[3] <== pathElements[i] + pathBits[i] * (nodes[i] - pathElements[i]);
        h[i].in[4] <== 0;
        h[i].in[5] <== 0;
        h[i].in[6] <== 0;
        h[i].in[7] <== 0;
        nodes[i + 1] <== h[i].out;
    }
    root <== nodes[depth];
}

template SpendV4() {
    // Public: 12 statement fields.
    signal input root;
    signal input nullifier;
    signal input aspRoot;
    signal input outputLeaf0;
    signal input outputLeaf1;
    signal input withdrawAmount;
    signal input recipient;
    signal input fee;
    signal input relayer;
    signal input lock;
    signal input lockId;
    signal input depositLeafIndex;

    // Public: pool scope, context hash limbs, domain binding and wrapper terms.
    signal input scope;
    signal input context0;
    signal input context1;
    signal input binding;
    signal input fundingLock;
    signal input fundingLockId;
    signal input fundingAmount;
    signal input fundingKind;

    // Private witness.
    signal input spendingKey;
    signal input index;
    signal input siblings[24];
    signal input aspSiblings[24];
    signal input amounts[3];
    signal input blindings[3];
    signal input kinds[3];
    signal input owners[2];

    // Range and field-shape checks from the Noir relation.
    component indexBits = Num2Bits(24);
    indexBits.in <== index;

    component context0Bits = Num2Bits(128);
    context0Bits.in <== context0;
    component context1Bits = Num2Bits(128);
    context1Bits.in <== context1;

    component rootBits = Num2Bits(160);
    rootBits.in <== lock;
    component recipientBits = Num2Bits(160);
    recipientBits.in <== recipient;
    component relayerBits = Num2Bits(160);
    relayerBits.in <== relayer;
    component withdrawBits = Num2Bits(128);
    withdrawBits.in <== withdrawAmount;
    component feeBits = Num2Bits(128);
    feeBits.in <== fee;
    component fundingLockBits = Num2Bits(160);
    fundingLockBits.in <== fundingLock;

    component amount0Bits = Num2Bits(128);
    amount0Bits.in <== amounts[0];
    component amount1Bits = Num2Bits(128);
    amount1Bits.in <== amounts[1];
    component amount2Bits = Num2Bits(128);
    amount2Bits.in <== amounts[2];

    // lock == 0 iff id == 0.
    component lockZero = IsZero();
    lockZero.in <== lock;
    component idZero = IsZero();
    idZero.in <== lockId;
    lockZero.out === idZero.out;

    // depositLeafIndex == lock == 0 ? 0 : index.
    depositLeafIndex === (1 - lockZero.out) * index;

    // Recipient/relayer routing.
    component withdrawZero = IsZero();
    withdrawZero.in <== withdrawAmount;
    component recipientZero = IsZero();
    recipientZero.in <== recipient;
    withdrawZero.out === recipientZero.out;
    component feeZero = IsZero();
    feeZero.in <== fee;
    component relayerZero = IsZero();
    relayerZero.in <== relayer;
    feeZero.out === relayerZero.out;
    withdrawZero.out * (1 - feeZero.out) === 0;

    // Value conservation.
    amounts[0] === amounts[1] + amounts[2] + withdrawAmount + fee;

    component amount0Zero = IsZero();
    amount0Zero.in <== amounts[0];
    amount0Zero.out === 0;

    component spendingKeyZero = IsZero();
    spendingKeyZero.in <== spendingKey;
    spendingKeyZero.out === 0;

    component blinding0Zero = IsZero();
    blinding0Zero.in <== blindings[0];
    blinding0Zero.out === 0;

    // owner = H(402, scope, spendingKey, 0...).
    component ownerHash = SparkHash();
    ownerHash.in[0] <== 402;
    ownerHash.in[1] <== scope;
    ownerHash.in[2] <== spendingKey;
    ownerHash.in[3] <== 0;
    ownerHash.in[4] <== 0;
    ownerHash.in[5] <== 0;
    ownerHash.in[6] <== 0;
    ownerHash.in[7] <== 0;
    component ownerZero = IsZero();
    ownerZero.in <== ownerHash.out;
    ownerZero.out === 0;

    // Input note leaf.
    component inputLeaf = SparkLeaf();
    inputLeaf.scope <== scope;
    inputLeaf.amount <== amounts[0];
    inputLeaf.owner <== ownerHash.out;
    inputLeaf.blind <== blindings[0];
    inputLeaf.kind <== kinds[0];
    inputLeaf.lock <== lock;
    inputLeaf.id <== lockId;

    // Nullifier.
    component nullifierHash = SparkHash();
    nullifierHash.in[0] <== 408;
    nullifierHash.in[1] <== scope;
    nullifierHash.in[2] <== inputLeaf.out;
    nullifierHash.in[3] <== index;
    nullifierHash.in[4] <== spendingKey;
    nullifierHash.in[5] <== 0;
    nullifierHash.in[6] <== 0;
    nullifierHash.in[7] <== 0;
    component nullifierZero = IsZero();
    nullifierZero.in <== nullifier;
    nullifierZero.out === 0;
    nullifier === nullifierHash.out;

    // Mature and ASP membership leaves.
    component matureLeaf = SparkHash();
    matureLeaf.in[0] <== 407;
    matureLeaf.in[1] <== index;
    matureLeaf.in[2] <== inputLeaf.out;
    matureLeaf.in[3] <== 0;
    matureLeaf.in[4] <== 0;
    matureLeaf.in[5] <== 0;
    matureLeaf.in[6] <== 0;
    matureLeaf.in[7] <== 0;

    component aspLeaf = SparkHash();
    aspLeaf.in[0] <== 406;
    aspLeaf.in[1] <== index;
    aspLeaf.in[2] <== inputLeaf.out;
    aspLeaf.in[3] <== 0;
    aspLeaf.in[4] <== 0;
    aspLeaf.in[5] <== 0;
    aspLeaf.in[6] <== 0;
    aspLeaf.in[7] <== 0;

    // mature = (aspRoot == 0). A mature exit must withdraw.
    component mature = IsZero();
    mature.in <== aspRoot;
    mature.out * withdrawZero.out === 0;

    signal baseLeaf;
    baseLeaf <== inputLeaf.out + mature.out * (matureLeaf.out - inputLeaf.out);

    component poolRoot = SparkRoot(24);
    poolRoot.leaf <== baseLeaf;
    for (var i = 0; i < 24; i++) {
        poolRoot.pathElements[i] <== siblings[i];
        poolRoot.pathBits[i] <== indexBits.out[i];
    }
    component rootZero = IsZero();
    rootZero.in <== root;
    rootZero.out === 0;
    root === poolRoot.root;

    component aspRootCalc = SparkRoot(24);
    aspRootCalc.leaf <== aspLeaf.out;
    for (var i = 0; i < 24; i++) {
        aspRootCalc.pathElements[i] <== aspSiblings[i];
        aspRootCalc.pathBits[i] <== indexBits.out[i];
    }
    // mature OR (aspRootCalc == aspRoot).
    (1 - mature.out) * (aspRootCalc.root - aspRoot) === 0;
    // Not mature OR every ASP sibling is zero.
    for (var i = 0; i < 24; i++) {
        mature.out * aspSiblings[i] === 0;
    }

    // Duplicate output rejection: outputLeaf0 == 0 OR outputLeaf0 != outputLeaf1.
    component output0Zero = IsZero();
    output0Zero.in <== outputLeaf0;
    component outputsEqual = IsZero();
    outputsEqual.in <== outputLeaf0 - outputLeaf1;
    (1 - output0Zero.out) * outputsEqual.out === 0;

    // Wrapper funding terms.
    component fundingLockZero = IsZero();
    fundingLockZero.in <== fundingLock;
    signal registering;
    registering <== 1 - fundingLockZero.out;
    component fundingIdZero = IsZero();
    fundingIdZero.in <== fundingLockId;
    fundingLockZero.out === fundingIdZero.out;

    // !registering OR (lock == 0 && !mature && withdraw == 0 && amounts[1] != 0).
    registering * lock === 0;
    registering * mature.out === 0;
    registering * withdrawAmount === 0;
    component amount1Zero = IsZero();
    amount1Zero.in <== amounts[1];
    registering * amount1Zero.out === 0;

    fundingAmount === registering * amounts[1];
    fundingKind === registering * kinds[1];

    // Output notes.
    signal outputLocks[2];
    signal outputIds[2];
    outputLocks[0] <== fundingLock;
    outputLocks[1] <== 0;
    outputIds[0] <== fundingLockId;
    outputIds[1] <== 0;

    signal expectedOutputs[2];
    component outputAmountZero[2];
    component outputOwnerZero[2];
    component outputBlindZero[2];
    component outputLeaf[2];
    signal kindProduct[2];
    for (var i = 0; i < 2; i++) {
        // New outputs use only the defined kinds. Keep older inputs spendable.
        kindProduct[i] <== kinds[i + 1] * (kinds[i + 1] - 1);
        kindProduct[i] * (kinds[i + 1] - 2) === 0;
        outputAmountZero[i] = IsZero();
        outputAmountZero[i].in <== amounts[i + 1];

        outputOwnerZero[i] = IsZero();
        outputOwnerZero[i].in <== owners[i];
        outputOwnerZero[i].out === outputAmountZero[i].out;

        outputBlindZero[i] = IsZero();
        outputBlindZero[i].in <== blindings[i + 1];
        outputBlindZero[i].out === outputAmountZero[i].out;

        // present OR kind == 0.
        outputAmountZero[i].out * kinds[i + 1] === 0;

        outputLeaf[i] = SparkLeaf();
        outputLeaf[i].scope <== scope;
        outputLeaf[i].amount <== amounts[i + 1];
        outputLeaf[i].owner <== owners[i];
        outputLeaf[i].blind <== blindings[i + 1];
        outputLeaf[i].kind <== kinds[i + 1];
        outputLeaf[i].lock <== outputLocks[i];
        outputLeaf[i].id <== outputIds[i];

        expectedOutputs[i] <== (1 - outputAmountZero[i].out) * outputLeaf[i].out;
    }
    outputLeaf0 === expectedOutputs[0];
    outputLeaf1 === expectedOutputs[1];

    // Context binding.
    component bindingHash = SparkHash();
    bindingHash.in[0] <== 409;
    bindingHash.in[1] <== scope;
    bindingHash.in[2] <== context0;
    bindingHash.in[3] <== context1;
    bindingHash.in[4] <== nullifier;
    bindingHash.in[5] <== recipient;
    bindingHash.in[6] <== relayer;
    bindingHash.in[7] <== 0;
    binding === bindingHash.out;
}

component main {
    public [
        root,
        nullifier,
        aspRoot,
        outputLeaf0,
        outputLeaf1,
        withdrawAmount,
        recipient,
        fee,
        relayer,
        lock,
        lockId,
        depositLeafIndex,
        scope,
        context0,
        context1,
        binding,
        fundingLock,
        fundingLockId,
        fundingAmount,
        fundingKind
    ]
} = SpendV4();
