/**
 * El rescate: con el número de un envío dice dónde está el dinero, y termina de traerlo si quedó a la mitad. Anda sin el
 * servicio y sin ninguna llave de Tinkazo: la llegada la puede pagar cualquiera, y el dinero va siempre a la cuenta que dice el
 * envío. Es lo que corre `scripts/puente.mjs`.
 */
import { type ParaMirar, type Situacion, cuentaBase, mirarEnvio } from "./ajeno";
import { CirclePorHttp } from "./circle";
import { FirmanteDeLlegada, TOPE_DE_LLEGADA, comisionDeLlegada } from "./llegada";
import { DOLAR, enStellar } from "./montos";
import { OrigenPorRpc } from "./origen";
import { SinRespuesta } from "./puertos";
import { LLEGADAS, ORIGENES, type RedDeLlegada } from "./redes";
import type { Pedir } from "./rpc";
import { StellarPorRpc, laMejorVista } from "./stellar";

export const USO = `Uso:
  node scripts/puente.mjs ver 0x...                 dice dónde está el dinero. No pide ninguna llave.
  node scripts/puente.mjs terminar 0x... --si       manda la llegada. Pide PUENTE_LLAVE_LLEGADA en el entorno: una cuenta de
                                                    Stellar cualquiera con 1 XLM libre. Sin --si muestra lo que haría.
  --red mainnet|testnet    mainnet si no se dice
  --dominio 7              la red de salida: 7 es Polygon, 6 Base, 26 Arc`;

/** Cómo termina el guion: llegó, va en camino, o hay que mirarlo. */
export const SALIDA = { llego: 0, enCamino: 1, mirar: 2 } as const;

/** Cuánto vale la llegada firmada, en segundos, y cada cuánto se pregunta. */
const VALE_S = 120;
const CADA_MS = 3_000;
/** Cuántas veces se le pregunta a Circle por el comprobante nuevo. */
const VECES = 40;

export interface Entorno {
  llave: string | undefined;
  decir(linea: string): void;
  pedir?: Pedir;
  esperar?(ms: number): Promise<void>;
  ahora?(): number;
}

/** Un monto en dólares, con todos los decimales que tenga. */
const dolares = (monto: bigint): string => `${monto / DOLAR}.${(monto % DOLAR).toString().padStart(6, "0")}`.replace(/\.?0+$/, "");

function frase(s: Situacion): { dice: string; sale: number } {
  switch (s.como) {
    case "no-esta":
      return { dice: "No está en la red. Si la mandaste recién, esperá un minuto y volvé a mirar.", sale: SALIDA.mirar };
    case "deshecha":
      return { dice: "No salió: la red la deshizo. La plata sigue en la cuenta de origen.", sale: SALIDA.mirar };
    case "en-camino":
      return { dice: "En camino. Falta el comprobante de Circle. Volvé a mirar en un minuto.", sale: SALIDA.enCamino };
    case "frenado":
      return { dice: "Circle pide esperar. Volvé a probar en seis minutos.", sale: SALIDA.enCamino };
    case "otro":
      return { dice: "Este mensaje no es una quema de dólares hecha por Circle. No hay nada para traer.", sale: SALIDA.mirar };
    case "mal":
      return { dice: `Este envío está mal armado y no se puede terminar: ${s.por}.`, sale: SALIDA.mirar };
    case "lista":
      return { dice: `Falta la llegada: ${dolares(s.quema.monto)} dólares para ${s.quema.cuenta}. Corré terminar.`, sale: SALIDA.enCamino };
    case "vencida":
      return { dice: `El comprobante venció y no se perdió nada: ${dolares(s.quema.monto)} dólares para ${s.quema.cuenta}. Corré terminar, que pide otro.`, sale: SALIDA.enCamino };
    case "llego":
      return { dice: `Llegó: ${dolares(s.monto === null ? s.quema.monto : s.monto / 10n)} dólares a ${s.quema.cuenta}${s.numero ? `, en la transacción ${s.numero}` : ""}.`, sale: SALIDA.llego };
  }
}

