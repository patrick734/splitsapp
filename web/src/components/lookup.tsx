"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useReadContract } from "wagmi";
import { IS_LIVE } from "@/config/site";
import { splits } from "@/lib/coins";
import { useWalletInput } from "@/lib/splits";
import { Section } from "./ui";

/** Open a split by its number or its address, or a wallet's splits by its address or .ely name. */
export function Lookup({ index }: { index: string }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const t = q.replace(/^#/, "");
  const isId = /^\d+$/.test(t);
  const w = useWalletInput(isId ? "" : t);
  // A split's own address opens the split; any other wallet opens its page.
  const asSplit = useReadContract({ ...splits, functionName: "idOf", args: [w.address!], query: { enabled: IS_LIVE && !!w.address, retry: false } });
  const go = () => {
    if (isId) return router.push(`/split/${t}`);
    if (asSplit.data != null) return router.push(`/split/${asSplit.data}`);
    if (w.address) router.push(`/wallet/${w.address}`);
  };
  const ok = isId || (!!w.address && !asSplit.isLoading);
  return (
    <Section id="find" index={index} title="Find a split">
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value.trim())}
          onKeyDown={(e) => e.key === "Enter" && ok && go()}
          placeholder="Split number, split address, 0x… wallet or name.ely"
          spellCheck={false}
          className="num h-12 min-w-0 flex-1 border border-line bg-panel-2 px-3 text-[13.5px] outline-none focus:border-gold/60"
        />
        <button onClick={go} disabled={!ok} className="btn btn-gold h-12 sm:w-48">
          {w.looking ? "Looking up…" : "Open"}
        </button>
      </div>
      <p className="mt-1.5 text-[12.5px] text-muted">A wallet&apos;s page lists the splits it&apos;s in and the ones it made. Everything here is public on-chain.</p>
    </Section>
  );
}
