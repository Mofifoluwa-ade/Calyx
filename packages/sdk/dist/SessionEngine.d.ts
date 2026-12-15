import { type Address, type Hex, type PrivateKeyAccount } from 'viem';
import type { Voucher } from './types.js';
export declare const VOUCHER_TYPES: {
    readonly Voucher: readonly [{
        readonly name: "sessionId";
        readonly type: "bytes32";
    }, {
        readonly name: "generation";
        readonly type: "uint32";
    }, {
        readonly name: "worker";
        readonly type: "address";
    }, {
        readonly name: "cumulativeAmount";
        readonly type: "uint256";
    }, {
        readonly name: "isFinal";
        readonly type: "bool";
    }, {
        readonly name: "memoHash";
        readonly type: "bytes32";
    }];
};
export interface VoucherParams {
    sessionId: Hex;
    /** Session generation; increments when a sessionId is reused. */
    generation: number;
    /** Worker the voucher pays. Settlement reverts for any other worker. */
    worker: Address;
    cumulativeAmount: bigint;
    /** True closes the session and refunds the unused remainder. */
    isFinal: boolean;
    escrowAddress: Address;
    chainId: number;
    tip20Memo: Hex;
}
export declare class SessionEngine {
    /** EIP-712 voucher digest matching CalyxEscrow.getVoucherHash(). */
    static computeVoucherHash(params: VoucherParams): Hex;
    /** Requester signs a cumulative voucher off-chain (EIP-712 typed data). */
    static signVoucher(account: PrivateKeyAccount, params: VoucherParams & {
        sequenceNumber: number;
    }): Promise<Voucher>;
    /** Off-chain EOA verification. Contract requesters verify via EIP-1271 on-chain. */
    static verifyVoucherSignature(voucher: Voucher, escrowAddress: Address, chainId: number, expectedRequester: Address): Promise<boolean>;
}
