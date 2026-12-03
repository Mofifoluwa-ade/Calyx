import { type Address, type Hex, type PrivateKeyAccount } from 'viem';
import type { Voucher } from './types.js';
export declare class SessionEngine {
    static computeVoucherHash(sessionId: Hex, cumulativeAmount: bigint, escrowAddress: Address, chainId: number, tip20Memo: Hex): Hex;
    static signVoucher(account: PrivateKeyAccount, sessionId: Hex, cumulativeAmount: bigint, escrowAddress: Address, chainId: number, sequenceNumber: number, tip20Memo: Hex): Promise<Voucher>;
    static verifyVoucherSignature(voucher: Voucher, escrowAddress: Address, chainId: number, expectedRequester: Address, tip20Memo: Hex): Promise<boolean>;
}
