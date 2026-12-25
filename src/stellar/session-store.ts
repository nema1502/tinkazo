/**
 * Which kind of session the user had, so a reload does not log them out.
 *
 * Only the KIND is stored, never a key: the guest secret already lives in its
 * own localStorage entry and Freighter / Pollar own their state. The other own
 * wallets cannot say who signed in without opening something, so their name and
 * public address are kept next to the kind and cleared with it.
 * Kept free of config/state imports so it runs under Node.
 */

/** `freighter` is Varial. `billetera` is any other own wallet: which one, and its public address, are in `billeteras/recordar.ts`. */
export type SessionKind = "guest" | "freighter" | "google" | "billetera";

const KINDS: readonly SessionKind[] = ["guest", "freighter", "google", "billetera"];

const keyFor = (network: string): string => `tinkazo.session.kind.${network}`;

export const billeteraFor = (network: string): string => `tinkazo.billetera.${network}`;

/** The wallet's name and public address, or empty texts. */
export function loadBilletera(network: string): [nombre: string, cuenta: string] {
  try {
    const [nombre = "", cuenta = ""] = (localStorage.getItem(billeteraFor(network)) ?? "").split(" ");
    return [nombre, cuenta];
  } catch {
    return ["", ""];
  }
}

export function saveSessionKind(kind: SessionKind, network: string): void {
  try {
    localStorage.setItem(keyFor(network), kind);
    if (kind !== "billetera") localStorage.removeItem(billeteraFor(network));
  } catch {
    /* blocked storage: the session just will not survive a reload */
  }
}

export function loadSessionKind(network: string): SessionKind | null {
  try {
    const raw = localStorage.getItem(keyFor(network));
    return KINDS.find((k) => k === raw) ?? null;
  } catch {
    return null;
  }
}

export function clearSessionKind(network: string): void {
  try {
    localStorage.removeItem(keyFor(network));
    localStorage.removeItem(billeteraFor(network));
  } catch {
    /* nothing to clear */
  }
}

export interface RestoreInput {
  kind: SessionKind | null;
  guestStored: boolean;
  guestAvailable: boolean;
  /** Freighter already granted this site access: restoring will not prompt. */
  freighterAllowed: boolean;
}

/** Which session to restore silently on load, or null to stay logged out. */
export function pickRestore(i: RestoreInput): SessionKind | null {
  switch (i.kind) {
    case "guest":
      return i.guestStored && i.guestAvailable ? "guest" : null;
    case "freighter":
      return i.freighterAllowed ? "freighter" : null;
    case "google":
    case "billetera":
      return i.kind;
    default:
      return null;
  }
}
