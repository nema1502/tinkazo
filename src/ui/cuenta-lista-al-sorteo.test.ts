import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { T } from "../i18n";
import { type AccesoEnLaVista, type Boton, type EntradaVista, type Para, type Texto, type Vista, portadaDe, vistaDe } from "./cuenta-lista-estado";

/**
 * La vista del paso de la cuenta cuando se abre antes del primer sello oficial (`cuenta-lista-al-sorteo.ts`).
 *
 * Apagado: para una matriz de entradas (cómo está la cuenta, el acceso, para qué se abrió, el aparato, lo que corre y
 * la falla), `vistaDe` sin la opción nueva da la misma vista y la misma portada que antes del cambio. La foto de antes
 * está en `cuenta-lista-al-sorteo.base.json`: una huella por grupo de entradas (cómo está la cuenta y para qué se
 * abrió), con cuántas entradas tiene. Se graba con `GRABAR_FOTO_AL_SORTEO=1` y solo con el código de antes del cambio.
 *
 * Con `aPedido: "otro"`, lo de siempre más Volver. Con `aPedido: "sorteo"`, cada fila de la tabla de estados del
 * diseño, y las reglas de certeza como propiedades sobre la matriz entera: cada texto nuevo sale solo cuando la
 * pantalla sabe lo que afirma.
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

/**
 * Lo que se ve de una escena: la vista y su portada. Lo único que cambió desde la foto es el nombre de la tecla del final del sorteo
 * (`grabReintentar`, que dice lo que hace): se compara con el de entonces, y su prueba está más abajo.
 */
const loQueSeVe = (v: Vista): string => canonico({ v, p: portadaDe(v) }).replaceAll('"grabReintentar"', '"draw"');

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

/* ------------------------------------------------------------------ con la opción nueva */

const conPedido = (e: EntradaVista, aPedido: "sorteo" | "otro"): EntradaVista => ({ ...e, aPedido });

/** Todas las claves de texto de una vista y de su portada, para buscar las nuevas y comprobar que existen. */
function clavesDe(v: Vista): string[] {
  const k: string[] = [];
  const tx = (x: Texto | null | undefined): void => {
    if (!x) return;
    k.push(x.clave);
    tx(x.luego);
  };
  const p = portadaDe(v);
  k.push(v.titulo, p.titulo);
  if (v.bajada) k.push(v.bajada);
  tx(p.linea);
  for (const c of v.cajas) {
    k.push(c.titulo);
    for (const x of [...c.textos, ...(c.error ?? []), ...(c.cierre ?? []), ...(c.detalles ?? [])]) tx(x);
    tx(c.nota);
    tx(c.ayuda);
    for (const b of c.secundarios) {
      tx(b);
      tx(b.ayuda);
    }
  }
  tx(v.principal);
  tx(v.volver);
  tx(v.linea);
  tx(v.practicar);
  tx(v.estado);
  k.push(...v.notas);
  if (v.tituloRevisando) k.push(v.tituloRevisando);
  if (v.resumenAyuda) k.push(v.resumenAyuda);
  return k;
}

/** Los Volver de adentro de una caja, que no se repiten con Volver a la página a la vista. */
const VOLVER_DE_LA_CAJA = new Set(["volver-cupon", "volver-pago"]);
const sinVolverPropio = (v: Vista): Vista => ({ ...v, cajas: v.cajas.map((c) => ({ ...c, secundarios: c.secundarios.filter((b) => !VOLVER_DE_LA_CAJA.has(b.accion)) })) });

const acciones = (v: Vista): unknown => ({
  principal: v.principal ? { accion: v.principal.accion, apagado: v.principal.apagado, ocupado: v.principal.ocupado ?? false } : null,
  secundarios: v.cajas.map((c) => c.secundarios.filter((b) => !VOLVER_DE_LA_CAJA.has(b.accion)).map((b) => [b.accion, b.apagado, b.forma])),
  errores: v.cajas.map((c) => c.error),
  notas: v.cajas.map((c) => c.nota),
  campos: v.cajas.map((c) => c.campo),
  estados: v.cajas.map((c) => c.estado),
  salidas: v.salidas,
  final: v.final,
  practicar: v.practicar ?? null,
});