/** Lo que pidió quien corre el guion, o null si no se entiende. */
export function leerPedido(args: readonly string[]): { que: "ver" | "terminar"; numero: string; red: RedDeLlegada; dominio: number; si: boolean } | null {
  const [que, numero, ...resto] = args;
  let etapa = "mainnet";
  let dominio: string | null = null;
  let si = false;
  for (let i = 0; i < resto.length; i++) {
    if (resto[i] === "--si") si = true;
    else if (resto[i] === "--red") etapa = resto[++i] ?? "";
    else if (resto[i] === "--dominio") dominio = resto[++i] ?? "";
    else return null;
  }
  if ((que !== "ver" && que !== "terminar") || !numero || !/^0x[0-9a-fA-F]{64}$/.test(numero)) return null;
  if (etapa !== "mainnet" && etapa !== "testnet") return null;
  const deFabrica = Object.values(ORIGENES).find((o) => o.etapa === etapa)?.dominio;
  if (dominio !== null && !/^\d{1,5}$/.test(dominio)) return null;
  return { que, numero: numero.toLowerCase(), red: LLEGADAS[etapa], dominio: dominio === null ? (deFabrica as number) : Number(dominio), si };
}

/** Corre el guion entero. Devuelve con qué número tiene que salir. */
export async function correr(args: readonly string[], e: Entorno): Promise<number> {
  const pedido = leerPedido(args);
  if (!pedido) {
    e.decir(USO);
    return SALIDA.mirar;
  }
  const { red, dominio, numero } = pedido;
  const pedir = e.pedir ?? ((u, i) => fetch(u, i));
  const esperar = e.esperar ?? ((ms) => new Promise<void>((r) => setTimeout(r, ms)));
  const ahora = e.ahora ?? Date.now;
  const circle = new CirclePorHttp({ dominio }, red, pedir);
  const salida = Object.values(ORIGENES).find((o) => o.etapa === red.etapa && o.dominio === dominio);
  const origen = salida ? new OrigenPorRpc(salida, `0x${"0".repeat(40)}`, pedir, ahora) : null;
  // Para leer hace falta nombrar una cuenta cualquiera que exista: la de quien emite el dólar. No firma nada.
  const stellar = (paga: string, destino: string) => new StellarPorRpc(red, paga, cuentaBase(destino), pedir, ahora);
  const lector = stellar(red.emisorDolar, red.emisorDolar);
  const mundo: ParaMirar = {
    dominio,
    red,
    circle,
    recibos: origen ? (n) => origen.recibos(n) : null,
    usado: (n) => lector.usado(n),
    ver: async (n, cuenta) => laMejorVista(await stellar(red.emisorDolar, cuenta).ver(n)),
    ultimoBloque: () => lector.ultimoBloque(),
  };
  try {
    let s = await mirarEnvio(numero, mundo);
    if (pedido.que === "ver" || (s.como !== "lista" && s.como !== "vencida")) {
      const { dice, sale } = frase(s);
      e.decir(pedido.que === "terminar" && s.como === "llego" ? `Ya había llegado. No se mandó nada. ${dice}` : dice);
      return sale;
    }
    e.decir(`Van a llegar ${dolares(s.quema.monto)} dólares a ${s.quema.cuenta}. La comisión la paga la cuenta de PUENTE_LLAVE_LLEGADA y es de unas centésimas de XLM.`);
    if (!pedido.si) {
      e.decir("No se mandó nada. Si está bien, corré lo mismo con --si.");
      return SALIDA.enCamino;
    }
    let paga: FirmanteDeLlegada;
    try {
      paga = new FirmanteDeLlegada((e.llave ?? "").trim(), red);
    } catch {
      e.decir("Falta PUENTE_LLAVE_LLEGADA en el entorno, o no es la llave de una cuenta de Stellar. No se mandó nada.");
      return SALIDA.mirar;
    }
    if (s.como === "vencida") {
      const viejo = s.comprobante;
      if (!(await circle.pedirOtro(s.quema.nonce))) {
        e.decir("Circle no aceptó dar otro comprobante ahora. No se perdió nada: volvé a probar en unos minutos.");
        return SALIDA.enCamino;
      }
      e.decir("El comprobante había vencido. Se pidió otro.");
      for (let i = 0; i < VECES && (s.como !== "lista" || s.comprobante === viejo); i++) {
        await esperar(CADA_MS);
        s = await mirarEnvio(numero, mundo);
      }
      if (s.como !== "lista") {
        const { dice, sale } = frase(s);
        e.decir(dice);
        return sale;
      }
    }
    return await entregar(s, paga, stellar(paga.cuenta, s.quema.cuenta), { ...e, esperar, ahora });
  } catch (x) {
    if (!(x instanceof SinRespuesta)) throw x;
    e.decir(`No contestó ${x.palabra === "circle" ? "Circle" : x.palabra === "stellar" ? "Stellar" : "la red"}. No se sabe nada nuevo: volvé a probar en un minuto.`);
    return SALIDA.enCamino;
  }
}

