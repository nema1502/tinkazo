/**
 * El montaje de las pruebas de la venta con QR: el portero de mentira de los pagos (`cobros-prueba.ts`) con la venta sobre el mismo SQLite, el
 * proveedor falso, la red de mentira, huellas de programa y un reloj que mueve la prueba. Los precios son inventados. No entra en el Worker.
 */
import { crearAutenticador } from "../../../../scripts/lib/autenticador-de-programa.mjs";
import { resumen } from "../../../../src/cuenta-para-pagar/abi";
import { desafioPara, resumenDelPago, resumenDeLaConstancia } from "../../../../src/cuenta-para-pagar/autorizacion";
import type { PorFirmar } from "../../../../src/cuenta-para-pagar/contrato";
import { conMayusculas } from "../../../../src/cuenta-para-pagar/direccion";
import type { AccionAdmin } from "../admin";
import { montarPagos } from "../cobros-prueba";
import { AJUSTE_VENTA_PAUSADA, Cobros } from "../cobros";
import { AJUSTE_PAUSA, type Env } from "../config";
import type { ContenidoDelCorreo } from "../correo-bienvenida";
import { crearTablasDeLlave } from "../llave/tablas-llave";
import { PorIp } from "../por-ip";
import type { Respuesta } from "../servicio";
import { OTRAS_REDES } from "./ajenas";
import { type EnvDeposito, leerConfigDeposito } from "./config-deposito";
import { type EnvQrPack, leerConfigQrPack } from "./config-qr-pack";
import type { AvisoDeLaVenta } from "./correo-opera";
import { AVISO_FALSO, LLAVE_FALSA, ProveedorFalso } from "./falso";
import { cuentaDeLaLlave } from "./firma-cobro";
import { cuentaDelFondo } from "./fondo";
import type { Frenos } from "./frenos";
import { MundoPolygon } from "./mundo-polygon";
import { atenderPacksConQr } from "./puerta";
import { COBROS } from "./redes-cobro";
import { type DependenciasDePacks, type PedidoDePack, VentaDePacks } from "./venta";

/** Una llave inventada, solo para las pruebas. */
export const LLAVE_COBRO = "0b".repeat(32);
export const CUENTA_COBRO = conMayusculas(cuentaDeLaLlave(LLAVE_COBRO) as string);
/** De dónde sale lo que se completa: una cuenta cuya dueña es la que cobra. */
export const FONDO = conMayusculas(cuentaDelFondo(CUENTA_COBRO));
/** Los depósitos prendidos, con números inventados. Aparte: sin esto, la venta de siempre no los conoce. */
export const ENV_DEPOSITO: Required<EnvDeposito> = { PACKS_DEPOSITO: "1", PACKS_DEPOSITO_PILOTO: "todos", PACKS_DEPOSITO_PERDONA: "0.30", PACKS_DEPOSITO_CAJA_TOPE: "150" };
export const ENV_PACKS: Required<EnvQrPack> = {
  PACKS_QR: "1",
  PACKS_QR_PRECIOS: "eventos10:50:4.00,eventos4:22:1.75,eventos25:93:7.10,eventos60:300:22",
  PACKS_QR_PILOTO: "todos",
  PACKS_QR_SEMANA: "",
  PACKS_QR_FIRMA: "antes",
  PACKS_QR_PERSONA_SEMANA: "",
  PACKS_QR_PRIMERA_HASTA: "",
  PACKS_QR_ENTREGA_MANO: "",
  PACKS_XLM_GUARDAR: "eventos4:2,eventos10:5,eventos25:11,eventos60:20",
  PACKS_QR_NOMBRE: "prueba",
  PACKS_QR_CUENTA_COBRO: CUENTA_COBRO,
  PACKS_QR_LLAVE: LLAVE_FALSA,
  PACKS_QR_AVISO_SECRETO: AVISO_FALSO,
  PACKS_QR_LLAVE_COBRO: LLAVE_COBRO,
};
export const PACKS_DE_PRUEBA = "eventos4:1.9:4:15:0,eventos10:4.49:10:40:0,eventos25:8.2:25:90:0,eventos60:26:60:200:0";
export const MIN = 60_000;
export const SEG = 1_000;
export const IP = "190.129.10.20";
const CUPONES = "c".repeat(40);
const RP = "tinkazo.app";
const ORIGEN = "https://tinkazo.app";

