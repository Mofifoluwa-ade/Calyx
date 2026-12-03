"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SessionEngine = void 0;
const viem_1 = require("viem");
class SessionEngine {
    static computeVoucherHash(sessionId, cumulativeAmount, escrowAddress, chainId, tip20Memo) {
        const innerHash = (0, viem_1.keccak256)((0, viem_1.encodePacked)(['bytes32', 'uint256', 'bytes32', 'address', 'uint256'], [sessionId, cumulativeAmount, (0, viem_1.keccak256)(tip20Memo), escrowAddress, BigInt(chainId)]));
        return (0, viem_1.keccak256)((0, viem_1.encodePacked)(['string', 'bytes32'], ['\\x19Ethereum Signed Message:\\n32', innerHash]));
    }
    static async signVoucher(account, sessionId, cumulativeAmount, escrowAddress, chainId, sequenceNumber, tip20Memo) {
        const hash = this.computeVoucherHash(sessionId, cumulativeAmount, escrowAddress, chainId, tip20Memo);
        const signature = await account.sign({ hash });
        return { sessionId, cumulativeAmount, signature, sequenceNumber, tip20Memo, timestamp: Date.now() };
    }
    static async verifyVoucherSignature(voucher, escrowAddress, chainId, expectedRequester, tip20Memo) {
        const hash = this.computeVoucherHash(voucher.sessionId, voucher.cumulativeAmount, escrowAddress, chainId, tip20Memo);
        try {
            const recoveredSigner = await (0, viem_1.recoverAddress)({ hash, signature: voucher.signature });
            return recoveredSigner.toLowerCase() === expectedRequester.toLowerCase();
        } catch {
            return false;
        }
    }
}
exports.SessionEngine = SessionEngine;
