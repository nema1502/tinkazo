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
cd packages/sdk && npm pack
```

That leaves a file, `tinkazo-0.1.0.tgz`. Copy it into your project, so your server has it too, and there:

```bash
npm install ./tinkazo-0.1.0.tgz
```

Your project needs Node 22.12 or later and ES modules: run `npm pkg set type=module`, or save the example above as `.mjs`.

In a page with no build tools, import the file by its path, because a browser does not know the names of packages:

```html
<script type="module">
  import { Tinkazo } from "./node_modules/tinkazo/dist/tinkazo.browser.js";
</script>
```

It is one file, so you can also copy it next to your page. The page has to come from a server, not from a file opened with two clicks. With a build tool or an import map, that same file is `tinkazo/browser`.

## What it does

| | |
| --- | --- |
| `Tinkazo.connect({ network, signer, feePayer, language })` | Gets ready to seal |
| `tinkazo.seal({ what, people, winners })` | Closes the list. Nobody can change it after this |
| `tinkazo.review({ what, people, winners })` | Throws the error `seal()` would throw for that list and those numbers, and sends nothing. Call it while the list is being written |
| `sealed.draw()` | Waits for the number, records the result and gives you the winners |
| `sealed.record()` | When `draw()` gave you `recorded: false`: with a wallet, with a `feePayer`, or if your account ran out of balance. See below |
| `tinkazo.resume(receipt)` | Picks up a sealed draw after a restart. Save `sealed.receipt` for this |
| `Tinkazo.finish(receipt, { signer })` | Finishes a draw that somebody else sealed. Any account can do it, and the winners are the same |
| `tinkazo.earlier(people)` | Recent draws of this same list sealed with this package, from any account |
| `Tinkazo.verify(receipt)` | Checks a receipt against the network. Needs no account. It takes the whole link, not the short one (`tinkazo.app/c/...`): open that one and copy the address of the page |

To check a list or choose a game without connecting an account there is a separate entry, `tinkazo/offline`: see [before connecting](offline.md).

`verify` reads full single-draw receipts (v1 and v2). For an unsupported format, check `receipt-unreadable` and `details.reason`: `short-link` needs the full address, `event` is a multi-draw event (v3), and `newer-version` needs a newer version of this package. Open those at tinkazo.app. `resume`, `finish` and `codes.verify` say the same. The SDK reads the fragment locally, not the supplied host.

The result also says which draw it was: `round` (`number` and `url`), `hashHex`, the fingerprint of the list, and `contract`, the one that sealed it, only with `valid` or `pending`. Each one is `undefined` when it is not known.

`seal` also takes `alternates`, `order: true` for turns, `sameCanWinTwice` and `repeated`, for a name that is there twice (with `"once"`, the lower `entries` counts). Capital letters, accents, spaces and signs do not make another name: "Ana Paz" and "ana-paz." are the same one. To give someone more entries, pass `{ name: "Ana", entries: 3 }`, from 1 to 10: with more entries, a draw has one winner and no alternates, or `sameCanWinTwice: true`. Anything else inside a person is an error, so a typo does not change someone's chances.

Every error has a stable `code`, a `message` and a `fix` that says what to do. None of them carries a name from your list. If the network fails once the seal was sent, the code is `seal-unconfirmed` and `details.transaction` lets you pick it up with `resume(transaction, { people })`, and with the same `repeated` if you passed one: do that before sealing again, or there will be two draws.

One `Tinkazo` sends its transactions one by one, so you can call `seal` for several draws at once. Do not sign with the same account from two programs at the same time: one of them can be turned away.

To sign with your own account, pass `signer: keySigner(process.env.STELLAR_SECRET)` or a Stellar wallet as it is.

With a wallet the person signs once, to seal. They have about 45 seconds to read and approve. If the time runs out or they say no, nothing is sealed, the error says so, and the wallet does not open again until you call it. If the wallet fails some other way, or the network turns down what it signed, the error can take up to a minute: some wallets send by themselves, so it first looks for the seal on the network. Pass `onProgress` to `seal()` to say so on the page: it is called with `secondsLeft` while it looks. If it still cannot tell, the error says that it may have gone in, and with which transaction to find out. If `details.reason` is `other-transaction`, the wallet changed what it signed and that transaction is no use: look for a new draw with `earlier(people)`. A no with the code -4 of SEP-43 is known right away. If your wallet says it in another way, answer with that code in your signer, as `walletSigner` does in the example. If the wallet was on another network, or signed with another account, it says so right away. The number comes out about a minute and a half after `seal()` starts, even if they approve right away, so show `sealed.drawsAt`.

Call `connect()` when your page opens, never when someone taps to draw: it may ask the wallet for permission, and it takes a few seconds to get ready a throwaway account that records the result. It also says there if the account that signs does not exist yet, or if whoever pays the fee has no balance. If it has some but less than 1 XLM, it connects and `tinkazo.lowBalance` is true: look at it right there and give that account balance, because if it is not enough for a seal, only `seal()` can tell, before it asks for any signature. With a wallet that brings someone else to pay, ignore it: neither can tell before it signs.

`draw()` never opens the wallet. If the test network had no money for that throwaway account, you still get the winners, with `recorded: false`. They cannot change, but until the result is recorded the receipt says that it is missing. Once you have shown the winners, call `sealed.record()`: it tries the throwaway account again and, if it has to, asks the wallet for a second signature. The list is already sealed by then, so if they say no call `sealed.record()` again, never `seal()`.

If your signer signs by itself, like a key service, pass `automaticSigner: true` too. Nobody has to approve, so there is no extra wait, and it records the result as well. A signer only signs. Do not use a service that also sends what it signs.

## Inside your app

**Your users, by their id.** A name can be cleaned up or be there twice. An id is sealed exactly as it is, and `aB3xK9` and `ab3xk9` are two people. The winners come back with their `id`, and with their `name` if you gave one.

```js
const people = rows.filter((r) => r.done > 0).map((r) => ({ id: r.id, name: r.name, entries: Math.min(r.done, 10) }));
```

Someone with 0 entries is left out by you, and more than 10 is cut by you, because both change the chances: tell your people. An id with a comma, a single character, an ending like `(1/3)` or the same form as a code (32 capital letters and numbers) cannot be sealed as it is. The error says where it is, and `codes: true` takes it. Not even then does it take one that is empty or has nothing to see, that goes over 120 characters, or that has a line break, a space at one end, half an emoji or an accent written as a separate character. If an id is there twice and you pass `repeated`, one name stays, the same one in any order.

**Codes instead of names.** With `codes: true` each person gets a code, and the receipt shows codes. Not even with codes can a name end like `(1/3)`: that is one entry of a person, so pass each person once, with `entries`. After the draw it opens only the ones who came out, alternates too, with what you sealed for them: the id if there was one. Without ids, two emails that differ only in a sign, such as a dot, count here as the same person, and `repeated` does not put them together: give everyone an `id`.

```js
const sealed = await tinkazo.seal({ what: "A mug", people, winners: 1, codes: true, onTickets: save });
const { winners } = await sealed.draw(); // [{ place: 1, name: "...", id: "...", code: "..." }]
```

`sealed.tickets` has the code and the salt of each person. With them, and with `sealed.receipt`, someone can see that they are on the list before the draw. Give each one only to its person. `onTickets` gets them before anything is sent: if your program stops right there, `earlier(tickets)` says if the seal went in, and `resume(id, { tickets })` picks up the draw. They are not in the receipt, on the network, in `console.log` or in JSON, so save them on purpose. If you lose them the draw still counts, and you only see codes.

With codes the link of the receipt is long, because they hardly compress: about 29 letters for each entry, close to 58,000 with 2,000 people. With a big list, share it as a file or from a page of yours, not pasted in a message.

**Someone else pays the fee.** With `feePayer: keySigner(...)`, the account that seals needs no balance. It has to exist. A wallet that pays the fee by itself works as it is.

In a web page, `feePayer` can ask your server, where the key is. Your server signs and gives the transaction back, and never sends it. Anyone can call that address, and what it signs spends your balance, so look at it first: `payFee` in the example only signs a seal or its result in the Tinkazo contract (`TINKAZO_CONTRACT`), from an account of yours, with a limit on the fee. It has to sign right away, without asking a person. Pass `automaticSigner: true` if your signer does too, or `seal()` waits about 45 seconds more, as with a wallet.

`draw()` does not wait for that server: a throwaway account records the result. Only `sealed.record()` asks it again, if that account got no balance. If whoever pays fails, or has no balance left, you still get the winners, with `recorded: false`, and `notRecorded` says why when there was an attempt. If it fails while sealing, the error says if something may have gone in, and with which transaction to find out.

**Seal in the browser, finish on your server.** `Tinkazo.finish(receipt, { signer, tickets })` waits for the number and records the result. Without codes, pass `people` instead of `tickets`, the same ones that were sealed: with the receipt alone, the ids come back as names. If `signer` does not sign, or its account does not exist or has no balance, you get the winners with `recorded: false`, and `notRecorded` says why: call it again. Sign with a key or a service, never with a wallet, because the winners wait for that signature: in a page, use `resume(receipt)` and `draw()`. With a service that signs by itself, pass `automaticSigner: true`. A browser can seal the same list many times and send you the one it likes. So the moment it arrives, take one per campaign and check it: `resume(receipt, { tickets })` gives what is being drawn, how many win and `drawsAt`, which has to be still ahead, with some seconds to spare, and no more than a few minutes away. It also has to give `transaction`, which is missing if the network does not confirm that the one in the receipt sealed that draw in the Tinkazo contract, or if it could not look: in that case, try again in a few seconds. Check that each person is in `tickets` only once, with the name and the entries you agreed. A name with nothing to see comes back as the id. The example does it in `takeOnServer`.

[All of this in one file](examples/your-app.ts).

## Preparing the codes before sealing

With `codes: true`, the same program that knows the names makes the codes and seals. If someone who should not see the names seals, such as a service, or if you want to keep everything in a file, prepare them first with `codes`:

```js
import { codes, Tinkazo } from "tinkazo";

