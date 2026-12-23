import { hexToBytes } from "@noble/hashes/utils.js";
import { leerAusencias } from "../evento-v3/personas";
import { absenceNotices, everyoneNotices, programNotices, retireNotices } from "../protocol/v3/avisos";
import { endNotice, listProblems } from "../protocol/v3/comprobacion";
import { FLAG_DURABLE_KEY } from "../protocol/v3/constantes";
import { eventId } from "../protocol/v3/direccion";
import { crowdedGroups, participationProblems, repeatNotices, type RepeatNotice } from "../protocol/v3/participaciones";
import { prizeLabel, prizeNotices, type PrizeNotice } from "../protocol/v3/premios";
import { roundTimeOf } from "../protocol/v3/ronda";
import { fullOrder } from "../protocol/v3/seleccion";
import { cierresDe, cruzar } from "./cruzar";
import { Rehacer, problema, type Anotado, type Rehecho } from "./rehacer";
import type { Recibo } from "./recibo";
import type { Aviso, Color, Falta, Limite, Parte, PremioRevisado, Problema, Revision, TandaRevisada, Testigos } from "./tipos";

/**
 * Comprueba el recibo de un evento con tandas (docs/protocolo-v3.md §13.2). Sin red ni pantalla: recibe el recibo y lo que se pudo
 * mirar afuera, y devuelve un color, los motivos, y quién se llevó cada premio de cada tanda.
 *
 * Todo sale de rehacer el evento con la referencia del protocolo. Nada de lo que el recibo diga de sí mismo se toma por bueno, y lo
 * que no se pudo mirar queda dicho.
 */
