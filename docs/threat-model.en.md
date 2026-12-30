# Threat model: summary in English

A summary of [amenazas.md](amenazas.md) for readers who don't read Spanish. The Spanish document is the complete one, with every mitigation and its date. The protocol it refers to is in [protocol.en.md](protocol.en.md).

The product promises that **anyone can check a draw**. This document says what backs that promise, what doesn't yet, and what we decided not to do.

## What is protected

| Asset | Why it matters |
|---|---|
| The draw result | It is the product |
| The participant list | Real people's names. In a regular draw they never reach a server in readable form: the only stored copy is the short link's, encrypted in the browser. In a company campaign the room keeps each person's account or line and their encrypted name until it is deleted after 24 hours. With the profile switched on, Tinkazo also keeps the readable email, name and photo of whoever signs up with Google in a people campaign (see Open, and said out loud) |
| The receipt | It lets a third party redo the draw years later |
| The organizer's account | It signs the transactions and pays the fees |

## Who could attack, and what they can't do

| Actor | Can | Cannot |
|---|---|---|
| The organizer | Choose the list, when to seal, what to publish | Choose the seed: it does not exist when the list is sealed |
| A participant | Read and recompute the receipt | Sign anything or touch the contract |
| Anyone watching | Read the chain, finalize a pending draw | Seal on someone else's behalf |
| A drand relay | Serve a round or not | Forge a round: the signature is checked against the public key |
| The drand network | Sign rounds | Cheat without compromising the League of Entropy threshold |
| Whoever hosts the site | Serve a different site | Change what is already on chain |
| The short-link service (`c.tinkazo.app`, Tinkazo's, on Cloudflare) | Store and return a receipt's encrypted copy; see the IP address of whoever creates or opens it, when, and its size; delete it on request | Read it: the key travels in the link's fragment and never reaches it. Alter it unnoticed: the encryption authenticates it and the page recomputes the draw |
| The venue's network | Cut or intercept traffic | Forge a signature |

## Covered

- **Sealing for someone else:** `seal` requires `organizer.require_auth()`.
- **A made-up round:** `draw` verifies the BLS12-381 signature against quicknet's fixed public key inside the contract (CAP-0059).
- **Changing a name after sealing:** the SHA-256 of the list is on chain; any change gives a different hash and verification turns red.
- **Drawing twice for a better result:** `draw` stores the result once (`AlreadyDrawn`).
- **Blind reruns** (the `try_call` attack on the network PRNG described in [rs-soroban-sdk#1748](https://github.com/stellar/rs-soroban-sdk/issues/1748)): not applicable. Tinkazo doesn't use the network PRNG; the result comes from a drand round's signature, which doesn't exist at seal time and is unique per round, so every `draw` attempt gives exactly the same result and the contract keeps the first.
- **Picking a round that already exists:** `seal` requires the round to be born at least 30 seconds later, and at most 30 days.
- **A game showing another winner:** games receive the winner already decided, and an auditor checks every game against the protocol.
- **The organizer holding back a result they dislike:** `draw` needs no permission; anyone can finalize, and the verification page offers it.
- **Names leaking:** what goes on chain is the list's fingerprint, the number of entries, how many winners, the round, the seal's time and block number, the prize or title you wrote, the organizer's address and the draw's number. Running the draw adds the proof the round published, the number the round decided, the draw's time, whether it has been drawn, its block number and the winners' positions. Names never go on chain; the receipt travels in the URL fragment, which browsers don't send to servers; QR codes and avatars are drawn in the browser. During a draw, the only request that leaves the browser is the beacon round. Sharing or showing the result big then makes a short link, which stores on Cloudflare a copy encrypted in the browser (AES-GCM, a fresh 16-byte key per link) with the key only in the link's fragment.
- **A short link pointing somewhere else:** opening one only accepts a `verificar.html` or `evento.html` path on the same site.
- **Taking over the contract:** it has no admin, cannot be upgraded and holds no funds. There is no privilege to take.

## Open, and said out loud

**Commitment selection.** An organizer seals five different lists against five rounds and publishes only the receipt that suited them. Each draw is valid on its own. Today every seal is public under the organizer's address, and the verification page lists the other seals from that address and flags the same list hash sealed again, and the same head count with another hash. Since October 4, 2026 it also flags the same list sealed by **another** account, and the draw number is shown big during the wait so it ends up in the room's photos before the deciding number exists. The attack is visible, not closed. Closing it would require the organizer to announce the draw id through a channel they don't control before sealing.

**Padding the list before sealing.** The seal stops changes after the fact, not a bad list from the start: an organizer can add a friend three times with small variations, add filler names, or leave someone out. Today the list can come from a third party (the Luma import proposes only those who checked in, because in our own tests about half the people who signed up never came), the import window groups names that match ignoring accents and case, and the full list travels in the receipt. Since October 4, 2026 the list can be shown to the room **before sealing**: full screen on the projector, duplicates flagged, with a QR that opens the same list on everyone's phone with a search box; the receipt has the same search ("you are number 37 of 120"). Still missing: a per-participant proof ("you were entry 37 of 120"), and a protocol v3 that sorts the canonical list and rejects the same hash sealed twice by the same address.

**Free mode.** Without the contract, nobody witnesses that the list existed before the seed. Verification shows yellow, not green.

**Testnet is wiped from time to time.** According to Stellar's documentation, testnet resets typically happen 2 to 4 times a year, at 17:00 UTC, and are announced at least two weeks ahead on the Stellar Dashboard and in the developer community channels. Each reset clears ledger entries, transactions and history, on Core, Horizon and the RPC. The reset once expected for December 2026 was taken off the official calendar on November 24, 2026. No date holds forever: what holds is that testnet gets reset from time to time. Anchored testnet receipts stop verifying after each reset. Real draws with outside participants have to be on mainnet. Receipts always carry the round signature, so the math can still be redone and the verdict drops to yellow instead of failing.

**What a reset means for Tinkazo, plainly.** The contract address disappears and another contract has to be deployed. Every anchored receipt that was shared stops verifying. They don't degrade, they die: whoever opens the link finds out it could not be checked. Draw ids start again at one, so an old receipt can end up pointing at a different draw of the new contract, which is worse than not verifying. A record on the main network doesn't depend on Tinkazo. One on testnet lasts only until the next reset.

**How the project finds out and what gets done that day.** Stellar announces each reset at least two weeks ahead, on its dashboard and in the developer community channels. This repository has no automatic alert for those resets (`scripts/vigilar-red.mjs` watches network costs, not resets), so those channels have to be followed. Replacing the testnet contract follows `docs/deployments.md` (its deploy section and the official list in `src/stellar/deployments.json`). Tied to the control draw, draw #165 of the testnet contract that is now among the previous ones (`CD2SSHBU...`), are the cases in `scripts/check-verificacion.mjs` that name #165 or that address and the other previous contract's (`CONTRATO_TESTNET` and `CONTRATO_ANTERIOR`): they have to be changed to a draw of the new contract. The See a real draw, verified link in `index.html` does not depend on these resets: it is on the main network. The tests in `src/stellar/registro.test.ts` and `src/contar.test.ts` also name #165, but neither reads the network. The first has the address of the previous contract fixed and uses recorded responses, and the second takes its contract from the first of the previous ones in `src/stellar/deployments.json` and uses #165 only as an example number.

**Third-party mainnet RPC.** The site reaches Stellar's main network through two public endpoints, `mainnet.sorobanrpc.com` and `rpc.lightsail.network`. Neither is run by the SDF. Sealing moves to the second if the first fails. The page that checks a draw only reads the first. If both are down, nobody can seal from the site until one is back.

**Short links.** Anyone with the link, the photo or the QR code sees the whole list, as with the long link, and the short link's QR scans easily from the back of the room. The copy doesn't expire, so the draw can be checked again; the interface doesn't delete it (that cut verification for everyone who had it), and Tinkazo deletes it on request at hola@tinkazo.app with the Worker's secret. If the service is down, sharing falls back to the long link within five seconds, but a short link already shared won't open until it's back. Creating links is rate-limited (256 KB each, 60 per hour per IP address, 2,000 a day), which doesn't stop someone from spending the daily quota or, since nothing expires, filling the free plan's 5 GB (at 512 MB a day, about ten days of sustained abuse; the previous cap of 20,000 a day did it in one).

**Sealing with the organizer's device.** An organizer can set up a phone or computer and seal with its unlock (a passkey). Each device has its own account, which holds no money, and the service only accepts from it a `seal` call to the official contract, signed with the person verified by the device. The account code comes from Stellar's smart account kit, which says it has had no independent audit. The service keeps keyed digests (HMAC) of the Google identifier and the email, never the readable values, with no expiry and no route to delete them. Backup exports carry all of it, including seal records that are later purged. Setup requires confirming the Google account. Email alerts are off. Turning on `LLAVE_AVISO_CORREO` alone would not help: the site uses a fresh session that does not include the email address. If someone uses draws on that device, the organizer may notice fewer draws left when checking the balance. A lost device is marked in Your account, from any device where the organizer signed in with Tinkazo's Google sign-in or that has their key: it lists their devices, and Remove asks to confirm with Google again. An organizer who doesn't see that list or can't sign in writes from the email of their Google account, and the operator marks it (only if that email matches the account's owner). Until it is marked, the device stays active and takes one of their four slots. Marking it stops seals through Tinkazo's service, not the key's power over its account on the network. The verification page can't tell that two device accounts belong to the same person.

**Linking someone else's older account by hand (covered, with a gap).** Linking shares the available draws. The operator confirms ownership of both accounts by email. The service checks that the email identifies just one organizer, the older account is on the books, no other organizer has it under any alias, and the index shows no different email. Only that last check allows a logged override, after replies from both addresses. If the account is missing from the index, there is no mismatch warning. The operator must check the email with the provider before linking.

**Running out of a shared budget (mitigated).** The monthly seal limit applies per organizer across their accounts. Separate budgets for device setup, sealing and account maintenance are shared by everyone. Each caps spending over the past 24 hours. When the sealing budget runs low, even organizers with draws left and room under their monthly limit may have to wait to seal.

**The profile table.** It is off by default in the code, and switched on for the live site since November 28, 2026. With the permission the phone sends when its screen said so, the sala Worker keeps, readable and with no expiry, the email, name, photo address and Google account identifier of whoever signs up with Google in a people campaign, until the person asks for it to be deleted at hola@tinkazo.app. No route, screen or log returns a profile. It can only be read by signing in to Tinkazo's Cloudflare account and opening the dashboard. According to Cloudflare's documentation, Data Studio requires at least Editor access to the Worker that implements the object, and every query run in Data Studio is recorded in the account's audit log (https://developers.cloudflare.com/durable-objects/observability/data-studio/). Cloudflare's Workers authorization page for Durable Objects (https://developers.cloudflare.com/workers/authorization/durable-objects/) says the Metadata Read-Only role includes the object's metrics, logs and traces, without granting access to the data stored in it. Cloudflare as the provider could read it too. The queries to count and delete a profile are in the Spanish operations sheet ([operacion.md](operacion.md)).

**drand's long-term operation.** Randamu, drand's corporate steward, closed in February 2026, as [the company itself says](https://github.com/randa-mu). The network is run by the League of Entropy, the four relays answer, and the risk is watched, not solved.

## Decided not to do

| Decision | Why |
|---|---|
| Encrypt the list in the receipt | Without the names nobody can recompute, and recomputing is the product |
| Keep anything readable on a server | A server is something you'd have to trust. Since October 21, 2026 there is one, for short links, and it only holds encrypted copies without the key and decides nothing. Company campaigns have their room, deleted after 24 hours. The exception, decided on November 27, 2026 and switched on for the live site the next day, is the profile of whoever signs up with Google in a people campaign (see The profile table) |
| Offer a button to delete a short link | Deleting it leaves everyone who got it without a receipt and can look like hiding a result. It is deleted on request |
| Make the contract upgradable | An upgradable contract has an admin who can change the rules later |
| Use the ledger hash as seed | A validator can influence it, and it leaves no signature a third party can check years later |
