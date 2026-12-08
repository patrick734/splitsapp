# Splits ($SPLIT)

Shared payouts on **Elysium mainnet** (chain 99901). You list wallets and their shares and get one address for the whole
group. Anyone can send HYPE or any coin to that address, and with one click it's divided by the shares: each member's
part is sent to them, or kept for them to withdraw. Splits can be locked for good, or left changeable by one wallet.

| Folder | What's in it |
|---|---|
| `contracts/` | Foundry: `Splits`, `SplitWallet`, `SplitsFeeVault`, tests (incl. a fuzz test and a fork test), deploy and verify scripts |
| `web/` | Next.js site: make a split, newest splits, each split's page (its address, what's waiting in each coin, split & pay, members, what you're owed, the controller's settings), your splits, any wallet's splits, docs |
| `brand/` | Token image, X profile picture and banner |

## The contract

- **Splits.** `create(name, members, shares, controlled)` makes a split and deploys its own address, a tiny
  `SplitWallet` that takes HYPE and holds any coin. Up to 50 members; shares are in basis points and must add up to
  100%; the name is up to 48 bytes. `controlled` false locks it for good; true makes the sender its controller.
- **Splitting.** `distribute(id, tokens)` and `distributeAndPay(id, token)` (anyone) pull everything at the split's
  address into `Splits` and credit each member their share; `distributeAndPay` also sends each member everything they're
  owed in that coin. Only what actually arrived is credited, so coins that take a cut in transit still add up. The first
  member gets the rounding dust. A split can hold up to 30 different coins.
- **Withdrawing.** `withdraw(wallet, tokens)`: anyone can call it, and it only ever pays `wallet`. If a member's wallet
  refuses a payment during `distributeAndPay`, the others are still paid and that member's part stays owed.
- **Controller.** `setMembers` (what the split holds is first divided by the old shares, so nobody loses what already
  came in), `setName`, and `setController` to hand over, or `setController(id, 0)` to lock it for good. Leaving
  members keep anything already owed to them.
- **Fees.** `feeBps` (0.5% at launch, capped at 2%) is taken from HYPE as it's split and goes to the fee vault. It's
  fixed per split when the split is made. Other coins are split with no fee. Making and changing splits is free.
- **Reading.** `getSplit(s)` (members, shares, what's waiting and what's been split in each coin), `idOf(address)`,
  `splitsOf`, `createdBy`, `owed`, `owedMany`, `distributed`, `splitCount`; events `SplitCreated`, `MembersSet`,
  `ControllerSet`, `NameSet`, `Distributed`, `Withdrawn`.
- **Owner:** can change only the fee for splits made later. It can't move anything held for anyone.

A split's address only works on Elysium: coins sent to it on another chain can't be reached, which the site and docs say
plainly. A changeable split is only as trustworthy as its controller; the site shows whether a split is locked.

## Tests

```bash
cd contracts && npm install && forge test        # 9 tests incl. a fuzz test: any members, shares, amounts and fees add up
ELYSIUM_RPC_URL=https://rpc.elysium.kinetiq.xyz forge test --match-contract SplitsFork -vv
cd ../web && npm install && npm run typecheck && npm run build
```

On the fork, 20 HYPE through a 50/30/20 split paid 9.95, 5.97 and 3.98 HYPE (0.1 HYPE to the vault), and 1M $ROOM paid
500k, 300k and 200k with no fee.

The site was also tested end to end on a fork with browser wallets:
- the form refused shares adding up to 90% and a wallet listed twice; "Split evenly" gave 33.34/33.33/33.33;
- a changeable three-member split was made and its address opened its page;
- 10 HYPE sent to the address was split and paid in one click: 4.975, 2.985 and 1.99 HYPE, 0.05 to the vault;
- 1M $ROOM pasted in as a coin was split 500k/300k/200k;
- after another 1 HYPE arrived, the controller changed the members: the 1 HYPE was split by the old shares first, and the
  member who left withdrew their 0.199 HYPE from "You were a member";
- the controller locked the split for good, and the page kept the confirmation;
- no page errors, and no horizontal overflow on a phone.

## Launch runbook

1. **Deploy** from a fresh wallet: `forge script script/Deploy.s.sol --rpc-url https://rpc.elysium.kinetiq.xyz --broadcast --account <keystore>`.
   Optional env: `OWNER`, `TREASURY`, `FEE_BPS`.
2. **Verify**: `OWNER=0x… ./script/verify.sh <vault> <splits>`.
3. **Fill in `web/src/config/site.ts`** (`splits`, `feeVault`, `deployBlock`) and put the site on Vercel (root `web`).
4. **Before launching $SPLIT**: `python3 tools/launch-check.py bots` from the Flip repo; afterwards its `report` command.
5. **After $SPLIT launches**: set `addresses.token`.
