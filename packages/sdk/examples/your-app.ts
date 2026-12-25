/**
 * Draws inside an app that already has its own users, a wallet in the browser and a server.
 *
 * Copy the pieces you need. Entering is free: chances come from what people did, never from what they paid.
 */
import { Tinkazo, keySigner, type DrawResult, type PersonById, type SealedDraw, type Signer, type Ticket } from "tinkazo";

/** A row of your database. */
export interface Row {
  id: string;
  name?: string;
  /** How many things they did in the campaign. */
  done: number;
}

/** Whoever did nothing is not on the list, and nobody has more than 10 chances. Write that in the rules of your campaign. */
export const toPeople = (rows: readonly Row[]): PersonById[] =>
  rows.filter((r) => r.done > 0).map((r) => ({ id: r.id, ...(r.name ? { name: r.name } : {}), entries: Math.min(r.done, 10) }));

/** The wallet your app already has, whatever its functions are called. It can give back the transaction inside another one that pays the fee. */
export const walletSigner = (wallet: { address(): string | undefined; sign(xdr: string): Promise<string> }): Signer => ({
  getAddress() {
    const address = wallet.address();
    if (!address) throw new Error("Sign in first.");
    return address;
  },
  signTransaction: (xdr) => wallet.sign(xdr),
});

/** In the browser: whoever organizes seals with their wallet. Send what it returns to your server right away, before the number exists. */
export async function sealInBrowser(tinkazo: Tinkazo, what: string, people: readonly PersonById[]): Promise<Pick<SealedDraw, "receipt"> & { tickets: readonly Ticket[] }> {
  const sealed = await tinkazo.seal({ what, people, winners: 1, codes: true });
  return { receipt: sealed.receipt, tickets: sealed.tickets ?? [] };
}

/** What the browser sent, and what was agreed for the campaign. */
export interface Sent {
  receipt: string;
  tickets: readonly Ticket[];
}
export interface Agreed {
  what: string;
  people: readonly PersonById[];
}

/**
 * On your server, the moment it arrives: nobody has to believe the browser, which could seal the same list many times and send you the draw
 * it likes. So take one per campaign, the first one, and only while its number does not exist. If this does not throw, save `sent`.
 */
export async function takeOnServer(sent: Sent, agreed: Agreed, secret: string, now = Date.now()): Promise<void> {
  const tinkazo = await Tinkazo.connect({ signer: keySigner(secret) });
  // It reads the seal from the network, and it throws if these tickets are not the list that was sealed.
  const sealed = await tinkazo.resume(sent.receipt, { tickets: sent.tickets });
  if (sealed.drawsAt.getTime() <= now) throw new Error("It came too late: its number may already be known.");
  if (sealed.what !== agreed.what || sealed.winners !== 1 || sealed.alternates !== 0) throw new Error("That is not the draw of this campaign.");
  // Counting the tickets too: the same person with two codes would have twice the chances.
  const chances = new Map(sent.tickets.map((t) => [t.id, t.entries]));
  const { length } = agreed.people;
  if (sent.tickets.length !== length || chances.size !== length || agreed.people.some((p) => chances.get(p.id) !== (p.entries ?? 1))) throw new Error("Those are not the people of this campaign.");
}

/** On your server, with what you saved: waits for the number and records the result. If it fails, call it again: the winners do not change. */
export const finishOnServer = (sent: Sent, secret: string): Promise<DrawResult> => Tinkazo.finish(sent.receipt, { signer: keySigner(secret), tickets: sent.tickets });

/** All on your server: one account seals, and another one of yours pays the network fee. */
export async function drawOnServer(what: string, people: readonly PersonById[], keys: { organizer: string; feePayer: string }, save: (tickets: readonly Ticket[]) => Promise<void>): Promise<DrawResult> {
  const tinkazo = await Tinkazo.connect({ signer: keySigner(keys.organizer), feePayer: keySigner(keys.feePayer) });
  const sealed = await tinkazo.seal({ what, people, winners: 1, codes: true, onTickets: save });
  return sealed.draw();
}
