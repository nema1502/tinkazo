/**
 * La hora que lee el contrato (docs/protocolo-v3.md §3 y §15.1): la de cierre del bloque en milisegundos, truncada al segundo. Se mira en
 * cada tanda a pedido que entró: la ronda que dio el contrato contra la cabecera de su bloque.
 */
import { deA } from "./util.mjs";

export async function comprobarHoras({ S, cadena, filas }) {
  const tandas = filas.filter((f) => f.ronda !== null && f.margen !== null);
  const problemas = [];
  let desde500 = 0;
  let dariaOtra = 0;
  await deA(8, tandas, async (f) => {
    const { segundos, ms } = await cadena.milisegundos(f.bloque);
    const truncada = S.closeTimeOfMs(ms);
    if (segundos !== truncada || BigInt(f.hora) !== truncada) problemas.push(`el bloque ${f.bloque} cerró a los ${ms} ms, la red dice ${segundos} s y la transacción, ${f.hora}`);
    if (Number(S.onDemandRound(truncada, f.margen)) !== f.ronda) problemas.push(`${f.evento}: con ${ms} ms y margen ${f.margen} la ronda tenía que ser ${S.onDemandRound(truncada, f.margen)} y el contrato dio ${f.ronda}`);
    if (ms % 1000n >= 500n) {
      desde500++;
      if (Number(S.onDemandRound(truncada + 1n, f.margen)) !== f.ronda) dariaOtra++;
    }
  });
  return { tandas: tandas.length, desde500, dariaOtra, problemas };
}

export const textoDeLasHoras = (h) =>
  `En ${h.tandas} tandas a pedido, la ronda que dio el contrato es la de la hora de su bloque truncada al segundo. ${h.desde500} entraron en un bloque de 500 milisegundos o más, y en ${h.dariaOtra} de ellas redondear habría dado otra ronda.`;
