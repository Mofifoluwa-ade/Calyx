import { isAddress, isHex, type Address, type Hex } from 'viem';

/**
 * Requester-signed settlement voucher handoff.
 *
 * The requester signs the EIP-712 Voucher off-chain. The voucher is then
 * transported to the assigned worker (for example in the URL fragment of a
 * session page, which stays in the browser and is not sent to servers). The
 * worker signs the separate SettleAuthorization and the relayer submits
 * settleSessionBySig, which credits the worker's escrow balance.
 *
 * Treat a full-budget voucher as private. The escrow also lets anyone holding
 * one call settleSession, which can only pay the assigned worker but transfers
 * straight to its address. Only the worker can cash a smaller voucher.
 */
export interface SettlementVoucher {
  version: 1;
  chainId: number;
  escrow: Address;
  sessionId: Hex;
  generation: number;
  worker: Address;
  cumulativeAmount: string;
  isFinal: boolean;
  memo: Hex;
  signature: Hex;
}

export function encodeSettlementVoucher(voucher: SettlementVoucher): string {
  const json = JSON.stringify(voucher);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeSettlementVoucher(encoded: string): SettlementVoucher | null {
  try {
    const padded = encoded.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (encoded.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const raw = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
    if (raw.version !== 1) return null;
    if (typeof raw.chainId !== 'number' || !Number.isSafeInteger(raw.chainId)) return null;
    if (typeof raw.generation !== 'number' || !Number.isSafeInteger(raw.generation)) return null;
    if (!isAddress(String(raw.escrow), { strict: false })) return null;
    if (!isAddress(String(raw.worker), { strict: false })) return null;
    if (!isHex(String(raw.sessionId)) || String(raw.sessionId).length !== 66) return null;
    if (!isHex(String(raw.signature))) return null;
    if (!isHex(String(raw.memo))) return null;
    if (typeof raw.cumulativeAmount !== 'string' || !/^\d+$/.test(raw.cumulativeAmount)) return null;
    if (typeof raw.isFinal !== 'boolean') return null;
    return {
      version: 1,
      chainId: raw.chainId,
      escrow: raw.escrow as Address,
      sessionId: raw.sessionId as Hex,
      generation: raw.generation,
      worker: raw.worker as Address,
      cumulativeAmount: raw.cumulativeAmount,
      isFinal: raw.isFinal,
      memo: raw.memo as Hex,
      signature: raw.signature as Hex,
    };
  } catch {
    return null;
  }
}

export function voucherFromLocationHash(hash: string): SettlementVoucher | null {
  const value = hash.startsWith('#') ? hash.slice(1) : hash;
  const params = new URLSearchParams(value);
  const encoded = params.get('voucher');
  return encoded ? decodeSettlementVoucher(encoded) : null;
}

export function settlementVoucherLink(origin: string, sessionId: Hex, chainId: number, voucher: SettlementVoucher): string {
  return `${origin}/app/work/${sessionId}?chain=${chainId}#voucher=${encodeSettlementVoucher(voucher)}`;
}
