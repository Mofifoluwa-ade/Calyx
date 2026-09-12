import { keccak256, encodePacked, type Hex, type Address, privateKeyToAccount } from 'viem';

export interface TestExecutionResult {
  sessionId: Hex;
  taskId: string;
  testPassed: boolean;
  totalTestsRun: number;
  passedTestsCount: number;
  executionTimeMs: number;
  logsHash: Hex;
}

export class VerifierRunner {
  private verifierAccount;

  constructor(privateKey: Hex) {
    this.verifierAccount = privateKeyToAccount(privateKey);
  }

  get address(): Address {
    return this.verifierAccount.address;
  }

  /**
   * Simulates sandboxed task verification (e.g. running test suite against proposed code fix)
   */
  async executeTaskVerification(
    sessionId: Hex,
    taskId: string,
    proposedPatchDiff: string
  ): Promise<TestExecutionResult> {
    const startTime = Date.now();
    
    // Check patch criteria (e.g. contains valid assertions & code edits)
    const patchValid = proposedPatchDiff.length > 10 && proposedPatchDiff.includes('function');
    const logsContent = `Running task test runner for ${taskId}...\nPatch length: ${proposedPatchDiff.length} bytes\nResult: ${patchValid ? 'PASS' : 'FAIL'}`;
    const logsHash = keccak256(encodePacked(['string'], [logsContent]));

    return {
      sessionId,
      taskId,
      testPassed: patchValid,
      totalTestsRun: 4,
      passedTestsCount: patchValid ? 4 : 0,
      executionTimeMs: Date.now() - startTime + 42,
      logsHash
    };
  }

  /**
   * Signs the cryptographic verification proof
   */
  async signProof(result: TestExecutionResult): Promise<Hex> {
    const proofMessageHash = keccak256(
      encodePacked(
        ['bytes32', 'string', 'bool', 'bytes32', 'address'],
        [result.sessionId, result.taskId, result.testPassed, result.logsHash, this.address]
      )
    );

    return this.verifierAccount.signMessage({
      message: { raw: proofMessageHash }
    });
  }
}
