# How we test

The details are in Spanish: [games](juegos.md) and [the user experience](ux.md).

## On every change

[The automated tests](https://github.com/nema1502/tinkazo/actions/workflows/ci.yml) run on every pull request and on every change to the main branch. A change doesn't go in if one fails. On December 25, 2026 there were more than 47,000 for the site and its services, and 184 for the contracts, with real drand numbers among them.

The contract, in Rust, and the site, in TypeScript, have to give the same result on the same [public test draws](vectors.json).

## Before a review

Programs in [`scripts/`](../scripts) open the real site in a browser and measure it. They start with `audit-`. These are the main ones:

| What it checks | The question it answers |
|---|---|
| Games | Is the name on the screen the one the protocol chose? It also runs 19 other checks on each game, against live drand |
| Repeatability | Do two runs with the same number draw the same frames? Can the winner's name be read from the back of the room, with two people and with two hundred? |
| Suspense | Over sixteen draws per game, does the story give the winner away? |
| Names | With 8, 18 and 50 people, how many get to see their own name before the winner comes out? |
| Collisions | In the spinning tops, does every hit really touch, and does nobody pass through anybody? |
| Sound | Are the effects in tune, at the right volume and without long gaps? |
| Loudness | How does it come out of the speaker, and how much is lost on a projector's small one? |
| Interface | On a computer and a phone, in light and dark: broken images, cut text, contrast and the size of the buttons |
| The whole flow | With a test account, on five screen sizes and at 200% zoom: does each step have one main action, in view and with nothing over it? |

## What this doesn't prove

Tests show that the code does what we wrote. They don't show that the list was right or that people like it. What the protocol doesn't cover is in the [threat model](threat-model.en.md).
