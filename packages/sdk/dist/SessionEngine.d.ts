import { type Address, type Hex, type PrivateKeyAccount } from 'viem';
import type { Voucher } from './types.js';
export declare class SessionEngine {
    /**
     * Computes the cryptographic voucher hash matching CalyxEscrow.sol getVoucherHash()
     */
    static computeVoucherHash(sessionId: Hex, cumulativeAmount: bigint, escrowAddress: Address, chainId: number): Hex;
    /**
     * Requester signs a cumulative voucher off-chain (sub-100ms signature generation)
     */
    static signVoucher(account: PrivateKeyAccount, sessionId: Hex, cumulativeAmount: bigint, escrowAddress: Address, chainId: number, sequenceNumber: number): Promise<Voucher>;
    /**
     * Off-chain verification of voucher signature without RPC calls (sub-10ms ecrecover check)
     */
    static verifyVoucherSignature(voucher: Voucher, escrowAddress: Address, chainId: number, expectedRequester: Address): Promise<boolean>;
}
