/**
 * A whole draw, in Node. No account and no key: it runs on the Stellar test network.
 *
 *   node node.mjs
 */
import { Tinkazo } from "tinkazo";

const tinkazo = await Tinkazo.connect({ network: "testnet" });

const sealed = await tinkazo.seal({
  what: "3 places at the workshop",
  // Entering is free.
  people: ["Ana Quispe", "Beto Rojas", "Carla Paz", "Nora Vega", "Hugo Soto"],
  winners: 3,
});
console.log(`Draw ${sealed.id} is sealed: ${sealed.count} people.`);
console.log(`The number that decides comes out at ${sealed.drawsAt.toLocaleTimeString()}. Nobody knows it yet.`);

const result = await sealed.draw();
for (const { place, name } of result.winners) console.log(`${place}. ${name}`);

const check = await Tinkazo.verify(result.receipt);
console.log(check.summary);
console.log(`\nAnyone can check it here:\n${result.receipt}`);
