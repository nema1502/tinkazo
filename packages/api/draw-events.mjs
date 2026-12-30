// Solo hechos confirmados. Un resultado disponible no implica que se haya registrado.
const facts = [
  ["seal-confirmed", (s) => s.seal === "confirmed"],
  ["result-available", (s) => s.resultAvailable],
  ["record-confirmed", (s) => s.recorded],
  ["failed", (s) => s.status === "failed"],
];

function validState(s) {
  return ["accepted", "processing", "completed", "failed"].includes(s.status)
    && ["pending", "seal-unconfirmed", "confirmed", "rejected"].includes(s.seal)
    && typeof s.resultAvailable === "boolean" && typeof s.recorded === "boolean"
    && (!s.recorded || s.resultAvailable) && (!s.resultAvailable || s.seal === "confirmed");
}

/**
 * Dos estados consecutivos del mismo sorteo dentro de un proyecto. La versión y la hora
 * UTC son las del cambio persistido, nunca las del intento de entrega.
 */
export function eventsForChange(before, after, stateVersion, occurredAt) {
  const { id: drawId, network } = after;
  if (typeof drawId !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(drawId)
    || network !== "testnet" || before.id !== drawId || before.network !== network
    || !validState(before) || !validState(after)
    || !Number.isSafeInteger(stateVersion) || stateVersion < 1
    || typeof occurredAt !== "string" || !Number.isFinite(Date.parse(occurredAt))
    || new Date(occurredAt).toISOString() !== occurredAt) {
    throw new TypeError("Invalid draw change");
  }

  return facts.filter(([, holds]) => !holds(before) && holds(after)).map(([type]) => ({
    version: 1,
    type,
    id: `${network}:${drawId}:${stateVersion}:${type}`,
    drawId,
    stateVersion,
    occurredAt,
  }));
}
