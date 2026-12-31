import type { Proof } from "../protocol/proof";

// Va aparte para que la página del evento, que la usa siempre, no baje lo demás de la repetición.
export function separarShow<T extends Proof>(datos: T): { proof: T; show: unknown; ritmo: unknown } {
  const proof: T & { show?: unknown; ritmo?: unknown } = { ...datos };
  const { show, ritmo } = proof;
  delete proof.show;
  delete proof.ritmo;
  return { proof, show, ritmo };
}
