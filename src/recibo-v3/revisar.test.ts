import { afterEach, describe, expect, it, vi } from "vitest";
import { readRoundAt } from "../protocol/v3/ronda";
import type { AvisoV3 } from "../stellar/v3/avisos";
import { CUENTA, NADIE, Noche, OTRO_CONTRATO, RedDeMentira, T0, firmaDeMentira, programaDe, type TandaCorta } from "./ayuda-de-pruebas";
import type { Recibo, TandaDelRecibo } from "./recibo";
import { Rehacer } from "./rehacer";
import { revisarConFirmas, revisarRecibo } from "./revisar";
import { PASO, type Aviso, type Testigos, type TipoDeProblema } from "./tipos";

/**
 * Cada paso de docs/protocolo-v3.md §13.2 con un recibo falso que cae por ese paso y por ningún otro. Las transacciones son sobres de
 * verdad con su hash, y la red que las confirma es de mentira. Los nombres son inventados.
 */

const LISTA = ["Ana Quispe", "Beto Salas", "Nora Rojas", "Lía Condori", "Iván Choque", "Rosa Flores", "Hugo Mamani", "Elsa Vargas", "Raúl Torrez", "Inés Cruz"];

/** Tres tandas: un premio con suplente, dos premios con gente que llega, y uno más con una ausencia. Cerrada. */
const noche = (): Noche =>
  new Noche()
    .empezar(LISTA, { etiquetas: ["1. Parlante"], suplentes: 1 })
    .seguir({ etiquetas: ["2. Taza", "3. Polera"], suplentes: 2, llegan: ["Zoe Aguilar", "Omar Peña"] })
    .seguir({ etiquetas: ["4. Bici"], suplentes: 1, absent: [1], llegan: ["Sara Villca"] })
    .terminar([0]);

const conTanda = (r: Recibo, i: number, cambios: Partial<TandaDelRecibo>): Recibo => ({ ...r, tandas: r.tandas.map((t, k) => (k === i - 1 ? { ...t, ...cambios } : t)) });
const conSello = (r: Recibo, i: number, cambios: object): Recibo => {
  const sello = r.tandas[i - 1]?.sello;
  if (!sello) throw new Error("esa tanda no tiene sello aparte");
  return conTanda(r, i, { sello: { ...sello, ...cambios } });
};
const tipos = (avisos: readonly Aviso[]): string[] => avisos.map((x) => x.tipo);

describe("un recibo bueno", () => {
  it("da verde, con quién se llevó cada premio y lo declarado a la vista", () => {
    const n = noche();
    const r = revisarRecibo(n.recibo(), n.testigos());
    expect(r.problemas).toEqual([]);
    expect(r.faltas).toEqual([]);
    expect(r.color).toBe("verde");
    expect(r.evento).toMatchObject({ sala: 10_001n, salaProbada: true, abierto: T0, organiza: CUENTA, numero: n.numero });
    expect(r.evento?.cerrado).not.toBeNull();
    // Paso 11: de cada línea al nombre. Se compara con lo que da la referencia del contrato.
    const enLaRed = n.red.results();
    expect(r.tandas.map((t) => t.premios.map((p) => p.linea))).toEqual(enLaRed.map((x) => x.owners));
    expect(r.tandas.map((t) => t.premios.map((p) => [p.nombre, p.persona]))).toEqual(
      [["Parlante"], ["Taza", "Polera"], ["Bici"]].map((nombres, i) => nombres.map((nombre, p) => [nombre, n.lista[enLaRed[i]?.owners[p] as number]])),
    );
    expect(r.tandas.every((t) => t.definitiva)).toBe(true);
    // Las dos ausencias declaradas: su tanda va en amarillo y el recibo sigue en verde.
    expect(r.avisos).toMatchObject([
      { tipo: "ausencia", tanda: 2, motivo: "no-estaba", premio: 1, para: enLaRed[1]?.owners[1], despues: 10n },
      { tipo: "ausencia", tanda: 3, motivo: "no-estaba", premio: 0, para: enLaRed[2]?.owners[0], despues: 10n },
    ]);
    expect(r.tandas.map((t) => t.color)).toEqual(["verde", "amarillo", "amarillo"]);
  });

  it("da lo mismo con lo que haya para mirar: el historial solo, los avisos solos o todo junto", () => {
    const n = noche();
    const entero = revisarRecibo(n.recibo(), n.testigos());
    const sinHistorial = n.testigos();
    const casos: Testigos[] = [
      n.testigos({ avisos: n.avisos, estado: n.estado() }),
      { ...sinHistorial, historial: new Map(), avisos: n.avisos },
      { ...sinHistorial, historial: new Map(), avisos: n.avisos, estado: n.estado() },
    ];
    for (const t of casos) {
      const r = revisarRecibo(n.recibo(), t);
      expect(r.problemas).toEqual([]);
      expect(r.color).toBe("verde");
      expect(r.tandas).toEqual(entero.tandas);
    }
  });

  it("sin los sobres se leen del historial", () => {
    const n = noche();
    const pelado = ({ hash }: { hash: string }): { hash: string } => ({ hash });
    const entero = n.recibo();
    const corto: Recibo = {
      ...entero,
      apertura: pelado(entero.apertura),
      tandas: entero.tandas.map((t) => ({ ...t, sello: t.sello && pelado(t.sello) })),
      cierre: entero.cierre && pelado(entero.cierre),
    };
    const r = revisarRecibo(corto, n.testigos());
    expect(r).toMatchObject({ color: "verde", problemas: [], faltas: [] });
    expect(r.tandas).toEqual(revisarRecibo(entero, n.testigos()).tandas);
    // El número de sala ya no lo prueba nadie: lo dice el recibo, y se avisa.
    expect(r.evento).toMatchObject({ sala: 10_001n, salaProbada: false });
    expect(tipos(r.avisos)).toContain("sala-sin-probar");
  });

  it("aunque dé verde dice lo que ningún recibo prueba, y lo que queda por buscar en la red", () => {
    const n = noche();
    const siempre = ["hora-de-los-bloques", "numero-antes-de-tiempo", "otros-eventos", "palabra-de-quien-organiza", "personas-de-verdad", "falta-mirar-los-bloques"];
    expect(revisarRecibo(n.recibo(), n.testigos())).toMatchObject({ color: "verde", limites: [...siempre, "clave-comun", "falta-buscar-otra-apertura"] });
    // Con la clave que no se puede volver a usar no hay otra apertura que buscar.
    const unica = new Noche().empezar(LISTA, { etiquetas: ["1. Taza"] }, { flags: 2 }).terminar();
    expect(revisarRecibo(unica.recibo(), unica.testigos())).toMatchObject({ color: "verde", limites: siempre });
  });

  it("un evento anunciado que se cerró sin tandas también se comprueba", () => {
    const n = new Noche().empezar([], null).terminar();
    expect(revisarRecibo(n.recibo(), n.testigos())).toMatchObject({ color: "verde", tandas: [], problemas: [], faltas: [] });
  });

  it("el orden de todos sale entero si la tanda se selló para eso", () => {
    const lista = Array.from({ length: 320 }, (_, i) => `Persona ${i + 1}`);
    const n = new Noche().empezar(lista, { etiquetas: ["Orden completo"] }).terminar();
    const [tanda] = revisarRecibo(n.recibo(), n.testigos()).tandas;
    expect(tanda?.ordenCompleto).toHaveLength(320);
    expect(new Set(tanda?.ordenCompleto).size).toBe(320);
    expect(tanda?.ordenCompleto?.[0]).toBe(tanda?.elegidas?.[0]);
    expect(revisarRecibo(noche().recibo(), noche().testigos()).tandas.map((t) => t.ordenCompleto)).toEqual([null, null, null]);
    // Es la cuenta más larga: no se hace con una lista que no es la que se selló, ni con una firma que todavía nadie miró.
    const cambiada = lista.map((x, i) => (i === 7 ? "Otra persona" : x));
    expect(revisarRecibo(n.recibo({ lista: cambiada }), n.testigos()).tandas).toMatchObject([{ color: "rojo", ordenCompleto: null }]);
    expect(revisarRecibo(n.recibo(), n.testigos({ firmaVale: () => undefined })).tandas).toMatchObject([{ color: "amarillo", ordenCompleto: null }]);
  });

  it("se compara con lo que se anunció: el número entero, o la cuenta y la clave juntas", () => {
    const n = noche();
    const clave = "11".repeat(32);
    const mirar = (anunciado: Testigos["anunciado"], recibo = n.recibo()): unknown[] => {
      const r = revisarRecibo(recibo, n.testigos({ anunciado }));
      return [r.color, ...r.problemas.map((p) => `${p.paso} ${p.tipo} ${p.parte} ${p.detalle}`), ...new Set(r.tandas.map((t) => t.color === "rojo"))];
    };
    expect(mirar({ numero: n.numero })).toEqual(["verde", false]);
    expect(mirar({ numero: n.numero.toUpperCase() })).toEqual(["verde", false]);
    expect(mirar({ cuenta: CUENTA, clave })).toEqual(["verde", false]);
    // Este recibo es bueno y es de otro evento.
    const otro = ["rojo", "1 otro-numero null anunciado", true];
    expect(mirar({ numero: "77".repeat(32) })).toEqual(otro);
    expect(mirar({ numero: n.numero.slice(0, 16) })).toEqual(otro);
    expect(mirar({ cuenta: CUENTA, clave: "12".repeat(32) })).toEqual(otro);
    expect(mirar({ cuenta: OTRO_CONTRATO, clave })).toEqual(otro);
    // La misma cuenta y la misma clave, abierto como común cuando se había anunciado con la clave única.
    const unica = new Noche().empezar(LISTA, { etiquetas: ["1. Taza"] }, { flags: 2 });
    expect(mirar({ numero: unica.numero })).toEqual(otro);
    // Se nota aunque de la apertura no se sepa nada.
    const sinSobre = n.recibo({ apertura: { hash: "77".repeat(32) } });
    expect(mirar({ numero: "77".repeat(32) }, sinSobre)).toEqual(["rojo", "1 otro-numero null anunciado"]);
    expect(mirar({ numero: n.numero }, sinSobre)).toEqual(["amarillo"]);
  });
});