const VOLVER: Boton = { accion: "volver", clave: "clVolver", apagado: false };

describe("con aPedido: otro, lo de siempre más Volver", () => {
  it("en toda la matriz: Volver en todo estado que no es el final, y nada más cambia", () => {
    for (const s of matriz()) {
      const antes = vistaDe(s.e);
      const ahora = vistaDe(conPedido(s.e, "otro"));
      const premioOPago = s.e.para === "premio" || s.e.para === "pago";
      const esperada = premioOPago || antes.final || antes.volver ? antes : { ...sinVolverPropio(antes), volver: VOLVER };
      expect(ahora, `${s.grupo} ${s.nombre}`).toEqual(esperada);
    }
  });
});

/** La vista y la portada con `aPedido: "sorteo"`, para el sello en un celular con desbloqueo, salvo lo que se diga. */
function ver(extra: Partial<EntradaVista>, acceso?: string) {
  const a = acceso === undefined ? undefined : ACCESOS[acceso];
  const e = conPedido({ ...BASE, ...(a ? { acceso: a } : {}), ...extra }, "sorteo");
  const v = vistaDe(e);
  return { e, v, p: portadaDe(v), caja: v.cajas.find((c) => c.abierta) ?? v.cajas.find((c) => c.estado !== "lista") };
}

