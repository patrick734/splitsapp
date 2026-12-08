"use client";

import Link from "next/link";
import { useState } from "react";
import { isAddress, type Address } from "viem";
import { useAccount, useReadContract } from "wagmi";
import { IS_LIVE, SITE } from "@/config/site";
import { erc20Abi } from "@/lib/abis";
import { explorerAddress } from "@/lib/chain";
import { splits, useNames, ZERO } from "@/lib/coins";
import { short } from "@/lib/format";
import { HYPE, amountText, locked, pct, same, textBytes, toSplit, useOwed, useTokenMeta, useWalletInput, type Split } from "@/lib/splits";
import { MembersEditor, useMembers, type Row } from "./members-editor";
import { Note, dateText, useSend } from "./send";

/** One split: its address, what's waiting there, its members, and what each viewer can do. */
export function SplitView({ id }: { id: bigint }) {
  const { address } = useAccount();
  const q = useReadContract({ ...splits, functionName: "getSplit", args: [id], query: { enabled: IS_LIVE, refetchInterval: 15_000 } });
  const s = q.data ? toSplit(q.data as Parameters<typeof toSplit>[0]) : undefined;
  const names = useNames(s ? [s.creator, s.controller, ...s.members.map((m) => m.wallet)] : []);
  const meta = useTokenMeta(s ? s.tokens.map((t) => t.token) : []);
  // Lives here so its message stays on screen after handing over or locking removes the controller's box.
  const hand = useSend();
  if (!IS_LIVE) return <p className="panel p-5 text-[14px] text-soft">Splits appear here once the contract is live.</p>;
  if (q.isLoading) return <p className="panel p-5 text-[14px] text-muted">Loading split #{id.toString()}…</p>;
  if (!s) return <p className="panel p-5 text-[14px] text-soft">There&apos;s no split #{id.toString()}.</p>;
  const who = (w: Address) => (names(w) ?? short(w)) + (same(w, address) ? " (you)" : "");
  const mine = s.members.find((m) => same(m.wallet, address));
  const hype = s.tokens[0];

  return (
    <div className="space-y-4">
      <div className="panel p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="label">Split #{s.id.toString()}</span>
            <h1 className="mt-1 break-words text-[24px] font-semibold tracking-tight sm:text-[32px]">{s.name}</h1>
            <p className="num mt-1 text-[12px] text-muted">
              made by{" "}
              <Link href={`/wallet/${s.creator}`} className="text-soft hover:text-sea">
                {who(s.creator)}
              </Link>{" "}
              · {dateText(s.createdAt)}
            </p>
          </div>
          <span className={`chip ${locked(s) ? "border-gold/60 text-gold" : "border-amber/50 text-amber"}`}>
            <span className="dot !h-1.5 !w-1.5" />
            {locked(s) ? "Locked: shares can't change" : `Changeable by ${who(s.controller)}`}
          </span>
        </div>
        <AddressBox wallet={s.wallet} />
        <div className="mt-4 grid grid-cols-2 gap-2 border-t border-line pt-4 sm:grid-cols-4">
          <Fact label="Members" value={String(s.members.length)} />
          <Fact label="Waiting to split" value={`${amountText(hype.waiting)} HYPE`} accent />
          <Fact label="HYPE paid out" value={`${amountText(hype.distributed)} HYPE`} />
          <Fact label="Fee" value={`${s.feeBps / 100}% of HYPE · 0 on coins`} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_420px]">
        <div className="space-y-4">
          <Balances s={s} meta={meta} />
          <div className="panel space-y-3 p-4 sm:p-5">
            <span className="label block">Members</span>
            <div className="divide-y divide-line border border-line">
              {s.members.map((m) => (
                <div key={m.wallet} className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                  <Link href={`/wallet/${m.wallet}`} className="num min-w-0 truncate text-[12.5px] text-soft hover:text-sea">
                    {who(m.wallet)}
                  </Link>
                  <span className="num text-[13px] text-gold">{pct(m.share)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="space-y-4">
          {address && <YouBox s={s} share={mine?.share} meta={meta} />}
          {!locked(s) && same(address, s.controller) ? (
            <ControllerBox s={s} hand={hand} />
          ) : (
            hand.msg && (
              <div className="panel p-4 sm:p-5">
                <Note msg={hand.msg} />
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
}

function Fact({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="min-w-0 border border-line bg-panel-2 px-3 py-2.5">
      <span className="label block truncate">{label}</span>
      <span className={`num mt-1 block truncate text-[14px] ${accent ? "text-gold" : "text-soft"}`}>{value}</span>
    </div>
  );
}

/** The split's own address, to copy and pay into. */
function AddressBox({ wallet }: { wallet: Address }) {
  const [copied, setCopied] = useState(false);
  const copy = () =>
    navigator.clipboard
      .writeText(wallet)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      })
      .catch(() => {});
  return (
    <div className="mt-4 border border-gold/40 bg-panel-2 px-3.5 py-3">
      <span className="label block">The split&apos;s address</span>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-2">
        <a href={explorerAddress(wallet)} target="_blank" rel="noreferrer" className="num break-all text-[14px] text-text hover:text-sea sm:text-[16px]">
          {wallet}
        </a>
        <button type="button" onClick={() => void copy()} className="btn h-8">
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
        Send HYPE or any coin to this address <b className="text-soft">on Elysium</b>, or use it wherever you&apos;d give one wallet. It&apos;s split by the shares when anyone
        presses Split. On any other network this address is empty and nobody can get money out of it.
      </p>
    </div>
  );
}

/** What's waiting at the split's address and what it has paid out, per coin, with a button to split each. */
function Balances({ s, meta }: { s: Split; meta: ReturnType<typeof useTokenMeta> }) {
  const { busy, msg, run } = useSend();
  const [coin, setCoin] = useState("");
  const extra = isAddress(coin.trim()) && !s.tokens.some((t) => same(t.token, coin.trim())) ? (coin.trim() as Address) : undefined;
  const extraBal = useReadContract({ address: extra, abi: erc20Abi, functionName: "balanceOf", args: [s.wallet], query: { enabled: !!extra } }).data as bigint | undefined;
  const extraMeta = useTokenMeta(extra ? [extra] : []);
  const splitIt = (token: Address, label: string) =>
    run((w) => w({ ...splits, functionName: "distributeAndPay", args: [s.id, token] }), `${label} split and paid to every member.`);
  return (
    <div className="panel space-y-3 p-4 sm:p-5">
      <span className="label block">Balances</span>
      <div className="divide-y divide-line border border-line">
        {s.tokens.map((t) => {
          const m = meta(t.token);
          return (
            <div key={t.token} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3.5 py-2.5">
              <span className="min-w-0">
                <span className="block text-[13.5px] text-text">{m.symbol}</span>
                <span className="num block text-[11.5px] text-muted">paid out so far: {amountText(t.distributed, m.decimals)}</span>
              </span>
              <span className="flex items-center gap-3">
                <span className={`num text-[13px] ${t.waiting > 0n ? "text-gold" : "text-dim"}`}>{amountText(t.waiting, m.decimals)} waiting</span>
                <button type="button" onClick={() => void splitIt(t.token, m.symbol)} disabled={t.waiting === 0n || !!busy} className="btn btn-gold h-8">
                  {busy ?? "Split & pay"}
                </button>
              </span>
            </div>
          );
        })}
      </div>
      <div className="space-y-2 border-t border-line pt-3">
        <span className="text-[13px] text-soft">Got a coin that isn&apos;t listed yet? Paste its address.</span>
        <div className="flex gap-2">
          <input
            value={coin}
            onChange={(e) => setCoin(e.target.value.trim())}
            placeholder="0x… coin address"
            aria-label="coin"
            spellCheck={false}
            className="num h-10 min-w-0 flex-1 border border-line bg-panel-2 px-3 text-[12.5px] outline-none focus:border-gold/60"
          />
          <button
            type="button"
            onClick={() => extra && void splitIt(extra, extraMeta(extra).symbol).then((r) => r && setCoin(""))}
            disabled={!extra || !extraBal || !!busy}
            className="btn btn-gold h-10"
          >
            {busy ?? "Split & pay"}
          </button>
        </div>
        {extra && <p className="num text-[12px] text-muted">{extraBal ? `${amountText(extraBal, extraMeta(extra).decimals)} ${extraMeta(extra).symbol} waiting` : "None of it at this address."}</p>}
      </div>
      <p className="text-[12px] text-muted">Anyone can press Split &amp; pay. It only ever pays the members, by their shares.</p>
      <Note msg={msg} />
    </div>
  );
}

/** A member's share and what they can withdraw now (also shown to former members with something waiting). */
function YouBox({ s, share, meta }: { s: Split; share?: number; meta: ReturnType<typeof useTokenMeta> }) {
  const { address } = useAccount();
  const owed = useOwed(address, s.tokens.map((t) => t.token)).filter((o) => o.amount > 0n);
  const { busy, msg, run } = useSend();
  // Someone who was removed from the split still sees what's waiting for them.
  if (share == null && !owed.length && !msg) return null;
  return (
    <div className="panel space-y-3 border-gold/40 p-4 sm:p-5">
      <span className="label block !text-gold">{share != null ? `You're a member · ${pct(share)}` : "You were a member"}</span>
      {owed.length ? (
        <>
          <div className="space-y-1">
            {owed.map((o) => (
              <p key={o.token} className="num text-[14px] text-text">
                {amountText(o.amount, meta(o.token).decimals)} {meta(o.token).symbol}
              </p>
            ))}
          </div>
          <p className="text-[12px] text-muted">Waiting for you, from this and any other split you&apos;re in.</p>
          <button
            type="button"
            onClick={() => void run((w) => w({ ...splits, functionName: "withdraw", args: [address!, owed.map((o) => o.token)] }), "Sent to your wallet.")}
            disabled={!!busy}
            className="btn btn-gold h-11 w-full"
          >
            {busy ?? "Withdraw"}
          </button>
        </>
      ) : (
        <p className="text-[13px] text-soft">Nothing waiting for you right now. When something is split, your part is paid to you straight away.</p>
      )}
      <Note msg={msg} />
    </div>
  );
}

/** The controller's tools: members and shares, name, handing over, and locking for good. */
function ControllerBox({ s, hand }: { s: Split; hand: ReturnType<typeof useSend> }) {
  const [rows, setRows] = useState<Row[]>(s.members.map((m) => ({ wallet: m.wallet, pct: String(m.share / 100) })));
  const m = useMembers(rows);
  const [name, setName] = useState(s.name);
  const [to, setTo] = useState("");
  const [sure, setSure] = useState(false);
  const next = useWalletInput(to).address;
  const edit = useSend();
  const rename = useSend();
  const coins = s.tokens.map((t) => t.token).filter((t) => t !== HYPE);
  const nameBad = !name.trim() || textBytes(name.trim()) > SITE.split.maxName;
  return (
    <div className="panel space-y-5 p-4 sm:p-5">
      <span className="label block !text-amber">You control this split</span>
      <div className="space-y-2">
        <MembersEditor rows={rows} setRows={setRows} total={m.total} />
        <p className="text-[12px] text-muted">Whatever is waiting at the address is split by the current shares first.</p>
        <button
          type="button"
          onClick={() => void edit.run((w) => w({ ...splits, functionName: "setMembers", args: [s.id, m.members, m.shares, coins] }), "Members and shares updated.")}
          disabled={!!m.problem || !!edit.busy}
          className="btn btn-gold h-10 w-full"
        >
          {edit.busy ?? "Save members"}
        </button>
        {m.problem && <p className="text-[12px] text-muted">{m.problem}</p>}
        <Note msg={edit.msg} />
      </div>
      <div className="space-y-2 border-t border-line pt-4">
        <span className="text-[13px] text-soft">Name</span>
        <div className="flex gap-2">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-label="rename"
            className="h-10 min-w-0 flex-1 border border-line bg-panel-2 px-3 text-[13px] outline-none focus:border-gold/60"
          />
          <button
            type="button"
            onClick={() => void rename.run((w) => w({ ...splits, functionName: "setName", args: [s.id, name.trim()] }), "Renamed.")}
            disabled={nameBad || name.trim() === s.name || !!rename.busy}
            className="btn h-10"
          >
            {rename.busy ?? "Save"}
          </button>
        </div>
        <Note msg={rename.msg} />
      </div>
      <div className="space-y-2 border-t border-line pt-4">
        <span className="text-[13px] text-soft">Hand control to another wallet</span>
        <div className="flex gap-2">
          <input
            value={to}
            onChange={(e) => setTo(e.target.value.trim())}
            placeholder="0x… or name.ely"
            aria-label="new controller"
            spellCheck={false}
            className="num h-10 min-w-0 flex-1 border border-line bg-panel-2 px-3 text-[12.5px] outline-none focus:border-gold/60"
          />
          <button
            type="button"
            onClick={() => void hand.run((w) => w({ ...splits, functionName: "setController", args: [s.id, next!] }), "Control handed over.")}
            disabled={!next || same(next, s.controller) || !!hand.busy}
            className="btn h-10"
          >
            {hand.busy ?? "Hand over"}
          </button>
        </div>
        <div className="pt-2">
          {!sure ? (
            <button type="button" onClick={() => setSure(true)} disabled={!!hand.busy} className="btn h-10 w-full border-gold/50 text-gold">
              Lock it for good
            </button>
          ) : (
            <div className="space-y-2">
              <p className="text-[12.5px] text-amber">Nobody will ever be able to change this split again, you included.</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void hand.run((w) => w({ ...splits, functionName: "setController", args: [s.id, ZERO] }), "Locked for good.").then(() => setSure(false))}
                  disabled={!!hand.busy}
                  className="btn btn-gold h-10 flex-1"
                >
                  {hand.busy ?? "Yes, lock it"}
                </button>
                <button type="button" onClick={() => setSure(false)} className="btn h-10">
                  Back
                </button>
              </div>
            </div>
          )}
        </div>
        <Note msg={hand.msg} />
      </div>
    </div>
  );
}
