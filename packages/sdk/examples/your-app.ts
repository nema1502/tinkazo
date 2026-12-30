/**
 * Draws inside an app that already has its own users, a wallet in the browser and a server.
 *
 * Copy the pieces you need. Entering is free: chances come from what people did, never from what they paid.
 */
import { Address, FeeBumpTransaction, Networks, TransactionBuilder } from "@stellar/stellar-sdk";
import { TINKAZO_CONTRACT, Tinkazo, keySigner, type DrawResult, type PersonById, type SealedDraw, type Signer, type Ticket } from "tinkazo";

/** A row of your database. */
export interface Row {
  id: string;
  name?: string;
  /** How many things they did in the campaign. */
  done: number;
}

/** A name with nothing to see, such as one made of invisible characters. The package shows the id instead, and people do use them. */
const blank = (name: string | undefined): boolean => !name || /^[\p{White_Space}\p{Default_Ignorable_Code_Point}\u2800]*$/u.test(name);

/** Whoever did nothing is not on the list, and nobody has more than 10 chances. Write that in the rules of your campaign. */
export const toPeople = (rows: readonly Row[]): PersonById[] =>
  rows.filter((r) => r.done > 0).map((r) => ({ id: r.id, ...(r.name && !blank(r.name) ? { name: r.name } : {}), entries: Math.min(r.done, 10) }));

/**
 * The wallet your app already has, whatever its functions are called. It can give back the transaction inside another one that pays the fee.
 *
 * `saidNo` tells if what `sign` threw is the person saying no or closing the window, and not a failure. Then the page knows right away that
 * nothing was sealed. When in doubt, false: it takes a few seconds more, to look for the seal on the network.
 */
export const walletSigner = (wallet: { address(): string | undefined; sign(xdr: string): Promise<string>; saidNo(error: unknown): boolean }): Signer => ({
  getAddress() {
    const address = wallet.address();
    if (!address) throw new Error("Sign in first.");
    return address;
  },
  async signTransaction(xdr) {
    try {
      return await wallet.sign(xdr);
    } catch (e) {
      if (!wallet.saidNo(e)) throw e;
      return { signedTxXdr: "", error: { code: -4, message: "The person said no." } };
    }
  },
});

/** In the browser, to pass as `feePayer`: your server pays the network fee. `ask` sends the transaction to `payFee` and gives back what it returns. */
export const paidByServer = (address: string, ask: (xdr: string) => Promise<string>): Signer => ({ getAddress: () => address, signTransaction: (xdr) => ask(xdr) });

/** One XLM. A seal costs much less, and only what the network asks for is paid. */
const MOST_FEE = 10_000_000n;

/**
 * On your server: signs to pay the fee of a seal, or of recording its result, and nothing else. Anyone can send you anything here, and what
 * you sign spends your balance. So it has to be one of those two in the Tinkazo contract, from an account of yours, with your account as the
 * one that pays and a fee with a limit. The result is only asked for by `sealed.record()`. Ask for a session too, and limit how many each person can ask for.
 *
 * Give back what this returns and do not send it to the network: the browser does that, and it has to know how it ended.
 */
export async function payFee(xdr: string, secret: string, allowed: { organizers: ReadonlySet<string> }): Promise<string> {
  const signer = keySigner(secret);
  const address = String(await signer.getAddress());
  const outer = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
  if (!(outer instanceof FeeBumpTransaction) || outer.feeSource !== address || BigInt(outer.fee) > MOST_FEE) throw new Error("That is not a fee to pay.");
  const { source, operations } = outer.innerTransaction;
  const [asked] = operations;
  const call = operations.length === 1 && asked?.type === "invokeHostFunction" && asked.func.type === "hostFunctionTypeInvokeContract" ? asked.func.invokeContract : undefined;
  if (!call || Address.fromScAddress(call.contractAddress).toString() !== TINKAZO_CONTRACT || !["seal", "draw"].includes(String(call.functionName))) throw new Error("That is not a seal or its result.");
  if (!allowed.organizers.has(source)) throw new Error("That account is not one of yours.");
  const signed = await signer.signTransaction(xdr, { networkPassphrase: Networks.TESTNET, address });
  return typeof signed === "string" ? signed : signed.signedTxXdr;
}