/** Un recibo falso: cambia el recibo, lo que se mira, o los dos. */
type Falso = (r: Recibo, n: Noche) => { recibo?: Recibo; testigos?: Partial<Testigos> };
const recibo = (r: Recibo): ReturnType<Falso> => ({ recibo: r });
const con = (testigos: Partial<Testigos>): ReturnType<Falso> => ({ testigos });
/** El recibo como si no hubiera a quién preguntarle nada. */
const SIN_RED = { historial: new Map(), avisos: [], estado: null };
const cambiarAviso = (n: Noche, name: AvisoV3["name"], cambios: object, batch?: number): AvisoV3[] =>
  n.avisos.map((x) => (x.name === name && (batch === undefined || (x as { batch?: number }).batch === batch) ? ({ ...x, ...cambios } as AvisoV3) : x));
const hashDe = (r: Recibo, i: number): string => r.tandas[i - 1]?.sello?.hash ?? "";

const FALSOS: readonly [nombre: string, tipo: TipoDeProblema, falso: Falso][] = [
  ["otro contrato", "contrato-ajeno", (r) => recibo({ ...r, contrato: OTRO_CONTRATO })],
  ["otra red", "contrato-ajeno", (r) => recibo({ ...r, red: "mainnet" })],
  ["el contrato corre otro código", "codigo-ajeno", () => con({ codigo: "4d".repeat(32) })],
  ["el contrato apunta a otro", "codigo-ajeno", () => con({ codigo: "otro" })],
  ["el recibo dice otro código", "codigo-ajeno", (r) => recibo({ ...r, wasm: "4d".repeat(32) })],
  ["otra clave", "otro-numero", (r) => recibo({ ...r, clave: "12".repeat(32) })],
  ["otra cuenta", "otro-numero", (r) => recibo({ ...r, organiza: "GCXSAAI4C7RL24GURUWHNRBZB7BINKSVK6XVMTCOM76KNLFE6DNIYK4A" })],

  [
    "un sello que la red rechazó",
    "transaccion-fallida",
    (r, n) => con({ historial: new Map([...n.historial].map(([h, v]) => [h, h === hashDe(r, 2) ? { ...v, salioBien: false } : v])) }),
  ],
  ["el sobre de otra transacción", "sobre-distinto", (r) => recibo(conSello(r, 2, { sobre: r.tandas[2]?.sello?.sobre }))],
  ["un sobre que no es nada", "sobre-distinto", (r) => recibo(conSello(r, 2, { sobre: "AAAA" }))],
  ["otro bloque", "bloque-distinto", (r) => recibo(conSello(r, 2, { bloque: 6_000_001 }))],
  ["otra hora", "hora-distinta", (r) => recibo(conSello(r, 2, { hora: T0 + 90n }))],
  ["los milisegundos de otra hora", "hora-distinta", (r) => recibo({ ...r, apertura: { ...r.apertura, horaMs: T0 * 1000n + 1000n } })],
  ["el resultado de otra transacción", "resultado-distinto", (r) => recibo(conSello(r, 2, { resultado: r.tandas[2]?.sello?.resultado }))],
  ["un resultado que no es nada", "resultado-distinto", (r) => recibo(conSello(r, 2, { resultado: "AAAA" }))],
  ["el cierre puesto como sello", "otra-llamada", (r) => recibo(conTanda(r, 3, { sello: r.cierre }))],
  ["una tanda de menos en el medio", "tanda-salteada", (r) => recibo({ ...r, tandas: r.tandas.filter((_, i) => i !== 1) })],
  ["una tanda repetida", "tanda-salteada", (r) => recibo({ ...r, tandas: [...r.tandas.slice(0, 2), ...r.tandas.slice(1)] })],
  ["otra sala", "sala-distinta", (r) => recibo({ ...r, sala: 10_002n })],
  ["otra sala, y la sabe el estado", "sala-distinta", (r, n) => ({ recibo: { ...r, sala: 10_002n, apertura: { ...r.apertura, resultado: undefined } as Recibo["apertura"] }, testigos: { estado: n.estado() } })],

  ["una apertura que llegó después de su hora límite", "no-pasa", (r) => ({ recibo: { ...r, apertura: { ...r.apertura, hora: T0 + 300n } }, testigos: SIN_RED })],
  [
    "el cierre de otro evento",
    "otro-evento",
    (r, n) => {
      const otra = new Noche().empezar(LISTA, { etiquetas: ["1. Parlante"] }, { key: "22".repeat(32) }).terminar();
      return { recibo: { ...r, cierre: otra.cierre }, testigos: { historial: new Map([...n.historial, ...otra.historial]) } };
    },
  ],
  [
    "el cierre de otra apertura de la misma clave",
    "otra-apertura",
    (r, n) => {
      const otra = new Noche(T0 + 864_000n).empezar(LISTA, { etiquetas: ["1. Parlante"] }).terminar();
      return { recibo: { ...r, cierre: otra.cierre }, testigos: { historial: new Map([...n.historial, ...otra.historial]) } };
    },
  ],

  ["la lista en otro orden", "lista-huella", (r) => recibo({ ...r, lista: [r.lista[1] ?? "", r.lista[0] ?? "", ...r.lista.slice(2)] })],
  ["un nombre cambiado", "lista-huella", (r) => recibo({ ...r, lista: r.lista.map((x, i) => (i === 3 ? "Lidia Condori" : x)) })],
  ["un nombre de más al final", "lista-cantidad", (r) => recibo({ ...r, lista: [...r.lista, "Juan Pérez"] })],
  ["un nombre de menos", "lista-cantidad", (r) => recibo({ ...r, lista: r.lista.slice(0, -1) })],
  ["otra sal", "lista-huella", (r) => recibo(conTanda(r, 2, { sal: "5b".repeat(32) }))],
  ["sin la sal", "lista-huella", (r) => recibo(conTanda(r, 2, { sal: null }))],

  ["la firma de otra tanda", "firma", (r) => recibo(conTanda(r, 2, { firma: firmaDeMentira(1) }))],

  [
    "la red guardó otros elegidos",
    "elegidos-distintos",
    (_, n) => {
      const estado = n.estado();
      return con({ estado: { ...estado, tandas: estado.tandas.map((t) => (t.batch === 1 ? { ...t, selected: [...(t.selected ?? [])].reverse() } : t)) } });
    },
  ],
  ["la red publicó otros elegidos", "elegidos-distintos", (_, n) => con({ avisos: cambiarAviso(n, "drawn", { selected: [0, 1, 2, 3] }, 2) })],
  ["la red publicó otra firma", "elegidos-distintos", (_, n) => con({ avisos: cambiarAviso(n, "drawn", { signature: firmaDeMentira(9) }, 2) })],

  ["otra etiqueta", "programa", (r) => recibo(conTanda(r, 2, { etiquetas: ["2. Taza", "3. Celular"] }))],
  ["las etiquetas en otro orden", "programa", (r) => recibo(conTanda(r, 2, { etiquetas: ["3. Polera", "2. Taza"] }))],
  ["una etiqueta de menos", "programa", (r) => recibo(conTanda(r, 2, { etiquetas: ["2. Taza"] }))],

  ["sin la última tanda", "mas-tandas", (r) => recibo({ ...r, tandas: r.tandas.slice(0, 2) })],
  [
    "el recibo de la tanda 2, abierto cuando la noche ya siguió",
    "mas-tandas",
    (r, n) => ({ recibo: { ...r, tandas: r.tandas.slice(0, 2), lista: r.lista.slice(0, 12), cierre: null }, testigos: { estado: n.estado() } }),
  ],
  [
    "lo mismo, y lo saben los avisos",
    "mas-tandas",
    (r, n) => ({ recibo: { ...r, tandas: r.tandas.slice(0, 2), lista: r.lista.slice(0, 12), cierre: null }, testigos: { avisos: n.avisos } }),
  ],
  [
    "la red cuenta menos tandas",
    "menos-tandas",
    (r, n) => {
      const estado = n.estado();
      const evento = estado.evento && { ...estado.evento, closed: false, batches: 2 };
      return { recibo: { ...r, cierre: null }, testigos: { estado: { ...estado, evento } } };
    },
  ],
  ["está cerrado y el recibo no lo dice", "ya-cerro", (r, n) => ({ recibo: { ...r, cierre: null }, testigos: { estado: n.estado() } })],
  ["lo mismo, y lo dice el aviso del cierre", "ya-cerro", (r, n) => ({ recibo: { ...r, cierre: null }, testigos: { avisos: n.avisos } })],

  ...(["commitment", "count", "won", "retired", "devices", "terms", "endsAt"] as const).map((campo): [string, TipoDeProblema, Falso] => [
    `el estado dice otra cosa en ${campo}`,
    "estado-distinto",
    (_, n) => {
      const otro = { commitment: "77".repeat(32), count: 5, won: [0], retired: [0], devices: [OTRO_CONTRATO], terms: "77".repeat(32), endsAt: 1n };
      const estado = n.estado();
      return con({ estado: { ...estado, evento: estado.evento && { ...estado.evento, [campo]: otro[campo] } } });
    },
  ]),
  [
    "una tanda del estado tiene otra ronda",
    "estado-distinto",
    (_, n) => {
      const estado = n.estado();
      return con({ estado: { ...estado, tandas: estado.tandas.map((t) => (t.batch === 2 ? { ...t, round: 1n } : t)) } });
    },
  ],
  [
    "la red dice que sigue abierto y el recibo trae un cierre",
    "estado-distinto",
    (_, n) => {
      const estado = n.estado();
      return con({ estado: { ...estado, evento: estado.evento && { ...estado.evento, closed: false } } });
    },
  ],
  ["un aviso de la red con otro programa", "avisos-distintos", (_, n) => con({ avisos: cambiarAviso(n, "sealed", { program: "77".repeat(32) }, 2) })],
  ["un aviso de la red con otras ausencias", "avisos-distintos", (_, n) => con({ avisos: cambiarAviso(n, "closed", { absent: [] }) })],
  ["la tanda entró en otra transacción", "avisos-distintos", (_, n) => con({ avisos: cambiarAviso(n, "sealed", { tx: "77".repeat(32) }, 2) })],
];