export const personaDe = (nombre: string): string => `v1:${[...resumen(nombre)].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
export const sesionDe = (nombre: string): string => `tk1.${nombre}.${"x".repeat(20)}`;

type EnvDeLosDos = Partial<EnvQrPack & EnvDeposito>;

export function montarPacks(env: EnvDeLosDos = {}, o: { delPortero?: Partial<Env>; frenos?: Partial<Frenos>; ensayo?: (url: string, i?: RequestInit) => Promise<Response> } = {}) {
  const m = montarPagos({ PRECIOS: "sorteo:1:1:365", EVENTO_CUENTA_UNO: "1", PACKS: PACKS_DE_PRUEBA, ...o.delPortero }, { porUnidad: true });
  crearTablasDeLlave(m.sql);
  const proveedor = new ProveedorFalso(m.hora);
  const cobros = new Cobros(m.sql, m.cupos);
  const red = new MundoPolygon(m.hora);
  const inicio = m.hora();
  const base = new MundoPolygon(m.hora, inicio, COBROS.base);
  /** Las redes que se miran y no se ofrecen, por su nombre. */
  const otrasRedes = new Map(OTRAS_REDES.map((x) => [x.nombre, new MundoPolygon(m.hora, inicio, { clave: "polygon", numero: x.numero, rpc: x.rpc, bloqueMs: 2_000, dolar: `0x${"e".repeat(40)}` })]));
  const redes = [red, base, ...otrasRedes.values()];
  const correos: AvisoDeLaVenta[] = [];
  const cartas: Array<{ a: string; c: ContenidoDelCorreo }> = [];
  const mundo = { trabajo: 0, correoFalla: false, creditos: 5_000 as number | null, xlm: 2_000 as number | null, gratisPorDia: 15, puente: { cobrar: true } as unknown };
  const aparatos = new Map<string, ReturnType<typeof crearAutenticador>[]>();
  const cfgLlave = { ...m.cfg, llave: { ...m.cfg.llave, activa: true } };
  const armar = (otro: EnvDeLosDos = {}) => {
    const cfg = leerConfigQrPack({ ...ENV_PACKS, ...env, ...otro }, cfgLlave);
    const deposito = leerConfigDeposito({ ...ENV_PACKS, ...env, ...otro }, cfgLlave);
    const d: DependenciasDePacks = {
      cfg,
      deposito: deposito.activa || { ...env, ...otro }.PACKS_DEPOSITO !== undefined ? deposito : null,
      venta: m.cfg,
      ...(o.ensayo ? { ensayo: true } : {}),
      sql: m.sql,
      cupos: m.cupos,
      cobros,
      quien: async (token, ip, forma) => {
        const { piloto } = forma === "deposito" ? deposito : cfg;
        const entra = (p: string) => piloto === "todos" || piloto.has(p);
        const nombre = /^tk1\.([a-z0-9]+)\./.exec(token ?? "")?.[1];
        if (!nombre) return token?.startsWith("tk1.") ? { ok: false, r: { estado: 401, cuerpo: { motivo: "sesion" } } } : m.puerta.paraElQr(token, ip, { has: entra });
        const usuario = personaDe(nombre);
        return { ok: true, usuario, freno: async () => ({ ok: true, mirar: () => (m.cupos.ajuste(AJUSTE_VENTA_PAUSADA) === "1" ? "venta-pausada" : !entra(usuario) ? "fuera-del-piloto" : m.cupos.ajuste(AJUSTE_PAUSA) === "1" ? "altas-pausadas" : null) }) };
      },
      huella: { rpId: RP, origenes: [ORIGEN] },
      creditos: async () => mundo.creditos,
      xlm: async () => (mundo.xlm === null ? null : { saldo: mundo.xlm * 1e7, gratisPorDia: mundo.gratisPorDia * 1e7 }),
      huellaDeCorreo: async (c) => `h:${c.trim().toLowerCase()}`,
      fetch: async (url, i) => {
        const u = new URL(url);
        if (u.origin === "https://server.api.pollar.xyz") return proveedor.fetch(url, i);
        if (u.origin === "https://puente.tinkazo.app") return new Response(JSON.stringify(mundo.puente));
        // En el ensayo, las redes de prueba en lugar de las de mentira. A ninguna otra dirección se le habla.
        if (o.ensayo && [COBROS["base-de-prueba"], COBROS["polygon-de-prueba"]].some((x) => x.rpc.includes(url))) return o.ensayo(url, i);
        const suya = redes.find((x) => x.red.rpc.includes(url));
        if (suya) return suya.fetch(url, i);
        throw new Error(`nadie atiende ${u.host}`);
      },
      reloj: m.hora,
      registrar: (e, x) => void m.anotado.push([e, x]),
      escribir: async (a) => {
        if (mundo.correoFalla) return false;
        correos.push(a);
        return true;
      },
      escribirle: async (a, c) => cartas.push({ a, c }) > 0,
      hayTrabajo: () => void mundo.trabajo++,
      ...(o.frenos ? { frenos: o.frenos } : {}),
    };
    const venta = new VentaDePacks(d);
    venta.crearTablas();
    return venta;
  };
  /** La venta que corre. `reiniciar` hace lo que un corte del servicio: la memoria se pierde y lo guardado queda. */
  const esta = { venta: armar() };

  /** Una persona que entró y preparó su aparato. Con `mas`, en otro aparato también. */
  const persona = (nombre: string, aparato: "celular" | "compu" = "celular") => {
    const quien = personaDe(nombre);
    const a = crearAutenticador({ rpId: RP, origen: ORIGEN });
    const { credentialId, publicKey } = a.registrar({ desafio: new Uint8Array(32) });
    const suyos = aparatos.get(nombre) ?? [];
    aparatos.set(nombre, [...suyos, a]);
    m.sql.exec("INSERT OR IGNORE INTO personas (persona, huella_correo, creada, ultimo) VALUES (?, ?, ?, ?)", quien, `h:${nombre}@example.org`, m.hora(), m.hora());
    m.sql.exec(
      "INSERT INTO cuentas_llave (credencial, cuenta, persona, pub, rp_id, estado, etiqueta, creada, actualizada) VALUES (?, ?, ?, ?, ?, 'activa', ?, ?, ?)",
      credentialId,
      `C${nombre}${suyos.length}`,
      quien,
      publicKey,
      RP,
      aparato,
      m.hora() + suyos.length,
      m.hora(),
    );
    return sesionDe(nombre);
  };
  /** Pone la huella en lo que pide el servicio, como la página. `con`: qué aparato. En un depósito, la red va con lo firmado. */
  const huella = (nombre: string, p: PorFirmar, con = 0) => {
    const a = aparatos.get(nombre)?.[con];
    if (!a) throw new Error("sin aparato");
    const que = p.texto === null ? resumenDelPago(p) : resumenDeLaConstancia(p.texto);
    const f = a.firmar({ desafio: desafioPara(p.cuenta, que, p.red) });
    return { ...(p.precio?.forma === "dolares" ? { red: p.red } : {}), orden: p.orden, monto: p.monto, credencial: f.credentialId, authenticatorData: f.authenticatorData, clientDataJSON: f.clientDataJSON, firma: Buffer.from(f.firma64).toString("base64url") };
  };

  /** El aparato de esa persona, como lo ve la página. */
  const credenciales = (nombre: string) => ({
    get: async (o?: CredentialRequestOptions) => {
      const a = aparatos.get(nombre)?.[0];
      if (!a) throw new Error("sin aparato");
      const f = a.firmar({ desafio: Uint8Array.from(o?.publicKey?.challenge as Uint8Array) });
      const de = (x: string) => Uint8Array.from(Buffer.from(x, "base64url"));
      return { rawId: de(f.credentialId), type: "public-key", response: { authenticatorData: de(f.authenticatorData), clientDataJSON: de(f.clientDataJSON), signature: de(f.firma) } } as unknown as Credential;
    },
  });

  const pedir = async (p: PedidoDePack) => esta.venta.atender(p);
  const token = (nombre: string) => ({ token: sesionDe(nombre), ip: IP });
  const preparar = (nombre: string, producto: unknown = "eventos10", mas: { con?: unknown; correo?: unknown; red?: unknown; visto?: unknown } = {}) => pedir({ accion: "preparar", ...token(nombre), producto, para: undefined, correo: undefined, con: undefined, ...mas });
  const firmar = (nombre: string, datos: unknown) => pedir({ accion: "firmar", ...token(nombre), datos });
  const ver = (nombre: string, orden?: string, buscar = false) => pedir({ accion: "estado", ...token(nombre), orden, buscar });
  const cuenta = (nombre: string) => pedir({ accion: "cuenta", ...token(nombre) });
  const sacar = (nombre: string, destino: unknown, de: { cual?: unknown; red?: unknown } = {}) => pedir({ accion: "sacar", ...token(nombre), destino, ...de });
  const sacarFirmar = (nombre: string, datos: unknown) => pedir({ accion: "sacar-firmar", ...token(nombre), datos });
  const admin = (accion: "dar" | "devolver" | "vaciada" | "ajena-resuelta", datos: unknown) => pedir({ accion, datos });
  /** Prepara y, si hace falta, pone la huella: queda con su QR a la vista. */
  const comprar = async (nombre: string, producto = "eventos10", mas: { con?: unknown; correo?: unknown; red?: unknown } = {}) => {
    const p = await preparar(nombre, producto, mas);
    return p.cuerpo.estado === "firmar" ? cuerpoDe(await firmar(nombre, huella(nombre, p.cuerpo as unknown as PorFirmar))) : cuerpoDe(p);
  };
  /** Lo que la gente paga con su banco: el proveedor lo ve, y los dólares entran a la cuenta de quien compra. */
  const pagar = (orden = proveedor.ultima(), monto?: number) => {
    proveedor.completar(orden);
    red.entrar(proveedor.enlazadas.get(orden.usuario) as string, monto ?? Math.round(Number(orden.tramo.amountOutPlanned) * 1e6));
  };
  const ruta = (request: Request, otro: EnvDeLosDos = {}) =>
    atenderPacksConQr(request, { ...ENV_PACKS, ...env, ...otro, CUPONES_TOKEN: CUPONES, ADMIN_TOKEN: "a".repeat(40) }, () => cfgLlave, new PorIp(), pedir, m.hora);
  /** Corre la alarma cada vez que toca, hasta que pasen `ms`. */
  const pasan = async (ms: number) => {
    const hasta = m.hora() + ms;
    for (let i = 0; i < 20_000; i++) {
      const cuando = esta.venta.proxima();
      if (cuando === null || cuando > hasta) break;
      // La alarma nunca vuelve antes de un segundo.
      m.mover(Math.max(cuando - m.hora(), SEG));
      if (m.hora() > hasta) break;
      await esta.venta.vuelta();
    }
    if (hasta > m.hora()) m.mover(hasta - m.hora());
  };
  const compra = (orden: string) => esta.venta.libro.compra(orden);
  /** Los eventos que una persona tiene para usar. */
  const tiene = (nombre: string) => m.cupos.packsDe({ persona: personaDe(nombre) }, m.hora()).reduce((n, p) => n + p.eventos, 0);
  const suCuenta = (nombre: string) => esta.venta.libro.cuenta(personaDe(nombre))?.cuenta ?? "";
  const suDeposito = (nombre: string) => esta.venta.libro.cuentaRed(personaDe(nombre), "base")?.cuenta ?? "";
  return {
    ...m,
    proveedor,
    red,
    base,
    otrasRedes,
    correos,
    cartas,
    mundo,
    esta,
    armar,
    reiniciar: (otro: EnvDeLosDos = {}) => void (esta.venta = armar(otro)),
    persona,
    huella,
    credenciales,
    /** Los aparatos de esa persona, para poner sus huellas en un navegador de verdad. */
    aparatosDe: (nombre: string) => aparatos.get(nombre) ?? [],
    misHuellas: (nombre: string) => (aparatos.get(nombre) ?? []).flatMap((a) => a.credenciales().map((c: { credentialId: string }) => c.credentialId)),
    cfgLlave,
    preparar,
    firmar,
    comprar,
    pagar,
    ver,
    cuenta,
    sacar,
    sacarFirmar,
    admin,
    administrar: (accion: AccionAdmin, datos: unknown) => m.admin.atender(accion, datos),
    lista: () => pedir({ accion: "lista" }),
    entregarPagados: () => pedir({ accion: "entregar-pagados" }),
    ruta,
    pasan,
    compra,
    tiene,
    suCuenta,
    suDeposito,
    clave: CUPONES,
  };
}
export type Montaje = ReturnType<typeof montarPacks>;

/** Lo que contestan las rutas, sin tener que mirar cada campo. */
export const cuerpoDe = (r: Respuesta) =>
  r.cuerpo as { estado: string; orden: string; bs: string; vence: number; qr: string | null; falta: boolean; motivo: string; desde: number; reintentarEn: number; tarda: boolean; fila: boolean; eventos: number; sorteos: number; usd: string; monto: number; cuenta: string; numero: string; que: string; conSaldo: boolean; hasta: number } & Record<string, unknown>;
