import { Contracts } from "@/components/contracts";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { Lookup } from "@/components/lookup";
import { SplitForm } from "@/components/split-form";
import { Mine, Newest } from "@/components/split-list";
import { Section } from "@/components/ui";

const STEPS = [
  ["Make a split", "Name it and list who gets what: up to 50 wallets with shares that add up to 100%. It gets its own address."],
  ["Get paid to it", "Use the address anywhere you'd give one wallet: a fee vault's treasury, client payments, bounties, tips. HYPE or any coin on Elysium."],
  ["Split & pay", "Anyone presses one button and every member is paid their share. Lock the split and nobody can ever change who gets what."],
] as const;

export default function Home() {
  return (
    <div id="top">
      <Header />
      <main className="mx-auto max-w-[1240px] space-y-4 px-4 pb-16 sm:px-6">
        <div className="py-8 sm:py-12">
          <span className="label !text-sea">Shared payouts on Elysium mainnet</span>
          <h1 className="mt-3 max-w-[900px] text-[32px] font-semibold leading-[1.08] tracking-tight sm:text-[48px]">
            One address for the whole team. <span className="text-gold">Every payment split by the shares.</span>
          </h1>
          <p className="mt-4 max-w-[720px] text-[15px] leading-relaxed text-soft">
            Stop forwarding money by hand and trusting whoever holds the wallet. A split is an address that divides whatever it receives between its members, in HYPE
            or any coin, by shares written on-chain.
          </p>
        </div>
        <Section id="make" index="01" title="Make a split">
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
            <SplitForm />
            <ol className="space-y-4 self-start border border-line bg-panel-2 p-4">
              {STEPS.map(([t, d], i) => (
                <li key={t} className="flex gap-3">
                  <span className="num text-[12px] text-sea">{String(i + 1).padStart(2, "0")}</span>
                  <span>
                    <span className="block text-[14px] font-semibold text-text">{t}</span>
                    <span className="mt-1 block text-[13px] leading-relaxed text-soft">{d}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </Section>
        <Mine index="02" />
        <Newest index="03" />
        <Lookup index="04" />
        <Contracts index="05" />
      </main>
      <Footer />
    </div>
  );
}
