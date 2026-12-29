import { Tinkazo, type SealOptions } from "tinkazo";

export const people = Array.from({ length: 20 }, (_, i) => "C" + String(i + 1).padStart(2, "0"));
export const request = { what: "Workshop", people, winners: 2, alternates: 1 } satisfies SealOptions;
type Saved = { id: string; people: string[] };

// Call once after reviewing the request. Save the returned object before continuing.
export async function start(): Promise<Saved> {
  const client = await Tinkazo.connect({ network: "testnet" });
  const sealed = await client.seal(request);
  return { id: sealed.id, people };
}

// In a new session, use the saved data. Never call start() to recover a draw.
export async function finish(saved: Saved) {
  const client = await Tinkazo.connect({ network: "testnet" });
  const sealed = await client.resume(saved.id, { people: saved.people });
  const result = await sealed.draw();
  const verification = await Tinkazo.verify(result.receipt);
  return { result, verification };
}
