import type { Address, Hex } from 'viem';
export declare enum SessionState {
    NONE = 0,
    OPEN = 1,
    SETTLED = 2,
    REFUNDED = 3
}
export interface SessionParams {
    sessionId: Hex;
    requester: Address;
    worker: Address;
    token: Address;
    maxDeposit: bigint;
    durationSeconds: number;
    taskHash: Hex;
}
export interface Voucher {
    sessionId: Hex;
    generation: number;
    worker: Address;
    cumulativeAmount: bigint;
    isFinal: boolean;
    signature: Hex;
    sequenceNumber: number;
    tip20Memo: Hex;
    timestamp: number;
}
export interface TaskDefinition {
    taskId: string;
    repoUrl: string;
    issueId: string;
    failingTestCommand: string;
    rewardMaxUsd: number;
    taskHash: Hex;
}
export interface VerificationProof {
    sessionId: Hex;
    verifier: Address;
    passed: boolean;
    logsHash: Hex;
    signature: Hex;
    timestamp: number;
}