describe("con aPedido: sorteo, cada estado del paso abierto para sellar", () => {
  it("leyendo, con el kit diciendo que la cuenta se está creando: el título nuevo mientras revisa", () => {
    const { v, p } = ver({ activacion: "falta", corre: "revisando" }, "rev");
    expect(p.forma).toBe("revisando");
    expect(p.titulo).toBe("csTitulo");
    expect(v.principal?.clave).toBe("clRevisando");
    expect(v.volver).toEqual(VOLVER);
  });

  it("leyendo sin saber si la cuenta existe: Dejá tu cuenta lista, que no afirma nada", () => {
    const { v, p } = ver({ activacion: "no-se-sabe", corre: "revisando" }, "rev");
    expect(p.titulo).toBe("clTitulo");
    expect(v.tituloRevisando).toBeUndefined();
  });

  it("sin acceso y con el regalo: el título, la línea y el botón nuevos, y el cupón de salida chica", () => {
    const { v, p, caja } = ver({ activacion: "falta" }, "reg");
    expect(p).toMatchObject({ forma: "uno", titulo: "csTitulo", linea: { clave: "csLinea" } });
    expect(v.principal).toMatchObject({ accion: "reclamar", clave: "csBoton", apagado: false });
    expect(caja?.secundarios.map((b) => b.clave)).toEqual(["altaTengoCupon"]);
    expect(clavesDe(v)).not.toContain("altaBienvenida");
  });

  it("sin acceso y el servidor dice que hoy no da el regalo: la línea es la que dijo el servidor", () => {
    const { v, p } = ver({ activacion: "falta" }, "lle");
    expect(p.titulo).toBe("csTitulo");
    expect(p.linea).toEqual({ clave: "altaBienvenidaLlena", luego: { clave: "altaBienvenidaMasTarde" } });
    expect(v.principal).toMatchObject({ accion: "reclamar", clave: "csBoton" });
  });

  it("con acceso y la cuenta sin crear: prepara la cuenta con un toque", () => {
    const { v, p } = ver({ activacion: "falta" }, "adm");
    expect(p).toMatchObject({ forma: "uno", titulo: "csTitulo", linea: { clave: "csLinea" } });
    expect(v.principal).toMatchObject({ accion: "activar", clave: "csBoton" });
  });

  it("con acceso por cupón o por pago: la línea de siempre", () => {
    expect(ver({ activacion: "falta" }, "cup").p.linea).toEqual({ clave: "altaActivarCupon" });
    expect(ver({ activacion: "falta" }, "pag").p.linea).toEqual({ clave: "altaActivarPago" });
    expect(ver({ activacion: "falta" }, "cup").v.principal?.clave).toBe("csBoton");
  });

  it("con un cupón en mano o escribiéndolo: solo cambia el título", () => {
    const enMano = ver({ activacion: "falta" }, "man");
    expect(enMano.p.titulo).toBe("csTitulo");
    expect(enMano.p.linea?.clave).toBe("altaCuponListo");
    expect(enMano.v.principal?.clave).toBe("altaActivarConCupon");
    const escribiendo = ver({ activacion: "falta" }, "esc");
    // Con Volver a la página a la vista, el campo no repite su propio Volver.
    expect(escribiendo.caja?.secundarios.map((b) => b.accion)).not.toContain("volver-cupon");
    expect(escribiendo.v.volver).toEqual(VOLVER);
    expect(escribiendo.p.titulo).toBe("csTitulo");
    expect(escribiendo.v.principal?.clave).toBe("altaActivarConCupon");
  });

  it("después del canje: lo que trajo el cupón, y lo que gira en la principal y en el pie dice lo mismo", () => {
    const cadena = acc({ estado: "con", por: "cupon", canjeado: 3, cadena: true });
    const e = conPedido({ ...BASE, activacion: "falta", corre: "activando", acceso: cadena }, "sorteo");
    const v = vistaDe(e);
    expect(portadaDe(v)).toMatchObject({ titulo: "csTitulo", linea: { clave: "altaCuponOk", vars: { n: "3" } } });
    expect(v.principal).toMatchObject({ clave: "csHaciendo", ocupado: true });
    expect(v.estado?.clave).toBe("csHaciendo");
  });

  it("con la cuenta recién creada y la cadena en curso: la principal y el pie dicen Preparando", () => {
    const { v } = ver({ activacion: "lista", proteccion: "falta", corre: "activando" }, "cad");
    expect(v.principal).toMatchObject({ clave: "csHaciendo", ocupado: true });
    expect(v.estado?.clave).toBe("csHaciendo");
  });

  it("sin la cadena, la cuenta ya lista que recibe el regalo sigue diciendo Activando, en el botón y en el pie", () => {
    // Es la escena que distingue la guarda (sinLista || enCadena) de un true fijo: con la cuenta lista y sin cadena,
    // los dos textos de activar tienen que quedar como están.
    const { v } = ver({ activacion: "lista", proteccion: "falta", corre: "reclamando" }, "reg");
    expect(v.principal?.clave).toBe("clActivarHaciendo");
    expect(v.estado?.clave).toBe("clActivarHaciendo");
  });

  it("una falla de la parte 1: el error de siempre, palabra por palabra", () => {
    const { v, p, caja } = ver({ activacion: "falta", falla: "fallo" }, "adm");
    expect(p.titulo).toBe("csTitulo");
    expect(caja?.error).toEqual([{ clave: "clErrFallo" }]);
    expect(v.principal?.clave).toBe("clProbarDeNuevo");
  });

  it("nunca se supo si la cuenta existe: Dejá tu cuenta lista, con acceso o con el regalo", () => {
    const conAcceso = ver({ activacion: "no-se-sabe" }, "adm");
    expect(conAcceso.p.titulo).toBe("clTitulo");
    expect(conAcceso.caja?.error).toEqual([{ clave: "clErrRed" }]);
    expect(conAcceso.v.principal?.clave).toBe("clProbarDeNuevo");
    const conRegalo = ver({ activacion: "no-se-sabe" }, "reg");
    expect(conRegalo.p).toMatchObject({ titulo: "clTitulo", linea: { clave: "csLinea" } });
    expect(conRegalo.v.principal?.clave).toBe("csBoton");
  });

  it("la cuenta ya en la red y sin acceso: lo de siempre", () => {
    for (const a of ["nin", "reg"]) {
      const { v, p } = ver({ activacion: "lista", proteccion: "lista" }, a);
      const antes = vistaDe({ ...BASE, activacion: "lista", proteccion: "lista", acceso: ACCESOS[a] as AccesoEnLaVista });
      expect(p.titulo, a).toBe("altaTituloSorteos");
      expect(p.linea, a).toEqual(portadaDe(antes).linea);
      expect(v.principal, a).toEqual(antes.principal);
    }
  });

  it("falta proteger, en el celular: Último paso, el bloqueo primero y el código de enlace", () => {
    const { v, p, caja } = ver({ activacion: "lista", proteccion: "falta" }, "adm");
    expect(p).toMatchObject({ forma: "uno", titulo: "csUltimo", linea: { clave: "clProtegerTextoCel" } });
    expect(v.principal).toMatchObject({ accion: "desbloqueo", clave: "csBloqueoCel" });
    expect(caja?.secundarios).toEqual([expect.objectContaining({ accion: "mandar-codigo", clave: "csMandameA", vars: { mail: "a•••@gmail.com" }, forma: "texto" })]);
    expect(caja?.ayuda).toEqual({ clave: "clDesbloqueoAyudaCel" });
    expect(v.resumenAyuda).toBe("csQueEsBloqueo");
  });

  it("falta proteger, en una compu: el código primero, Otro correo y el bloqueo de la compu", () => {
    const { v, p, caja } = ver({ activacion: "lista", proteccion: "falta", celular: false, hayDesbloqueo: true }, "adm");
    expect(p).toMatchObject({ titulo: "csUltimo", linea: { clave: "clProtegerTextoCompu" } });
    expect(v.principal).toMatchObject({ accion: "mandar-codigo", clave: "csMandameA", vars: { mail: "a•••@gmail.com" } });
    expect(caja?.secundarios.map((b) => b.clave)).toEqual(["clOtroCorreo", "csBloqueoCompu"]);
  });

  it("la protección sin leer: el título de siempre y el error de siempre", () => {
    const { v, p } = ver({ activacion: "lista", proteccion: "no-se-sabe" }, "adm");
    expect(p.titulo).toBe("clProtegerTitulo");
    expect(v.principal?.clave).toBe("clProbarDeNuevo");
  });

  it("con el código mandado: Mirá tu correo y Confirmar, como siempre", () => {
    const { v, p } = ver({ activacion: "lista", proteccion: "falta", codigo: { a: "a•••@gmail.com", segundos: 3 } }, "adm");
    expect(p.titulo).toBe("protCodeTitulo");
    expect(v.principal?.clave).toBe("protCodeGo");
  });

  it("confirmando la protección gira Preparando tu cuenta, y en otro celular sigue diciendo Confirmando", () => {
    expect(ver({ activacion: "lista", proteccion: "falta", corre: "desbloqueo" }, "adm").v.principal?.clave).toBe("csHaciendo");
    const otro = ver({ activacion: "lista", proteccion: "aparato-nuevo", tieneLlaves: true, corre: "desbloqueo" }, "adm");
    expect(otro.v.principal?.clave).toBe("clEstadoConfirmando");
    expect(otro.p.titulo).toBe("csAquiCel");
  });

  it("otro celular u otra compu con el correo confirmado: la línea nombra el correo y el botón no lo repite", () => {
    const cel = ver({ activacion: "lista", proteccion: "aparato-nuevo", correoConfirmado: true, correoCuenta: "n•••@gmail.com" }, "adm");
    expect(cel.p).toMatchObject({ titulo: "csAquiCel", linea: { clave: "csAquiLinea", vars: { mail: "n•••@gmail.com" } } });
    expect(cel.v.principal).toMatchObject({ accion: "mandar-codigo", clave: "csMandameElCodigo" });
    const compu = ver({ activacion: "lista", proteccion: "aparato-nuevo", correoConfirmado: true, correoCuenta: "n•••@gmail.com", celular: false }, "adm");
    expect(compu.p.titulo).toBe("csAquiCompu");
  });

  it("otro celular solo con el bloqueo guardado: la línea de siempre", () => {
    const { v, p } = ver({ activacion: "lista", proteccion: "aparato-nuevo", tieneLlaves: true }, "adm");
    expect(p).toMatchObject({ titulo: "csAquiCel", linea: { clave: "clAparatoTextoCel" } });
    expect(v.principal?.clave).toBe("csBloqueoCel");
  });

  it("sin proteger y en otro navegador: la línea dice que allá se prepara con el primer sorteo", () => {
    const { v, p } = ver({ activacion: "falta", proteccion: "sin-forma" }, "reg");
    expect(p).toMatchObject({ titulo: "clSinFormaTitulo", linea: { clave: "csSinForma" } });
    expect(v.principal?.accion).toBe("pasar-a-prueba");
    expect(v.volver).toEqual(VOLVER);
  });

  it("el final con sorteos: Listo, cuántos tiene con el número del servidor y cuándo vencen", () => {
    const { v, p } = ver({ activacion: "lista", proteccion: "lista" }, "dad");
    expect(p).toMatchObject({ forma: "final", titulo: "csListo" });
    expect(p.linea).toEqual({ clave: "csTenes", vars: { n: "3" }, luego: { clave: "cupoOfVencenTodos", vars: { n: "3", fecha: "27 de enero" } } });
    expect(v.principal?.accion).toBe("sellar");
    expect(v.volver).toEqual(VOLVER);
    const uno = ver({ activacion: "lista", proteccion: "lista" }, "ad1");
    expect(uno.p.linea).toEqual({ clave: "csTenes1", luego: { clave: "cupoOfVenceSolo", vars: { n: "1", fecha: "27 de enero" } } });
  });

  it("el final sin sorteos, o sin saber cuántos: Tu cuenta está lista, como siempre", () => {
    const sin = ver({ activacion: "lista", proteccion: "lista" }, "dll");
    expect(sin.p).toMatchObject({ titulo: "clListaTitulo", linea: { clave: "altaBienvenidaLlena" } });
    expect(sin.v.practicar?.accion).toBe("practicar");
    expect(ver({ activacion: "lista", proteccion: "lista" }, "pag").p.titulo).toBe("clListaTitulo");
    expect(ver({ activacion: "lista", proteccion: "lista" }, "ad0").p.titulo).toBe("clListaTitulo");
    expect(ver({ activacion: "lista", proteccion: "lista" }).p.titulo).toBe("clListaTitulo");
  });

  it("el final recién confirmado en otro celular: la línea de siempre sigue ganando", () => {
    const { p } = ver({ activacion: "lista", proteccion: "lista", aviso: "clAparatoListoCel" }, "adm");
    expect(p).toMatchObject({ titulo: "csListo", linea: { clave: "clAparatoListoCel" } });
  });

  it("el final para guardar un sorteo que ya salió: Listo y Guardar el sorteo", () => {
    const { v, p } = ver({ activacion: "lista", proteccion: "lista", para: "sorteo" });
    expect(p.titulo).toBe("csListo");
    expect(v.principal?.clave).toBe("grabReintentar");
  });
});

