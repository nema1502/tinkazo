/** Los tipos públicos. Este archivo no importa nada de adentro: es lo que ve quien instala el paquete. */

export type Network = "testnet" | "mainnet";

/** Someone on the list. `entries` is how many chances they have, from 1 to 10, and 1 if it is left out. */
export interface Person {
  name: string;
  /**
   * Who they are in your app: a user id, an email, a number as text. With it, this is what gets sealed, exactly as it is, and capital
   * letters make another one. Up to 120 characters. The name only comes back with the winners. Give it to everyone or to nobody.
   */
  id?: string;
  entries?: number;
}

/** Someone your app knows by an id and nothing else. */
export interface PersonById {
  id: string;
  name?: string;
  entries?: number;
}

export type People = ReadonlyArray<string | Person>;

/** What every function takes as people: names, people, or someone your app knows by an id and nothing else. */
export type AppPeople = ReadonlyArray<string | Person | PersonById>;

/**
 * What one person needs to prove they are on a list sealed with codes: their code is on it, and it comes from their id (or their name, if
 * there is no id) and this salt. Until the draw, give it only to them. With the salts of everyone, the list is not hidden any more.
 */
export interface Ticket {
  readonly id?: string;
  /** The id again if you gave no name. */
  readonly name: string;
  readonly entries: number;
  readonly code: string;
  readonly salt: string;
}

/**
 * Who signs. The two functions have the same shape as a Stellar wallet (SEP-43), so a wallet can be passed as it is.
 * Tinkazo never asks for a key: it hands over a transaction and gets it back signed. It only signs: this package is the one that sends,
 * so do not use a service that also sends what it signs.
 *
 * If the person says no, `signTransaction` answers with `error: { code: -4 }`, as in SEP-43. Then `seal()` says right away that nothing was
 * sealed. With any other failure it first looks on the network, in case the signer sent it.
 */
export interface Signer {
  getAddress(): string | { address: string; error?: unknown } | Promise<string | { address: string; error?: unknown }>;
  signTransaction(
    xdr: string,
    options: { networkPassphrase: string; address: string },
  ): Promise<string | { signedTxXdr: string; error?: unknown }>;
}

export interface ConnectOptions {
  /** Only "testnet" seals for now. See the README. */
  network?: Network;
  /** Leave it out on the test network and a throwaway account is created. */
  signer?: Signer;
  /**
   * Your own `signer` and `feePayer` sign right away, with nobody to approve: a key service, a server. Without it, one that is not
   * `keySigner()` is taken for a wallet, and every draw waits longer so a person has time to approve.
   */
  automaticSigner?: boolean;
  /**
   * Another account that pays the network fee, so the one that signs needs no balance. It never sees who is on the list and cannot change
   * what is sealed: it gets the signed transaction inside another one, and signs that. It gives it back and never sends it. In a web page,
   * its `signTransaction` can call your server, where the key is. That server has to look at what it signs: anyone can call it, and what
   * it signs spends your balance. The example `your-app.ts` has the check. `draw()` never asks it for anything unless it is a `keySigner()`:
   * a throwaway account records the result. `record()` can ask it, if that account got no balance.
   */
  feePayer?: Signer;
  /** Language of the short text that is sealed with the draw. English if it is left out. */
  language?: "es" | "en";
  /** Your own fetch, for a proxy or for tests. */
  fetch?: typeof fetch;
}

export interface FinishOptions {
  /**
   * Who records the result. It can be any account, not only the one that sealed. Leave it out on the test network and a throwaway one is
   * created. Do not pass a wallet: the winners would wait for a person to approve. In a page, use `resume(receipt)` and then `draw()`.
   */
  signer?: Signer;
  /** The same as in `connect()`. If you finish several draws at once with one account, pass it, so a signature the network turns away is asked for again. */
  automaticSigner?: boolean;
  /** Another account that pays the network fee. The winners wait for it, a minute at most. */
  feePayer?: Signer;
  /** The same people that were sealed, if it was sealed without codes. The winners then come back with their `id` and their `name`. */
  people?: AppPeople;
  /** The same as when it was sealed. */
  repeated?: "error" | "once" | "add";
  /** `sealed.tickets`, if it was sealed with codes. Without them the result is recorded just the same, and the winners come back as codes. */
  tickets?: readonly Ticket[];
  signal?: AbortSignal;
  onProgress?: DrawOptions["onProgress"];
  fetch?: typeof fetch;
}

