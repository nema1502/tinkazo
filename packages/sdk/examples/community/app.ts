import { Tinkazo } from "tinkazo";
import * as offline from "tinkazo/offline";
import { campaign, play, type Saved } from "./campaign.js";

export interface Store {
  load(): Promise<Saved | undefined>;
  /** With undefined, forget what was saved: nothing was sealed, or the test network was erased. */
  save(state: Saved | undefined): Promise<void>;
}

// Show this in your own UI before asking to connect.
export const game = campaign(offline);

let ready: Promise<Tinkazo> | undefined;
// Call it when your screen opens, so at the moment of the draw there is nothing left to prepare. If it fails, say so then and call it again.
export function prepare(): Promise<Tinkazo> {
  ready ??= Tinkazo.connect({ network: "testnet" }).catch((e: unknown) => {
    ready = undefined;
    throw e;
  });
  return ready;
}

// Run on demand, or from a worker with the same private store after the tab closes.
export async function run(store: Store) {
  return play(
    prepare,
    receipt => Tinkazo.verify(receipt),
    await store.load(),
    state => store.save(state),
  );
}
