/** Los tipos públicos. Este archivo no importa nada de adentro: es lo que ve quien instala el paquete. */

export type Network = "testnet" | "mainnet";

/** Someone on the list. `entries` is how many chances they have, 1 if it is left out. */
export interface Person {
  name: string;
  entries?: number;
}

export type People = ReadonlyArray<string | Person>;

/**
 * Who signs. The two functions have the same shape as a Stellar wallet (SEP-43), so a wallet can be passed as it is.
 * Tinkazo never asks for a key: it hands over a transaction and gets it back signed.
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
   * Your own signer signs right away, with nobody to approve: a key service, a server. Without it, a signer that is not `keySigner()` is
   * taken for a wallet, and every draw waits longer so a person has time to approve.
   */
  automaticSigner?: boolean;
  /** Language of the short text that is sealed with the draw. English if it is left out. */
  language?: "es" | "en";
  /** Your own fetch, for a proxy or for tests. */
  fetch?: typeof fetch;
}

export interface SealOptions {
  /** What is being drawn. It is public: it goes into the receipt and onto the network. */
  what: string;
  people: People;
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
  language?: "es" | "en";
  signal?: AbortSignal;
}

export interface DrawOptions {
  signal?: AbortSignal;
  /** Called while it waits: seconds left until the public number, and what is going on. */
  onProgress?: (progress: { step: "waiting" | "number" | "recording"; secondsLeft: number }) => void;
}

export interface Winner {
  /** 1 is the first prize. */
  place: number;
  name: string;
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
  /** The transaction that sealed the list. Missing when a draw is picked up by its id. */
  readonly transaction: string | undefined;
  /** The link anyone can open. Before the draw it says the list is sealed and waiting. */
  readonly receipt: string;
  /** Waits for the number and gives the winners. It never opens a wallet. */
  draw(options?: DrawOptions): Promise<DrawResult>;
  /**
   * Records the result on the network when `draw()` came back with `recorded: false`, which can only happen with a wallet. It may ask the
   * person for a signature, so call it after showing the winners. If it fails, call it again: the winners do not change.
   */
  record(options?: DrawOptions): Promise<DrawResult>;
}

export interface DrawResult {
  readonly id: string;
  readonly network: Network;
  readonly what: string;
  readonly winners: readonly Winner[];
  readonly alternates: readonly Winner[];
  /** The link anyone can open to check it. It carries the list, so share it with whoever may see the names. */
  readonly receipt: string;
  /** The public number that decided. */
  readonly round: { readonly number: number; readonly url: string };
  /** The transaction that recorded the result. Missing if someone else recorded it, or if nobody has. */
  readonly transaction: string | undefined;
  /** If the result is on the network. When it is false the winners are already these and cannot change, but the receipt says it is not recorded yet: call `sealed.record()`. */
  readonly recorded: boolean;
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
  /** True only when status is "valid". */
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
}

/** Private. Give each participant only their own reference. */
export interface CodeReference {
  readonly name: string;
  readonly code: string;
  readonly salt: string;
  readonly chances: number;
}

export interface PreparedCodes {
  /** Public input for seal(), with one code per person. */
  readonly people: readonly Person[];
  readonly lines: readonly string[];
  readonly hashHex: string;
  /** Private, in code order. */
  references(): readonly CodeReference[];
  /** Private CSV. Save it before sealing. */
  exportFile(language: "es" | "en"): string;
  /** Use only your own saved receipt. Returns a new link with the drawn entries opened. */
  reveal(receipt: string, options?: { fetch?: typeof fetch }): Promise<string>;
}

export interface CodeVerification {
  /** The draw itself, with codes, independent of the openings. */
  readonly verification: Verification;
  readonly lines: readonly string[];
  readonly openings: "closed" | "valid" | "invalid" | "unchecked";
  /** Names only when both the draw and all openings are valid. */
  readonly winners: readonly Winner[];
  readonly alternates: readonly Winner[];
}

export interface CodeTools {
  prepare(people: People): PreparedCodes;
  restore(file: string | Uint8Array, hashHex: string): PreparedCodes;
  /** Zero-based positions, or none if the reference does not match. */
  positions(lines: readonly string[], reference: CodeReference): number[];
  verify(receipt: string, options?: { fetch?: typeof fetch }): Promise<CodeVerification>;
}

export interface EarlierDraw {
  readonly id: string;
  readonly what: string;
  readonly sealedAt: Date;
  readonly organizer: string;
  readonly drawn: boolean;
}