export interface SealOptions<P extends AppPeople = People> {
  /** What is being drawn. It is public: it goes into the receipt and onto the network. */
  what: string;
  people: P;
  /** How many win. Leave it out with `order: true`. */
  winners?: number;
  /** People who come next, in order, in case a winner cannot take the prize. */
  alternates?: number;
  /** Draw everyone, to get a full order: turns, who presents first. */
  order?: boolean;
  /** Let the same person win more than once when they have several entries. Off by default, and then a list with several entries takes one winner. */
  sameCanWinTwice?: boolean;
  /** What to do with a name that is on the list twice. "error" by default. With "once", the lower `entries` counts if they differ. */
  repeated?: "error" | "once" | "add";
  /**
   * Seal a code for each person instead of their name. The receipt then shows codes, and after the draw it opens only the ones who came
   * out. It is not anonymous: you know who each code is. Save `sealed.tickets`, or nobody can be opened after a restart.
   */
  codes?: boolean;
  /**
   * With `codes: true`, called with the tickets just before the seal is sent, and waited for. If your program stops right after sending,
   * what you save here is the only way to pick that draw up.
   */
  onTickets?: (tickets: readonly Ticket[]) => void | Promise<void>;
  language?: "es" | "en";
  signal?: AbortSignal;
  /**
   * Called while it looks for the seal on the network, once it was signed or the signer failed, with the seconds left at most. It is
   * usually one block, and up to a minute if the network turned down what a wallet signed: say that you are checking if the list was sealed.
   */
  onProgress?: (progress: { step: "confirming"; secondsLeft: number }) => void;
}

export interface DrawOptions {
  signal?: AbortSignal;
  /** Called while it waits: seconds left until the public number, and what is going on. */
  onProgress?: (progress: { step: "waiting" | "number" | "recording"; secondsLeft: number }) => void;
}

export interface Winner {
  /** 1 is the first prize. */
  place: number;
  /** As it was given. The id if there was no name, and the code if nobody opened it. */
  name: string;
  /** Exactly the one you gave, when the people had one. Missing if the draw was picked up by its receipt alone, which does not say it is an id. */
  id?: string;
  /** What was sealed for them, in a draw with codes. */
  code?: string;
}

export interface SealedDraw {
  readonly id: string;
  readonly network: Network;
  readonly what: string;
  /** People on the list. */
  readonly count: number;
  /** Chances in total. The same as `count` when everyone has one. */
  readonly entries: number;
  readonly winners: number;
  readonly alternates: number;
  /** When the list was sealed, by the clock of the network. */
  readonly sealedAt: Date;
  /** When the public number that decides comes out. Nobody knows it before. */
  readonly drawsAt: Date;
  /** The transaction that sealed the list. Missing when a draw is picked up by its id, or if the network does not confirm the one in the receipt. */
  readonly transaction: string | undefined;
  /**
   * The link anyone can open. Before the draw it says the list is sealed and waiting. It carries the whole list: every name, or every id. With
   * `codes: true`, every code and no name.
   */
  readonly receipt: string;
  /**
   * With `codes: true`, the code and the salt of each person. Save them: they are not in the receipt or on the network. They are left out when
   * the draw is printed or turned into JSON, so they do not get out by mistake.
   */
  readonly tickets?: readonly Ticket[];
  /** Waits for the number and gives the winners. It never opens a wallet. */
  draw(options?: DrawOptions): Promise<DrawResult>;
  /**
   * Records the result on the network when `draw()` came back with `recorded: false`: with a wallet, with a `feePayer`, or with
   * your own key if its account ran out of balance. It may ask a person for a signature, so call it after showing the winners. If it fails, call it again: the winners do not change.
   */
  record(options?: DrawOptions): Promise<DrawResult>;
}

export interface DrawResult {
  readonly id: string;
  readonly network: Network;
  readonly what: string;
  readonly winners: readonly Winner[];
  readonly alternates: readonly Winner[];
  /**
   * The link anyone can open to check it. To show the result, `id` and `winners` are enough and this can stay apart. What it carries:
   * the whole list, every name or every id, so share it with whoever may see them. With `codes: true`, every code, and the name or the
   * id of only the people who came out, alternates too.
   */
  readonly receipt: string;
  /** The public number that decided. */
  readonly round: { readonly number: number; readonly url: string };
  /** The transaction that recorded the result. Missing if someone else recorded it, or if nobody has. */
  readonly transaction: string | undefined;
  /** If the result is on the network. When it is false the winners are already these and cannot change, but the receipt says it is not recorded yet: call `sealed.record()`, or `Tinkazo.finish()` again. */
  readonly recorded: boolean;
  /** Why it could not be recorded, if it was tried: whoever had to sign or to pay did not, or their account had no balance or does not exist. */
  readonly notRecorded?: { readonly code: string; readonly message: string; readonly fix: string };
}

