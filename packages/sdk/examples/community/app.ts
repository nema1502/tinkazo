import { Tinkazo, type Ticket } from "tinkazo";
import * as offline from "tinkazo/offline";
import { campaign, play } from "./campaign.js";

export interface Store {
  load(): Promise<{ tickets: readonly Ticket[]; receipt?: string; result?: string } | undefined>;
  save(state: { tickets: readonly Ticket[]; receipt?: string; result?: string }): Promise<void>;
}

// Show this in your own UI before asking to connect.
export const game = campaign(offline);

// Run on demand, or from a worker with the same private store after the tab closes.
export async function run(store: Store) {
  return play(
    () => Tinkazo.connect({ network: "testnet" }),
    receipt => Tinkazo.verify(receipt),
    await store.load(),
    state => store.save(state),
  );
}
