import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type AccesoEnLaVista, type EntradaVista, type Para, type Vista, portadaDe, vistaDe } from "./cuenta-lista-estado";

/**
 * La vista del paso de la cuenta cuando se abre antes del primer sello oficial (`cuenta-lista-al-sorteo.ts`).
 *
 * Apagado: para una matriz de entradas (cómo está la cuenta, el acceso, para qué se abrió, el aparato, lo que corre y
 * la falla), `vistaDe` sin la opción nueva da la misma vista y la misma portada que antes del cambio. La foto de antes
 * está en `cuenta-lista-al-sorteo.base.json`: una huella por grupo de entradas (cómo está la cuenta y para qué se
 * abrió), con cuántas entradas tiene. Se graba con `GRABAR_FOTO_AL_SORTEO=1` y solo con el código de antes del cambio.
 */

const FOTO = new URL("./cuenta-lista-al-sorteo.base.json", import.meta.url);

const VENCE = { fecha: "27 de enero", cuantos: 3 };

const acc = (o: Partial<AccesoEnLaVista>): AccesoEnLaVista => ({
  modo: "servidor",
  estado: "ninguno",
  por: null,
  pideCupon: false,
  cuponEnMano: null,
  escribiendo: false,
  campoOk: false,
  error: null,
  arreglo: "probar",
  canjeado: null,
  cadena: false,
  fallaTrasCanje: false,
  ...o,
});

/** Los accesos de la matriz, por nombre corto. `libre` es sin decirlo (el paso de siempre fuera del cobro por uso). */
const ACCESOS: Record<string, AccesoEnLaVista | undefined> = {
  libre: undefined,
  cerrado: acc({ modo: "cerrado", estado: "con" }),
  rev: acc({ estado: "revisando" }),
  nin: acc({}),
  reg: acc({ bienvenida: { estado: "lista", sorteos: 3 } }),
  lle: acc({ bienvenida: { estado: "llena", sorteos: 3 } }),
  adm: acc({ estado: "con", por: "admin", cupo: { quedan: 3, vence: VENCE } }),
  ad0: acc({ estado: "con", por: "admin", cupo: { quedan: 0, vence: null } }),
  ad1: acc({ estado: "con", por: "admin", cupo: { quedan: 1, vence: { fecha: "27 de enero", cuantos: 1 } } }),
  cup: acc({ estado: "con", por: "cupon", cupo: { quedan: 2, vence: null } }),
  pag: acc({ estado: "con", por: "pago" }),
  man: acc({ cuponEnMano: "K7M2-9QXA-4HTR" }),
  esc: acc({ pideCupon: true, escribiendo: true, campoOk: true }),
  cupc: acc({ estado: "con", por: "cupon", pideCupon: true }),
  cad: acc({ estado: "con", delRegalo: true, canjeado: 3, cadena: true, sorteosDelRegalo: { quedan: 3, vence: VENCE } }),
  ftc: acc({ estado: "con", delRegalo: true, canjeado: 3, fallaTrasCanje: true }),
  err: acc({ estado: "error", error: { clave: "altaErrServicio" }, arreglo: "probar" }),
  dad: acc({ estado: "con", por: "admin", delRegalo: true, canjeado: 3, sorteosDelRegalo: { quedan: 3, vence: VENCE } }),
  dll: acc({ estado: "con", por: "admin", delRegalo: true, canjeado: 0, sorteosDelRegalo: { quedan: 0, vence: null, lleno: true } }),
};

const ACTIVACIONES = ["lista", "falta", "preparando", "fallo", "no-se-sabe"] as const;
const PROTECCIONES = ["lista", "falta", "aparato-nuevo", "sin-forma", "no-se-sabe"] as const;
const PARAS: readonly Para[] = ["entrada", "entrada-con-lista", "sello", "sorteo", "premio", "pago"];

const BASE: EntradaVista = {
  activacion: "falta",
  proteccion: "falta",
  correoConfirmado: false,
  tieneLlaves: false,
  unicoNavegador: true,
  corre: null,
  lento: false,
  falla: null,
  aviso: null,
  para: "sello",
  celular: true,
  hayDesbloqueo: true,
  desbloqueoFallo: false,
  eligioCorreo: false,
  correoSesion: "a•••@gmail.com",
  correoCuenta: "",
  entroConCorreo: false,
  codigo: null,
  codigoRecargado: false,
  campoOk: false,
  sinPedidoVeces: 0,
  puedePasarAPrueba: true,
  primerOficialPendiente: false,
};

/** Lo que cambia sobre cada combinación de cuenta y para: su nombre, el acceso y lo demás. */
type Variante = [nombre: string, acceso: string, extra: Partial<EntradaVista>];

const CORRE = ["revisando", "activando", "esperando", "desbloqueo", "confirmando", "mandando", "cerrando", "canjeando", "reclamando"] as const;
const FALLAS = ["red", "fallo", "sesion", "tope", "sin-pedido", "desbloqueo", "desbloqueo-bloqueado", "codigo-malo", "prot-red"] as const;

