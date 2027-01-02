/**
 * La lista de una empresa quedó sellada y esta página no la tiene en la mesa: el aparato que la selló se apagó, o se cerró la pestaña (#557).
 * El portero ya le llevó el sello a la sala, así que el sorteo está decidido y falta vivirlo. Acá se pone en la mesa ese mismo sorteo, leído de
 * la red, con la lista que guarda la sala, y quien organiza sigue con el show como si lo hubiera sellado desde acá.
 *
 * No firma, no paga y no dice quién ganó. Si la lista de la sala no da la huella que se selló, no se pone nada.
 */
import { type DatosDeAnotada, listaYEtiquetas } from "../campana/lista";
import type { Campana } from "../campana/modelo";
import type { SorteoDeCampana } from "../campana/en-curso";
import type { SalaDeCampana } from "../sala/campana-org";
import type { ChainRaffle } from "../stellar/seals";
import type { DepsDelPaso } from "./campana-pasar";
import type { resumeFrozen } from "./freeze";

/** `puesta`: está en la mesa. `ya`: no hacía falta. `ocupada`: en la mesa hay otro sorteo. `no`: la lista no es la que se selló. `red`: se prueba de nuevo. */
export type ComoQuedoEnLaMesa = "puesta" | "ya" | "ocupada" | "no" | "red";

export interface DepsDeLaSellada extends Pick<DepsDelPaso, "ahora" | "leer" | "descifrar" | "nombreYFiltro" | "contrato" | "huella" | "ponerEtiquetas" | "entrada" | "guardar" | "persona" | "premioEnEspanol" | "logoDeLaEmpresa"> {
  /** La huella de la lista sellada que está en la mesa, o null. */
  enLaMesa: () => string | null;
  sorteo: (id: string) => Promise<ChainRaffle | null>;
  poner: (e: Parameters<typeof resumeFrozen>[0]) => Promise<void>;
}

export async function ponerLaSellada(
  d: DepsDeLaSellada,
  a: { sala: SalaDeCampana; campana: Campana; sorteo: string; duena: string; mostradas: ReadonlySet<number> },
): Promise<ComoQuedoEnLaMesa> {
  const { sala: s, campana, sorteo, duena } = a;
  const contrato = d.contrato();
  if (contrato === null) return "no";
  const previa = (): SorteoDeCampana | null => d.entrada(s.red, s.evento);
  const yaEsta = (): ComoQuedoEnLaMesa | null => {
    const e = previa();
    // Ese sorteo ya se vio acá: falta mandarle el resultado a la sala, y eso sale solo.
    if (e?.sorteo === sorteo && e.comprobante !== undefined) return "ya";
    const mesa = d.enLaMesa();
    return mesa === null ? null : e?.sorteo === sorteo && e.huella === mesa ? "ya" : "ocupada";
  };
  const antes = yaEsta();
  if (antes !== null) return antes;
  const [r, leidas] = await Promise.all([d.sorteo(sorteo).catch(() => null), d.leer(s).catch(() => null)]);
  if (r === null || leidas === null) return "red";
  if (leidas === "mezclada") return "no";
  const porCuenta = new Map<string, DatosDeAnotada>();
  for (const f of leidas) {
    const datos = await d.descifrar(s.clave, f.d);
    const leido = datos ? d.nombreYFiltro(datos) : null;
    porCuenta.set(f.cuenta, { n: f.n, nombre: leido?.nombre ?? "", revisar: leido?.revisar ?? false, mostrar: a.mostradas.has(f.n) });
  }
  const armada = listaYEtiquetas(leidas.map((f) => f.cuenta), porCuenta, d.persona);
  if (armada === null || d.huella(armada.lineas) !== r.listHash || r.numWinners !== campana.premios.length) return "no";
  const logo = await d.logoDeLaEmpresa(campana);
  // Mientras se leía pudo llegar a la mesa por otro lado: la recarga que repone lo que había, o su propio toque.
  const ahora = yaEsta();
  if (ahora !== null) return ahora;
  d.ponerEtiquetas(armada.etiquetas, "personas");
  const conLogo = logo ? { logo } : {};
  d.guardar({
    evento: s.evento,
    red: s.red,
    contrato,
    huella: r.listHash,
    premios: r.numWinners,
    organizadora: duena,
    pasadaEn: d.ahora(),
    sorteo,
    ronda: r.round,
    mandados: [sorteo],
    aviso: "hecho",
    ...conLogo,
    empresa: { nombre: campana.empresa.nombre, color: campana.empresa.color },
  });
  const premio = campana.premioEnMano !== undefined ? campana.premioEnMano.es : d.premioEnEspanol(campana.premios[0] ?? 0n);
  await d.poner({ names: armada.lineas, listHash: r.listHash, sealedAt: r.sealedAt, prize: premio, round: r.round, numWinners: r.numWinners, id: sorteo, llave: r.organizer, organizer: duena, ...conLogo });
  return d.enLaMesa() === r.listHash ? "puesta" : "no";
}
