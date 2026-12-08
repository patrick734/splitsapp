"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { parseEventLogs } from "viem";
import { useReadContract } from "wagmi";
import { IS_LIVE, SITE } from "@/config/site";
import { splitsAbi } from "@/lib/abis";
import { splits } from "@/lib/coins";
import { textBytes } from "@/lib/splits";
import { MembersEditor, blankRows, useMembers, type Row } from "./members-editor";
import { Note, chip, useSend } from "./send";

/** Make a split: a name, members with shares, and whether it can ever change. */
export function SplitForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [rows, setRows] = useState<Row[]>(blankRows(SITE.split.startRows));
  const [controlled, setControlled] = useState(false);
  const m = useMembers(rows);
  const feeBps = Number((useReadContract({ ...splits, functionName: "feeBps", query: { enabled: IS_LIVE } }).data as number | undefined) ?? 0);
  const { busy, msg, run } = useSend();
  const problem = !IS_LIVE
    ? "Splits isn't live yet."
    : !name.trim()
      ? "Give the split a name."
      : textBytes(name.trim()) > SITE.split.maxName
        ? `Keep the name to ${SITE.split.maxName} characters.`
        : m.problem;

  const make = () =>
    run((w) => w({ ...splits, functionName: "create", args: [name.trim(), m.members, m.shares, controlled] }), "Your split is up. Opening it…").then((r) => {
      if (!r) return;
      const ev = parseEventLogs({ abi: splitsAbi, logs: r.logs, eventName: "SplitCreated" })[0];
      if (ev) router.push(`/split/${ev.args.id}`);
    });

  return (
    <div className="space-y-4">
      <div>
        <span className="label block">Name</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Core team, Podcast, Treasury"
          aria-label="name"
          className="mt-1.5 h-10 w-full border border-line bg-panel-2 px-3 text-[13.5px] outline-none focus:border-gold/60"
        />
      </div>
      <MembersEditor rows={rows} setRows={setRows} total={m.total} />
      <div className="space-y-1.5">
        <span className="label block">Can it change later?</span>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setControlled(false)} className={chip(!controlled)}>
            No, lock it
          </button>
          <button type="button" onClick={() => setControlled(true)} className={chip(controlled)}>
            Yes, I can change it
          </button>
        </div>
        <p className="text-[12px] leading-relaxed text-muted">
          {controlled
            ? "You can change the members and shares, rename it, hand control to another wallet, or lock it later. Members have to trust you not to cut them out."
            : "Nobody, you included, can ever change who gets what. Members can rely on their share for good."}
        </p>
      </div>
      <p className="text-[12px] text-muted">
        Making a split and sending to it are free. {feeBps / 100}% of HYPE is taken as it&apos;s split; coins are split without a fee.
      </p>
      <button type="button" onClick={() => void make()} disabled={!!problem || !!busy} className="btn btn-gold h-11 w-full">
        {busy ?? "Make the split"}
      </button>
      {problem && !busy && <p className="text-[12px] text-muted">{problem}</p>}
      <Note msg={msg} />
    </div>
  );
}
