pragma circom 2.2.2;

include "circomlib/circuits/poseidon.circom";
include "circomlib/circuits/bitify.circom";
include "./merkle.circom";

// Calyx Shield Phase 0: prove ownership of one note in the pool tree and
// reveal its nullifier, without revealing which leaf it is.
//
//   ownerKey   = Poseidon(spendingKey)
//   commitment = Poseidon(token, amount, ownerKey, blinding, kind)
//   nullifier  = Poseidon(commitment, spendingKey, leafIndex)
//
// extDataHash binds the proof to data the contract checks itself (chain id,
// pool address, recipient, relayer, fee). It is only squared here so the
// constraint system cannot drop it; changing it invalidates the proof.
template Spend(depth) {
    // Public
    signal input root;
    signal input nullifierHash;
    signal input token;
    signal input amount;
    signal input extDataHash;

    // Private
    signal input spendingKey;
    signal input blinding;
    signal input kind;
    signal input leafIndex;
    signal input pathElements[depth];

    // Amounts fit in 128 bits, so sums of a few notes cannot wrap the field.
    component amountBits = Num2Bits(128);
    amountBits.in <== amount;

    component owner = Poseidon(1);
    owner.inputs[0] <== spendingKey;

    component commitment = Poseidon(5);
    commitment.inputs[0] <== token;
    commitment.inputs[1] <== amount;
    commitment.inputs[2] <== owner.out;
    commitment.inputs[3] <== blinding;
    commitment.inputs[4] <== kind;

    component index = Num2Bits(depth);
    index.in <== leafIndex;

    component tree = MerkleRoot(depth);
    tree.leaf <== commitment.out;
    for (var i = 0; i < depth; i++) {
        tree.pathElements[i] <== pathElements[i];
        tree.pathIndices[i] <== index.out[i];
    }
    root === tree.root;

    component nullifier = Poseidon(3);
    nullifier.inputs[0] <== commitment.out;
    nullifier.inputs[1] <== spendingKey;
    nullifier.inputs[2] <== leafIndex;
    nullifierHash === nullifier.out;

    signal extDataSquare;
    extDataSquare <== extDataHash * extDataHash;
}

component main {public [root, nullifierHash, token, amount, extDataHash]} = Spend(24);
