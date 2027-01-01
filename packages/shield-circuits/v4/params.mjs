import { readFileSync, writeFileSync } from 'node:fs';
import { keccak256 } from 'viem';

// Consume exactly the parameters pinned by SparkPoseidon.sol.
const raw = readFileSync(new URL('../../../contracts/test/fixtures/spark-t9.hex', import.meta.url), 'utf8').trim();
if (keccak256(raw) !== '0x4d20a0264ea02f38ec4cc1caa8f7cf590491ad30a591c15d059205fd36f9e984') {
  throw new Error('Unexpected parameter digest');
}
const words = raw.slice(2).match(/.{64}/g).map(word => `0x${word}`);
const constants = Object.entries({ C: 135, M: 81, PRE: 81, S: 1071 }).map(([name, count]) =>
  `pub global ${name}: [Field; ${count}] = [\n${words.splice(0, count).join(',\n')}\n];\n`);
writeFileSync(new URL('src/params.nr', import.meta.url), constants.join('\n'));
