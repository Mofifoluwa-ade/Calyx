"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SessionEngine = void 0;
const viem_1 = require("viem");
class SessionEngine {
    /**
     * Computes the cryptographic voucher hash matching CalyxEscrow.sol getVoucherHash()
     */
    static computeVoucherHash(sessionId, cumulativeAmount, escrowAddress, chainId) {
        const innerHash = (0, viem_1.keccak256)((0, viem_1.encodePacked)(['bytes32', 'uint256', 'address', 'uint256'], [sessionId, cumulativeAmount, escrowAddress, BigInt(chainId)]));
        return (0, viem_1.keccak256)((0, viem_1.encodePacked)(['string', 'bytes32'], ['\x19Ethereum Signed Message:\n32', innerHash]));
    }
    /**
     * Requester signs a cumulative voucher off-chain (sub-100ms signature generation)
     */
    static async signVoucher(account, sessionId, cumulativeAmount, escrowAddress, chainId, sequenceNumber) {
        const hash = this.computeVoucherHash(sessionId, cumulativeAmount, escrowAddress, chainId);
        const signature = await account.signMessage({
            message: { raw: hash }
        });
        return {
            sessionId,
            cumulativeAmount,
            signature,
            sequenceNumber,
            timestamp: Date.now()
        };
    }
    /**
     * Off-chain verification of voucher signature without RPC calls (sub-10ms ecrecover check)
     */
    static async verifyVoucherSignature(voucher, escrowAddress, chainId, expectedRequester) {
        const hash = this.computeVoucherHash(voucher.sessionId, voucher.cumulativeAmount, escrowAddress, chainId);
        try {
            const recoveredSigner = await (0, viem_1.recoverAddress)({
                hash,
                signature: voucher.signature
            });
            return recoveredSigner.toLowerCase() === expectedRequester.toLowerCase();
        }
        catch {
            return false;
        }
    }
}
exports.SessionEngine = SessionEngine;
