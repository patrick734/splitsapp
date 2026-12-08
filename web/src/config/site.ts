/**
 * Every setting for the Splits site lives here. Until the Splits contract's address is set, the site shows its
 * pre-launch state.
 */

export const SITE = {
  brand: {
    name: "Splits",
    ticker: "SPLIT",
    tagline: "Shared payout addresses on Elysium. One address for the whole team: every HYPE or coin sent to it is split between the members by their shares.",
  },

  /** On-chain addresses on Elysium mainnet (chain 99901). Empty = not deployed yet. */
  addresses: {
    splits: "0xE58a15E2908A2F1FF6531De61D93d6C53AC4bd04" as `0x${string}` | "",
    feeVault: "0x34912a3D3843504a2f5D8ed43c61Fe27B14C9809" as `0x${string}` | "",
    /** The $SPLIT token, once launched on Montra. */
    token: "0x12B11f6681f25C152717F23EF9a8Afbd1ADe371E" as `0x${string}` | "",
  },
  /** Block Splits was deployed at. */
  deployBlock: 19967025,

  /** ElyNames on Elysium, for typing wallets as name.ely and showing names next to wallets. */
  elyNames: {
    resolver: "0xa4E247B5ACE7c8dCD0215018B296e6FBE2AD0B25" as `0x${string}`,
    reverse: "0xCa82F7456C08E7412F5F861D1eBA488428D9f283" as `0x${string}`,
  },

  /** How ipfs:// links (coin metadata and images) are fetched. */
  ipfsGateway: "https://ipfs.io/ipfs/",
  split: {
    /** Must match the contract's limits. */
    maxMembers: 50,
    maxName: 48,
    /** Member rows a new split starts with. */
    startRows: 2,
  },
  /** How many of the newest splits the home page lists. */
  splitsShown: 12,

  links: {
    /** The site's own address: share cards and links on X use it. NEXT_PUBLIC_SITE_URL overrides it. */
    site: process.env.NEXT_PUBLIC_SITE_URL || "https://splits.example",
    montraTrade: "https://montramarkets.xyz",
    x: "",
    telegram: "",
  },
} as const;

/** Elysium mainnet (Kinetiq's Hyperliquid L2). */
export const ELYSIUM = {
  id: 99901,
  name: "Elysium",
  rpc: process.env.NEXT_PUBLIC_ELYSIUM_RPC_URL || "https://rpc.elysium.kinetiq.xyz",
  explorer: "https://elysium.kinetiq.xyz/explorer",
  multicall3: "0xcA11bde05977b3631167028862bE2a173976CA11" as `0x${string}`,
} as const;

/** Live once the Splits contract's address is set. */
export const IS_LIVE = Boolean(SITE.addresses.splits);
