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
    chainId: number
  ): Hex {
    const innerHash = keccak256(
      encodePacked(
        ['bytes32', 'uint256', 'address', 'uint256'],
        [sessionId, cumulativeAmount, escrowAddress, BigInt(chainId)]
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
    sequenceNumber: number
  ): Promise<Voucher> {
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
  static async verifyVoucherSignature(
    voucher: Voucher,
    escrowAddress: Address,
    chainId: number,
    expectedRequester: Address
  ): Promise<boolean> {
    const hash = this.computeVoucherHash(
      voucher.sessionId,
      voucher.cumulativeAmount,
      escrowAddress,
      chainId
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
