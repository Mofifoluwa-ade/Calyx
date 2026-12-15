import {
  type Address,
  type Hex,
  hashTypedData,
  keccak256,
  recoverAddress,
  type PrivateKeyAccount
} from 'viem';
import type { Voucher } from './types.js';

export const VOUCHER_TYPES = {
  Voucher: [
    { name: 'sessionId', type: 'bytes32' },
    { name: 'generation', type: 'uint32' },
    { name: 'worker', type: 'address' },
    { name: 'cumulativeAmount', type: 'uint256' },
    { name: 'isFinal', type: 'bool' },
    { name: 'memoHash', type: 'bytes32' }
  ]
} as const;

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

function voucherTypedData(params: VoucherParams) {
  return {
    domain: {
      name: 'CalyxEscrow',
      version: '1',
      chainId: params.chainId,
      verifyingContract: params.escrowAddress
    },
    types: VOUCHER_TYPES,
    primaryType: 'Voucher' as const,
    message: {
      sessionId: params.sessionId,
      generation: params.generation,
      worker: params.worker,
      cumulativeAmount: params.cumulativeAmount,
      isFinal: params.isFinal,
      memoHash: keccak256(params.tip20Memo)
    }
  };
}

export class SessionEngine {
  /** EIP-712 voucher digest matching CalyxEscrow.getVoucherHash(). */
  static computeVoucherHash(params: VoucherParams): Hex {
    return hashTypedData(voucherTypedData(params));
  }

  /** Requester signs a cumulative voucher off-chain (EIP-712 typed data). */
  static async signVoucher(
    account: PrivateKeyAccount,
    params: VoucherParams & { sequenceNumber: number }
  ): Promise<Voucher> {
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
  static async verifyVoucherSignature(
    voucher: Voucher,
    escrowAddress: Address,
    chainId: number,
    expectedRequester: Address
  ): Promise<boolean> {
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
      const recovered = await recoverAddress({ hash, signature: voucher.signature });
      return recovered.toLowerCase() === expectedRequester.toLowerCase();
    } catch {
      return false;
    }
  }
}
