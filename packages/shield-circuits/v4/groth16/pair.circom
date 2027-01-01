pragma circom 2.2.2;
include "circomlib/circuits/poseidon.circom";
include "circomlib/circuits/comparators.circom";

// Pair@1: prove two distinct work settlements under the same spending key.
template WorkPair() {
    signal input root;
    signal input scope;
    signal input minimum;
    signal input challengeHi;
    signal input challengeLo;
    signal input spendingKey;
    signal input amount[2];
    signal input index[2];
    signal input leaf[2];
    signal input position[2];
    signal input siblings[2][24];
    signal output response;

    component keyZero = IsZero();
    keyZero.in <== spendingKey;
    keyZero.out === 0;
    component minBits = Num2Bits(129);
    component surplus = Num2Bits(129);
    minBits.in <== minimum;
    surplus.in <== amount[0] + amount[1] - minimum;
    component different = IsEqual();
    different.in <== index;
    different.out === 0;
    component ordered = LessThan(24);
    ordered.in <== position;
    ordered.out === 1;
    component bits[2];
    component idx[2];
    component path[2];
    component nf[2];
    component entry[2];
    component parent[2][24];
    signal nodes[2][25];
    signal left[2][24];
    for (var k = 0; k < 2; k++) {
        bits[k] = Num2Bits(128);
        bits[k].in <== amount[k];
        idx[k] = Num2Bits(24);
        idx[k].in <== index[k];
        path[k] = Num2Bits(24);
        path[k].in <== position[k];
        nf[k] = Poseidon(8);
        nf[k].inputs <== [408, scope, leaf[k], index[k], spendingKey, 0, 0, 0];
        entry[k] = Poseidon(8);
        entry[k].inputs <== [410, scope, index[k], leaf[k], nf[k].out, amount[k], 0, 0];
        nodes[k][0] <== entry[k].out;
        for (var i = 0; i < 24; i++) {
            left[k][i] <== nodes[k][i] + path[k].out[i] * (siblings[k][i] - nodes[k][i]);
            parent[k][i] = Poseidon(8);
            parent[k][i].inputs <== [405, i, left[k][i], nodes[k][i]+siblings[k][i]-left[k][i], 0, 0, 0, 0];
            nodes[k][i+1] <== parent[k][i].out;
        }
        nodes[k][24] === root;
    }
    component tag = Poseidon(8);
    tag.inputs <== [412, scope, root, minimum, challengeHi, challengeLo, spendingKey, 0];
    response <== tag.out;
}
component main {public [root, scope, minimum, challengeHi, challengeLo]} = WorkPair();
