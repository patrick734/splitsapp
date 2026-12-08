import { SITE } from "@/config/site";

/** The Splits mark: a pie (teal) with one slice pulled out (indigo). Drawn on a 64 grid. */
export const PIE = "M32 32V8a24 24 0 1 1-24 24z";
export const SLICE = "M27 27H3A24 24 0 0 1 27 3z";
export const TEAL = "#2DD4BF";
export const INDIGO = "#818CF8";

export function LogoMark({ size = 32, glow = false }: { size?: number; glow?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true" style={glow ? { filter: "drop-shadow(0 0 10px rgba(45,212,191,0.4))" } : undefined}>
      <path d={PIE} fill={TEAL} />
      <path d={SLICE} fill={INDIGO} />
    </svg>
  );
}

/** The brand name as a logo, in teal. */
export function Wordmark({ className = "" }: { className?: string }) {
  return <span className={`font-semibold tracking-tight text-gold ${className}`}>{SITE.brand.name}</span>;
}
