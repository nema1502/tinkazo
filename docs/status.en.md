# What is live today

[En español](estado.md)

Checked on December 25, 2026. What the site has switched on is public at [tinkazo.app/banderas.json](https://tinkazo.app/banderas.json).

<img src="capturas/readme/hero.webp" alt="The home page in Live mode: Draws that anyone can check, a crowd of vinyl figures above the button to sign in and draw for free, a button for companies, and a llama race behind them" width="860">

## Two modes

The site opens in **Live** mode, which seals on Stellar's main network, for the draws that count. **Test** mode, picked from the header or with `?red=prueba`, uses Stellar's test network. It works the same way and every draw can be checked, but Stellar wipes that network from time to time.

<img src="capturas/readme/modo-hoja.webp" alt="The Live or Test window over the tool: Live is saved and anyone can check it, and Test is wiped from time to time" width="392">

## What works for everyone

| Piece | What it does |
|---|---|
| The draw tool | You choose a game as the backdrop, add the prizes and the people, and each person gets their own character. In Spanish and English, light and dark. The home page is also in Portuguese |
| Bringing the list | Paste the names or drop in the guest file from Luma or Excel. With Luma it suggests those who checked in, says who is left out and why, and lets you tick someone who came but was never checked in. The file never leaves the browser, and only names go into the draw |
| Showing the list first | The list goes on the big screen with repeated names marked and a QR code, so people can look for themselves before it is sealed |
| Sealing with your own device | An organizer signs in with Google, sets up a phone or computer once and seals with what unlocks it: a fingerprint, a face or a PIN. [What it does not cover](threat-model.en.md) |
| Prizes, turns and Secret Santa | All sealed the same way. In Secret Santa each person gets a private link with only their match, and the full proof stays with the organizer |
| Eight games | They show the result and decide nothing. [What happens in each one](games.en.md) |
| Following from a phone | One QR code lets anyone follow a night's draws, along with the room. The page in the room has to stay open |
| Checking a draw | The link redoes the draw in the browser. Green means the contract confirms the list. Yellow means there is something to look at, for example that the draw was not recorded on Stellar. Red means something does not match, and it says what |
| Checking a whole event | One link puts its draws on one page and says if one is missing. [How it works](evento.md), in Spanish |
| Named links | A live night or an event page can have a short address, `tinkazo.app/<name>`. The address lasts 30 days from the last visit, and [some copies stay longer](privacy.en.md#in-our-services). An easy name can be guessed, so for a private list use the QR code or the full link |
| Company campaigns | For a company that runs a draw with its brand, with a prize it hands over in person or in digital dollars (USDC). People sign up on their phones with Google, the list is sealed like any other, and the company pays a flat price before sign-up opens. Sending each prize in dollars costs extra |
| Paying a prize | When the winner has a Stellar account, the organizer pays from their own account, and the result shows whether it was paid. [How prizes work](premios.md), in Spanish |
| Guide for organizers | [A page for meetups](https://tinkazo.app/sorteo-para-meetup.html?lang=en), with cards to print for the tables |

<img src="capturas/readme/importar.webp" alt="The import window with a sample guest file of 18 rows. The 11 who came are selected, each with their own character and the time they arrived. On the side, the 14 approved or everyone can be picked instead" width="860">

The import window, with a sample guest file of 18 rows and made-up names.

## Who needs an account

Whoever organizes signs in. To watch, follow and check, nobody needs one. People who take part are asked to sign in with Google in two cases: to get their team's coupon at an event with coupons, and to sign up for a company campaign and receive its prize.

## The contracts

| Contract | Where | State |
|---|---|---|
| Draws, version 0.2.0 | [Stellar's main network](https://stellar.expert/explorer/public/contract/CANQLUVTYYZWHT2L75VDW27CWU2LKWB6EBK2AHSMHGIDRC5XSF2EVL3K) | Live since November 11, 2026. Up to 300 winners per draw |
| Draws, for testing | [Test network](https://stellar.expert/explorer/testnet/contract/CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A) | Since October 25, 2026. Up to 32 winners per draw |
| Events with many draws, version 3 | [Test network](https://stellar.expert/explorer/testnet/contract/CAYUHUWWY7XWHGFPRL7767YN44DBK2YGQFCMRZZZ3TR3YZMYMA5QFZDW) | Since December 22, 2026. It is not on the main network, and the site can check one of these events but does not run them yet. [The design](protocolo-v3.md), in Spanish |

None of them has an administrator, can be upgraded or holds money. A new version is a new address, and all of them are listed in [deployments](deployments.md), with how to check that the code on the network is the code in this repository.

Some names in the first contract still say *raffle*, from before the name settled. They are part of a published interface, so they stay. Tinkazo is for draws that are free to enter, and the [terms](https://tinkazo.app/terminos.html?lang=en) don't allow any other kind.

## What only works on the test network

- [The package to run draws from a program](../packages/sdk/README.md)
- [The server for AI assistants](../packages/mcp/README.md)

Neither is on npm yet.

## The services behind the site

The result does not depend on a server of ours: the contract decides it, and anyone can finish a sealed draw. A few small Cloudflare services do the rest.

- [workers/patrocinio](../workers/patrocinio/README.md) pays the network fee and tracks how many events each account has left
- [workers/sala](../workers/sala/README.md) runs campaigns and team sign-ups
- [workers/enlaces](../workers/enlaces/README.md) keeps the short links, the named ones and the live night

What each one stores is in [what we store](privacy.en.md).
