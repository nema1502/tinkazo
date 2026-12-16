import type { Boton, CajaVista, EntradaVista, Texto, Vista } from "./cuenta-lista-estado";

/**
 * Lo que cambia en «Dejá tu cuenta lista» cuando se abre antes del primer sello oficial y no al entrar
 * (`VITE_CUENTA_AL_SORTEO`, `src/stellar/cuenta-al-sorteo.ts`). Sin DOM: recibe lo que el paso sabe y la vista que arma
 * `vistaDe` de siempre, y devuelve la vista con Volver y con los textos nuevos (`alta-textos-al-sorteo.ts`).
 *
 * - Sin `aPedido`, o para recibir un premio o pagar el servicio de una campaña, la misma vista, el mismo objeto.
 * - Con `otro` (Tus dólares), lo de siempre más Volver en todo estado que no es el final.
 * - Con `sorteo` (el sello, el sorteo, el error del sello y los dos caminos del cupón), además: siempre la forma de un
 *   solo paso, y los textos nuevos, cada uno solo cuando la pantalla sabe lo que afirma:
 *   - «Tu primer sorteo oficial» solo si la cuenta no existe en la red (una cuenta que no existe nunca selló).
 *     Sin saber si existe, «Dejá tu cuenta lista», que no afirma nada. Con la cuenta recién creada en este mismo paso, el
 *     título sigue igual mientras corren el regalo o el cupón: no cambia a mitad de la preparación;
 *   - la línea y el botón que preparan la cuenta, solo si la pantalla no sabe que ya está en la red;
 *   - Último paso solo con la primera parte lista y sabiendo que falta proteger;
 *   - «Listo. Ya podés sortear.» solo con sorteos que el servidor dijo que quedan, o para lanzar un sorteo ya sellado;
 *   - la línea del final con el número que acaba de decir el servidor;
 *   - «Te vamos a mandar un código a…» solo con el correo de la cuenta confirmado y conocido.
 *
 * Solo cambia claves de texto y suma Volver: las acciones, lo que está apagado y lo que gira son los de siempre. La
 * principal y la línea del pie cambian juntas, así el pie nunca repite el botón con otras palabras. Con Volver a la página
 * a la vista, el campo del cupón y la compra no repiten su propio Volver (como ya pasa con el cupón de la cuenta lista):
 * dos botones con el mismo nombre que hacen cosas distintas confunden.
 */

/** Lo que dice el kit cuando la cuenta todavía no existe en la red. */
export const NO_EXISTE: ReadonlySet<string> = new Set(["falta", "preparando", "fallo"]);

const VOLVER: Readonly<Boton> = Object.freeze({ accion: "volver", clave: "clVolver", apagado: false });

/** Los Volver de adentro de una caja: del campo del cupón y de la compra, a la caja del acceso. */
const VOLVER_DE_LA_CAJA: ReadonlySet<string> = new Set(["volver-cupon", "volver-pago"]);

/** La caja sin su propio Volver, cuando lo hay: Volver a la página ya está en el pie. */
function sinVolverPropio(c: CajaVista): CajaVista {
  if (!c.secundarios.some((b) => VOLVER_DE_LA_CAJA.has(b.accion))) return c;
  return { ...c, secundarios: c.secundarios.filter((b) => !VOLVER_DE_LA_CAJA.has(b.accion)) };
}

/** La caja que dibuja la portada (la misma elección que `portadaDe`). */
function cajaActual(v: Vista): CajaVista | undefined {
  const pendientes = v.cajas.filter((c) => c.estado !== "lista");
  return v.cajas.find((c) => c.abierta) ?? pendientes[0] ?? v.cajas[0];
}

/** El servidor confirmó el acceso y dijo que quedan sorteos oficiales. */
function quedanSorteos(e: EntradaVista): boolean {
  const a = e.acceso;
  if (!a || a.modo !== "servidor" || a.estado !== "con") return false;
  const quedan = a.sorteosDelRegalo ? a.sorteosDelRegalo.quedan : a.cupo ? a.cupo.quedan : 0;
  return quedan > 0;
}

/** La línea del final: cuántos sorteos tiene, con el número del servidor, y la fecha de siempre detrás. */
const LINEA_DEL_FINAL: Readonly<Record<string, string>> = {
  cupoOfRegalo: "csTenes",
  cupoOfQuedan: "csTenes",
  cupoOfRegalo1: "csTenes1",
  cupoOfQueda1: "csTenes1",
};