describe("un recibo falso cae por su paso y por ningún otro", () => {
  it.each(FALSOS)("%s: %s", (_nombre, tipo, falso) => {
    const n = noche();
    const { recibo: cambiado, testigos } = falso(n.recibo(), n);
    const r = revisarRecibo(cambiado ?? n.recibo(), n.testigos(testigos));
    expect([...new Set(r.problemas.map((p) => p.tipo))]).toEqual([tipo]);
    expect([...new Set(r.problemas.map((p) => p.paso))]).toEqual([PASO[tipo]]);
    expect(r.color).toBe("rojo");
    // Lo que está mal en el evento entero está mal en cada tanda, y con otra lista no se nombra a nadie.
    if (r.problemas.some((p) => p.parte === null)) expect(r.tandas.filter((t) => t.color !== "rojo")).toEqual([]);
    if (PASO[tipo] === 4) expect(r.tandas.flatMap((t) => t.premios.map((p) => p.persona)).filter((x) => x !== null)).toEqual([]);
  });

  it("si faltan o sobran tandas, todas van en rojo, lo diga el estado, un aviso o el cierre", () => {
    const n = noche();
    const corto = { ...n.recibo(), tandas: n.tandas.slice(0, 2), lista: n.lista.slice(0, 12) };
    for (const [r, testigos] of [
      [corto, n.testigos()],
      [{ ...corto, cierre: null }, n.testigos({ estado: n.estado() })],
      [{ ...corto, cierre: null }, n.testigos({ avisos: n.avisos })],
    ] as const) {
      const visto = revisarRecibo(r, testigos);
      expect(visto.problemas.map((p) => p.tipo)).toEqual(["mas-tandas"]);
      expect(visto.tandas.map((t) => t.color)).toEqual(["rojo", "rojo"]);
    }
  });

  it("el color de cada tanda cuenta todo lo que decide quién ganó, no solo lo suyo", () => {
    // Sin ninguna ausencia, así las tres van en verde si está todo bien.
    const n = new Noche()
      .empezar(LISTA, { etiquetas: ["1. Parlante"], suplentes: 1 })
      .seguir({ etiquetas: ["2. Taza", "3. Polera"], suplentes: 2, llegan: ["Zoe Aguilar", "Omar Peña"] })
      .seguir({ etiquetas: ["4. Bici"], suplentes: 1, llegan: ["Sara Villca"] })
      .terminar();
    expect(revisarRecibo(n.recibo(), n.testigos()).tandas.map((t) => t.color)).toEqual(["verde", "verde", "verde"]);
    const colores = (falso: Falso): string => {
      const { recibo: cambiado, testigos } = falso(n.recibo(), n);
      const r = revisarRecibo(cambiado ?? n.recibo(), n.testigos(testigos));
      expect(r.color).not.toBe("verde");
      return r.tandas.map((t) => t.color).join(" ");
    };
    const deLaLista = (tipo: TipoDeProblema): string[] => FALSOS.filter(([, t]) => t === tipo).map(([, , falso]) => colores(falso));
    expect(new Set(deLaLista("lista-huella"))).toEqual(new Set(["rojo rojo rojo"]));
    // Una apertura en duda pone en duda todo lo que siguió.
    expect(colores((r) => recibo({ ...r, apertura: { ...r.apertura, horaMs: T0 * 1000n + 1000n } }))).toBe("rojo rojo rojo");
    expect(deLaLista("sala-distinta")).toEqual(["rojo rojo rojo", "rojo rojo rojo"]);
    expect(colores((r, { historial }) => con({ historial: new Map([...historial].filter(([h]) => h !== r.apertura.hash)) }))).toBe("amarillo amarillo amarillo");
    // El cierre puede cambiar de manos los premios de la última. A las otras dos ya no las toca.
    expect(deLaLista("ya-cerro")).toEqual(["verde verde rojo", "verde verde rojo"]);
    expect(deLaLista("otra-apertura")).toEqual(["verde verde rojo"]);
    expect(deLaLista("otro-evento")).toEqual(["verde verde rojo"]);
    expect(colores((r) => recibo({ ...r, cierre: r.cierre && { ...r.cierre, hora: T0 } }))).toBe("verde verde rojo");
    expect(colores((r) => recibo({ ...r, cierre: null }))).toBe("verde verde amarillo");
    // El sello de una tanda trae las ausencias de la anterior, y lo que salió en ella dice quién ya no entra en las que siguen.
    expect(colores((r) => recibo(conSello(r, 2, { bloque: 6_000_001 })))).toBe("rojo rojo rojo");
    expect(colores((r) => recibo(conSello(r, 3, { bloque: 6_000_001 })))).toBe("verde rojo rojo");
    expect(colores((r) => recibo(conTanda(r, 3, { sello: r.cierre })))).toBe("verde rojo");
    expect(colores((_, { firmasBuenas }) => con({ firmaVale: (ronda, firma) => (firma === firmaDeMentira(1) ? undefined : firmasBuenas.has(`${ronda} ${firma}`)) }))).toBe("amarillo amarillo amarillo");
    expect(colores((_, { firmasBuenas }) => con({ firmaVale: (ronda, firma) => (firma === firmaDeMentira(3) ? undefined : firmasBuenas.has(`${ronda} ${firma}`)) }))).toBe("verde verde amarillo");
    // Las etiquetas dicen qué se sorteaba en la suya, y nada de las otras.
    expect(colores((r) => recibo(conTanda(r, 2, { etiquetas: null })))).toBe("verde amarillo verde");
    expect(colores((r) => recibo(conTanda(r, 2, { etiquetas: ["2. Taza"] })))).toBe("verde rojo verde");
    // Sin saber qué código corre el contrato, ninguna.
    expect(colores(() => con({ codigo: null }))).toBe("amarillo amarillo amarillo");
  });

  it("sin el cierre, la última tanda no es verde, tampoco si la red dice que sigue abierto", () => {
    const n = new Noche().empezar(LISTA, { etiquetas: ["1. Taza"], suplentes: 1 }).seguir({ etiquetas: ["2. Polera"], suplentes: 1 });
    const colores = (testigos: Partial<Testigos>): string[] => revisarRecibo(n.recibo(), n.testigos(testigos)).tandas.map((t) => t.color);
    expect(colores({})).toEqual(["verde", "amarillo"]);
    expect(colores({ estado: n.estado() })).toEqual(["verde", "amarillo"]);
  });

  it("un cierre que no existe corta la revisión, y no tapa lo que está mal en lo demás", () => {
    const n = noche();
    const inventado = { hash: "ab".repeat(32) };
    const mirar = (cambios: Partial<Recibo>, testigos: Partial<Testigos> = {}): string[] => {
      const r = revisarRecibo(n.recibo({ cierre: inventado, ...cambios }), n.testigos(testigos));
      return [r.color, ...r.problemas.map((p) => `${p.paso} ${p.tipo} ${p.parte} ${p.detalle}`)];
    };
    // Solo, falta: no lo tiene nadie. Que la red diga que cerró no lo contradice.
    expect(mirar({})).toEqual(["amarillo"]);
    expect(mirar({}, { estado: n.estado(), avisos: n.avisos })).toEqual(["amarillo"]);
    // Las tandas se rehicieron todas: a un nombre agregado no lo selló ninguna.
    expect(mirar({ lista: [...n.lista, "Juan Pérez"] })).toEqual(["rojo", "4 lista-cantidad null 13"]);
    // Con una tanda de menos, la red cuenta las que hubo.
    const corto = { tandas: n.tandas.slice(0, 2), lista: n.lista.slice(0, 12) };
    expect(mirar(corto, { estado: n.estado() })).toEqual(["rojo", "9 mas-tandas null 3"]);
    expect(mirar(corto, { avisos: n.avisos })).toEqual(["rojo", "9 mas-tandas null 3"]);
  });

  it("una tanda inventada no pasa: un evento cerrado ya no suma tandas, y con saber cuántas tuvo alcanza", () => {
    const n = noche();
    const inventado = { hash: "ab".repeat(32) };
    const deMas = { tandas: [...n.tandas, { sello: inventado, firma: null, etiquetas: ["5. Auto"], sal: null }], lista: [...n.lista, "Persona inventada"] };
    const mirar = (cambios: Partial<Recibo>, testigos: Partial<Testigos>): string[] => {
      const r = revisarRecibo(n.recibo({ ...deMas, ...cambios }), n.testigos(testigos));
      return [r.color, ...r.problemas.map((p) => `${p.paso} ${p.tipo} ${p.parte} ${p.detalle}`)];
    };
    const sinElCierre = new Map([...n.historial].filter(([h]) => h !== n.cierre?.hash));
    const estado = n.estado();
    const rojo = ["rojo", "9 menos-tandas null 3"];
    expect(mirar({}, { estado, historial: sinElCierre })).toEqual(rojo);
    expect(mirar({ cierre: null }, { avisos: n.avisos, historial: sinElCierre })).toEqual(rojo);
    // Cuando la red ya no guarda el evento lo dice la transacción que lo cerró, aunque la revisión se haya parado antes de llegar a ella.
    expect(mirar({}, {})).toEqual(rojo);
    // Con un final inventado también, si el de verdad está en el historial. Y así se nota una tanda de menos.
    expect(mirar({ cierre: inventado }, {})).toEqual(rojo);
    expect(mirar({ cierre: inventado, tandas: n.tandas.slice(0, 2), lista: n.lista.slice(0, 12) }, {})).toEqual(["rojo", "9 mas-tandas null 3"]);
    // Una que falló, o una con la que el historial contesta por otra, no dice nada.
    const [hash, vista] = [...n.historial].find(([h]) => h === n.cierre?.hash) ?? [];
    if (!hash || !vista) throw new Error("falta el cierre");
    expect(mirar({ cierre: inventado }, { historial: new Map([...sinElCierre, [hash, { ...vista, salioBien: false }]]) })).toEqual(["amarillo"]);
    expect(mirar({ cierre: inventado }, { historial: new Map([...sinElCierre, ["cd".repeat(32), vista]]) })).toEqual(["amarillo"]);
    // Con el evento abierto pudo entrar recién: el nodo todavía no la vio.
    const abierto = { ...estado, evento: estado.evento && { ...estado.evento, closed: false } };
    expect(mirar({ cierre: null }, { estado: abierto, historial: sinElCierre })).toEqual(["amarillo"]);
  });

  it("un final que nunca se mandó no tapa las tandas que hubo, aunque se rehaga entero", () => {
    const n = noche();
    const corto = { tandas: n.tandas.slice(0, 2), lista: n.lista.slice(0, 12) };
    const cierre = n.laRechazada({ metodo: "close", id: n.numero, args: { by: CUENTA, openedAt: T0, batches: 2, absent: [] } }, n.cierre?.hora ?? 0n);
    const r = revisarRecibo(n.recibo({ ...corto, cierre }), n.testigos());
    expect([r.color, r.problemas.map((p) => `${p.paso} ${p.tipo} ${p.parte} ${p.detalle}`)]).toEqual(["rojo", ["9 mas-tandas null 3"]]);
  });

  it("si no se pudo leer el sello del primer sorteo, su aviso no contradice: no se compara con la apertura", () => {
    const n = new Noche().empezar([], null).seguir({ etiquetas: ["1. Taza"], llegan: LISTA }).terminar();
    const hash = n.tandas[0]?.sello?.hash ?? "";
    const r = revisarRecibo(conTanda(n.recibo(), 1, { sello: { hash } }), n.testigos({ avisos: n.avisos, historial: new Map([...n.historial].filter(([h]) => h !== hash)) }));
    expect([r.color, r.problemas, r.faltas.map((f) => f.tipo)]).toEqual(["amarillo", [], ["sin-sobre"]]);
    // Si fue en la apertura, sí: un aviso del primer sorteo en otra transacción es de otra cosa.
    const m = noche();
    const corrido = m.avisos.map((a) => (a.name === "sealed" && a.batch === 1 ? { ...a, tx: "cd".repeat(32) } : a));
    expect(revisarRecibo(m.recibo(), m.testigos({ avisos: corrido })).problemas).toEqual([{ paso: 10, tipo: "avisos-distintos", parte: 1, detalle: "tx" }]);
  });

  it("el cierre de otra apertura del mismo número no cuenta las tandas de esta", () => {
    const antes = new Noche().empezar(LISTA, { etiquetas: ["1. Taza"] }).terminar();
    const despues = new Noche(T0 + 8_640_000n).empezar(LISTA, { etiquetas: ["1. Taza"] }).seguir({ etiquetas: ["2. Polera"] }).terminar();
    expect(antes.numero).toBe(despues.numero);
    const r = revisarRecibo(despues.recibo({ cierre: { hash: "ab".repeat(32) } }), despues.testigos({ historial: new Map([...antes.historial, ...[...despues.historial].filter(([h]) => h !== despues.cierre?.hash)]) }));
    expect(r).toMatchObject({ color: "amarillo", problemas: [] });
  });

  it("si el último sello no existe, cuántos nombres selló lo dice la red: uno de más es rojo, y nadie sale con nombre", () => {
    const n = noche();
    const inventado = conTanda(n.recibo(), 3, { sello: { hash: "ab".repeat(32) } });
    const conOtro = { ...inventado, lista: [...n.lista, "Persona inventada"] };
    const soloElEvento = { ...n.estado(), tandas: [] };
    for (const testigos of [{ estado: n.estado() }, { estado: soloElEvento }, { avisos: n.avisos }]) {
      const r = revisarRecibo(conOtro, n.testigos(testigos));
      expect([r.color, r.problemas]).toEqual(["rojo", [{ paso: 4, tipo: "lista-cantidad", parte: null, detalle: "13" }]]);
      expect(r.tandas.flatMap((t) => t.premios.map((p) => p.persona)).filter((x) => x !== null)).toEqual([]);
      // Con la lista que se selló no contradice nada: solo falta ese sello.
      expect(revisarRecibo(inventado, n.testigos(testigos))).toMatchObject({ color: "amarillo", problemas: [] });
    }
  });

  it("si la revisión se paró antes, un nodo que cuenta menos tandas no contradice: no se sabe si ya vio las otras", () => {
    const n = noche();
    const estado = n.estado();
    const atrasado = { ...estado, evento: estado.evento && { ...estado.evento, closed: false, batches: 1 } };
    const r = revisarRecibo(conTanda(n.recibo({ cierre: null }), 2, { sello: { hash: "ab".repeat(32) } }), n.testigos({ estado: atrasado }));
    expect(r).toMatchObject({ color: "amarillo", problemas: [], faltas: [{ tipo: "sin-sobre", parte: 2 }] });
  });

  it("hay uno por cada cosa que da rojo", () => {
    const vistos = new Set([...FALSOS.map(([, tipo]) => tipo), "fuera-de-orden", "lista-no-canonica", "dos-premios", "misma-persona"]);
    expect(Object.keys(PASO).filter((t) => !vistos.has(t))).toEqual([]);
    expect([...new Set(Object.values(PASO))].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it("el sello de una apertura anterior no pasa por el de esta, aunque nada más lo delate", () => {
    // La misma clave se abrió dos veces, y la primera dio un resultado que convenía más. Un sello no dice de qué apertura es: lo dice
    // su aviso, que acá falta, y el orden de los bloques.
    const antes = new Noche().empezar([], null).seguir({ etiquetas: ["1. Taza"], llegan: LISTA });
    const despues = new Noche(T0 + 8_640_000n).empezar([], null).seguir({ etiquetas: ["1. Taza"], llegan: LISTA }).terminar();
    expect(antes.numero).toBe(despues.numero);
    const [{ sello, ...tanda }] = antes.tandas as [TandaDelRecibo];
    const { resultado: _, ...pelado } = sello ?? { hash: "" };
    const falso = { ...despues.recibo(), tandas: [{ ...tanda, sello: pelado }] };
    const firmaVale = (ronda: bigint, firma: string): boolean => antes.firmasBuenas.has(`${ronda} ${firma}`);
    const r = revisarRecibo(falso, despues.testigos({ firmaVale, historial: new Map([...antes.historial, ...despues.historial]) }));
    expect(r).toMatchObject({ color: "rojo", problemas: [{ paso: 3, tipo: "fuera-de-orden", parte: 1 }] });
  });

  it("un aviso de la red al que le falta algo no confirma nada", () => {
    const n = noche();
    for (const falta of [{ hora: undefined }, { program: undefined }]) {
      const r = revisarRecibo(n.recibo(), n.testigos({ historial: new Map(), avisos: cambiarAviso(n, "sealed", falta, 2) }));
      expect(r).toMatchObject({ color: "amarillo", problemas: [], faltas: [{ tipo: "sin-historial", parte: 2 }] });
    }
  });

  it("alguien dos veces en la lista: no es una lista que se pueda sellar", () => {
    const n = new Noche().empezar(["Ana Quispe", "Beto Salas", "Ana Quispe"], { etiquetas: ["1. Taza"] }).terminar();
    const r = revisarRecibo(n.recibo(), n.testigos());
    expect(r.problemas).toMatchObject([{ paso: 4, tipo: "lista-no-canonica" }]);
  });

  it("después de lo que no se puede rehacer no se inventa nada", () => {
    const n = noche();
    const r = revisarRecibo(conTanda(n.recibo(), 2, { firma: firmaDeMentira(1) }), n.testigos());
    expect(r.problemas).toMatchObject([{ tipo: "firma", parte: 2 }]);
    expect(r.tandas.map((t) => [t.tanda, t.color, t.elegidas === null])).toEqual([
      [1, "verde", false],
      [2, "rojo", true],
    ]);
    expect(r.sinRehacer).toEqual([3]);
  });
});

/** La primera clave con la que la tanda 1 elige lo que se busca. */
function buscar(lista: readonly string[], primera: TandaCorta, sirve: (elegidas: readonly number[]) => boolean, flags = 0): Noche {
  for (let i = 1; i < 500; i++) {
    const n = new Noche().empezar(lista, primera, { key: i.toString(16).padStart(64, "0"), flags });
    if (sirve(n.red.batches[0]?.selected ?? [])) return n;
  }
  throw new Error("ninguna clave da eso");
}

describe("una persona con varias participaciones", () => {
  const lista = ["Nora Rojas (1/3)", "Nora Rojas (2/3)", "Nora Rojas (3/3)", "Ana Quispe", "Beto Salas", "Lía Condori"];
  const nora = (x: number | undefined): boolean => x !== undefined && x < 3;
  const dosDeNora = (suplentes: number): Noche => buscar(lista, { etiquetas: ["1. Taza", "2. Polera"], suplentes }, (s) => nora(s[0]) && nora(s[1]) && !nora(s[2]));
  const lasOtras = (n: Noche): number[] => [0, 1, 2].filter((x) => !n.red.batches[0]?.selected?.slice(0, 2).includes(x));

  it("dos premios de una misma tanda sin declararlo da rojo", () => {
    const n = dosDeNora(1);
    n.seguir({ etiquetas: ["3. Bici"], retire: lasOtras(n) }).terminar();
    const r = revisarRecibo(n.recibo(), n.testigos());
    expect(r.problemas).toMatchObject([{ paso: 8, tipo: "dos-premios", parte: 1 }]);
  });

  it("que vuelva a entrar con otra línea da rojo", () => {
    const n = buscar(lista, { etiquetas: ["1. Taza"] }, (s) => nora(s[0]));
    n.seguir({ etiquetas: ["2. Bici"] }).terminar();
    const r = revisarRecibo(n.recibo(), n.testigos());
    expect([...new Set(r.problemas.map((p) => `${p.paso} ${p.tipo} ${p.parte}`))]).toEqual(["8 misma-persona 2"]);
  });

  it("declarado se lee como otro premio, no como que no estaba, y retirar a sus otras líneas no se avisa", () => {
    const n = dosDeNora(1);
    const suplente = n.red.batches[0]?.selected?.[2];
    n.seguir({ etiquetas: ["3. Bici"], absent: [1], retire: lasOtras(n) }).terminar();
    const r = revisarRecibo(n.recibo(), n.testigos());
    expect(r).toMatchObject({ color: "verde", problemas: [] });
    expect(r.avisos).toMatchObject([{ tipo: "ausencia", tanda: 1, motivo: "otro-premio", premio: 1, para: suplente }]);
    expect(r.tandas[0]?.premios[1]?.linea).toBe(suplente);
  });

  it("en la última tanda se resuelve solo: ya tenía otro, y sin el cierre falta anotar un cambio", () => {
    const n = dosDeNora(1);
    const suplente = n.red.batches[0]?.selected?.[2] ?? -1;
    const abierto = revisarRecibo(n.recibo(), n.testigos({ estado: n.estado() }));
    expect(abierto).toMatchObject({ color: "amarillo", problemas: [], faltas: [{ tipo: "sin-cierre", detalle: "mas-tandas" }] });
    expect(tipos(abierto.avisos)).toEqual(["sigue-abierto", "falta-anotar"]);
    // Sin nada que diga que sigue abierto, lo mismo, y no se dice.
    expect(revisarRecibo(n.recibo(), n.testigos())).toMatchObject({ color: "amarillo", problemas: [], faltas: [{ tipo: "sin-cierre", detalle: "mas-tandas" }] });

    n.terminar();
    const cerrado = revisarRecibo(n.recibo(), n.testigos());
    expect(cerrado).toMatchObject({ color: "verde", avisos: [{ tipo: "ya-tenia-otro", tanda: 1, premio: 1, para: suplente }] });
    expect(cerrado.tandas[0]?.premios[1]).toMatchObject({ linea: suplente, persona: lista[suplente] });
    expect(cerrado.tandas[0]?.color).toBe("amarillo");
  });

  it("sin más suplentes, ese premio queda sin dueño", () => {
    const n = buscar(lista, { etiquetas: ["1. Taza", "2. Polera"] }, (s) => nora(s[0]) && nora(s[1])).terminar();
    expect(revisarRecibo(n.recibo(), n.testigos()).tandas[0]?.premios[1]).toMatchObject({ linea: null, persona: null });
  });
});

describe("lo que quien organiza declaró queda en amarillo, con el recibo en verde", () => {
  it("un retiro dice qué línea y qué cuenta lo pidió", () => {
    const n = new Noche().empezar(LISTA, { etiquetas: ["1. Taza"] });
    const sale = [0, 1].find((x) => x !== n.red.batches[0]?.selected?.[0]) as number;
    n.seguir({ etiquetas: ["2. Polera"], retire: [sale] }).terminar();
    expect(revisarRecibo(n.recibo(), n.testigos())).toMatchObject({ color: "verde", avisos: [{ tipo: "retiro", tanda: 2, linea: sale, cuenta: CUENTA, amarillo: true }] });
  });

  it("otra vuelta con todos se marca siempre, y va en amarillo si la tanda anterior tenía todo con dueño", () => {
    const n = new Noche().empezar(LISTA, { etiquetas: ["1. Taza"] }, { flags: 4 });
    const [gano] = n.red.batches[0]?.selected ?? [];
    n.seguir({ etiquetas: ["2. Polera"], conTodos: true }).terminar();
    const r = revisarRecibo(n.recibo(), n.testigos());
    expect(r).toMatchObject({ color: "verde", avisos: [{ tipo: "otra-vuelta", tanda: 2, vuelven: [gano], amarillo: true }] });
    expect(r.tandas[1]?.conTodos).toBe(true);

    const vacante = new Noche().empezar(LISTA, { etiquetas: ["1. Taza"] }, { flags: 4 }).seguir({ etiquetas: ["1. Taza"], conTodos: true, absent: [0] }).terminar();
    const v = revisarRecibo(vacante.recibo(), vacante.testigos());
    expect(v.avisos.find((x) => x.tipo === "otra-vuelta")).toMatchObject({ amarillo: false });
    expect(v.tandas[1]?.color).toBe("verde");
  });

  it("un premio que ya tenía dueño, uno con otro nombre y uno sin número", () => {
    const casos: [string[], string[]][] = [
      [["1. Taza"], ["premio-con-dueno"]],
      [["1. Celular"], ["premio-con-dueno", "premio-con-otro-nombre"]],
      [["Taza"], ["premio-sin-numero"]],
    ];
    for (const [etiquetas, espera] of casos) {
      const n = new Noche().empezar(LISTA, { etiquetas: ["1. Taza"] }).seguir({ etiquetas }).terminar();
      const r = revisarRecibo(n.recibo(), n.testigos());
      expect(r.color).toBe("verde");
      expect(tipos(r.avisos)).toEqual(espera);
    }
  });

  it("una persona con once líneas", () => {
    const muchas = [...Array.from({ length: 10 }, (_, i) => `Ana Quispe (${i + 1}/10)`), "Ana Quispe", "Beto Salas"];
    const n = new Noche().empezar(muchas, { etiquetas: ["1. Taza"] }).terminar();
    expect(revisarRecibo(n.recibo(), n.testigos()).avisos).toContainEqual({ amarillo: true, tipo: "grupo-grande", persona: "Ana Quispe", lineas: 11 });
  });

  it("otra apertura del mismo número no se compara: se avisa", () => {
    const n = noche();
    const otra = new Noche(T0 + 8_640_000n).empezar(["Beto Salas", "Ana Quispe"], { etiquetas: ["1. Auto"] });
    expect(otra.numero).toBe(n.numero);
    for (const testigos of [{ avisos: [...n.avisos, ...otra.avisos] }, { estado: otra.estado() }]) {
      const r = revisarRecibo(n.recibo(), n.testigos(testigos));
      expect(r).toMatchObject({ color: "verde", problemas: [] });
      expect(tipos(r.avisos)).toContain("otra-apertura");
    }
  });

  it("dos aperturas del mismo número conviven solo si la primera ya podía haber vencido: un día después de su plazo y de su último número", () => {
    const n = noche();
    const estado = n.estado();
    const [primera] = estado.tandas;
    const vence = T0 + 43_200n + 86_400n;
    if (!estado.evento || !primera) throw new Error("falta el estado");
    const con = (evento: object, tandas: object[] = []): string[] => {
      const otro = { ...estado, bloque: 1, evento: { ...estado.evento, ...evento }, tandas } as NonNullable<Testigos["estado"]>;
      return revisarRecibo(n.recibo(), n.testigos({ estado: otro })).problemas.map((p) => p.tipo);
    };
    // Una que se abrió después de la del recibo.
    expect([con({ openedAt: vence - 1n }), con({ openedAt: vence })]).toEqual([["otra-apertura"], []]);
    // Una de antes, con su plazo. Y con un número que nació después del plazo.
    const antes = { openedAt: T0 - 864_000n };
    expect([con({ ...antes, endsAt: T0 - 86_399n }), con({ ...antes, endsAt: T0 - 86_400n })]).toEqual([["otra-apertura"], []]);
    const nace = (hora: bigint): object[] => [{ ...primera, round: readRoundAt(hora) }];
    expect([con({ ...antes, endsAt: antes.openedAt }, nace(T0 - 86_000n)), con({ ...antes, endsAt: antes.openedAt }, nace(T0 - 90_000n))]).toEqual([["otra-apertura"], []]);
    // Si el nodo ya había visto un sello del recibo y seguía mostrando la otra, la suya no estaba.
    const vieja = { ...estado, evento: { ...estado.evento, ...antes, endsAt: antes.openedAt }, tandas: [] };
    expect(revisarRecibo(n.recibo(), n.testigos({ estado: vieja })).problemas.map((p) => p.tipo)).toEqual(["otra-apertura"]);
  });

});

/** Una transacción con el hash solo, como la trae un enlace corto. */
const soloElHash = ({ hash }: { readonly hash: string }): { hash: string } => ({ hash });
const conSobreEnElHistorial = (n: Noche, hash: string, sobre: string | undefined): Testigos["historial"] =>
  new Map([...n.historial].map(([h, v]) => [h, h === hash && sobre !== undefined ? { ...v, sobre } : v]));

describe("lo que no se pudo comprobar no llega a verde, y tampoco es rojo", () => {
  afterEach(() => vi.restoreAllMocks());

  const caso = (falso: Falso): ReturnType<typeof revisarRecibo> => {
    const n = noche();
    const { recibo: cambiado, testigos } = falso(n.recibo(), n);
    return revisarRecibo(cambiado ?? n.recibo(), n.testigos(testigos));
  };

  it.each<[string, Falso, object[]]>([
    [
      "nadie de afuera confirma las transacciones",
      () => con(SIN_RED),
      [2, 3, "cierre", "apertura"].map((parte) => ({ tipo: "sin-historial", parte })),
    ],
    [
      "el historial no tiene una",
      (r, n) => con({ historial: new Map([...n.historial].filter(([h]) => h !== hashDe(r, 2))) }),
      [{ tipo: "sin-historial", parte: 2 }],
    ],
    ["no se sabe qué código corre el contrato", () => con({ codigo: null }), [{ tipo: "codigo-sin-mirar", parte: null }]],
    [
      "la apertura solo está en el historial, y su sobre no se puede leer",
      (r, n) => ({ recibo: { ...r, apertura: soloElHash(r.apertura) }, testigos: { historial: conSobreEnElHistorial(n, r.apertura.hash, "AAAA") } }),
      [{ tipo: "sin-sobre", parte: "apertura" }],
    ],
    [
      "un sello solo está en el historial, con el sobre de otra transacción",
      (r, n) => ({
        recibo: conTanda(r, 2, { sello: soloElHash(r.tandas[1]?.sello ?? { hash: "" }) }),
        testigos: { historial: conSobreEnElHistorial(n, hashDe(r, 2), r.tandas[2]?.sello?.sobre) },
      }),
      [{ tipo: "sin-sobre", parte: 2 }],
    ],
    [
      "el cierre solo está en el historial, y su sobre no se puede leer",
      (r, n) => ({ recibo: { ...r, cierre: soloElHash(r.cierre ?? { hash: "" }) }, testigos: { historial: conSobreEnElHistorial(n, r.cierre?.hash ?? "", "AAAA") } }),
      [{ tipo: "sin-sobre", parte: "cierre" }],
    ],
    ["las firmas no se pudieron mirar", () => con({ firmaVale: () => undefined }), [1, 2, 3].map((parte) => ({ tipo: "firma-sin-mirar", parte }))],
    ["falta la firma de una tanda del medio", (r) => recibo(conTanda(r, 2, { firma: null })), [{ tipo: "sin-firma", parte: 2 }]],
    ["una tanda sin sus etiquetas", (r) => recibo(conTanda(r, 1, { etiquetas: null })), [{ tipo: "sin-programa", parte: 1 }]],
    ["sin el cierre, y la red ya no lo tiene", (r) => recibo({ ...r, cierre: null }), [{ tipo: "sin-cierre", parte: "cierre", detalle: "mas-tandas" }]],
    [
      "sin el cierre, y el nodo está atrasado",
      (r, n) => {
        const estado = n.estado();
        return { recibo: { ...r, cierre: null }, testigos: { estado: { ...estado, bloque: 6_000_015, evento: estado.evento && { ...estado.evento, batches: 1, closed: false } } } };
      },
      [{ tipo: "sin-cierre", parte: "cierre", detalle: "mas-tandas" }],
    ],
    [
      "un sello sin su sobre en ningún lado",
      (r, n) => {
        const { sobre: _1, resultado: _2, ...resto } = r.tandas[1]?.sello as { hash: string; sobre?: string; resultado?: string };
        const historial = new Map([...n.historial].map(([h, { sobre, ...v }]) => [h, h === resto.hash ? v : { ...v, ...(sobre === undefined ? {} : { sobre }) }]));
        return { recibo: conTanda(r, 2, { sello: resto }), testigos: { historial } };
      },
      [{ tipo: "sin-sobre", parte: 2 }],
    ],
    [
      "un sello sin la hora de su bloque",
      (r) => {
        const { hora: _, ...sello } = r.tandas[1]?.sello as { hash: string; hora?: bigint };
        return { recibo: conTanda(r, 2, { sello }), testigos: SIN_RED };
      },
      [
        { tipo: "sin-hora", parte: 2 },
        { tipo: "sin-historial", parte: "apertura" },
      ],
    ],
  ])("%s", (_nombre, falso, faltas) => {
    const r = caso(falso);
    expect(r.problemas).toEqual([]);
    expect(r.faltas).toHaveLength(faltas.length);
    expect(r.faltas).toEqual(expect.arrayContaining(faltas));
    expect(r.color).toBe("amarillo");
  });

  it("si no se rehízo el evento y nadie dijo por qué, tampoco es verde", () => {
    vi.spyOn(Rehacer.prototype, "todo").mockReturnValue(null);
    const n = noche();
    expect(revisarRecibo(n.recibo(), n.testigos())).toMatchObject({ color: "amarillo", problemas: [], faltas: [{ tipo: "sin-rehacer", parte: null }], evento: null, sinRehacer: [1, 2, 3] });
  });

  it("un nodo atrasado no contradice un recibo sin el número de sus bloques", () => {
    const n = new Noche().empezar(LISTA, { etiquetas: ["1. Taza"] });
    const vieja = n.estado();
    n.seguir({ etiquetas: ["2. Polera"], llegan: ["Zoe Aguilar"] }).terminar();
    const sinBloque = <T extends { bloque?: number }>({ bloque: _, ...tx }: T): Omit<T, "bloque"> => tx;
    const entero = n.recibo();
    const r: Recibo = { ...entero, apertura: sinBloque(entero.apertura), tandas: entero.tandas.map((t) => ({ ...t, sello: t.sello && sinBloque(t.sello) })), cierre: entero.cierre && sinBloque(entero.cierre) };
    const mirar = (recibo: Recibo, estado: Testigos["estado"]): string[] => {
      const { color, problemas } = revisarRecibo(recibo, n.testigos({ ...SIN_RED, estado: estado ?? null }));
      return [color, ...problemas.map((p) => p.tipo)];
    };
    expect(mirar(r, vieja)).toEqual(["amarillo"]);
    expect(mirar({ ...r, cierre: null }, vieja)).toEqual(["amarillo"]);
    // Uno de después del último sello y de antes del cierre: todavía lo ve abierto.
    const nueva = n.estado();
    expect(mirar(r, { ...nueva, evento: nueva.evento && { ...nueva.evento, closed: false } })).toEqual(["amarillo"]);
    // Uno viejo no puede contar de más: si cuenta más tandas que el recibo, o dice que se cerró, al recibo le falta algo.
    expect(mirar({ ...r, cierre: null, tandas: r.tandas.slice(0, 1), lista: LISTA }, nueva)).toEqual(["rojo", "mas-tandas"]);
    expect(mirar({ ...r, cierre: null }, nueva)).toEqual(["rojo", "ya-cerro"]);
  });

  it("la última tanda sin su número: se espera si no nació, y se dice que falta si ya nació", () => {
    const n = new Noche().empezar(LISTA, { etiquetas: ["1. Taza"] }).seguir({ etiquetas: ["2. Polera"] }, { sinNumero: true });
    const nace = revisarRecibo(n.recibo(), n.testigos()).tandas[1]?.nace ?? 0n;
    const falta = (ahora: bigint): string[] => revisarRecibo(n.recibo(), n.testigos({ ahora, estado: n.estado() })).faltas.map((f) => f.tipo);
    expect(falta(nace - 1n)).toEqual(["esperando", "sin-cierre"]);
    expect(falta(nace)).toEqual(["sin-resultado", "sin-cierre"]);
  });

  it("sin el cierre nunca es verde: si la red dice que sigue abierto con las mismas tandas, se dice", () => {
    const n = new Noche().empezar(LISTA, { etiquetas: ["1. Taza"] });
    const r = revisarRecibo(n.recibo(), n.testigos({ estado: n.estado() }));
    expect(r).toMatchObject({
      color: "amarillo",
      problemas: [],
      faltas: [{ tipo: "sin-cierre", parte: "cierre", detalle: "mas-tandas" }],
      avisos: [{ tipo: "sigue-abierto", puedeHaberMas: true }],
    });
    expect(r.tandas[0]?.definitiva).toBe(false);
  });
});

describe("un sello que cuenta más gente que la lista", () => {
  /** Un evento de una tanda que se selló diciendo que entraban `cuantas`. El contrato no ve la lista: lo acepta. */
  const conCuantas = (cuantas: number, etiqueta: string): { recibo: Recibo; red: RedDeMentira } => {
    const red = new RedDeMentira();
    const setup = { organizer: CUENTA, key: "11".repeat(32), devices: [], flags: 0, maxBatches: 0, notBefore: 0n, endsAt: T0 + 43_200n, tailDays: 7 };
    const first = { addCount: cuantas, addHash: "77".repeat(32), retire: [], absent: [], prizes: 1, alternates: 0, pool: "remaining", when: { now: 30 }, program: programaDe([etiqueta]), meta: "" } as const;
    red.abrir({ ...setup, time: T0, validUntil: T0 + 240n, meta: "", terms: NADIE, listLock: null, first }, { etiquetas: [etiqueta] });
    return { recibo: conTanda(red.recibo({ lista: LISTA }), 1, { firma: firmaDeMentira(1) }), red };
  };

  it.each([
    [4_294_967_295, "1. Taza"],
    [50_000, "Orden completo"],
    [LISTA.length + 1, "1. Taza"],
  ])("%s, con %s: se dice, y no se hace ninguna cuenta con ese número", async (cuantas, etiqueta) => {
    const { recibo, red } = conCuantas(cuantas, etiqueta);
    const r = revisarRecibo(recibo, red.testigos({ firmaVale: () => true }));
    expect(r).toMatchObject({ color: "rojo", problemas: [{ paso: 4, tipo: "lista-cantidad", parte: null, detalle: String(cuantas) }], firmas: [] });
    expect(r.tandas).toMatchObject([{ color: "rojo", lineas: cuantas, elegidas: null, ordenCompleto: null, premios: [] }]);
    // Tampoco se le pide a nadie que compruebe una firma.
    const verificar = vi.fn(async () => true);
    expect(await revisarConFirmas(recibo, red.testigos(), verificar)).toMatchObject({ color: "rojo", problemas: [{ tipo: "lista-cantidad" }] });
    expect(verificar).not.toHaveBeenCalled();
  });

  it("en una tanda del medio se para ahí, y las de antes quedan", () => {
    const n = noche();
    const r = revisarRecibo(n.recibo({ lista: n.lista.slice(0, 11) }), n.testigos());
    expect(r.problemas).toEqual([{ paso: 4, tipo: "lista-cantidad", parte: null, detalle: "12" }]);
    expect(r.tandas.map((t) => [t.color, t.elegidas === null])).toEqual([["rojo", false], ["rojo", true]]);
    expect(r.sinRehacer).toEqual([3]);
  });
});

describe("falta la firma de una tanda, y la trae el sello que sigue", () => {
  /** Un sello con la firma de la anterior ya grabada: el contrato no la mira, así que puede ser cualquier cosa. */
  const conOtraFirma = (): Noche => {
    const n = new Noche().empezar(LISTA, { etiquetas: ["1. Taza"] });
    const time = (revisarRecibo(n.recibo(), n.testigos()).tandas[0]?.nace ?? 0n) + 10n;
    const sello = { batch: 2, by: CUENTA, time, validUntil: time + 240n, addCount: 0, addHash: NADIE, retire: [], absent: [], prizes: 1, alternates: 0 };
    n.sellar({ ...sello, pool: "remaining", when: { now: 30 }, program: programaDe(["2. Polera"]), meta: "", prevSignature: new Uint8Array(96).fill(5) }, ["2. Polera"]);
    n.sale(2, firmaDeMentira(2));
    return n;
  };

  it("si esa no es la de la ronda, nadie miente: sigue faltando", () => {
    const n = conOtraFirma();
    const r = revisarRecibo(conTanda(n.recibo(), 1, { firma: null }), n.testigos());
    expect(r).toMatchObject({ color: "amarillo", problemas: [], faltas: [{ tipo: "sin-firma", parte: 1 }], sinRehacer: [2] });
    // Con la suya en el recibo, la del sello no importa.
    expect(revisarRecibo(n.recibo(), n.testigos()).faltas.map((f) => f.tipo)).toEqual(["sin-cierre"]);
  });
});

describe("una llamada que hizo otro contrato", () => {
  const porDentro = (): Noche => {
    const n = new Noche().empezar(LISTA, { etiquetas: ["1. Taza"] });
    return n.seguir({ etiquetas: ["2. Polera"], llegan: ["Zoe Aguilar"] }, { porDentro: true }).terminar([], { porDentro: true });
  };

  it("vale por sus avisos, si el hash del resultado los ata", () => {
    const n = porDentro();
    const r = revisarRecibo(n.recibo(), n.testigos());
    expect(r).toMatchObject({ color: "verde", problemas: [], faltas: [] });
    expect(r.tandas.map((t) => t.premios.map((p) => p.linea))).toEqual(n.red.results().map((x) => x.owners));
  });

  it("sin ese hash no se toma por buena", () => {
    const n = porDentro();
    const historial = new Map([...n.historial].map(([h, v]) => [h, { ...v, hashDelResultado: null }]));
    const r = revisarRecibo(n.recibo(), n.testigos({ historial }));
    expect(r).toMatchObject({ color: "amarillo", problemas: [], faltas: [{ tipo: "por-dentro", parte: 2 }, { tipo: "por-dentro", parte: "cierre" }] });
  });

  it("sin los bytes del resultado no hay nada que leer", () => {
    const n = porDentro();
    const r = revisarRecibo(conSello(n.recibo(), 2, { resultado: undefined }), n.testigos());
    expect(r).toMatchObject({ color: "amarillo", problemas: [], faltas: [{ tipo: "por-dentro", parte: 2 }], sinRehacer: [2] });
  });

  it("si adentro no llamó al contrato oficial, es otra llamada", () => {
    const n = porDentro();
    const ajena = new Noche().empezar(LISTA, { etiquetas: ["1. Taza"] }, { key: "33".repeat(32) }).seguir({ etiquetas: ["2. Polera"] }, { porDentro: true });
    const r = revisarRecibo(conTanda(n.recibo(), 2, { sello: ajena.tandas[1]?.sello ?? null }), n.testigos({ historial: new Map([...n.historial, ...ajena.historial]) }));
    expect(r.problemas).toMatchObject([{ paso: 2, tipo: "otra-llamada", parte: 2 }]);
  });
});
