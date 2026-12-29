# tinkazo

Draws anyone can check. You seal the list on [Stellar](https://stellar.org), a public number that does not exist yet decides, and you get the winners and a receipt that anyone can open.

[En español](README.es.md)

```js
import { Tinkazo } from "tinkazo";

const tinkazo = await Tinkazo.connect({ network: "testnet" });
const sealed = await tinkazo.seal({ what: "2 places at the workshop", people: ["Ana", "Beto", "Nora", "Hugo"], winners: 2 });
const { winners, receipt } = await sealed.draw(); // about a minute

console.log(winners); // [{ place: 1, name: "..." }, { place: 2, name: "..." }]
console.log(receipt); // the link anyone can open to check it
```

No account and no key: on the test network it creates a throwaway one.

**Permitted use:** entering is free, and so is having more entries. Do not use it for a draw where people pay to be in or to have more chances.

## Install

It is not on npm yet, so a package with this name there is not ours. Build it from this repository, with Node 24 and pnpm 11:

```bash
git clone https://github.com/nema1502/tinkazo.git
cd tinkazo
pnpm install
pnpm --filter "./packages/sdk" build
```

Then, in your project:

```bash
npm install /path/to/tinkazo/packages/sdk
```

Your project needs Node 22.12 or later.

## What it does

| | |
| --- | --- |
| `Tinkazo.connect({ network, signer, language })` | Gets ready to seal |
| `tinkazo.seal({ what, people, winners })` | Closes the list. Nobody can change it after this |
| `tinkazo.review({ what, people, winners })` | Throws the error `seal()` would throw for that list and those numbers, and sends nothing. Call it while the list is being written |
| `sealed.draw()` | Waits for the number, records the result and gives you the winners |
| `sealed.record()` | Only with a wallet, when `draw()` gave you `recorded: false`. See below |
| `tinkazo.resume(receipt)` | Picks up a sealed draw after a restart. Save `sealed.receipt` for this |
| `tinkazo.earlier(people)` | Recent draws of this same list sealed with this package, from any account |
| `Tinkazo.verify(receipt)` | Checks a receipt against the network. Needs no account. It takes the whole link, not the short one (`tinkazo.app/c/...`): open that one and copy the address of the page |

`seal` also takes `alternates`, `order: true` for turns, `sameCanWinTwice` and `repeated`, for a name that is there twice (with `"once"`, the lower `entries` counts). Capital letters, accents, spaces and signs do not make another name: "Ana Paz" and "ana-paz." are the same one. To give someone more entries, pass `{ name: "Ana", entries: 3 }`: with more entries, a draw has one winner and no alternates, or `sameCanWinTwice: true`. Anything else inside a person is an error, so a typo does not change someone's chances.

Every error has a stable `code`, a `message` and a `fix` that says what to do. None of them carries a name from your list. If the network fails once the seal was sent, the code is `seal-unconfirmed` and `details.transaction` lets you pick it up with `resume(transaction, { people })`, and with the same `repeated` if you passed one: do that before sealing again, or there will be two draws.

The order of the list changed on 25 December 2026, for names with emoji and a few unusual letters. If you sealed one of those with an older copy of this package, `resume(id, { people })` says `list-mismatch` and `earlier()` does not find it. Pick it up with its receipt. If the seal ended in `seal-unconfirmed` there is no receipt: pick it up with the copy you sealed it with.

One `Tinkazo` sends its transactions one by one, so you can call `seal` for several draws at once. Do not sign with the same account from two programs at the same time: one of them can be turned away.

To sign with your own account, pass `signer: keySigner(process.env.STELLAR_SECRET)` or a Stellar wallet as it is.

With a wallet the person signs once, to seal. They have about 45 seconds to read and approve. If the time runs out or they say no, nothing is sealed, the error says so, and the wallet does not open again until you call it. The number comes out about a minute and a half after `seal()` starts, even if they approve right away, so show `sealed.drawsAt`.

Call `connect()` when your page opens, never when someone taps to draw: it may ask the wallet for permission, and it takes a few seconds to get ready a throwaway account that records the result. It also says there if the account that signs does not exist yet.

`draw()` never opens the wallet. If the test network had no money for that throwaway account, you still get the winners, with `recorded: false`. They cannot change, but until the result is recorded the receipt says that it is missing. Once you have shown the winners, call `sealed.record()`: it tries the throwaway account again and, if it has to, asks the wallet for a second signature. The list is already sealed by then, so if they say no call `sealed.record()` again, never `seal()`.

If your signer signs by itself, like a key service, pass `automaticSigner: true` too. Nobody has to approve, so there is no extra wait, and it records the result as well.

## Drawing with codes (v2)

```js
import { codes, Tinkazo } from "tinkazo";

const list = codes.prepare(Array.from({ length: 20 }, (_, i) => `Person ${i + 1}`));
const file = list.exportFile("en");
// Before sealing, save the CSV privately and list.hashHex separately.
const saved = codes.restore(file, list.hashHex);
// Deliver one reference privately to each person.
const references = saved.references(); // code order, not sign-up order
const tinkazo = await Tinkazo.connect();
const sealed = await tinkazo.seal({ what: "Workshop", people: saved.people, winners: 2, alternates: 1 });
// Save sealed.receipt to resume without sealing again.
const result = await sealed.draw();
const receipt = await saved.reveal(result.receipt);

// On another site, without the file or an account:
const check = await codes.verify(receipt);
// Privately, with your own reference: codes.positions(check.lines, reference)
```

- **On your page:** nothing is stored automatically. The private CSV is not encrypted. `restore` needs the original and the fingerprint, even after a reload. If lost, the receipt still verifies with codes, but opening a name requires someone to have kept its salt. Keep the file and references out of logs and HTML. Each reference includes the name, full code, salt and `chances`. Pass the complete coded list to `positions`. It returns zero-based indices or `[]` if the reference does not match, entries are malformed or the list exceeds 5000 entries. Also check against `list.lines` before sealing.
- **For sealing or sending to a service:** only `list.people` and public options. Keep private data out of `what`. Use `{ name, entries }` for multiple entries, with the same restrictions as `seal`. Duplicate names are rejected. Prepare fresh codes for every draw: `earlier()` and `repeated` compare fingerprints and cannot detect the same people under new codes.
- **For sharing:** `result.receipt` carries every coded entry, not just a summary. Use only your own saved receipt with `reveal`, never one supplied by someone else: another organizer could seal those codes again. Wait for a verified result (use `sealed.record()` if recording is pending). The new link also publishes the names and salts of winners and alternates. Entry counts are visible, so anonymity is not guaranteed. Not for v3 events.
- **For checking:** `check.verification` checks the draw with codes. Use `check.winners` and `check.alternates` only with `check.openings === "valid"`. `closed` means no openings, `invalid` means they do not match and `unchecked` means the draw was not confirmed. The [button](../check/README.md) exposes `receipt` in HTML and reports codes in `tinkazo:checked`, without checking openings.

## Examples

- [Node](examples/node.mjs), a whole draw in one file
- [A web page](examples/web.html), with no build tools
- [A server](examples/server.mjs), to put draws inside your own service

## What it does not do

- **It does not seal on the main network.** Only on the test network, which is erased from time to time, and its draws with it. Do not promise a real prize with one.
- **It does not limit how many times each person can ask, give out codes, or let someone else pay the network fee.** Whoever signs pays it. That comes in a later version, so if you put this inside a service, the limit is yours to add.
- **It does not know if your list is right.** It proves the list was closed before the number existed and that the winners come from that number. Not that everyone was on it, and not that the prize was given.
- **It does not stop you from drawing again.** Another draw of the same list stays visible in your account, and `earlier()` finds it among the latest 98 draws if it was sealed with this package. One of the same people made at tinkazo.app or with another program, in another order, does not show up. A list with one more person is another list.
- **It does not hide the list from whoever has the receipt.** The network only gets a fingerprint, the text, the counts and the result. Without codes the link carries all the names, so share it with whoever may see them.
- **It does not go past 32 places** in one draw, counting alternates, nor past 5000 entries.
- **The page at tinkazo.app shows alternates as winners.** It puts everyone who came out in one list, and in the message it helps you share. The text of the draw says where the winners end. Announce with `result.winners`.
- **It does not mix more entries with several different winners yet.** That page would show as winners people who are not, so `seal()` says no.

## How it works

The list is turned into a fingerprint (SHA-256) and sealed in a contract together with a future round of [drand](https://drand.love), a public source of random numbers. When the round comes out, the contract checks its signature and picks the places. Anyone can do the math again. The details are in [the protocol](../../docs/protocolo.md), in Spanish.

MIT
