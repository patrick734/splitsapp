import type { Metadata } from "next";
import { Bullets, DocLayout, type DocSection } from "@/components/doc-layout";
import { ELYSIUM, SITE } from "@/config/site";
import { explorerAddress } from "@/lib/chain";

export const metadata: Metadata = { title: `Docs · ${SITE.brand.name}` };

function A({ address }: { address?: string }) {
  if (!address) return <span className="num text-[12px] text-dim">at launch</span>;
  return (
    <a href={explorerAddress(address)} target="_blank" rel="noreferrer" className="num break-all text-[12px] text-sea hover:underline">
      {address} ↗
    </a>
  );
}

export default function Docs() {
  const t = SITE.brand.ticker;
  const sections: DocSection[] = [
    {
      id: "what",
      title: "What Splits does",
      body: (
        <p>
          A split is a shared payout address on Elysium (chain {ELYSIUM.id}). You list up to 50 wallets with shares that add up to 100%, and the split gets its own
          address. Whatever HYPE or coins are sent to that address are divided between the members by their shares when anyone presses Split &amp; pay.
        </p>
      ),
    },
    {
      id: "use",
      title: "Using a split",
      body: (
        <Bullets
          items={[
            <>Give the split&apos;s address wherever you&apos;d give one wallet: as the treasury of a fee vault, for client or sponsor payments, for bounties and tips.</>,
            <>Only send to it <b>on Elysium</b>. The same address on any other network is empty, and nobody can get money out of it there.</>,
            <>Nothing moves on its own: on the split&apos;s page, anyone can press Split &amp; pay for HYPE or any coin waiting at the address. Each member is paid their share in that transaction.</>,
            <>If a member&apos;s wallet won&apos;t accept a payment, their part waits in the contract and they withdraw it later. Nobody else can take it.</>,
            <>A coin that isn&apos;t listed on the page yet can be split by pasting its address under Balances.</>,
          ]}
        />
      ),
    },
    {
      id: "change",
      title: "Locked or changeable",
      body: (
        <Bullets
          items={[
            <>A <b>locked</b> split can never change, by anyone: members can rely on their share for good.</>,
            <>A <b>changeable</b> split has a controller (the wallet that made it, at first) who can change the members and shares, rename it, hand control to another wallet, or lock it for good.</>,
            <>Before members change, everything waiting at the address (HYPE and every coin it has split before) is split by the old shares, so a change never reaches back.</>,
            <>Members of a changeable split trust its controller not to cut them out of future payments. If that matters, ask for it to be locked.</>,
          ]}
        />
      ),
    },
    {
      id: "token",
      title: `Fees and $${t}`,
      body: (
        <p>
          The fee is taken only from HYPE as it&apos;s split: 0.5% at launch, never above 2%, and fixed for each split when it&apos;s made. Coins are split without a fee.
          Making a split, sending to it and withdrawing are free. The fee goes to the fee vault, which sends it only to the treasury. The owner of the contracts can change the
          fee for splits made later, and nothing else. ${t} is Splits&apos;s token on Montra.
        </p>
      ),
    },
    {
      id: "contracts",
      title: "Contracts & addresses",
      body: (
        <div className="space-y-2">
          {[
            ["Splits", SITE.addresses.splits],
            ["Fee vault", SITE.addresses.feeVault],
            [`$${t} token`, SITE.addresses.token],
          ].map(([k, v]) => (
            <div key={k} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line pb-2">
              <span className="text-text">{k}</span>
              <A address={v || undefined} />
            </div>
          ))}
        </div>
      ),
    },
    {
      id: "devs",
      title: "For developers",
      body: (
        <p>
          <span className="num">create(name, members, shares, controlled)</span> returns the split&apos;s id and address. <span className="num">distribute(id, tokens)</span>,{" "}
          <span className="num">distributeAndPay(id, token)</span>, <span className="num">withdraw(wallet, tokens)</span> (anyone; pays only <span className="num">wallet</span>),{" "}
          <span className="num">setMembers</span>, <span className="num">setController</span>, <span className="num">setName</span>. HYPE is{" "}
          <span className="num">address(0)</span>; shares are basis points adding up to 10,000. Reads: <span className="num">getSplit(s)</span> (with what&apos;s waiting and
          paid out per coin), <span className="num">idOf(address)</span>, <span className="num">splitsOf</span>, <span className="num">createdBy</span>,{" "}
          <span className="num">owed</span>, <span className="num">owedMany</span>, <span className="num">splitCount</span>. Events: <span className="num">SplitCreated</span>,{" "}
          <span className="num">MembersSet</span>, <span className="num">ControllerSet</span>, <span className="num">Distributed</span>, <span className="num">Withdrawn</span>.
        </p>
      ),
    },
  ];
  return (
    <DocLayout
      label="Docs"
      title={`How ${SITE.brand.name} works`}
      summary={<p>Shared payout addresses: everything sent to a split is divided between its members by their shares, in HYPE or any coin.</p>}
      sections={sections}
    />
  );
}