export function revisarRecibo(recibo: Recibo, testigos: Testigos): Revision {
  const a: Anotado = { problemas: [], faltas: [], deMas: [] };
  const avisos: Aviso[] = [];
  const terminar = (r: Rehecho | null, resto: Pick<Revision, "evento" | "tandas"> = { evento: null, tandas: [] }): Revision => ({
    color: a.problemas.length > 0 ? "rojo" : a.faltas.length > 0 ? "amarillo" : "verde",
    problemas: a.problemas,
    faltas: a.faltas,
    avisos,
    limites: loQueNoPrueba(resto.evento?.claveUnica === true),
    sinRehacer: recibo.tandas.map((_, i) => i + 1).slice(r?.red.batches.length ?? 0),
    firmas: r?.firmas ?? [],
    ...resto,
  });

  // 1. El contrato y su código. Con un contrato ajeno no hay nada más que mirar: contesta lo que quiera quien lo escribió.
  const oficial = testigos.oficiales.find((c) => c.red === recibo.red && c.contrato === recibo.contrato);
  if (!oficial) {
    problema(a, "contrato-ajeno", null);
    return terminar(null);
  }
  const { codigo } = testigos;
  if ((recibo.wasm !== undefined && recibo.wasm !== oficial.wasm) || (typeof codigo === "string" && codigo !== oficial.wasm)) problema(a, "codigo-ajeno", null);
  // `recibo.wasm` no alcanza: lo escribió quien armó el recibo.
  if (typeof codigo !== "string") a.faltas.push({ tipo: "codigo-sin-mirar", parte: null });

  // 2, 3, 5 y 6. Las transacciones, el evento rehecho, y lo que da cada número.
  const antes = a.problemas.length + a.faltas.length;
  const r = new Rehacer(recibo, oficial, testigos, a).todo();
  // Un corte siempre deja anotado su motivo. Si uno no lo dejara, igual no es verde.
  if (!r?.entero && a.problemas.length + a.faltas.length === antes) a.faltas.push({ tipo: "sin-rehacer", parte: null });
  // Sin la apertura no se sabe con qué clave se abrió, la común o la única: vale cualquiera de los dos números.
  const numeros = r ? [r.numero] : [false, true].map((unica) => eventId(recibo.organiza, recibo.clave, unica));
  if (testigos.anunciado && !esElAnunciado(testigos.anunciado, recibo, numeros)) problema(a, "otro-numero", null, { detalle: "anunciado" });
  if (r === null) return terminar(null);
  const { red } = r;

  // 4. La lista. Con todas las tandas rehechas se comprueba entera, también si el cierre no se pudo: una línea de más no la selló nadie.
  // Si se paró antes, o si el cierre dice que hubo más tandas, las que sobran pueden ser de las que faltan.
  const selladas = red.batches[red.batches.length - 1]?.count ?? 0;
  const estanTodas = red.batches.length === recibo.tandas.length && !a.problemas.some((p) => p.tipo === "mas-tandas");
  const lista = estanTodas ? recibo.lista : recibo.lista.slice(0, selladas);
  const sales = new Map<number, string>();
  recibo.tandas.forEach((t, i) => {
    if (i > 0 && t.sal !== null) sales.set(i + 1, t.sal);
  });
  for (const p of listProblems(lista, red, sales)) {
    if (p.kind === "not-canonical") problema(a, "lista-no-canonica", null);
    else if (p.kind === "commitment") problema(a, "lista-huella", p.batch);
    // Con menos líneas que las selladas, `Rehacer` ya lo dijo y paró ahí.
    else if (!a.problemas.some((x) => x.tipo === "lista-cantidad")) problema(a, "lista-cantidad", null, { detalle: String(p.sealed) });
  }

  // 7. El programa de cada tanda.
  const etiquetas = new Map<number, readonly string[]>();
  recibo.tandas.forEach((t, i) => {
    if (t.etiquetas !== null) etiquetas.set(i + 1, t.etiquetas);
  });
  for (const n of programNotices(red, etiquetas)) {
    if (n.status === "mismatch") problema(a, "programa", n.batch);
    else a.faltas.push({ tipo: "sin-programa", parte: n.batch });
  }

  // 8. Las participaciones. Con otra lista los nombres no son los que se sellaron, y no hay regla que mirar.
  const esLaSellada = (): boolean => !a.problemas.some((p) => p.paso === 4);
  if (esLaSellada()) {
    for (const p of participationProblems(lista, red)) {
      if (p.kind === "two-prizes") problema(a, "dos-premios", p.batch, { lineas: p.lines });
      else problema(a, "misma-persona", p.batch, { lineas: [p.line, p.because] });
    }
  }

  // 9 y 10. El cierre, y lo que la red todavía tiene.
  // Con un rojo ya se sabe que no vale: cómo cerró se busca en el historial solo si nada más lo dijo.
  const cierres = a.problemas.length > 0 ? [] : cierresDe(r.numero, testigos.historial, oficial);
  const cruce = cruzar(r, a, { avisos: testigos.avisos ?? [], estado: testigos.estado ?? null, recibo, cierres });
  // La red también pudo decir que se selló otra cantidad de líneas.
  const listaBuena = esLaSellada();
  const fin = r.entero ? endNotice(red) : null;
  // Sin el cierre nunca es verde: quien organiza todavía puede anotar que alguien no estaba. Si la red sabe que sigue abierto, se dice.
  if (fin && cruce.sigueAbierto) avisos.push({ amarillo: true, tipo: "sigue-abierto", puedeHaberMas: fin.moreBatches });
  if (fin) a.faltas.push({ tipo: "sin-cierre", parte: "cierre", ...(fin.moreBatches ? { detalle: "mas-tandas" } : {}) });
  for (const p of r.partes) {
    // Que entró, que salió bien y a qué hora lo tiene que decir alguien de afuera: el historial o un aviso de la red.
    if (!p.vista && !cruce.confirmadas.has(p.parte)) a.faltas.push({ tipo: "sin-historial", parte: p.parte });
  }
  if (cruce.otraApertura) avisos.push({ amarillo: true, tipo: "otra-apertura" });
  const salaMala = a.problemas.some((p) => p.tipo === "sala-distinta");
  if (cruce.sala === null && recibo.sala !== undefined && !salaMala) avisos.push({ amarillo: true, tipo: "sala-sin-probar" });

  // Lo que se muestra en amarillo aunque dé bien.
  const repetidos = listaBuena && r.entero ? repeatNotices(lista, red) : [];
  if (listaBuena) avisos.push(...loQueDeclaro(lista, r, repetidos));
  avisos.push(...prizeNotices(red, etiquetas).map(delPremio));
  if (a.deMas.length > 0) avisos.push({ amarillo: true, tipo: "campo-de-mas", campos: [...new Set(a.deMas)] });

  // 11. De cada línea al nombre.
  const conRenglon = new Set(avisos.flatMap((x) => (x.amarillo && "tanda" in x ? [x.tanda] : [])));
  const ultima = red.batches.length;
  const color = (tanda: number): Color => {
    if (a.problemas.some((p) => pesaEn(tanda, ultima, p.parte, loQueMueveUnProblema(p)))) return "rojo";
    return conRenglon.has(tanda) || a.faltas.some((f) => pesaEn(tanda, ultima, f.parte, loQueMueveUnaFalta(f))) ? "amarillo" : "verde";
  };
  const abrio = red.published[0];
  // El orden de todos es la cuenta más larga: se hace una sola vez, con la lista que se selló y la firma ya comprobada.
  const conOrden = listaBuena && !a.faltas.some((f) => f.tipo === "firma-sin-mirar");
  return terminar(r, {
    tandas: losResultados(listaBuena ? lista : [], r, repetidos, etiquetas, color, conOrden),
    evento:
      abrio?.name === "opened"
        ? {
            numero: r.numero,
            sala: cruce.sala ?? recibo.sala ?? null,
            salaProbada: cruce.sala !== null,
            abierto: r.abierto,
            cerrado: r.cerrado,
            organiza: recibo.organiza,
            aparatos: abrio.data.devices,
            termina: abrio.data.ends_at,
            claveUnica: (abrio.data.flags & FLAG_DURABLE_KEY) !== 0,
            listaAnunciada: abrio.data.list_lock !== null,
            texto: abrio.data.meta,
          }
        : null,
  });
}