const list = codes.prepare(Array.from({ length: 20 }, (_, i) => `Person ${i + 1}`));
const file = list.exportFile("en");
// Before sealing, save the file in private and the fingerprint, list.hashHex, apart from it.
const saved = codes.restore(file, list.hashHex);
const tinkazo = await Tinkazo.connect();
// Without codes: true, because they are codes already.
const sealed = await tinkazo.seal({ what: "Workshop", people: saved.people, winners: 2, alternates: 1 });
// Save sealed.receipt to pick it up without sealing again.
const result = await sealed.draw(); // the ones who came out, as codes
const receipt = await saved.reveal(result.receipt); // the same receipt, with their names

// On another page, without the file or an account:
const check = await codes.verify(receipt);
// Each person with their ticket, in private: codes.positions(check.lines, ticket)
```

- **What you keep:** `saved.tickets` work the same as `sealed.tickets` in `resume`, `finish` and `earlier`. They come in the order of the codes. Give each one only to its person. The file is a CSV that is not encrypted, with the name, the code, the salt and the entries of each person. If you gave an `id`, it keeps the id and not the name, because nothing could tell if someone changed that name. After `restore`, the winners come back with their `id`, and `name` is that id too: look the name up in your own data. Nothing is saved for you, and `restore` needs the original file and the fingerprint. Keep the file and the tickets out of logs and HTML. If you lose them, the draw still counts and only codes are seen.
- **What you send to whoever seals:** only `list.people` and what is public. Do not put private data in `what`. The list is checked as in `seal()`, with the same errors. There is no `repeated` here: leave one row for each person, with their entries added up, or give everyone an `id`. Prepare new codes for every draw.
- **What you share:** `result.receipt` carries every code and no name. `reveal` adds the names and the salts of the ones who came out, alternates too, once the result is recorded. If it is not, the error has `details.status` in `pending`: call `sealed.record()` first. With no network the code is `network-down`, and you can call it again. Pass it only your own saved receipt, never one that somebody else sent you, who could have sealed those codes again.
- **What anyone can check:** `check.verification` is the same that `Tinkazo.verify` gives, `check.lines` is the list of codes, and `check.openings` says how the names are: `closed` if the link brings none, `valid` if they are all there and each one gives its code, `invalid` if one does not, and `unchecked` if the draw could not be confirmed. `check.notices` has what is worth a look and makes nothing false: with `same-name`, some of the people who came out have the same name or almost, such as the ids `aB3xK9` and `ab3xk9`, which are two people. `check.winners` and `check.alternates` come only with `valid`. `positions` gives the places of a person on the list, counting from zero, or `[]` if the ticket does not match.

It does not work for events with several draws (v3).

## Examples

- [Node](examples/node.mjs), a whole draw in one file
- [A web page](examples/web.html), with no build tools. To see it, run `npx serve .` in `packages/sdk` after building, and open `examples/web.html`
- [Twenty codes on a page](examples/community/README.md), with two winners and one alternate, to pick up the same draw after a cut even if only the tickets were saved
- [A saved draw](examples/resume.ts), to finish it later with its receipt and the same list
- [A server](examples/server.mjs), to put draws inside your own service. With names or ids, not with codes
- [An app that already exists](examples/your-app.ts), with its users, its wallet and its server. It also uses `@stellar/stellar-sdk`, which comes with this package. If your project uses pnpm, add it: `pnpm add @stellar/stellar-sdk@17.5.0`

## What it does not do

- **It does not seal on the main network.** Only on the test network, which is erased from time to time, and its draws with it. Do not promise a real prize with one.
- **It does not limit how many times each person can ask.** If you put this inside a service, the limit is yours to add.
- **It does not seal with a contract account**, the kind that starts with C, such as the ones that open with a fingerprint. Seal with an account of your app.
- **It does not know if your list is right.** It proves the list was closed before the number existed and that the winners come from that number. Not that everyone was on it, and not that the prize was given.
- **It does not stop you from drawing again.** Another draw of the same list stays visible in your account, and `earlier()` finds it among the latest 98 draws if it was sealed with this package. One of the same people made at tinkazo.app or with another program, in another order, does not show up. A list with one more person is another list. **With codes nobody can tell it is the same list**, because the codes are new every time: only the account shows that you sealed more than once. Say beforehand which account it is and how many draws there will be.
- **It does not hide the list from whoever has the receipt.** The network only gets a fingerprint, the text, the counts and the result. The link carries all the names, or all the ids, so share it with whoever may see them. With `codes: true` it carries codes. That is not anonymous: you know who each one is, and the link shows how many entries each code has.
- **The page at tinkazo.app does not show the names of a draw with codes yet.** It says if the draw is genuine, with codes in place of names, and that with codes nobody can tell if the same people were in another draw. People look themselves up there by their code, not by their name: give each one theirs. `Tinkazo.verify` does give what was sealed for the ones who came out: the name, or the id if there was one. Look up the name of an id in your own data.
- **It does not go past 32 places** in one draw, counting alternates, nor past 5000 entries.
- **It does not mix more entries with several different winners yet.** The page at tinkazo.app would show as winners people who are not, so `seal()` says no.

## How it works

The list is turned into a fingerprint (SHA-256) and sealed in a contract together with a future round of [drand](https://drand.love), a public source of random numbers. When the round comes out, the contract checks its signature and picks the places. Anyone can do the math again. The details are in [the protocol](../../docs/protocolo.md) and in [the list with codes](../../docs/lista-con-codigos.md), in Spanish.

MIT
