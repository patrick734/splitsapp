"use client";

import type { Address } from "viem";
import { SITE } from "@/config/site";
import { BPS, pct, useWalletsInput } from "@/lib/splits";

export type Row = { wallet: string; pct: string };

export const blankRows = (n: number): Row[] => Array.from({ length: n }, () => ({ wallet: "", pct: "" }));

/** "33.33" → 3333 basis points; NaN for anything else. */
const toBps = (p: string) => (/^\d{1,3}(\.\d{1,2})?$/.test(p.trim()) ? Math.round(Number(p) * 100) : NaN);

/** Splits 100% as evenly as basis points allow; the first rows take the leftover. */
export function evenRows(rows: Row[]): Row[] {
  const n = rows.length;
  const base = Math.floor(BPS / n);
  const extra = BPS - base * n;
  return rows.map((r, i) => ({ ...r, pct: String((base + (i < extra ? 1 : 0)) / 100) }));
}

/** Checks the rows and turns them into the contract's members and shares, or says what's wrong. */
export function useMembers(rows: Row[]): { members: Address[]; shares: number[]; total: number; problem: string | null; looking: boolean } {
  const { addresses, looking } = useWalletsInput(rows.map((r) => r.wallet));
  const shares = rows.map((r) => toBps(r.pct));
  const total = shares.reduce((s, x) => s + (Number.isNaN(x) ? 0 : x), 0);
  const members = addresses.filter((a): a is Address => !!a);
  const seen = new Set<string>();
  let problem: string | null = null;
  rows.forEach((r, i) => {
    if (problem) return;
    if (!r.wallet.trim()) problem = `Row ${i + 1}: add a wallet (0x… or name.ely).`;
    else if (!addresses[i]) problem = looking ? "Looking up names…" : `Row ${i + 1}: that isn't a wallet or a known name.ely.`;
    else if (seen.has(addresses[i]!.toLowerCase())) problem = `Row ${i + 1}: that wallet is already in the split.`;
    else if (Number.isNaN(shares[i]) || shares[i] <= 0) problem = `Row ${i + 1}: give it a share above 0% (up to two decimals).`;
    if (addresses[i]) seen.add(addresses[i]!.toLowerCase());
  });
  if (!problem && rows.length > SITE.split.maxMembers) problem = `A split can have ${SITE.split.maxMembers} members at most.`;
  if (!problem && total !== BPS) problem = `The shares add up to ${pct(total)}; they need to make exactly 100%.`;
  return { members, shares, total, problem, looking };
}

/** Wallet + share rows, with add, remove and an even split. */
export function MembersEditor({ rows, setRows, total }: { rows: Row[]; setRows: (r: Row[]) => void; total: number }) {
  const set = (i: number, patch: Partial<Row>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="label">Members and shares</span>
        <span className={`num text-[12px] ${total === BPS ? "text-gold" : "text-amber"}`}>Total {pct(total)}</span>
      </div>
      {rows.map((r, i) => (
        <div key={i} className="flex gap-2">
          <input
            value={r.wallet}
            onChange={(e) => set(i, { wallet: e.target.value.trim() })}
            placeholder="0x… or name.ely"
            aria-label={`member ${i + 1}`}
            spellCheck={false}
            className="num h-10 min-w-0 flex-1 border border-line bg-panel-2 px-3 text-[12.5px] outline-none focus:border-gold/60"
          />
          <div className="flex h-10 w-24 items-center border border-line bg-panel-2 focus-within:border-gold/60">
            <input
              value={r.pct}
              onChange={(e) => set(i, { pct: e.target.value.replace(/[^0-9.]/g, "").slice(0, 6) })}
              inputMode="decimal"
              placeholder="0"
              aria-label={`share ${i + 1}`}
              className="num h-full min-w-0 flex-1 bg-transparent px-2 text-right text-[13px] outline-none"
            />
            <span className="num pr-2 text-[12px] text-muted">%</span>
          </div>
          <button type="button" onClick={() => setRows(rows.filter((_, j) => j !== i))} disabled={rows.length <= 1} className="btn h-10 px-3" aria-label={`remove ${i + 1}`}>
            ✕
          </button>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setRows([...rows, { wallet: "", pct: "" }])} disabled={rows.length >= SITE.split.maxMembers} className="btn h-8">
          + Add member
        </button>
        <button type="button" onClick={() => setRows(evenRows(rows))} className="btn h-8">
          Split evenly
        </button>
      </div>
    </div>
  );
}