/**
 * In the browser: whoever organizes seals with their wallet. Send what it returns to your server right away, before the number exists.
 *
 * `save` keeps the tickets before anything is sent, on your server or in `localStorage`. Without them nobody can tell whose code is whose,
 * and the page can close while the wallet is open. If this fails or never comes back, do not seal again yet: with what you saved,
 * `tinkazo.earlier(tickets)` says if the seal went in, and `tinkazo.resume(id, { tickets })` picks it up. It can take two minutes to show up.
 *
 * `show` puts a text on the page while it waits for the network after the wallet. It is a few seconds, or up to a minute if something failed.
 */
export async function sealInBrowser(
  tinkazo: Tinkazo,
  what: string,
  people: readonly PersonById[],
  save: (tickets: readonly Ticket[]) => void | Promise<void>,
  show: (text: string) => void,
): Promise<Pick<SealedDraw, "receipt"> & { tickets: readonly Ticket[] }> {
  const onProgress = ({ secondsLeft }: { secondsLeft: number }): void => show(`Checking that the list was sealed. ${Math.ceil(secondsLeft)} seconds at most.`);
  const sealed = await tinkazo.seal({ what, people, winners: 1, codes: true, onTickets: save, onProgress });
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

/** A text is sealed with its spaces in order: a double one, or one at the end, does not make another draw. */
const asSealed = (what: string): string => what.normalize("NFC").replace(/\s+/g, " ").trim();

/** The number has to be at least this far ahead, in case the clock of your server is a little late. Keep it on time with NTP. */
const STILL_AHEAD_MS = 15_000;
/** And at most this far. This package never waits two minutes, and with a changed one your campaign could wait for a month. */
const MOST_AHEAD_MS = 5 * 60_000;

/**
 * On your server, the moment it arrives: nobody has to believe the browser, which could seal the same list many times and send you the draw
 * it likes. So take one per campaign, the first one, and only while its number does not exist. If this does not throw, save `sent`.
 */
export async function takeOnServer(sent: Sent, agreed: Agreed, secret: string, now = Date.now()): Promise<void> {
  // The number of a draw or its transaction would be read too, and with one of those `finishOnServer` cannot finish the draw.
  if (!sent.receipt.includes("#")) throw new Error("Send the receipt, with its whole link, and not a number or a transaction.");
  const tinkazo = await Tinkazo.connect({ signer: keySigner(secret) });
  // It reads the seal from the network, and it throws if these tickets are not the list that was sealed.
  const sealed = await tinkazo.resume(sent.receipt, { tickets: sent.tickets });
  // The receipt has to say which transaction sealed it, and the network has to agree. It is missing too if the network did not answer.
  if (!sealed.transaction) throw new Error("The network does not confirm how it was sealed. Try again in a few seconds.");
  if (sealed.drawsAt.getTime() < now + STILL_AHEAD_MS) throw new Error("It came too late: its number may already be known.");
  if (sealed.drawsAt.getTime() > now + MOST_AHEAD_MS) throw new Error("Its number comes out too far ahead.");
  if (sealed.what !== asSealed(agreed.what) || sealed.winners !== 1 || sealed.alternates !== 0) throw new Error("That is not the draw of this campaign.");
  // Counting the tickets too: the same person with two codes would have twice the chances. And the name: the code comes from the id only.
  const tickets = new Map(sent.tickets.map((t) => [t.id, t]));
  const { length } = agreed.people;
  const agrees = (p: PersonById): boolean => tickets.get(p.id)?.entries === (p.entries ?? 1) && tickets.get(p.id)?.name === (blank(p.name) ? p.id : p.name);
  if (sent.tickets.length !== length || tickets.size !== length || !agreed.people.every(agrees)) throw new Error("Those are not the people of this campaign.");
}

/**
 * On your server, with what you saved: waits for the number and records the result. If it fails, call it again: the winners do not change.
 * Look at `recorded` too: when it is false you have the winners, and the network does not have the result yet. `notRecorded` says why. Call it again.
 */
export const finishOnServer = (sent: Sent, secret: string): Promise<DrawResult> => Tinkazo.finish(sent.receipt, { signer: keySigner(secret), tickets: sent.tickets });

/** All on your server: one account seals, and another one of yours pays the network fee. */
export async function drawOnServer(what: string, people: readonly PersonById[], keys: { organizer: string; feePayer: string }, save: (tickets: readonly Ticket[]) => Promise<void>): Promise<DrawResult> {
  const tinkazo = await Tinkazo.connect({ signer: keySigner(keys.organizer), feePayer: keySigner(keys.feePayer) });
  const sealed = await tinkazo.seal({ what, people, winners: 1, codes: true, onTickets: save });
  return sealed.draw();
}
