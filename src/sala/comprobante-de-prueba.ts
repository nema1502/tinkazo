/** El enlace del comprobante de un sorteo de una campaña, como lo arma el sitio, para las pruebas de la sala. */
import deployments from "../stellar/deployments.json";

/** Los datos al texto que va después del `#`, sin comprimir. */
export const enFragmento = (datos: unknown): string => `r${Buffer.from(JSON.stringify(datos)).toString("base64url")}`;

/** Lo que dice el comprobante del sorteo `sorteo` en el contrato de hoy de su red: la de prueba, o la principal si se la pide. */
export const datosDelComprobante = (sorteo: string, cambios: Record<string, unknown> = {}): Record<string, unknown> => ({
  v: 2,
  names: ["Ana", "Beto"],
  round: 40_000_000,
  net: "testnet",
  contract: deployments[cambios.net === "mainnet" ? "mainnet" : "testnet"].contractId,
  id: sorteo,
  ...cambios,
});

export const comprobanteDePrueba = (sorteo: string, cambios: Record<string, unknown> = {}): string =>
  `/verificar.html#${enFragmento(datosDelComprobante(sorteo, cambios))}`;
