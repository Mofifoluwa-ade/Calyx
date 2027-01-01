pragma circom 2.2.2;

include "circomlib/circuits/poseidon.circom";
include "circomlib/circuits/bitify.circom";
include "circomlib/circuits/comparators.circom";

// Work@1. The reader rebuilds the tree from confirmed work settlements
// on a trusted pool. Tree position and original pool index are independent.
template SettledWork() {
    signal input root;
    signal input scope;
    signal input minimum;
    signal input challengeHi;
    signal input challengeLo;
    signal input spendingKey;
    signal input amount;
    signal input index;
    signal input leaf;
    signal input position;
    signal input siblings[24];
    signal output response;

    component amountBits = Num2Bits(128);
    component minBits = Num2Bits(128);
    component surplus = Num2Bits(128);
    component indexBits = Num2Bits(24);
    component path = Num2Bits(24);
    amountBits.in <== amount;
    minBits.in <== minimum;
    surplus.in <== amount - minimum;
    indexBits.in <== index;
    path.in <== position;
    component keyZero = IsZero();
    keyZero.in <== spendingKey;
    keyZero.out === 0;

    component nf = Poseidon(8);
    nf.inputs <== [408, scope, leaf, index, spendingKey, 0, 0, 0];
    component entry = Poseidon(8);
    entry.inputs <== [410, scope, index, leaf, nf.out, amount, 0, 0];
    signal nodes[25];
    nodes[0] <== entry.out;
    component h[24];
    signal left[24];
    for (var i = 0; i < 24; i++) {
        left[i] <== nodes[i] + path.out[i] * (siblings[i] - nodes[i]);
        h[i] = Poseidon(8);
        h[i].inputs <== [405, i, left[i], nodes[i]+siblings[i]-left[i], 0, 0, 0, 0];
        nodes[i+1] <== h[i].out;
    }
    nodes[24] === root;
    component tag = Poseidon(8);
    tag.inputs <== [411, scope, root, minimum, challengeHi, challengeLo, spendingKey, nf.out];
    response <== tag.out;
}

component main {public [root, scope, minimum, challengeHi, challengeLo]} = SettledWork();