describe("con aPedido: sorteo, las reglas sobre toda la matriz", () => {
  const todas = (): { s: Escena; antes: Vista; v: Vista }[] =>
    matriz().map((s) => ({ s, antes: vistaDe(s.e), v: vistaDe(conPedido(s.e, "sorteo")) }));

  it("con premio o pago la opción no cambia nada aunque llegue", () => {
    for (const { s, antes, v } of todas()) if (s.e.para === "premio" || s.e.para === "pago") expect(v, `${s.grupo} ${s.nombre}`).toEqual(antes);
  });

  it("toda clave que muestra existe en los dos idiomas", () => {
    for (const { s, v } of todas()) for (const k of clavesDe(v)) {
      expect(typeof T.es[k], `${s.grupo} ${s.nombre} ${k}`).toBe("string");
      expect(typeof T.en[k], `${s.grupo} ${s.nombre} ${k}`).toBe("string");
    }
  });

  it("las acciones, lo apagado, lo que gira, los errores y las salidas son los de siempre", () => {
    for (const { s, antes, v } of todas()) expect(acciones(v), `${s.grupo} ${s.nombre}`).toEqual(acciones(antes));
  });

  it("Volver en todo estado que no es el final, y el final como siempre", () => {
    for (const { s, antes, v } of todas()) {
      if (s.e.para === "premio" || s.e.para === "pago") continue;
      if (v.final) expect(v.volver, `${s.grupo} ${s.nombre}`).toEqual(antes.volver);
      else expect(v.volver, `${s.grupo} ${s.nombre}`).toEqual(VOLVER);
    }
  });

  it("nunca dos Volver a la vista: el de la página y el de una caja", () => {
    for (const { s, v } of todas()) {
      if (v.final) continue;
      const deLasCajas = v.cajas.flatMap((c) => c.secundarios).filter((b) => b.clave === "clVolver").length;
      expect(deLasCajas + (v.volver ? 1 : 0), `${s.grupo} ${s.nombre}`).toBeLessThanOrEqual(1);
    }
  });

  it("nunca la forma de dos renglones", () => {
    for (const { s, v } of todas()) if (s.e.para !== "premio" && s.e.para !== "pago") expect(portadaDe(v).forma, `${s.grupo} ${s.nombre}`).not.toBe("dos");
  });

  it("Tu primer sorteo oficial solo si la cuenta no existe en la red", () => {
    let vistos = 0;
    for (const { s, v } of todas()) {
      if (!clavesDe(v).includes("csTitulo")) continue;
      vistos++;
      expect(["falta", "preparando", "fallo"], `${s.grupo} ${s.nombre}`).toContain(s.e.activacion);
    }
    expect(vistos).toBeGreaterThan(0);
  });

  it("el título no cambia a mitad de la preparación: con la cuenta recién creada y el regalo o el cupón en camino", () => {
    let vistos = 0;
    for (const { s, v } of todas()) {
      // Para un premio o un pago la opción no cambia nada (la regla de arriba).
      if (s.e.para === "premio" || s.e.para === "pago") continue;
      if (s.e.activacion !== "lista" || s.e.acceso?.cadena !== true) continue;
      const antes = v.cajas.map((c) => c.titulo);
      if (!antes.includes("altaTituloSorteos")) continue;
      const con = (o: Partial<EntradaVista>): string[] => vistaDe({ ...s.e, aPedido: "sorteo", ...o }).cajas.map((c) => c.titulo);
      const estrena = con({ estrenaCuenta: true });
      vistos++;
      expect(estrena, `${s.grupo} ${s.nombre}`).toContain("csTitulo");
      expect(estrena, `${s.grupo} ${s.nombre}`).not.toContain("altaTituloSorteos");
      // Con una cuenta que ya existía, el cupón es de una cuenta con historia: Tus sorteos oficiales, como siempre.
      expect(con({ estrenaCuenta: false }), `${s.grupo} ${s.nombre}`).toEqual(antes);
      // Cuando la cadena termina, el título es el que toca.
      const acceso = { ...s.e.acceso, cadena: false };
      expect(con({ acceso, estrenaCuenta: true }), `${s.grupo} ${s.nombre}`).toEqual(con({ acceso }));
    }
    expect(vistos).toBeGreaterThan(0);
  });

  it("la línea y el botón que preparan la cuenta, solo si no se sabe que ya está en la red", () => {
    let vistos = 0;
    for (const { s, v } of todas()) {
      const k = clavesDe(v);
      if (!k.includes("csLinea") && !k.includes("csBoton")) continue;
      vistos++;
      expect(s.e.activacion, `${s.grupo} ${s.nombre}`).not.toBe("lista");
    }
    expect(vistos).toBeGreaterThan(0);
  });

  it("Último paso solo con la primera parte lista", () => {
    let vistos = 0;
    for (const { s, v } of todas()) {
      if (!clavesDe(v).includes("csUltimo")) continue;
      vistos++;
      expect(v.cajas[0], `${s.grupo} ${s.nombre}`).toMatchObject({ parte: "activar", estado: "lista" });
      expect(s.e.proteccion, `${s.grupo} ${s.nombre}`).not.toBe("no-se-sabe");
    }
    expect(vistos).toBeGreaterThan(0);
  });

  it("Listo. Ya podés sortear. nunca con cero sorteos ni sin saberlos, salvo para lanzar un sorteo ya sellado", () => {
    let vistos = 0;
    for (const { s, v } of todas()) {
      if (v.titulo !== "csListo") continue;
      if (s.e.para === "sorteo") continue;
      vistos++;
      const a = s.e.acceso;
      expect(a?.modo, `${s.grupo} ${s.nombre}`).toBe("servidor");
      expect(a?.estado, `${s.grupo} ${s.nombre}`).toBe("con");
      const quedan = a?.sorteosDelRegalo ? a.sorteosDelRegalo.quedan : (a?.cupo?.quedan ?? 0);
      expect(quedan, `${s.grupo} ${s.nombre}`).toBeGreaterThan(0);
    }
    expect(vistos).toBeGreaterThan(0);
  });

  it("Tenés N sorteos oficiales con el número que dijo el servidor", () => {
    let vistos = 0;
    for (const { s, v } of todas()) {
      const l = v.linea;
      if (!l || (l.clave !== "csTenes" && l.clave !== "csTenes1")) continue;
      vistos++;
      const a = s.e.acceso;
      const n = a?.sorteosDelRegalo ? a.sorteosDelRegalo.quedan : a?.cupo?.quedan;
      if (l.clave === "csTenes1") expect(n, `${s.grupo} ${s.nombre}`).toBe(1);
      else expect(l.vars?.n, `${s.grupo} ${s.nombre}`).toBe(String(n));
    }
    expect(vistos).toBeGreaterThan(0);
  });

  it("Te vamos a mandar un código a… solo con el correo de la cuenta confirmado y conocido", () => {
    let vistos = 0;
    for (const { s, v } of todas()) {
      const linea = portadaDe(v).linea;
      if (linea?.clave !== "csAquiLinea") continue;
      vistos++;
      expect(s.e.correoConfirmado, `${s.grupo} ${s.nombre}`).toBe(true);
      expect(s.e.correoCuenta, `${s.grupo} ${s.nombre}`).not.toBe("");
      expect(linea.vars?.mail, `${s.grupo} ${s.nombre}`).toBe(s.e.correoCuenta);
    }
    expect(vistos).toBeGreaterThan(0);
  });

  it("la principal y la línea del pie cambian juntas: si decían lo mismo, siguen diciendo lo mismo", () => {
    let vistos = 0;
    for (const { s, antes, v } of todas()) {
      if (!antes.principal || !antes.estado || antes.principal.clave !== antes.estado.clave) continue;
      if (v.principal?.clave === "csHaciendo") vistos++;
      expect(v.estado?.clave, `${s.grupo} ${s.nombre}`).toBe(v.principal?.clave);
    }
    expect(vistos).toBeGreaterThan(0);
  });

  it("los errores, las notas y lo plegado dicen lo de siempre", () => {
    for (const { s, antes, v } of todas()) {
      v.cajas.forEach((c, i) => {
        const a = antes.cajas[i];
        expect([c.error, c.nota, c.ayuda, c.cierre, c.detalles], `${s.grupo} ${s.nombre}`).toEqual([a?.error, a?.nota, a?.ayuda, a?.cierre, a?.detalles]);
      });
    }
  });
});
