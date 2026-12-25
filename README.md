<div align="center">

# Tinkazo 🦙

### Verifiable winner selection for communities and promotions, sealed before the randomness exists and checked on Stellar.

[![Live demo](https://img.shields.io/badge/demo-tinkazo.app-e93d9c?style=flat-square)](https://tinkazo.app)
[![Soroban contract on mainnet](https://img.shields.io/badge/Soroban-live%20on%20mainnet-7b61ff?style=flat-square)](https://stellar.expert/explorer/public/contract/CANQLUVTYYZWHT2L75VDW27CWU2LKWB6EBK2AHSMHGIDRC5XSF2EVL3K)
[![Soroban contract on testnet](https://img.shields.io/badge/Soroban-testnet-9d8cff?style=flat-square)](https://stellar.expert/explorer/testnet/contract/CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A)
[![CI](https://github.com/nema1502/tinkazo/actions/workflows/ci.yml/badge.svg)](https://github.com/nema1502/tinkazo/actions/workflows/ci.yml)
[![drand quicknet](https://img.shields.io/badge/randomness-drand%20quicknet-14b8a6?style=flat-square)](https://drand.love)
[![License: MIT](https://img.shields.io/badge/license-MIT-ffc629?style=flat-square)](LICENSE)

**[Try it](https://tinkazo.app)**, [How it works](#how-it-works), [Check a draw](#check-a-draw), [Security](#security), [What is live](#what-is-live-today), [Costs](#costs), [Run it locally](#run-it-locally), [Spanish](README.es.md)

<img src="docs/capturas/readme/hero.webp" alt="Tinkazo home page in Live mode: Draws that anyone can check, a crowd of vinyl figures above the button to sign in and draw for free, and a llama race in the highlands behind them" width="860">

</div>

---

Every community has things to share out: conference tickets, books, software licenses, scholarships, speaking slots, who presents first. And every time, someone in the room wonders whether the organizer picked a friend. The tools people use today are a spreadsheet `RAND()`, a spinning wheel on a website, or "trust me". None of them can be checked afterwards. And the winner rarely has a way to know the selection was fair.

**Tinkazo makes the draw checkable by anyone, from their phone.** The organizer pastes a list, the list is sealed on Stellar, and the winner comes from a public random number that did not exist yet when the list was sealed. A Soroban contract verifies that number's signature on chain. The result is shown on the big screen as a full-screen animated reveal, and anyone can re-run the whole draw in their browser from a link.

**The contract has been live on Stellar's main network since November 11, 2026**, at [`CANQLUVT...VL3K`](https://stellar.expert/explorer/public/contract/CANQLUVTYYZWHT2L75VDW27CWU2LKWB6EBK2AHSMHGIDRC5XSF2EVL3K). The published site opens in Live mode, on Stellar's main network, and Test mode, on the test network, is one tap away in the header or with `?red=prueba`. Locally, without the `VITE_STELLAR_NETWORK` variable, it opens in Test.

Participants need nothing: no wallet, no account, no app. They are asked to sign in with Google in only two cases. One is getting their team's coupon, at an event with coupons, because it goes to the account of whoever registered the team. The other is a company campaign: to sign up, once per person, and to receive a prize in digital dollars. The winner taps Get my prize on their phone, their account reaches the organizer on its own, and the organizer sends the prize.

The draw is where it starts. What Tinkazo is for is broader: whenever people share something out (a prize, a speaking slot, a grant, a spot on a trip), it should be fair, and anyone should be able to check it from their phone, without knowing there is a blockchain underneath.

## Participation is free

Tinkazo selects who receives something that is already being given away. Nobody pays to take part:

- **Entering is free, always.** No entry fees and nothing to buy. The [terms](https://tinkazo.app/terminos.html) forbid using Tinkazo for draws that charge to take part.
- **Nobody puts money in.** The prize comes from the organizer or a sponsor, never from the participants, so nobody's winnings come out of other participants' pockets.
- **The contract holds no funds.** It stores the list's fingerprint, the draw's details and the result, never the names on the list.
- **Tinkazo never touches what is shared out.** The organizer hands it over, as always, and Tinkazo takes no cut of it. A company campaign with prizes in digital dollars (USDC) pays Tinkazo a service fee from the company's own account, on top of the prizes and never out of them ([Costs](#costs)). Taking part stays free, and the winner receives the full prize ([docs/premios.md](docs/premios.md)).
- **Receiving a prize is free.** That includes a prize sent to a Tinkazo Google account. The winner pays only to withdraw it later to another account ([Costs](#costs)).

Joining a draw is free, always, with nothing to buy. The legal framework, country by country, is in [docs/legal.md](docs/legal.md). A few identifiers in the contract still say *raffle* (`tinkazo-raffle`, `raffle_id`), from before the name settled. They are part of the deployed contract's interface, so they stay.

## How it works

```mermaid
sequenceDiagram
    autonumber
    participant O as Organizer (browser)
    participant C as tinkazo-raffle (Soroban)
    participant D as drand quicknet
    participant A as Anyone
    O->>O: canonical list, then its SHA-256 fingerprint
    O->>C: seal(list_hash, count, winners, round R)
    Note over C: R must be at least 30 s in the future:<br/>the seed does not exist yet
    D-->>A: round R is published with its BLS12-381 signature
    A->>C: draw(id, signature), permissionless
    C->>C: verify the signature on chain (CAP-0059)<br/>seed = SHA-256(signature), then the winners
    A->>A: open the proof link, recompute in the browser, get the verdict
```

1. **Seal.** The list is canonicalized and hashed with SHA-256. The contract records, among other things, the fingerprint, the head count, the number of winners and a **future** drand round. The contract refuses a round less than 30 seconds away.
2. **Wait for the number.** [drand](https://drand.love) quicknet, the public randomness beacon run by the League of Entropy (Cloudflare, Protocol Labs, EPFL and others), publishes a BLS-signed round every 3 seconds. Nobody, including the organizer and Tinkazo, can know or choose it in advance.
3. **Draw.** `draw` verifies the round's BLS12-381 signature **inside the contract** with a pairing check, derives the seed and selects the winners deterministically. It asks nobody for permission: if the organizer disappears mid-event, anyone can finalize the draw and the winner is the same.
4. **Show.** One of eight full-screen reveals tells the result. The winner is already fixed when the animation starts. The reveal only narrates it.
5. **Verify.** The proof is a link. Whoever opens it watches the page recompute the draw from scratch and gets a verdict: green if the contract attests the list, yellow if the draw was not anchored, red with the reason if anything does not match. If you ran several draws at the same event, the [event link](docs/evento.md) puts them on one page and says whether any is missing.

The full selection algorithm is a normative spec, [Protocol v2](docs/protocolo.md) ([English translation](docs/protocol.en.md)), with test vectors shared by the Rust contract and the TypeScript client ([docs/vectors.json](docs/vectors.json)). Anyone can reimplement it and reach the same winners.

## Check a draw

- **With the proof link.** Every draw ends with a link to the verification page. Opening it recomputes the draw from scratch in the browser and gives the verdict. Checking is free, and it needs no account.
- **A whole night on one page.** An organizer who ran several draws at an event sends them in a single link. The page recomputes them one by one and gives one verdict. It also looks on the network for the other seals that account made that night: if a draw is missing it says so, with its number and its time, and the verdict turns yellow ([docs/evento.md](docs/evento.md), in Spanish).
- **Without Tinkazo.** The seal and the result are public on stellar.expert, the round is on drand's public API, and the selection is in the [protocol](docs/protocol.en.md). The site explains how to put them together [without going through Tinkazo](https://tinkazo.app/como-funciona.html#sin-nosotros).
- **From the history archives.** `node scripts/verificar-archivo.mjs <network> <tx hash>` reads the public Stellar history archives of several organizations and confirms that a seal or draw transaction was in a ledger and when it closed. Green only when two organizations return the same ledger header ([protocol, section 7.2](docs/protocol.en.md)).

<div align="center">
<img src="docs/capturas/readme/resultado-celular.webp" alt="The result of a draw on a phone: the winner holds up their book on the podium, with the rest of the list behind. Below, the card with their name and the Share button" width="250">
<img src="docs/capturas/readme/verificar.webp" alt="The verification page: a sample Test mode draw recomputed in the browser, with the winner and their character, the verdict that it checks out and is on Stellar, and three green checks" width="560">
</div>

## Why Stellar

- **Verifying public randomness on chain is cheap here.** Stellar's native BLS12-381 host functions ([CAP-0059](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0059.md)) let the contract check drand's signature itself. The verification itself costs **0.003 XLM** (measured on testnet on September 16, 2026). The rest of a draw's cost is storage rent, which the network sets and has changed more than once ([history, with dates](docs/deployments.md)). On mainnet, the median of the draws measured so far is 0.148 XLM each ([costs](#costs)).
- **No oracle to run.** The proof is drand's own signature, checkable against its public key years from now. There is no node to keep alive and no operator to trust.
- **Immutable and custody-free.** The contract has no admin, no upgrade path and holds no funds. A new version is a new address: mainnet runs version 0.2.0 at its own address, and every deployment is recorded in [docs/deployments.md](docs/deployments.md).
- **Onboarding that works at a meetup.** In Live mode, organizers sign in with Google and set up their device once. From then on they seal with whatever unlocks it: a fingerprint, a face or a PIN. They can run 5 free events every month, while there's room, and Tinkazo covers the network fee while they have events left ([Costs](#costs)). One who signs in with their own wallet pays the fee from it, a few cents. In Test mode, organizers sign in with Google through Pollar, which holds the key for them, with Varial (formerly Freighter), or with a test account the browser creates and funds, and Tinkazo covers the network fee. The test account works only in Test mode. Nobody needs a wallet to take part.

## What is live today

**Two modes.** The published site opens in **Live** mode, which seals on Stellar's main network, for the draws that count. **Test** mode, picked from the header or with `?red=prueba`, uses Stellar's test network: everything works the same and every draw can be checked, but Stellar wipes that network from time to time. Locally, without the `VITE_STELLAR_NETWORK` variable, the site opens in Test, and a link with `?red=oficial` opens straight in Live mode.

<div align="center">
<img src="docs/capturas/readme/modo-hoja.webp" alt="The Live or Test window, open over the tool with the llama race behind: Live is saved and anyone can check it, and Test is wiped from time to time" width="392">
</div>

| Component | Status | Evidence |
|---|---|---|
| Soroban contract `tinkazo-raffle` on mainnet | Deployed on November 11, 2026, version 0.2.0, up to 300 winners per draw | [`CANQLUVT...VL3K`](https://stellar.expert/explorer/public/contract/CANQLUVTYYZWHT2L75VDW27CWU2LKWB6EBK2AHSMHGIDRC5XSF2EVL3K), the 11,737-byte WASM of the `v0.2.0` release built by GitHub Actions ([how to check the build](docs/deployments.md#verificar-la-compilación)) |
| Soroban contract on testnet | Deployed on October 25, 2026, up to 32 winners per draw. Stellar wipes testnet from time to time | [`CDNWNY26...YV3A`](https://stellar.expert/explorer/testnet/contract/CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A), 11,687-byte WASM |
| Web app | Live | [tinkazo.app](https://tinkazo.app), Test and Live modes, Spanish and English, with the home page also in Portuguese, light and dark. The result does not depend on a server of ours: the contract decides it and anyone can finalize a draw. Small Cloudflare Workers cover the network fee and track how many events each account has left ([workers/patrocinio](workers/patrocinio/README.md)), run company campaigns and team sign-ups ([workers/sala](workers/sala/README.md)) and keep the short links, the named ones and the live night ([workers/enlaces](workers/enlaces/README.md)) |
| The draw tool | Live | A place with people instead of a form: the chosen game is the backdrop, in 3D, and the arrows or a tap on its name switch it. In front stand the prizes and the people on the list, each with their own character ([docs/ux.md](docs/ux.md), in Spanish) |
| Free events for organizers | Live | Organizers who sign in with Google can run 5 free events every month, with all their prizes, while there's room, and more with a coupon. An event is everything they draw within 12 hours of their first seal ([Costs](#costs)). Tinkazo covers the network fee while they have events left ([pricing](https://tinkazo.app/precios.html)) |
| Sealing with a phone or computer | Live | In Live mode, organizers sign in with Google, set up their device once and seal with its unlock (a passkey), without activating the usual account. They get their free events when they set it up, and ask for the monthly ones with a button, the same way and never also through the usual account. The [terms](https://tinkazo.app/terminos.html#sellar-con-tu-aparato) say what is stored, and [docs/amenazas.md](docs/amenazas.md) what it doesn't cover. Participants still need nothing |
| Draw modes | Live | Prizes, turn order (everyone on the list, in order) and Secret Santa, all sealed the same way. In Secret Santa each person gets a private link with only their match, and the full proof stays with the organizer |
| Company campaigns | Live | A company gives away prizes in digital dollars from [tinkazo.app/crear-campana.html](https://tinkazo.app/crear-campana.html). People sign up from their phone with Google, the list is sealed like any other, and the company pays its service fee before sign-up opens ([Costs](#costs)) |
| Paying a prize in digital dollars | Live | When a winner is a Stellar account, the organizer pays from their own account, and the result screen and the proof page show anyone whether it was paid ([docs/premios.md](docs/premios.md)) |
| Luma import | Live | Drop the guest export and pick who gets in: those who checked in, the approved ones, or by hand |
| Verification page | Live | Recomputes any draw in the browser from its proof link, and a whole night's draws from a single link ([Check a draw](#check-a-draw)) |
| The live night, on a phone | Live | A single QR code lets anyone follow all of a night's draws on their phone, along with the room ([The show](#the-show)) |
| Named links | Live | The live night and an event's page can have a short address, `tinkazo.app/<name>`, to say out loud or write by hand. It lasts 30 days from the last time someone came in. The service that keeps it does not know which name it is, but an easy name can be guessed: for a list not everyone should see, use the QR code or the full link ([workers/enlaces](workers/enlaces/README.md#los-nombres), in Spanish) |
| Organizer guide | Live | [tinkazo.app/sorteo-para-meetup.html](https://tinkazo.app/sorteo-para-meetup.html), in Spanish and English, with printable cards for the tables ([docs/kit-organizador.md](docs/kit-organizador.md)) |
| Eight animated reveals | Live | Deterministic: the same round tells the same story on any device, in 3D on every device with WebGL |
| Protocol v2 | Specified | [docs/protocolo.md](docs/protocolo.md) ([in English](docs/protocol.en.md)) and shared vectors that both implementations must pass |
| Protocol v3 | Contract on testnet since December 22, 2026, not deployed on the main network. The site can check a v3 event, and does not run one yet: [`CAYUHUWW...FZDW`](https://stellar.expert/explorer/testnet/contract/CAYUHUWWY7XWHGFPRL7767YN44DBK2YGQFCMRZZZ3TR3YZMYMA5QFZDW) | Events with batches of draws on demand: [docs/protocolo-v3.md](docs/protocolo-v3.md) (in Spanish), shared vectors in [docs/vectors-v3.json](docs/vectors-v3.json), a TypeScript reference and the contract in `contracts/raffle-v3`. Everything sealed with v2 is still checked with v2 |
| Quality gates | Tests in CI, auditors before review | CI runs more than 41,000 tests for the site, its services and its tools, plus more than 180 contract tests, with real quicknet rounds among them. The 33 auditors in [`scripts/`](scripts) (below) check the site and its games |

Tested with a thousand participants (September 22, with the previous engine): the draw ran at 60 frames per second and anchored the same way. Today's reveals are built for up to 200 names on screen.

**Who was actually in the room.** In the first real Luma export we tried, 67 people had registered and 35 checked in. Drawing from the whole export would have given people who were not there half of the places in the draw. The import window proposes those who checked in, says who is left out and why (didn't come, pending, invited, declined), and lets the organizer tick someone who came but was never checked in. The file never leaves the browser, and only names go into the draw.

<div align="center">
<img src="docs/capturas/readme/importar.webp" alt="The import window: a Luma export with 18 rows and the 11 who came selected, each with their own character and the time they arrived. On the side, the 14 approved or everyone can be picked instead" width="860">
<br><sub>The window with a sample export of 18 rows.</sub>
</div>

## The show

Fairness is math. The reveal is what makes a room care. Eight reveals, most of them rooted in Bolivian and Latin American culture, each seeded with the same drand round, so a draw's animation is reproducible:

<div align="center">
<img src="docs/capturas/readme/partidas.webp" alt="The eight games of the selector: llama race, Sapo, spinning tops, pinata, wheel, Guajojo, The Toborochi and Bolillas" width="860">
</div>

| Reveal | What it is |
|---|---|
| Llama Race | Every llama is off to the town party. One by one, some stop for a picnic on the way, and up to eight run the final stretch. With more than 30, they run in heats. The one selected is the first to get there, cut the ribbon and open the party |
| Spinning Tops | The schoolyard game: tops thrown into a chalk ring clash and knock each other out, down to a head-to-head |
| Sapo | The frog toss from fairs and patios: everyone is a little frog singing for rain. With more than twelve, the rest hop into the patio fountain and keep singing from there. Rings hit the wood, dance on a rim and roll away, and the last one stays on the selected frog as a crown: it sings, and it rains for all of them |
| Pinata | The seven-pointed star from the posadas, hanging in the courtyard: with every swing someone catches their candy, and nobody leaves. When it opens, a star comes down to the hands of the selected person |
| Guajojo | A night on a pond in the eastern lowlands, and everyone has a candle. The song of the night bird makes them sleepy: when someone falls asleep their candle goes out and the fireflies tuck them in. The last one awake at dawn is selected, and the bird leaves them a golden feather |
| Toborochi | The toborochi in bloom, the tree of Santa Cruz: everyone sits on their own flower. The south wind sets them loose and they float down like parachutes, until only the last ones remain. Then the hummingbird finds the selected one |
| Bolillas | Marbles in a chalk circle, at sunset on the Uyuni salt flat: taking turns, one pushes another past the line, that one goes back to its owner's hand and paints the salt, and the last one inside paints the whole flat |
| Wheel | A fair in the dark: the light on the pointer visits everyone on the list, and where it stays, the city lights up. When all the prizes go in one show (the All in one game option, a company campaign, or a practice run with the sample list), it spins only once with one light per prize, up to ten, and each prize leaves a medal on its slice |

While the room waits for the public number there is no clock: people ride in colorful buses, five to a bus, each at their own window with their own character, and lean out to say hi while places like La Paz, Uyuni, Cusco or Cartagena go by. The trip comes from the sealed round, so the room and every phone see the same one. The organizer can still switch games right there: each one is picked by its picture in 3D, and none of them shows a winner.

**None of them decides anything.** An *emotion director* writes each draw's story from the same round. In the race a llama stops dead, another trips and two spit at each other. The wheel sometimes comes to a full stop on a name, then stays there or slips one or two slices. In the spinning tops, one gets knocked against the chalk and comes back. The ending cannot be guessed, and an auditor checks across sixteen seeds per game that the story does not give the winner away.

A camera director frames every reveal like a broadcast: it follows the leader, pushes in on the scare, slows down for the photo finish, shakes on impact and, once the winner is revealed, keeps them in view with their name in big letters, on a phone too. All eight are always drawn in 3D with three.js, with no switch, on every device with WebGL. A limited device (no graphics card, little memory) sees the same reveal with less detail, and if it slows down midway the detail drops on its own. On a device without WebGL, the reveal is a picture of each game's world with the people on the list standing in it, so a draw never goes blank.

Music follows the tension and goes silent for a breath right before every winner. In the llama race and the pinata it is a track from Tinkazo's own music service, cut into parts the show strings together, from the intro to the celebration. The other six play Andean music with a beat, synthesized in the browser, which also steps in whenever a track does not arrive. Short captions call each moment on screen, and at the end the winner takes the whole screen, prize in hand, with people from the list cheering behind. Each game's story is in [docs/juegos](docs/juegos) (in Spanish).

In a real draw, a single QR code lets anyone follow the whole night on their phone. Whoever scans it comes in once and stays until the last prize: they see the same trip and the same show, live and half a second behind the room. Their phone checks the number's signature, works out who won on its own and waits for the room before showing it. The link can carry the event's name, to say it out loud. The page in the room has to stay open.

## Security

> **The number that decides the draw does not exist when the list is closed, and a contract on Stellar verifies it.** What stays open is not technology, it is people: that is why everything is shown before that number exists.

**What is closed**

| Risk | Why it can't happen |
|---|---|
| Choosing the winning number | The round is fixed before it exists, at least thirty seconds ahead, and its signature is verified on chain |
| Changing the list after sealing | The fingerprint changes, and the one that counts was recorded before the seed |
| Withholding an unwanted result | `draw` is permissionless: anyone can finalize it, and the winner is the same |
| Drawing twice | The contract keeps the first result and rejects another |
| A reveal showing another winner | Reveals receive the winner already decided, and an auditor checks it in all eight |
| Taking over the contract | It has no admin, it can't be upgraded and it holds no funds |

**What stays open, and what stands against it**

| Risk | What there is |
|---|---|
| **Building the list wrong** before sealing: a name twice, someone missing | "Show the list full screen": the list on the projector with duplicates flagged and a QR so everyone can find themselves on their phone. The receipt has the same search box, and the Luma import proposes only those who checked in |
| **Sealing several times** and publishing the convenient result | The draw number stays in view during the whole wait, so it ends up in the photos. The verification flags repeated seals from the account and the same list sealed earlier from another, and the page for a whole night says whether a draw is missing |
| **A fake site** on the projector | What counts is the contract, and a fake site can't write to it. The draw can be checked on stellar.expert and with drand's public round, [without going through Tinkazo](https://tinkazo.app/como-funciona.html#sin-nosotros) |

Mainnet runs version 0.2.0 of this contract, which changes two things from the one on testnet: up to 300 winners per draw instead of 32, and a draw's entries renewed to 120 days ([deployments](docs/deployments.md)). It does not cap open draws per account or let anyone cancel one, and the round is picked by whoever seals (the contract only requires it to be at least thirty seconds away). Since it cannot be upgraded, any of that would take a new contract at a new address. The full STRIDE analysis is in [docs/amenazas.md](docs/amenazas.md) ([summary in English](docs/threat-model.en.md)), and the plain-language version on the [security page](https://tinkazo.app/seguridad.html).

**Privacy.** The chain keeps the list's fingerprint and other draw data, never the names. The proof travels in the URL fragment, which browsers do not send to servers. The site counts visits with Vercel Web Analytics, without cookies, and cuts every address down to its path before counting ([src/analytics.ts](src/analytics.ts)). Sharing or showing the result big makes a short link, which stores on Cloudflare a copy encrypted in the browser, with the key only in the link's fragment: Tinkazo can't read it. It doesn't expire, so the draw can be checked again. If someone needs it deleted, they ask at hola@tinkazo.app ([workers/enlaces](workers/enlaces/README.md)). The live night keeps, encrypted the same way, the list and where the event is. Both are deleted when the organizer ends it or twelve hours after the last draw, and if their page was closed by then, the next time they open it in that browser. A named link opens for anyone who knows the name or guesses it: the service that keeps it does not know which name it is. When a team signs up for an event with a coupon, its name and its members' names travel encrypted, so Tinkazo can't read them. The service only sees the public address of the account that gets the coupon, and the team sign-up is deleted within 10 hours of opening. When someone signs up for a company campaign with Google, the sign-up screen tells them that Tinkazo keeps their email, name and photo, as the [terms](https://tinkazo.app/terminos.html) explain. When an organizer signs in with Google or with their email in Live mode, the sign-in window says that Tinkazo keeps their name and email to help them with their draws. Both are stored encrypted, only the team sees them, and they are deleted on request at hola@tinkazo.app. News go only to those who ask for them. The service also keeps keyed digests of their Google identifier and email, to recognize them.

## How it compares

Randomness from drand on Stellar is already solved more than once, and it is worth naming who solved it:

| | Spreadsheet or wheel website | [Stellar-VRF](https://github.com/NibrasD/Stellar-VRF) | [Drand-Relay](https://github.com/kaankacar/Drand-Relay) | Tinkazo |
|---|---|---|---|---|
| What it is | A button | An oracle: a contract asks, an off-chain worker delivers the round | A relay that posts drand rounds and a contract that verifies them | A draw for an organizer and a room |
| Who can verify | Nobody | Anyone reading the chain | Anyone reading the chain | Anyone with the link, from a phone |
| Infrastructure to run | None | The oracle worker | The feeder that posts rounds | None: the browser builds the transaction |
| Built for | Anyone, unverifiable | Other contracts | Other contracts | Communities sharing out turns, spots and prizes |

All three verify drand quicknet's BLS signature on chain with CAP-0059. Stellar-VRF and Drand-Relay are primitives for other contracts, and good ones. Tinkazo is the end-user product on top of the same idea: a list committed before the seed exists, a `draw` anyone can trigger, and a proof page that runs on a phone. Off chain, [Wallop](https://wallop.run) does commit and drand for draws without a ledger.

That is why Tinkazo does not publish yet another verifier crate. Its on-chain check, [`drand.rs`](contracts/raffle/src/drand.rs), is 112 lines. What the ecosystem is asking for is a guide that compares the approaches ([stellar-docs#2874](https://github.com/stellar/stellar-docs/issues/2874)), and that is in the plan below. For your own contract there is a short example to copy, with its tests: [examples/drand-randomness](examples/drand-randomness/README.md).

## Costs

What a draw costs on the network is set by the network, not by us, and it moves. Almost all of it is storage rent, and Stellar changes that rate: on September 16, 2026 the same contract paid 0.18 XLM per draw on testnet, three weeks later testnet rent had quadrupled it, and on October 25 it jumped far higher when the network's live state crossed its target, until the network raised that target. The one part that stays put is the BLS verification: **0.003 XLM**, measured on testnet on September 16, 2026.

On mainnet, from [docs/deployments.md](docs/deployments.md):

| What | XLM | How it was obtained |
|---|---|---|
| Uploading the contract code | 14.2453 | Charged by the network, November 11, 2026 |
| Creating the contract instance | 0.0178 | Charged by the network, November 11, 2026 |
| A draw already run (`seal` + `draw`) | 0.148 | Charged by the network: the median of the 11 draws run from November 30 to December 19, 2026, which cost 0.146 to 0.152 ([docs/metricas](docs/metricas/linea-de-base-mainnet.json)) |
| A draw with 3 winners | 0.178 | Projected from simulations |
| A draw with 100 winners | 0.331 | Projected |
| A draw with 300 winners | 0.647 | Projected |

The projections hold while the network's live state stays under 2,000 MB (it was at 1,608 MB on November 11, 2026). Above that, rent multiplies, and docs/deployments.md has the table for each level. In Test mode Tinkazo covers the network fee. In Live mode it does so while the organizer has events left, and an organizer who signs in with their own wallet pays it from there.

**What Tinkazo charges.** Taking part, checking a draw and receiving a prize are always free.

- **Events.** Organizers who sign in with Google can run 5 free events every month, with all their prizes, while there's room. An event is everything they draw within 12 hours of their first seal ([the full rule](https://tinkazo.app/terminos.html#un-evento)). It fits up to 8 draws if they seal with a device they set up, and 2 if they seal another way, and up to 50 prizes, backups included. With more prizes, it uses 2. The first 5 last 60 days, and the ones for each later month last until that month ends. They ask for them with a button and one way only, the device they set up or the usual account, and a coupon adds more. After that, each event is paid for on its own, a purchase that is a pilot today ([What comes next](#what-comes-next)).
- **Company campaigns.** A campaign with prizes in digital dollars (USDC) pays Tinkazo 2% of the prize total, at least 1.50 digital dollars, plus 0.50 for each prize sent to a winner from the campaign panel. The company pays the service fee from its own account before sign-up opens, and all of it is added on top of the prizes, never taken out of them: to give away 120 in three prizes of 40, it puts in 123.90.
- **Withdrawals.** Moving digital dollars from a Tinkazo Google account to another account costs 0.50 per withdrawal, and the least you can withdraw is 1.50.
- **Sending prizes outside a campaign.** Paying a winner from a Tinkazo Google account, with prizes of 1 digital dollar or more, costs the same as in a campaign: 0.50 per prize. It is added on top of the prize, which arrives in full, and the screen shows the total before paying.

Two more paid options for organizers are on the way: buying more events, and phone sign-up for events with a prize handed over in person. Their prices are in [What comes next](#what-comes-next), and the current numbers are always on the [pricing page](https://tinkazo.app/precios.html) ([design](docs/premios.md)).

## Quality

33 auditors in [`scripts/`](scripts) check the site and its games, most of them by running the real site in headless Chrome. These are the main ones:

- **Reveal auditor**, 20 checks per reveal against live drand. The one that matters: the name on screen is the one the protocol fixed.
- **Strict auditor**, which swaps the browser clock to compare two runs frame by frame: same round, same frames, no `Math.random`, never four seconds without something happening, a readable winner plate from the back of the room, with two people and with two hundred, on a phone.
- **Emotion auditor**, sixteen seeds per game: the story arcs vary and the winner's mid-race position does not give it away.
- **Sound auditor**, which hooks every oscillator and measures the effects' pitch, register, volume and gaps, with the music counted apart.
- **UI auditor**, desktop and phone, both themes: broken images, clipped text, contrast, tap targets.
- **Physics auditor**, for the ball drum and the aguayo, two reveals that left the selector but still open with `?demo=`: nobody overlaps, nobody escapes, and the same round gives the same bounces.
- **Collision auditor**, for the spinning tops: every hit really touches, with action and reaction, and nobody passes through anybody.
- **Identification auditor**, with 8, 18 and 50 people: how many get to read their own name before the winner.
- **Mix auditor**, which records what comes out of the speaker and measures loudness by the BS.1770 standard, peaks, how much a projector speaker loses and the winner's hit.
- **Flow auditor**, the UX QA: it goes through the real flow with a test account on five screen sizes plus 200% zoom, and checks that every step has a single main action, whole, in view and with nothing over it, and that every text can be read against what is behind it ([`docs/ux.md`](docs/ux.md)).

## What comes next

Each item has a check anyone can run from outside:

| Item | Done when |
|---|---|
| Five real draws on mainnet, at least three run by someone else with their own account | Five green proof links on mainnet, five organizer addresses, and a short note from each organizer |
| A guide to randomness in Soroban contracts, for the Stellar docs. It is written and waiting for review in [stellar-docs#3223](https://github.com/stellar/stellar-docs/pull/3223), which is linked to [stellar-docs#2874](https://github.com/stellar/stellar-docs/issues/2874) and covers the [accepted scope](https://github.com/stellar/stellar-docs/issues/2874#issuecomment-6017505047) | The guide is merged into the Stellar docs |
| Buying more events one by one, from 1 to 50 at a time, valid for a year. It runs as a pilot today, and the site does not show it to everyone yet | The [pricing page](https://tinkazo.app/precios.html) shows the sale to everyone |
| Phone sign-up for events with a prize handed over in person. The organizer turns it on by paying once for the whole event: 3 digital dollars for up to 150 people or 5 for up to 300. Signing up stays free | The pricing page shows the event price, and an organizer opens an event by paying for it from their account |

Participants still pay nothing, and Tinkazo never holds or moves the prize money: it goes from the organizer's account to the winner's ([design](docs/premios.md)).

## Run it locally

Requires Node 24 and pnpm 11. Copy `.env.example` to `.env.local`: the Pollar key is optional, and without it Google sign-in is hidden (Varial and the test account still work).

```bash
pnpm install
pnpm dev          # http://localhost:5173
pnpm test         # more than 41,000 tests, including protocol v2 against the shared vectors
pnpm build
```

The look of the published site comes from four variables set to `1`, and without them you get the previous one. To see it locally:

```bash
VITE_MUNDO=1 VITE_SITIO_NUEVO=1 VITE_ANOTARSE_NUEVO=1 VITE_NOMBRES=1 pnpm dev
```

The contract needs Rust with the `wasm32v1-none` target:

```bash
cargo test --workspace
cargo build --release --target wasm32v1-none -p tinkazo-raffle
```

Useful URL parameters: `?lang=en`, `?theme=light|dark`, `?red=prueba|oficial` (Test or Live mode, and the published site opens in Live), `?demo=race|sapo|trompo|pinata|wheel|guajojo|toborochi|bolillas` (the games that left the selector, among them `chovena`, `teleferico`, `oruro`, `quien` and `trueque`, still open with their identifier, listed in [docs/juegos.md](docs/juegos.md)), `?instant=1`, `?pose=1`, `?motor=3d` (3D, only where the device can run it), `?motor=2d` or `?motor=clasico` (the 2D drawings and the previous engine, for testing: only on localhost or together with `?auditar=`) and `?grifo=0` (Test mode only: turns off the test-XLM faucet, to try things with a truly empty account, and `?grifo=1` turns it back on).

## Repository

```
index.html, verificar.html      The landing and the tool, and the page that re-runs a draw from its proof
evento.html, vivo.html          A night's draws on one page, and the show on the phone of whoever is watching
lista.html                      The list to review before sealing, on everyone's phone
src/protocol/                   Canonical list, selection, drand, proof
src/stellar/                    Network, wallets and contract client
src/games/                      The games and the scaffolding they share
src/ui/mundo/, src/juntos/      The tool's screen, and the live night
contracts/raffle/               The Soroban contract, in Rust
contracts/raffle-v3/            The v3 contract, not deployed on the main network
workers/                        The small Cloudflare services, one per folder
examples/drand-randomness/      A short contract to copy: verifiable randomness for your own Soroban project
docs/                           Protocol, architecture, threats, deployments, legal, games
scripts/                        Deployment, smoke test and the auditors
```

In English: the [protocol](docs/protocol.en.md) and a [threat model summary](docs/threat-model.en.md). The rest of the documentation is in Spanish: [protocol](docs/protocolo.md), [architecture](docs/architecture.md), [threats](docs/amenazas.md), [deployments and costs](docs/deployments.md), [games](docs/juegos.md), [legal](docs/legal.md), [brand](docs/marca.md), [UX](docs/ux.md).

## Team

Tinkazo was created in Bolivia by **Nicolas Emir Mejia Agreda** ([@nema1502](https://github.com/nema1502)), founder and lead developer, with **Guido Salazar** ([@GuidoSV7](https://github.com/GuidoSV7)), frontend developer. Who looks after each part of the code is written in [CONTRIBUTING.md](CONTRIBUTING.md#las-zonas) (in Spanish).

The name is Bolivian: a *tinkazo* is a hunch, a gut feeling.

## Contributing

Issues and pull requests are welcome. Before writing much code, open an issue, and read [CONTRIBUTING.md](CONTRIBUTING.md) (in Spanish) for how branches, commits and reviews work. To add a reveal, read [docs/juegos.md](docs/juegos.md). A new one starts switched off and gets into the selector only after it passes the auditors, a cultural review and a check of its big moment, and once the maintainer says yes.

**If you find a way to skew a draw, or to make one of the services pay or sign something it should not, email hola@tinkazo.app before making it public** ([how to report](SECURITY.md)). It is the most useful report there is.

## License

[MIT](LICENSE). Copyright (c) 2026 Nicolas Emir Mejia Agreda
