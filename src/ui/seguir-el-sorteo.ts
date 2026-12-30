import { conPlazo, PLAZO_DEL_RELAY_MS } from "../pedido-con-plazo";
import { canonicalList, listHash } from "../protocol/canonical";
import { verifyRoundAsync } from "../protocol/firma";
import { bytesToHex, fetchRound, randomnessOf } from "../protocol/quicknet";
import { resultadoDelSello } from "../sorteo-local";
import { app, type Drawn } from "../state";
import { newDraw, quedanSinMostrar, retomarElResultado } from "./draw";
import { anotarComoSalen } from "./como-salen";
import { resumeFrozen, setGame } from "./freeze";
import type { Entry } from "./history";
import { losJuegosDe } from "./juegos-anotados";
import { reponerLosJuegos } from "./juegos-del-sorteo";
import { apartarLaLista } from "./lista-apartada";
import { sinOlvidarLaDeUnDia } from "./lista-un-dia";
import { seTocoSellar } from "./logo-a-tiempo";
import { noEntraAca } from "./pagina-de-campana";
import { reponerLosNombres } from "./nombres-por-ver";
import { lugaresPorSortear } from "./quien-no-esta";
import { olvidarElSelloEnDuda } from "./sello-en-duda";
import { listaBloqueada, loQueSeArmaba } from "./participants";
import { yaSalio } from "./sorteo-empezado";
import { hayToqueQueEspera } from "./toque-que-espera";
import { comoEsta } from "./volver-a-la-armada";
import { currentSession } from "./wallet-ui";

/**
 * Seguir un sorteo empezado donde había quedado (#744), desde el aviso de la herramienta o desde Mis sorteos.
 *
 * Con cero premios vistos vuelve la lista sellada, y el sorteo sale como siempre: quién gana es la misma cuenta con el mismo número. Con
 * alguno visto vuelve además el resultado hasta donde la sala lo vio, y lo que falta sale con Siguiente premio. No sortea de nuevo ni
 * guarda nada: quién ganó se vuelve a calcular con lo sellado y el número público, comprobado.
 */

/** Cuántas veces se pide el número si no quedó anotado: ya nació, así que contesta enseguida o no hay internet. */
const INTENTOS = 6, ENTRE_INTENTOS_MS = 700;

export type ComoSiguio = "listo" | "ocupada" | "sinNumero";

/** El número público, comprobado: el que quedó anotado, o el que contesta el servicio. */
async function elNumero(fila: Entry): Promise<Drawn["beacon"] | null> {
  const comprobado = async (firma: string): Promise<Drawn["beacon"] | null> =>
    (await verifyRoundAsync(fila.round, firma).catch(() => false)) ? { round: fila.round, signature: firma, randomness: bytesToHex(randomnessOf(firma)) } : null;
  const anotado = fila.firma ? await comprobado(fila.firma) : null;
  if (anotado) return anotado;
  try {
    return await comprobado((await fetchRound(fila.round, { attempts: INTENTOS, delayMs: ENTRE_INTENTOS_MS, fetchFn: conPlazo(fetch, PLAZO_DEL_RELAY_MS) })).signature);
  } catch {
    return null;
  }
}

/** El sorteo vuelve a la pantalla. La lista que se estaba armando, si había otra, queda guardada con su premio y a un toque para después. */
function ponerlo(fila: Entry & { names: string[] }): void {
  const escrita = loQueSeArmaba(), lineas = canonicalList(escrita), suya = comoEsta(escrita);
  reponerLosNombres(fila);
  if (!lineas.length || bytesToHex(listHash(lineas)) === fila.listHash) return resumeFrozen(fila);
  sinOlvidarLaDeUnDia(() => resumeFrozen(fila));
  apartarLaLista(suya);
}

/** `antes`: lo que hay que dejar puesto justo antes de que el sorteo vuelva a la pantalla. */
export async function seguirElSorteo(fila: Entry & { names: string[] }, antes: () => void = () => undefined): Promise<ComoSiguio> {
  if (noEntraAca(fila)) return "ocupada";
  const vistos = Math.min(fila.vistos ?? 0, fila.numWinners);
  // Alguien tocó la lista guardada en este navegador: la cadena manda y no se sigue.
  if (bytesToHex(listHash(fila.names)) !== fila.listHash) return "sinNumero";
  // Antes de tocar la pantalla: si no hay internet, queda todo como estaba.
  const { drawn } = app;
  const beacon = vistos > 0 ? await elNumero(fila) : null;
  if (vistos > 0 && !beacon) return "sinNumero";
  const enPantalla = app.frozen, esEse = enPantalla?.listHash === fila.listHash && enPantalla.round === fila.round;
  // Ya está ahí, con su resultado: se vuelve a él.
  if (esEse && app.drawn) {
    location.hash = "#sortear";
    return "listo";
  }
  // Otro que espera su número no se pisa, ni el resultado que apareció mientras este tardaba.
  if (app.drawn ? app.drawn !== drawn : enPantalla && !esEse) return "ocupada";
  // Al tocar Sellar la lista se cierra recién cuando el sello sale: antes se mira la cuenta, y eso también tarda.
  if (!app.frozen && (listaBloqueada() || seTocoSellar() || hayToqueQueEspera())) return "ocupada";
  if (app.drawn) {
    // Un resultado ya visto entero deja su lugar y sigue en Mis sorteos. Con premios por salir o por sortear de nuevo, o sin poder
    // soltarlo, no se pisa.
    if (!quedanSinMostrar() && !lugaresPorSortear().length) newDraw("otraLista");
    if (app.drawn) return "ocupada";
  }
  antes();
  const cuenta = currentSession()?.address, juegos = losJuegosDe(fila);
  // Se vieron algunos y otros no: iban de a uno, y así siguen aunque sean iguales. En otro aparato no estaba anotado.
  if (vistos > 0 && vistos < fila.numWinners) anotarComoSalen(fila, false);
  ponerlo(fila);
  const sello = app.frozen;
  if (!sello || sello.listHash !== fila.listHash) return "ocupada";
  sello.seSigue = true;
  void olvidarElSelloEnDuda(fila, cuenta).catch((e: unknown) => console.warn("[tinkazo] el sello en duda no se pudo olvidar", e));
  // Lo que se sorteó en otro aparato ya está en la cadena si ella dijo quiénes ganaron.
  const guardado = fila.porGrabar === undefined ? yaSalio(fila) : !fila.porGrabar;
  // Sin ningún premio visto sale por el camino de siempre, y ese también tiene que saber que ya está guardado.
  if (guardado) sello.yaGuardado = fila.drawTx ? { drawTx: fila.drawTx } : {};
  reponerLosJuegos(sello, juegos, setGame);
  if (!beacon) return "listo";
  retomarElResultado({
    beacon,
    winners: resultadoDelSello({ listHash: fila.listHash, count: fila.names.length, numWinners: fila.numWinners }, beacon),
    // Con un juego para cada premio, la sala y los celulares cuentan cuántos salieron, también si ya salieron todos. Todos en uno es uno solo.
    ...(vistos < fila.numWinners || sello.enUnJuego === false ? { revelados: vistos } : {}),
    guardado,
    ...(fila.drawTx ? { drawTx: fila.drawTx } : {}),
    ...(cuenta ? { cuenta } : {}),
    // Quien ya se había marcado como que no estaba sigue marcado: su premio se sortea de nuevo al final.
    ...(fila.ausentes?.length ? { ausentes: [...fila.ausentes] } : {}),
  });
  return "listo";
}
