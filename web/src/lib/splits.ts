"use client";

import { formatUnits, type Address } from "viem";
import { useReadContract, useReadContracts } from "wagmi";
import { ELYSIUM, IS_LIVE, SITE } from "@/config/site";
import { elyResolverAbi, erc20Abi } from "./abis";
import { splits, ZERO } from "./coins";

export const HYPE = ZERO;
export const BPS = 10_000;

export type Split = {
  id: bigint;
  wallet: Address;
  creator: Address;
  controller: Address; // ZERO = locked
  createdAt: number;
  feeBps: number;
  name: string;
  members: { wallet: Address; share: number }[];
  /** HYPE first, then every coin it has split. */
  tokens: { token: Address; waiting: bigint; distributed: bigint }[];
};

type RawView = {
  id: bigint;
  split: {
    wallet: Address;
    creator: Address;
    controller: Address;
    createdAt: number;
    feeBps: number;
    name: string;
    members: readonly Address[];
    shares: readonly number[];
  };
  tokens: readonly Address[];
  waiting: readonly bigint[];
  distributed: readonly bigint[];
};

export const toSplit = (r: RawView): Split => ({
  id: r.id,
  wallet: r.split.wallet,
  creator: r.split.creator,
  controller: r.split.controller,
  createdAt: Number(r.split.createdAt),
  feeBps: Number(r.split.feeBps),
  name: r.split.name,
  members: r.split.members.map((wallet, i) => ({ wallet, share: Number(r.split.shares[i]) })),
  tokens: r.tokens.map((token, i) => ({ token, waiting: r.waiting[i], distributed: r.distributed[i] })),
});

export const locked = (s: Split) => s.controller === ZERO;

/** 5000 → "50%", 3333 → "33.33%". */
export const pct = (bps: number) => `${(bps / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}%`;

/** An amount in a coin's own decimals, kept short. */
export function amountText(v: bigint, decimals = 18) {
  const x = Number(formatUnits(v, decimals));
  return x.toLocaleString("en-US", { maximumFractionDigits: x >= 1000 ? 0 : x >= 1 ? 4 : 6 });
}

export function useSplits(ids: readonly bigint[]) {
  const q = useReadContract({ ...splits, functionName: "getSplits", args: [ids], query: { enabled: IS_LIVE && ids.length > 0, refetchInterval: 15_000 } });
  const list = ((q.data as readonly RawView[] | undefined) ?? []).map(toSplit);
  return { list, loading: q.isLoading && ids.length > 0 };
}

/** Splits a wallet is (or was) in, and the ones it made, newest first. */
export function useWalletIds(wallet?: Address) {
  const q = useReadContracts({
    contracts: [
      { ...splits, functionName: "splitsOf", args: [wallet ?? ZERO] },
      { ...splits, functionName: "createdBy", args: [wallet ?? ZERO] },
    ],
    query: { enabled: IS_LIVE && !!wallet, refetchInterval: 15_000 },
  });
  const ids = (i: number) => ((q.data?.[i]?.result as readonly bigint[] | undefined) ?? []).slice().reverse();
  return { member: ids(0), made: ids(1), loading: q.isLoading };
}

/** What a wallet can withdraw, per token. */
export function useOwed(wallet: Address | undefined, tokens: readonly Address[]) {
  const q = useReadContract({
    ...splits,
    functionName: "owedMany",
    args: [wallet ?? ZERO, tokens],
    query: { enabled: IS_LIVE && !!wallet && tokens.length > 0, refetchInterval: 15_000 },
  });
  const r = (q.data as readonly bigint[] | undefined) ?? [];
  return tokens.map((token, i) => ({ token, amount: r[i] ?? 0n }));
}

export type TokenMeta = { symbol: string; decimals: number };

/** Ticker and decimals for each coin (HYPE for the zero address). */
export function useTokenMeta(tokens: readonly Address[]) {
  const list = [...new Set(tokens.map((t) => t.toLowerCase()))].filter((t) => t !== HYPE) as Address[];
  const q = useReadContracts({
    allowFailure: true,
    contracts: list.flatMap((address) => [
      { address, abi: erc20Abi, functionName: "symbol" as const, chainId: ELYSIUM.id },
      { address, abi: erc20Abi, functionName: "decimals" as const, chainId: ELYSIUM.id },
    ]),
    query: { enabled: list.length > 0, staleTime: 300_000 },
  });
  return (t: Address): TokenMeta => {
    if (t === HYPE) return { symbol: "HYPE", decimals: 18 };
    const i = list.indexOf(t.toLowerCase() as Address);
    const sym = q.data?.[2 * i]?.result as string | undefined;
    const dec = q.data?.[2 * i + 1]?.result as number | undefined;
    return { symbol: sym ? `$${sym}` : `${t.slice(0, 6)}…`, decimals: dec ?? 18 };
  };
}

const ELY = /^[a-z0-9-]+\.ely$/i;
const HEX = /^0x[0-9a-fA-F]{40}$/;

/** Several wallets typed as 0x… or name.ely, resolved in one read. Undefined where it's neither. */
export function useWalletsInput(texts: readonly string[]): { addresses: (Address | undefined)[]; looking: boolean } {
  const labels = texts.map((t) => (ELY.test(t.trim()) ? t.trim().slice(0, -4).toLowerCase() : null));
  const asks = labels.filter((l): l is string => !!l);
  const q = useReadContracts({
    allowFailure: true,
    contracts: asks.map((label) => ({ address: SITE.elyNames.resolver, abi: elyResolverAbi, functionName: "resolve" as const, args: [label] as const, chainId: ELYSIUM.id })),
    query: { enabled: asks.length > 0, staleTime: 60_000 },
  });
  let k = 0;
  const addresses = texts.map((t, i) => {
    if (HEX.test(t.trim())) return t.trim() as Address;
    if (!labels[i]) return undefined;
    const r = q.data?.[k++]?.result as Address | undefined;
    return r && r !== ZERO ? r : undefined;
  });
  return { addresses, looking: q.isLoading && asks.length > 0 };
}

export function useWalletInput(text: string) {
  const { addresses, looking } = useWalletsInput([text]);
  return { address: addresses[0], looking, unknown: !!text.trim() && !looking && !addresses[0] };
}

export const textBytes = (s: string) => new TextEncoder().encode(s).length;
export const same = (a?: string, b?: string) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