export type VerifyStatus =
  /** Everything matches what the network holds. */
  | "valid"
  /** Sealed and correct, and nobody has recorded the result yet. */
  | "pending"
  /** The math closes, and there is no seal that says the list was this one. */
  | "not-sealed"
  /** The network no longer has it and the receipt does not say which transaction to look for. */
  | "not-found"
  /** The network could not be reached. It says nothing about the draw. */
  | "unreachable"
  /** Something does not match. See `problems`. */
  | "invalid";

export interface Verification {
  readonly status: VerifyStatus;
  /**
   * True only when status is "valid". It speaks of the draw. In one with codes, a name in the receipt that does not match its code does
   * not make the draw false: that winner comes back as a code, and `problems` says so.
   */
  readonly valid: boolean;
  /** One sentence that can be shown as it is. */
  readonly summary: string;
  readonly problems: readonly { readonly code: string; readonly message: string }[];
  readonly what: string;
  readonly network: Network | undefined;
  /** Missing when the contract no longer holds the draw and only the history of the network backs it up: that does not say its number. */
  readonly id: string | undefined;
  readonly count: number;
  readonly entries: number;
  readonly winners: readonly Winner[];
  readonly alternates: readonly Winner[];
  readonly sealedAt: Date | undefined;
  /** The public number that decided, the same as in `DrawResult`. Missing when neither the receipt nor the network says which one it is. */
  readonly round?: { readonly number: number; readonly url: string } | undefined;
  /** The fingerprint of the list, the same as in `PreparedCodes`. Missing when the receipt does not carry a list written the way it was sealed. */
  readonly hashHex?: string | undefined;
  /** The address of the contract that sealed it. Only with `valid` or `pending`: in any other case no seal backs what the receipt says. */
  readonly contract?: string | undefined;
}

/** A list turned into codes before sealing. What `seal({ codes: true })` does on its own, for when somebody else seals. */
export interface PreparedCodes {
  /** Public input for seal(), with one code per person. They are codes already, so leave `codes: true` out. */
  readonly people: readonly Person[];
  /** The list as it is sealed. */
  readonly lines: readonly string[];
  /** The fingerprint of the list. Save it apart from the file: `restore()` asks for it. */
  readonly hashHex: string;
  /** Private: the same as `sealed.tickets`, in code order. Left out when the list is printed or turned into JSON. */
  readonly tickets: readonly Ticket[];
  /**
   * Private CSV. Save it before sealing. It keeps what is sealed for each person: the id if there was one, and then not the name. The first
   * column says which, so `restore()` gives the id back as `id`, and also as `name`.
   */
  exportFile(language: "es" | "en"): string;
  /**
   * Use only your own saved receipt. Returns a new link with the drawn entries opened. With no network it throws `network-down`, and
   * `draw-not-found` with `details.status` "pending" if the result is not recorded yet.
   */
  reveal(receipt: string, options?: { fetch?: typeof fetch }): Promise<string>;
}

export interface CodeVerification {
  /** The draw itself, the same as `Tinkazo.verify()`. It can be valid with openings that are not. */
  readonly verification: Verification;
  readonly lines: readonly string[];
  readonly openings: "closed" | "valid" | "invalid" | "unchecked";
  /** Worth a look, and nothing is false because of them. `same-name`: people who came out with the same name, or almost. `out-of-order`: the codes are not in the usual order. */
  readonly notices: readonly { readonly code: string; readonly message: string }[];
  /** Names only when both the draw and all openings are valid. */
  readonly winners: readonly Winner[];
  readonly alternates: readonly Winner[];
}

export interface CodeTools {
  /** Each person goes once, with their `entries`: there is no `repeated` here. */
  prepare(people: AppPeople): PreparedCodes;
  restore(file: string | Uint8Array, hashHex: string): PreparedCodes;
  /** Where one person is on the list, counting from zero, or nothing if the ticket does not match. It takes the ones of `sealed.tickets` too. */
  positions(lines: readonly string[], ticket: Ticket): number[];
  verify(receipt: string, options?: { fetch?: typeof fetch }): Promise<CodeVerification>;
}

export interface EarlierDraw {
  readonly id: string;
  readonly what: string;
  readonly sealedAt: Date;
  readonly organizer: string;
  readonly drawn: boolean;
}
