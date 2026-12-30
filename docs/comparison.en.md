# Alternatives, and why Stellar

[En español](comparacion.md)

Checked on December 30, 2026. If something here is out of date, open an issue.

## For whoever runs a draw

| | What you get | Who you have to trust |
|---|---|---|
| A spreadsheet or an ordinary spinning wheel | A name, right away and for free | Whoever is at the keyboard. Nothing is left to check the result with |
| [RANDOM.ORG's draw service](https://www.random.org/draws/) | A company from outside picks the winners and keeps a public record | RANDOM.ORG |
| [wheelofnames.io](https://wheelofnames.io/) | A wheel that can lock the list, set the time and share a link before it spins. According to its site, it uses drand as we do and anyone can check the winner in their browser. We have not tried it | According to its site, you can redo the math. The link is on their page |
| [Wallop](https://wallop.run) | It locks the list, uses drand as we do, plus a second public source, and shows every draw an organizer has run on one public page. Anyone can redo the draw. It isn't open to everyone yet: there's a waitlist to join | You can redo the math. The record is Wallop's own, signed and published so others can copy it |
| Tinkazo | It locks the list, uses drand and shows the draw to a room. Anyone can redo it | You can redo the math. The record is on Stellar, a public network we don't control |

wheelofnames.io and Wallop are the closest to us. The public page with every draw an organizer has run is Wallop's, and we don't have one. Ours shows an organizer's other recent draws inside the page that checks each one.

If it's a small giveaway among friends, a spreadsheet is fine.

## For whoever writes contracts

Other teams used drand on Stellar before we did.

| | [Stellar-VRF](https://github.com/NibrasD/Stellar-VRF) | [Drand-Relay](https://github.com/kaankacar/Drand-Relay) | Tinkazo |
|---|---|---|---|
| What it is | An oracle. A contract asks and a service from outside delivers the number | A relay that posts drand's numbers, and a contract that verifies them | A draw, for an organizer and a room |
| What has to keep running | The oracle's service | The service that posts the numbers | Nothing for the check itself. Anyone can send the number to finish a draw |
| Made for | Other contracts | Other contracts | People |

All three verify drand's signature inside the contract. The first two are building blocks for other contracts, and good ones. That's why we don't publish another one. If you're writing your own contract, there's a [short example to copy](../examples/drand-randomness/README.md), with its tests. We also wrote a guide for the Stellar docs that compares the ways to get randomness, and it is [waiting for review](https://github.com/stellar/stellar-docs/pull/3223). Our contract's check is in [`drand.rs`](../contracts/raffle/src/drand.rs).

## Why Stellar

- **The contract checks the number by itself.** Stellar has the operations for that signature built in ([CAP-0059](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0059.md)). There is no operator in the middle to trust.
- **Nobody can edit the record,** including us. The contract has no administrator and can't be upgraded.
- **People don't need to know it's there.** An organizer signs in with Google and locks the list with a fingerprint, a face or a PIN. People who take part don't need a wallet.

What the network charges changes over time. The measurements, with their dates, are in [deployments](deployments.md), in Spanish.
