"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SessionEngine = exports.VOUCHER_TYPES = void 0;
const viem_1 = require("viem");
exports.VOUCHER_TYPES = {
    Voucher: [
        { name: 'sessionId', type: 'bytes32' },
        { name: 'generation', type: 'uint32' },
        { name: 'worker', type: 'address' },
        { name: 'cumulativeAmount', type: 'uint256' },
        { name: 'isFinal', type: 'bool' },
        { name: 'memoHash', type: 'bytes32' }
    ]
};
function voucherTypedData(params) {
    return {
        domain: {
            name: 'CalyxEscrow',
            version: '1',
            chainId: params.chainId,
            verifyingContract: params.escrowAddress
        },
        types: exports.VOUCHER_TYPES,
        primaryType: 'Voucher',
        message: {
            sessionId: params.sessionId,
            generation: params.generation,
            worker: params.worker,
            cumulativeAmount: params.cumulativeAmount,
            isFinal: params.isFinal,
            memoHash: (0, viem_1.keccak256)(params.tip20Memo)
        }
    };
}
class SessionEngine {
    /** EIP-712 voucher digest matching CalyxEscrow.getVoucherHash(). */
    static computeVoucherHash(params) {
        return (0, viem_1.hashTypedData)(voucherTypedData(params));
    }
    /** Requester signs a cumulative voucher off-chain (EIP-712 typed data). */
    static async signVoucher(account, params) {
        const signature = await account.signTypedData(voucherTypedData(params));
        return {
            sessionId: params.sessionId,
            generation: params.generation,
            worker: params.worker,
            cumulativeAmount: params.cumulativeAmount,
            isFinal: params.isFinal,
            signature,
            sequenceNumber: params.sequenceNumber,
            tip20Memo: params.tip20Memo,
            timestamp: Date.now()
        };
    }
    /** Off-chain EOA verification. Contract requesters verify via EIP-1271 on-chain. */
    static async verifyVoucherSignature(voucher, escrowAddress, chainId, expectedRequester) {
        const hash = this.computeVoucherHash({
            sessionId: voucher.sessionId,
            generation: voucher.generation,
            worker: voucher.worker,
            cumulativeAmount: voucher.cumulativeAmount,
            isFinal: voucher.isFinal,
            escrowAddress,
            chainId,
            tip20Memo: voucher.tip20Memo
        });
        try {
            const recovered = await (0, viem_1.recoverAddress)({ hash, signature: voucher.signature });
            return recovered.toLowerCase() === expectedRequester.toLowerCase();
        }
        catch {
            return false;
        }
    }
}
exports.SessionEngine = SessionEngine;
