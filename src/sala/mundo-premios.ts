/**
 * La sala de verdad en memoria, con una campaña de personas y premios en dólares ya armada (issue 584). La comparten las pruebas de los
 * premios. Quien la usa imita también `cloudflare:workers` (`mundo-sala.ts`).
 */
import { expect } from "vitest";
import { listHash } from "../protocol/canonical";
import { huellaDeLlave, huellaDePersona, listaDeLaCampana, salDeCampana } from "../../workers/sala/src/campana";
import { lineaDePersona } from "../../workers/sala/src/linea-persona";
import type { Ejecutar, ValorSql } from "../../workers/sala/src/registro";
import { miPremio } from "../campana/cuenta-del-premio";
import type { Sala } from "./cliente";
import { campanaDePrueba, firmarParaLaPrueba, montarMundo, type MundoDeSala, type SalaDeCampana } from "./mundo-sala";
import { comprobanteDePrueba } from "./comprobante-de-prueba";

const CLIENTE = "cliente-de-prueba.apps.example.org";
const RONDA = 40_000_000;
const SORTEO = "123456789";
export const SERVICIO = "http://127.0.0.1:8792";
export const DOLARES = { identidad: "persona", premios: ["50000000", "30000000"] };
export const llaveDe = (n: number): string => `celular${n}`.padEnd(22, "x");

/**
 * Una sala de personas con premios en dólares y tres personas anotadas. `sortear` la deja sorteada: ganan el tercer y el primer lugar.
 * `lectura` es lo que el Worker lee del contrato: quien la usa imita con ella `workers/sala/src/cadena.ts`.
 */
export async function montarPremios(
  ahora: number,
  lectura: { valor: unknown },
  cambios: Record<string, unknown> = DOLARES,
  variables: Record<string, string> = { CUENTA_DEL_PREMIO: "1" },
  /** Lo que el sitio suma al pedido que crea la sala: `{ codigo: true }` si sabe abrir cada premio con su código. */
  delSitio: Record<string, unknown> = {},
) {
  const mundo: MundoDeSala = await montarMundo({ DIFERIDA: "1", GOOGLE_CLIENT_ID: CLIENTE, ...variables });
  const creada = await mundo.pedir("/v1/campana", { cuerpo: { ...firmarParaLaPrueba(mundo.llavePrivada, campanaDePrueba(ahora, cambios)), ...delSitio } });
  expect(creada.status).toBe(201);
  const sala = (await creada.json()) as SalaDeCampana;
  const ruta = (resto: string): string => `/v1/sala/${sala.id}${resto}`;
  const auth = { Authorization: `Bearer ${sala.token}` };
  const poner = (fase: string, cuerpo: Record<string, unknown> = {}) =>
    mundo.pedir(ruta("/campana/fase"), { metodo: "PUT", cuerpo: { fase, ...cuerpo }, cabeceras: auth });
  expect((await poner("abierta")).status).toBe(204);
  const sql = ((consulta: string, ...parametros: ValorSql[]) => mundo.ejecutar(`sala:${sala.id}`, consulta, ...parametros)) as unknown as Ejecutar;
  const sal = salDeCampana(sql);
  const lineas: string[] = [];
  for (let n = 1; n <= 3; n++) {
    const linea = await lineaDePersona(sal, `google:usuario${n}`);
    lineas.push(linea);
    mundo.ejecutar(`sala:${sala.id}`, "INSERT INTO equipos (cuenta, d, estado, v, llave) VALUES (?, 'x', 'aceptado', ?, ?)", linea, n, await huellaDeLlave(llaveDe(n)));
    mundo.ejecutar(`sala:${sala.id}`, "INSERT INTO personas (persona, cuenta) VALUES (?, ?)", await huellaDePersona(sql, `google:usuario${n}`), linea);
  }
  const orden = listaDeLaCampana(lineas);
  const sello = { listHash: Buffer.from(listHash(orden)).toString("hex"), count: 3, numWinners: 2, sorteado: false, organizador: cambios.organizadora ?? null, ronda: RONDA };
  /** `antesDelResultado` corre con la lista ya sellada para `ronda`, antes de que el panel mande el resultado. */
  async function sortear(ronda = RONDA, antesDelResultado = (): void => undefined): Promise<string[]> {
    expect((await poner("cerrada")).status).toBe(204);
    lectura.valor = { sello: { ...sello, ronda }, ganadores: null };
    expect((await poner("sellada", { sorteo: SORTEO })).status).toBe(204);
    antesDelResultado();
    lectura.valor = { sello: { ...sello, ronda, sorteado: true }, ganadores: [2, 0] };
    const guardo = await mundo.pedir(ruta("/campana/resultado"), { metodo: "PUT", cuerpo: { sorteo: SORTEO, comprobante: comprobanteDePrueba(SORTEO, { net: cambios.red ?? "testnet" }) }, cabeceras: auth });
    expect(guardo.status).toBe(204);
    await mundo.esperarSegundoPlano();
    return [orden[2] as string, orden[0] as string];
  }

  /** El `fetch` del navegador, llevado a la sala. */
  const fetchDeLaSala: typeof fetch = async (url, init) => {
    const u = new URL(String(url));
    const cuerpo = typeof init?.body === "string" ? init.body : undefined;
    const cabeceras = Object.fromEntries(new Headers(init?.headers).entries());
    return mundo.pedir(`${u.pathname}${u.search}`, {
      metodo: init?.method ?? "GET",
      ...(cuerpo === undefined ? {} : { cuerpo: JSON.parse(cuerpo) as unknown }),
      cabeceras,
      base: u.origin,
    });
  };
  const dep = { fetch: fetchDeLaSala };
  const delPanel: Sala = { id: sala.id, token: sala.token, clave: "C".repeat(22), vence: ahora + 3_600_000, servicio: SERVICIO };
  const llaveDeLinea = (linea: string): string => llaveDe(lineas.indexOf(linea) + 1);
  /** Quien ganó, o cualquiera, deja una cuenta con la llave de su celular. */
  const mirar = (linea: string, cuenta: string | null = null) => miPremio(SERVICIO, sala.id, llaveDeLinea(linea), cuenta, fetchDeLaSala);
  /** Solo cómo terminó. */
  const dejar = async (linea: string, cuenta: string): Promise<string> => {
    const r = await mirar(linea, cuenta);
    return typeof r === "string" ? r : "esperaS" in r ? "espera" : "ok";
  };
  const pedir = (resto: string, cuerpo?: unknown, cabeceras: Record<string, string> = auth) =>
    mundo.pedir(ruta(resto), { ...(cuerpo === undefined ? {} : { cuerpo }), cabeceras });
  return { mundo, sala, lineas, sortear, dep, delPanel, dejar, mirar, pedir, fetchDeLaSala, llaveDeLinea };
}