const VARIANTES: Variante[] = [
  ...Object.keys(ACCESOS).map((a): Variante => [a, a, {}]),
  ...["libre", "reg", "adm", "cad"].flatMap((a) => CORRE.map((c): Variante => [`${a}.corre-${c}`, a, { corre: c }])),
  ...["libre", "adm"].flatMap((a) => FALLAS.map((f): Variante => [`${a}.falla-${f}`, a, { falla: f }])),
  ...["libre", "adm"].flatMap((a): Variante[] => [
    [`${a}.compu`, a, { celular: false, hayDesbloqueo: false }],
    [`${a}.compu-con-bloqueo`, a, { celular: false, hayDesbloqueo: true }],
  ]),
  ["adm.correo-de-la-cuenta", "adm", { correoConfirmado: true, correoCuenta: "n•••@gmail.com" }],
  ["adm.correo-y-llaves", "adm", { correoConfirmado: true, correoCuenta: "n•••@gmail.com", tieneLlaves: true }],
  ["adm.correo-sin-saber-cual", "adm", { correoConfirmado: true, correoCuenta: "" }],
  ["adm.solo-llaves", "adm", { tieneLlaves: true }],
  ["adm.sin-correo-de-sesion", "adm", { correoSesion: "" }],
  ["adm.eligio-correo", "adm", { eligioCorreo: true }],
  ["adm.bloqueo-fallo", "adm", { desbloqueoFallo: true }],
  ["adm.sin-bloqueo", "adm", { hayDesbloqueo: false }],
  ["adm.codigo-recien", "adm", { codigo: { a: "a•••@gmail.com", segundos: 5 } }],
  ["adm.codigo-spam", "adm", { codigo: { a: "a•••@gmail.com", segundos: 25 } }],
  ["adm.codigo-vencido", "adm", { codigo: { a: "a•••@gmail.com", segundos: 40 }, falla: "codigo-vencido" }],
  ["adm.codigo-confirmando", "adm", { codigo: { a: "a•••@gmail.com", segundos: 8 }, corre: "confirmando" }],
  ["adm.codigo-recargado", "adm", { codigoRecargado: true }],
  ["cad.demora-recargar", "cad", { corre: "activando", demora: "recargar" }],
  ["cad.demora-pedido", "cad", { corre: "activando", demora: "pedido" }],
  ["libre.demora-recargar", "libre", { corre: "activando", demora: "recargar" }],
  ["adm.mandando-demora", "adm", { corre: "mandando", demora: "recargar" }],
  ["libre.lento-activando", "libre", { corre: "activando", lento: true }],
  ["reg.lento-revisando", "reg", { corre: "revisando", lento: true }],
  ["adm.aviso-activada", "adm", { aviso: "clActivada" }],
  ["adm.aviso-aparato", "adm", { aviso: "clAparatoListoCel" }],
  ["adm.primer-sello", "adm", { primerOficialPendiente: true }],
  ["dad.primer-sello", "dad", { primerOficialPendiente: true }],
  ["adm.sin-prueba", "adm", { puedePasarAPrueba: false }],
  ["reg.sin-prueba", "reg", { puedePasarAPrueba: false }],
  ["libre.enlace", "libre", { enlace: { puedeCompartir: true, aMano: false } }],
  ["libre.enlace-a-mano", "libre", { enlace: { puedeCompartir: false, aMano: true } }],
];

interface Escena {
  grupo: string;
  nombre: string;
  e: EntradaVista;
}

/** Toda la matriz: cada combinación de cuenta y para, con cada variante. */
function matriz(): Escena[] {
  const escenas: Escena[] = [];
  for (const activacion of ACTIVACIONES)
    for (const proteccion of PROTECCIONES)
      for (const para of PARAS)
        for (const [nombre, a, extra] of VARIANTES) {
          const acceso = ACCESOS[a];
          const e: EntradaVista = { ...BASE, activacion, proteccion, para, ...(acceso ? { acceso } : {}), ...extra };
          escenas.push({ grupo: `${activacion}|${proteccion}|${para}`, nombre, e });
        }
  return escenas;
}

/** JSON con las claves ordenadas: la huella no depende del orden en que se armó el objeto. */
function canonico(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map(canonico).join(",")}]`;
  if (x && typeof x === "object") {
    const o = x as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonico(o[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(x);
}

const huella = (s: string): string => createHash("sha256").update(s).digest("hex").slice(0, 32);

/** Lo que se ve de una escena: la vista y su portada. */
const loQueSeVe = (v: Vista): string => canonico({ v, p: portadaDe(v) });

function fotoDeAhora(): Record<string, { n: number; huella: string }> {
  const grupos = new Map<string, string[]>();
  for (const s of matriz()) {
    const v = vistaDe(s.e);
    const l = grupos.get(s.grupo) ?? [];
    l.push(`${s.nombre}=${loQueSeVe(v)}`);
    grupos.set(s.grupo, l);
  }
  return Object.fromEntries([...grupos].map(([g, l]) => [g, { n: l.length, huella: huella(l.join("\n")) }]));
}

describe("apagado, la vista es la de antes", () => {
  it("la foto de la matriz de entradas, grupo por grupo", () => {
    const ahora = fotoDeAhora();
    if (process.env.GRABAR_FOTO_AL_SORTEO === "1") {
      writeFileSync(FOTO, `${JSON.stringify(ahora, null, 1)}\n`);
      return;
    }
    expect(existsSync(FOTO), "falta la foto de antes del cambio").toBe(true);
    const antes = JSON.parse(readFileSync(FOTO, "utf8")) as Record<string, { n: number; huella: string }>;
    expect(Object.keys(ahora).sort()).toEqual(Object.keys(antes).sort());
    for (const g of Object.keys(antes)) expect(ahora[g], g).toEqual(antes[g]);
    expect(Object.keys(antes)).toHaveLength(ACTIVACIONES.length * PROTECCIONES.length * PARAS.length);
  });
});
