import { wtns } from 'snarkjs';
import assert from 'node:assert/strict';
import { circomInput } from './input.mjs';

export function calculator(wasm) {
  return async (label, fields, witness, valid) => {
    const calculate = () => wtns.calculate(circomInput(fields, witness), wasm, { type: 'mem' });
    if (valid) await calculate();
    else await assert.rejects(calculate, /assert|constraint|Error in template/i);
    console.log(`${label}: ${valid ? 'accepted' : 'rejected'}`);
  };
}
