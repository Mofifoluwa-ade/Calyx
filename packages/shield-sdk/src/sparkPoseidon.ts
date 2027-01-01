import {
  POSEIDON_T9_C,
  POSEIDON_T9_M,
  POSEIDON_T9_ROUNDS,
} from './poseidonT9Constants.js';
import { type F, assertField, fadd, fmul, SPARK_FIELD } from './sparkField.js';

export const POSEIDON_T9_WIDTH = 9;
export const POSEIDON_T9_ROUND_COUNT = POSEIDON_T9_ROUNDS;
export const POSEIDON_T9_FULL_ROUNDS = 8;
export const POSEIDON_T9_PARTIAL_ROUNDS = POSEIDON_T9_ROUND_COUNT - POSEIDON_T9_FULL_ROUNDS;

const ROUND_CONSTANTS: F[] = POSEIDON_T9_C.map((value) => BigInt(value));
const MATRIX: F[][] = POSEIDON_T9_M.map((row) => row.map((value) => BigInt(value)));

export function poseidonRoundIsFull(round: number): boolean {
  return round < POSEIDON_T9_FULL_ROUNDS / 2 || round >= POSEIDON_T9_FULL_ROUNDS / 2 + POSEIDON_T9_PARTIAL_ROUNDS;
}

export function poseidonPow5(value: F): F {
  const square = fmul(value, value);
  const fourth = fmul(square, square);
  return fmul(fourth, value);
}

/** Applies one Poseidon round to the t=9 state, matching circomlib Poseidon(8). */
export function poseidonRound9(state: F[], round: number): F[] {
  if (state.length !== POSEIDON_T9_WIDTH) throw new Error('Poseidon state must have width 9.');
  if (!Number.isInteger(round) || round < 0 || round >= POSEIDON_T9_ROUND_COUNT) throw new Error('Poseidon round out of range.');
  const full = poseidonRoundIsFull(round);
  const added = state.map((value, lane) => fadd(value, ROUND_CONSTANTS[round * POSEIDON_T9_WIDTH + lane]));
  const substituted = added.map((value, lane) => (full || lane === 0 ? poseidonPow5(value) : value));
  // BigInt keeps the full dot product; reduce once per row.
  return MATRIX.map(row => {
    let sum = 0n;
    for (let i = 0; i < POSEIDON_T9_WIDTH; ++i) sum += row[i] * substituted[i];
    return sum % SPARK_FIELD;
  });
}

/** Fixed circomlib Poseidon(8), capacity 0. Callers supply a domain tag and a fixed layout. */
export function poseidon8(inputs: readonly F[]): F {
  if (inputs.length > 8) throw new Error('Poseidon8 accepts at most eight inputs.');
  for (const input of inputs) assertField(input);
  const padded = Array.from({ length: 8 }, (_, i) => inputs[i] ?? 0n);
  let state: F[] = [0n, ...padded];
  for (let round = 0; round < POSEIDON_T9_ROUND_COUNT; round += 1) state = poseidonRound9(state, round);
  return state[0];
}

export function poseidon9RoundConstants(round: number): F[] {
  return ROUND_CONSTANTS.slice(round * POSEIDON_T9_WIDTH, (round + 1) * POSEIDON_T9_WIDTH);
}

export function poseidon9Matrix(): F[][] {
  return MATRIX.map((row) => row.slice());
}