/** ¿Es el recibo de lo que se anunció? El número va entero, y la cuenta y la clave, juntas: una parte sola la puede repetir otro evento. */
function esElAnunciado(anunciado: NonNullable<Testigos["anunciado"]>, { organiza, clave }: Recibo, numeros: readonly string[]): boolean {
  if ("numero" in anunciado) return numeros.includes(anunciado.numero.toLowerCase());
  return anunciado.cuenta === organiza && anunciado.clave.toLowerCase() === clave;
}

/** Lo que un recibo no prueba, y lo que queda por mirar en la red (§13.3). Con la clave única no puede haber otra apertura. */
function loQueNoPrueba(claveUnica: boolean): Limite[] {
  const siempre: Limite[] = ["hora-de-los-bloques", "numero-antes-de-tiempo", "otros-eventos", "palabra-de-quien-organiza", "personas-de-verdad", "falta-mirar-los-bloques"];
  return claveUnica ? siempre : [...siempre, "clave-comun", "falta-buscar-otra-apertura"];
}

/**
 * A quién más alcanza lo que está mal o falta en una tanda:
 * - `llamada`: su transacción. Trae las ausencias de la tanda anterior, y de ella salen la cuenta de la suya y quién entra después.
 * - `numero`: lo que salió. Quien ganó no vuelve a entrar, así que decide también en las que siguen.
 * - `suya`: nada de las otras.
 * - `todas`: es del evento entero.
 */
type Alcance = "llamada" | "numero" | "suya" | "todas";

function loQueMueveUnProblema({ tipo, paso }: Problema): Alcance {
  // Con otra lista no se nombra a nadie, en ninguna tanda.
  if (tipo === "mas-tandas" || tipo === "menos-tandas" || paso === 4) return "todas";
  if (paso === 5 || paso === 6) return "numero";
  return paso === 2 || paso === 3 || paso === 10 ? "llamada" : "suya";
}

const DE_LA_LLAMADA: ReadonlySet<Falta["tipo"]> = new Set(["sin-sobre", "sin-hora", "por-dentro", "sin-historial"]);
const DEL_NUMERO: ReadonlySet<Falta["tipo"]> = new Set(["sin-firma", "firma-sin-mirar"]);
const loQueMueveUnaFalta = ({ tipo }: Falta): Alcance => (DE_LA_LLAMADA.has(tipo) ? "llamada" : DEL_NUMERO.has(tipo) ? "numero" : "suya");

/** ¿Lo que pasa en `parte` pone en duda quién se llevó los premios de `tanda`? */
function pesaEn(tanda: number, ultima: number, parte: Parte, alcance: Alcance): boolean {
  if (parte === null || parte === "apertura" || alcance === "todas") return true;
  // Las ausencias de la última se declaran al cerrar.
  if (parte === "cierre") return tanda === ultima;
  if (parte === tanda) return true;
  return parte < tanda ? alcance !== "suya" : alcance === "llamada" && parte === tanda + 1;
}

/** Lo que declaró quien organiza, y lo que se resolvió solo. */
function loQueDeclaro(lista: readonly string[], r: Rehecho, repetidos: readonly RepeatNotice[]): Aviso[] {
  const { red } = r;
  const avisos: Aviso[] = [];
  const ausencias = absenceNotices(red);
  for (const b of red.batches) {
    if (!b.selected || !b.absent) continue;
    // El motivo lo da la misma función que usa quien organiza: así todos dicen lo mismo de cada lugar.
    const leidas = leerAusencias({ premios: b.prizes, suplentes: b.alternates, elegidas: b.selected }, (linea) => lista[linea] ?? "", b.absent);
    ausencias
      .filter((n) => n.batch === b.batch)
      .forEach((n, i) => {
        const motivo = leidas?.ausencias[i]?.motivo ?? "no-estaba";
        avisos.push({ amarillo: true, tipo: "ausencia", tanda: b.batch, motivo, premio: n.prize, linea: n.line, para: n.to, despues: n.secondsAfter });
      });
  }
  for (const n of repetidos) avisos.push({ amarillo: true, tipo: red.isClosed ? "ya-tenia-otro" : "falta-anotar", tanda: n.batch, premio: n.prize, linea: n.line, para: n.to });
  for (const n of retireNotices(lista, red)) avisos.push({ amarillo: true, tipo: "retiro", tanda: n.batch, linea: n.line, cuenta: n.by });
  for (const n of everyoneNotices(red)) avisos.push({ amarillo: n.previousOwned, tipo: "otra-vuelta", tanda: n.batch, vuelven: n.returned });
  for (const g of crowdedGroups(lista)) avisos.push({ amarillo: true, tipo: "grupo-grande", persona: g.group, lineas: g.lines });
  return avisos;
}

