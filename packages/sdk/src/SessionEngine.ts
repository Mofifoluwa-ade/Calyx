import {
  type Address,
  type Hex,
  encodePacked,
  keccak256,
  recoverAddress,
  type PrivateKeyAccount
} from 'viem';
import type { Voucher } from './types.js';

export class SessionEngine {
  /**
   * Computes the cryptographic voucher hash matching CalyxEscrow.sol getVoucherHash()
   */
  static computeVoucherHash(
    sessionId: Hex,
    cumulativeAmount: bigint,
    escrowAddress: Address,
    chainId: number,
    tip20Memo: Hex
  ): Hex {
    const innerHash = keccak256(
      encodePacked(
        ['bytes32', 'uint256', 'bytes32', 'address', 'uint256'],
        [sessionId, cumulativeAmount, keccak256(tip20Memo), escrowAddress, BigInt(chainId)]
      )
    );

    return keccak256(
      encodePacked(
        ['string', 'bytes32'],
        ['\x19Ethereum Signed Message:\n32', innerHash]
      )
    );
  }

  /**
   * Requester signs a cumulative voucher off-chain (sub-100ms signature generation)
   */
  static async signVoucher(
    account: PrivateKeyAccount,
    sessionId: Hex,
    cumulativeAmount: bigint,
    escrowAddress: Address,
    chainId: number,
    sequenceNumber: number,
    tip20Memo: Hex
  ): Promise<Voucher> {
    const hash = this.computeVoucherHash(sessionId, cumulativeAmount, escrowAddress, chainId, tip20Memo);
    // getVoucherHash already returns the final EIP-191 digest; sign it as a raw digest.
    const signature = await account.sign({ hash });

    return {
      sessionId,
      cumulativeAmount,
      signature,
      sequenceNumber,
      tip20Memo,
      timestamp: Date.now()
    };
  }

  /**
   * Off-chain verification of voucher signature without RPC calls (sub-10ms ecrecover check)
   */
  static async verifyVoucherSignature(
    voucher: Voucher,
    escrowAddress: Address,
    chainId: number,
    expectedRequester: Address,
    tip20Memo: Hex
  ): Promise<boolean> {
    const hash = this.computeVoucherHash(
      voucher.sessionId,
      voucher.cumulativeAmount,
      escrowAddress,
      chainId,
      tip20Memo
    );

    try {
      const recoveredSigner = await recoverAddress({
        hash,
        signature: voucher.signature
      });

      return recoveredSigner.toLowerCase() === expectedRequester.toLowerCase();
    } catch {
      return false;
    }
  }
}