export function vistaAPedido(e: EntradaVista, v: Vista): Vista {
  if (e.aPedido === undefined || e.para === "premio" || e.para === "pago") return v;
  if (e.aPedido === "otro") return v.final || v.volver ? v : { ...v, cajas: v.cajas.map(sinVolverPropio), volver: { ...VOLVER } };

  const noExiste = NO_EXISTE.has(e.activacion);
  const sinLista = e.activacion !== "lista";
  // La cadena del regalo o del cupón gira: la cuenta ya se lee creada, pero el paso sigue preparándola y tiene que
  // seguir hablando igual.
  const enCadena = e.acceso?.cadena === true;
  const aparato = e.proteccion === "aparato-nuevo";
  // Con el orden de siempre (crear la cuenta y después protegerla), la primera parte ya está.
  const primeraLista = v.cajas[0]?.parte === "activar" && v.cajas[0].estado === "lista";

  const titulo = (k: string): string => {
    if (k === "clActivarTitulo") return noExiste ? "csTitulo" : e.activacion === "no-se-sabe" ? "clTitulo" : k;
    if (k === "altaTituloSorteos" && enCadena && e.estrenaCuenta) return "csTitulo";
    if (k === "clProtegerTitulo" && primeraLista && e.proteccion !== "no-se-sabe") return "csUltimo";
    if (k === "clAparatoTitulo") return e.celular ? "csAquiCel" : "csAquiCompu";
    return k;
  };
  const texto = (x: Texto): Texto => {
    if (sinLista && (x.clave === "clActivarTexto" || x.clave === "altaBienvenida")) return { clave: "csLinea" };
    if (x.clave === "clSinForma" && e.proteccion === "sin-forma") return { clave: "csSinForma" };
    if (aparato && /^clAparatoTexto(Cel|Compu)$/.test(x.clave) && e.correoConfirmado && e.correoCuenta) return { clave: "csAquiLinea", vars: { mail: e.correoCuenta } };
    return x;
  };
  const boton = <B extends Boton>(b: B): B => {
    const con = (clave: string): B => ({ ...b, clave });
    if (sinLista && b.clave === "clActivarBoton") return con("csBoton");
    if ((sinLista || enCadena) && b.clave === "clActivarHaciendo") return con("csHaciendo");
    if (b.clave === "protHaciendo") return con("csHaciendo");
    if (b.clave === "clDesbloqueoCel") return con("csBloqueoCel");
    if (b.clave === "clDesbloqueoCompu") return con("csBloqueoCompu");
    // En otro celular u otra compu el correo ya está en la línea de arriba: el botón no lo repite (su texto no tiene hueco).
    if (b.clave === "clMandarA") return con(aparato ? "csMandameElCodigo" : "csMandameA");
    return b;
  };

  const actual = v.final ? undefined : cajaActual(v);
  const cajas = v.cajas.map((caja): CajaVista => {
    const c = v.final ? caja : sinVolverPropio(caja);
    const nueva: CajaVista = { ...c, titulo: titulo(c.titulo), textos: c.textos.map(texto), secundarios: c.secundarios.map(boton) };
    // Siempre la forma de un solo paso: un título, una línea y un botón.
    return caja === actual ? { ...nueva, sola: true } : nueva;
  });

  if (v.final) {
    const listo = e.para === "sorteo" || quedanSorteos(e);
    const linea = v.linea ? { ...v.linea, clave: LINEA_DEL_FINAL[v.linea.clave] ?? v.linea.clave } : null;
    return {
      ...v,
      cajas,
      titulo: listo && v.titulo === "clListaTitulo" ? "csListo" : v.titulo,
      ...(linea ? { linea } : {}),
    };
  }

  const estado: Texto | null =
    v.estado && (sinLista || enCadena) && v.estado.clave === "clActivarHaciendo" ? { ...v.estado, clave: "csHaciendo" } : v.estado;
  return {
    ...v,
    cajas,
    principal: v.principal ? boton(v.principal) : null,
    estado,
    volver: v.volver ?? { ...VOLVER },
    ...(noExiste ? { tituloRevisando: "csTitulo" } : {}),
    resumenAyuda: "csQueEsBloqueo",
  };
}