const DE_UN_PREMIO = {
  "had-owner": "premio-con-dueno",
  "many-times": "premio-muchas-veces",
  renamed: "premio-con-otro-nombre",
  unnumbered: "premio-sin-numero",
} as const;
const delPremio = (n: PrizeNotice): Aviso => ({ amarillo: true, tipo: DE_UN_PREMIO[n.kind], tanda: n.batch, premio: n.prize });

/** La etiqueta de una tanda que se selló para sacar el orden de todos (§7.3). */
const ORDEN_COMPLETO = "Orden completo";

/** Con otra lista que la que se selló, `lista` viene vacía: una línea con el nombre de otra persona sería peor que ninguno. */
function losResultados(
  lista: readonly string[],
  r: Rehecho,
  repetidos: readonly RepeatNotice[],
  etiquetas: ReadonlyMap<number, readonly string[]>,
  color: (tanda: number) => Color,
  conOrden: boolean,
): TandaRevisada[] {
  const { red } = r;
  const duenos = new Map(red.results().map((x) => [x.batch, [...x.owners]]));
  for (const n of repetidos) duenos.get(n.batch)?.splice(n.prize, 1, n.to);
  return red.batches.map((b, i) => {
    const suyas = etiquetas.get(b.batch);
    const deLaTanda = duenos.get(b.batch) ?? [];
    const premios = (b.selected ?? []).slice(0, b.prizes).map((salio, p): PremioRevisado => {
      const linea = deLaTanda[p] ?? null;
      const etiqueta = suyas?.[p] ?? null;
      return { etiqueta, nombre: etiqueta === null ? null : prizeLabel(etiqueta).name, salio, linea, persona: linea === null ? null : (lista[linea] ?? null) };
    });
    const semilla = r.semillas.get(b.batch);
    const [unica] = suyas ?? [];
    const esElOrden = conOrden && red.batches.length === 1 && b.prizes === 1 && b.alternates === 0 && unica !== undefined && prizeLabel(unica).name === ORDEN_COMPLETO;
    return {
      tanda: b.batch,
      color: color(b.batch),
      sellada: r.sellos[i]?.hora ?? r.abierto,
      nace: roundTimeOf(b.round),
      ronda: b.round,
      cuenta: b.by,
      lineas: b.count,
      entraban: b.eligible,
      afuera: b.out,
      conTodos: b.pool === "everyone",
      texto: r.sellos[i]?.texto ?? "",
      elegidas: b.selected,
      premios,
      definitiva: b.selected !== null && (red.isClosed || b.batch < red.batches.length),
      ordenCompleto: esElOrden && semilla !== undefined ? fullOrder(hexToBytes(semilla), b.drawHash, b.count, b.out) : null,
    };
  });
}

/**
 * Lo mismo, comprobando antes las firmas con `verificar` (la de `src/protocol/firma.ts` lo hace en otro hilo y no traba la página).
 * El evento se rehace dos veces: la primera dice qué ronda le toca a cada firma. La que `verificar` no pudo contestar queda sin mirar.
 *
 * Van de a una. Ese otro hilo las hace en fila igual, y su tope corre desde que se le piden: con una noche larga en un celular, las
 * últimas pasarían el tope esperando su turno y terminarían trabando la página.
 */
export async function revisarConFirmas(
  recibo: Recibo,
  testigos: Omit<Testigos, "firmaVale">,
  verificar: (ronda: number, firma: string) => Promise<boolean>,
): Promise<Revision> {
  const primera = revisarRecibo(recibo, { ...testigos, firmaVale: () => undefined });
  const valen = new Map<string, boolean>();
  for (const { ronda, firma } of primera.firmas) {
    // Una ronda que no entra en un número no se le pregunta a nadie: perdería precisión y sería otra.
    if (ronda > BigInt(Number.MAX_SAFE_INTEGER)) continue;
    const vale = await verificar(Number(ronda), firma).catch(() => undefined);
    if (vale !== undefined) valen.set(`${ronda} ${firma}`, vale);
    // Con una que no vale no se rehace nada de lo que sigue.
    if (vale === false) break;
  }
  return revisarRecibo(recibo, { ...testigos, firmaVale: (ronda, firma) => valen.get(`${ronda} ${firma}`) });
}
