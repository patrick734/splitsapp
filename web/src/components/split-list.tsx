"use client";

import Link from "next/link";
import type { Address } from "viem";
import { useAccount, useReadContract } from "wagmi";
import { IS_LIVE, SITE } from "@/config/site";
import { lastIds, splits, useNames } from "@/lib/coins";
import { short } from "@/lib/format";
import { amountText, locked, pct, same, useOwed, useSplits, useTokenMeta, useWalletIds, type Split } from "@/lib/splits";
import { Note, useSend } from "./send";
import { Section } from "./ui";

/** Splits as rows: name, members, what's waiting, and the viewer's share if any. */
function SplitRows({ list, empty, me }: { list: Split[]; empty: string; me?: Address }) {
  const names = useNames(list.map((s) => s.creator));
  if (!list.length) return <p className="text-[13px] text-muted">{empty}</p>;
  return (
    <div className="divide-y divide-line border border-line">
      {list.map((s) => {
        const mine = s.members.find((m) => same(m.wallet, me));
        return (
          <Link key={s.id.toString()} href={`/split/${s.id}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-3.5 py-3 hover:bg-panel-2">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] text-text">
                <span className="num text-[12px] text-dim">#{s.id.toString()} </span>
                {s.name}
              </span>
              <span className="num block text-[11.5px] text-muted">
                {s.members.length} member{s.members.length === 1 ? "" : "s"} · by {names(s.creator) ?? short(s.creator)} · {locked(s) ? "locked" : "changeable"}
                {s.tokens[0].distributed > 0n ? ` · ${amountText(s.tokens[0].distributed)} HYPE paid out` : ""}
              </span>
            </span>
            <span className="flex items-center gap-2">
              {s.tokens[0].waiting > 0n && <span className="num text-[12px] text-gold">{amountText(s.tokens[0].waiting)} HYPE waiting</span>}
              {mine && <span className="chip border-gold/60 text-gold">you · {pct(mine.share)}</span>}
            </span>
          </Link>
        );
      })}
    </div>
  );
}

/** The newest splits anyone made. */
export function Newest({ index }: { index: string }) {
  const count = useReadContract({ ...splits, functionName: "splitCount", query: { enabled: IS_LIVE, refetchInterval: 30_000 } }).data as bigint | undefined;
  const { list, loading } = useSplits(lastIds(count, SITE.splitsShown));
  return (
    <Section id="splits" index={index} title="Newest splits">
      {!IS_LIVE ? (
        <p className="text-[13px] text-muted">Splits appear here once the contract is live.</p>
      ) : loading ? (
        <p className="text-[13px] text-muted">Loading…</p>
      ) : (
        <SplitRows list={list} empty="No splits yet. Make the first one." />
      )}
    </Section>
  );
}

/** What the connected wallet can withdraw, the splits it's in, and the ones it made. */
export function Mine({ index }: { index: string }) {
  const { address } = useAccount();
  const ids = useWalletIds(address);
  const all = [...new Set([...ids.member, ...ids.made].map(String))].map(BigInt);
  const { list } = useSplits(all);
  const inNow = list.filter((s) => s.members.some((m) => same(m.wallet, address)));
  const madeOnly = list.filter((s) => same(s.creator, address) && !inNow.includes(s));
  const off = !IS_LIVE ? "This fills in once the contract is live." : !address ? "Connect your wallet to see them." : null;
  return (
    <Section id="mine" index={index} title="Your splits" right={address && IS_LIVE ? <WithdrawAll me={address} list={list.filter((x) => ids.member.includes(x.id))} /> : undefined}>
      {off ? (
        <p className="text-[13px] text-muted">{off}</p>
      ) : (
        <div className="space-y-4">
          <SplitRows list={inNow} empty="You're not in any split yet." me={address} />
          {madeOnly.length > 0 && (
            <div>
              <span className="label mb-2 block">Splits you made (you&apos;re not a member)</span>
              <SplitRows list={madeOnly} empty="None." />
            </div>
          )}
        </div>
      )}
    </Section>
  );
}

/** One button for everything the wallet is owed, across every coin paid by the splits it is or was in. */
function WithdrawAll({ me, list }: { me: Address; list: Split[] }) {
  const tokens = [...new Set(list.flatMap((s) => s.tokens.map((t) => t.token.toLowerCase())))] as Address[];
  const owed = useOwed(me, tokens).filter((o) => o.amount > 0n);
  const meta = useTokenMeta(owed.map((o) => o.token));
  const { busy, msg, run } = useSend();
  if (!owed.length && !msg) return null;
  return (
    <span className="flex flex-wrap items-center gap-3">
      <Note msg={msg} />
      {owed.length > 0 && (
        <button
          type="button"
          onClick={() => void run((w) => w({ ...splits, functionName: "withdraw", args: [me, owed.map((o) => o.token)] }), "Sent to your wallet.")}
          disabled={!!busy}
          className="btn btn-gold h-9"
        >
          {busy ?? `Withdraw ${owed.map((o) => `${amountText(o.amount, meta(o.token).decimals)} ${meta(o.token).symbol}`).join(" + ")}`}
        </button>
      )}
    </span>
  );
}

/** Any wallet's splits. */
export function WalletSplits({ wallet }: { wallet: Address }) {
  const ids = useWalletIds(wallet);
  const all = [...new Set([...ids.member, ...ids.made].map(String))].map(BigInt);
  const { list, loading } = useSplits(all);
  if (!IS_LIVE) return <p className="panel p-5 text-[14px] text-soft">Splits appear here once the contract is live.</p>;
  if (ids.loading || loading) return <p className="panel p-5 text-[14px] text-muted">Loading…</p>;
  const inNow = list.filter((s) => s.members.some((m) => same(m.wallet, wallet)));
  return (
    <div className="space-y-4">
      <Section id="in" index="01" title="Splits it's in">
        <SplitRows list={inNow} empty="None." me={wallet} />
      </Section>
      <Section id="made" index="02" title="Splits it made">
        <SplitRows list={list.filter((s) => same(s.creator, wallet))} empty="None." />
      </Section>
    </div>
  );
}