async function entregar(s: Situacion & { como: "lista" | "vencida" }, paga: FirmanteDeLlegada, stellar: StellarPorRpc, e: Entorno & Required<Pick<Entorno, "esperar" | "ahora">>): Promise<number> {
  const { quema, mensaje, comprobante } = s;
  // Cada corrida puede empezar por otro servidor: con los datos de uno malo fallarían todas.
  const turno = Math.floor(e.ahora() / 1_000);
  const sobre = paga.paraSimular(mensaje, comprobante);
  let simulada = await stellar.simular(sobre, turno);
  // Que ya llegó lo dice uno solo: si los demás no lo confirman, se le pregunta al que sigue.
  if (simulada.como === "usado" && !(await stellar.usado(quema.nonce))) simulada = await stellar.simular(sobre, turno + 1);
  if (simulada.como === "usado") {
    e.decir("Ya había llegado. No se mandó nada.");
    return SALIDA.llego;
  }
  if (simulada.como === "no-pasa") {
    const destino = quema.cuenta.startsWith("C") ? "lista" : await stellar.destino(enStellar(quema.monto));
    const porque: Record<string, string> = { "sin-cuenta": "la cuenta que recibe no existe", "sin-linea": "la cuenta que recibe no acepta el dólar todavía", "sin-autorizar": "la cuenta que recibe no está autorizada", "sin-lugar": "la cuenta que recibe no tiene lugar" };
    const dice = porque[destino] ?? ((await stellar.enPausa()) ? "Circle puso sus contratos en pausa" : "la red dice que no, sin decir por qué");
    e.decir(`Así no entra: ${dice}. No se mandó nada y no se perdió nada.`);
    return SALIDA.mirar;
  }
  const comision = comisionDeLlegada(simulada.minimo);
  const cuenta = await stellar.pagadora(turno, comision);
  if (!cuenta || cuenta.libre < BigInt(comision) || comision > TOPE_DE_LLEGADA) {
    e.decir(`La cuenta que paga necesita ${(comision / 1e7).toFixed(4)} XLM libres${comision > TOPE_DE_LLEGADA ? ", y es más que lo que este guion acepta pagar" : ""}. No se mandó nada.`);
    return SALIDA.mirar;
  }
  const vence = Math.floor(e.ahora() / 1_000) + VALE_S;
  const f = paga.firmar({ mensaje, comprobante, secuencia: cuenta.secuencia, simulada, vence });
  e.decir(`Mandando la transacción ${f.numero}.`);
  // La misma transacción se puede mandar muchas veces: entra una sola.
  for (let i = 0; i < VECES * 2; i++) {
    await stellar.mandar(f.sobre).catch(() => undefined);
    await e.esperar(CADA_MS);
    const vistas = await stellar.ver(f.numero).catch(() => []);
    const entro = vistas.length ? laMejorVista(vistas) : null;
    // Que entró lo puede decir uno solo. Que llegó se dice recién cuando todos dan el comprobante por usado: si no, nadie volvería a probar.
    if (entro?.como === "entro" && (await stellar.usado(quema.nonce).catch(() => false))) {
      e.decir(`Llegó: ${dolares(entro.monto === null ? quema.monto : entro.monto / 10n)} dólares a ${quema.cuenta}, en la transacción ${f.numero}.`);
      return SALIDA.llego;
    }
    const v = vistas.find((x) => x.como !== "entro");
    if (v?.como === "fallo" || (v?.como === "no-esta" && v.hora > vence)) break;
  }
  if (await stellar.usado(quema.nonce)) {
    e.decir("Llegó, mandada por otro al mismo tiempo.");
    return SALIDA.llego;
  }
  e.decir("No entró. No se perdió nada: volvé a correr lo mismo.");
  return SALIDA.enCamino;
}
