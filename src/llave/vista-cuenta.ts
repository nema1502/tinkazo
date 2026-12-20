/**
 * Las ofertas de la llave con el piloto de entrar y Tu cuenta (#662), sin DOM: A4 (Sellá como desbloqueás tu celular, con Crear llave de
 * acceso y Ahora no), A5 (la misma pantalla con el botón de Google, porque falta confirmar que sos vos), A6 (Guardando tu llave) y A7
 * (Listo, con el nombre y los sorteos que quedan). Un título, una línea, una acción principal y Ahora no: ninguna otra salida.
 *
 * Lo demás (los fallos, buscar los sorteos de otra llave, Ya no uso este aparato, la llave que sobra) no es una oferta: devuelve null y
 * `vistaDe` sigue como siempre.
 */
import type { TipoDeAparato } from "./dispositivo";
import { textoDeLaLlaveCuenta, type ClaveDeLaLlaveCuenta } from "./textos-cuenta";
import type { Pantalla, Vista } from "./vista";

type Idioma = "es" | "en";

/** Si la pantalla es una oferta del piloto: las que van sin Volver, sin Pasar a Prueba y sin Cerrar sesión, con la llama. */
export function esOfertaDelPiloto(p: Pantalla): boolean {
  if (p.p === "P0" || p.p === "P2" || p.p === "P3") return true;
  if (p.p === "P0a") return p.proposito === "crear";
  // F7 al guardar la llave es A5 otra vez (`vistaDe` la pinta como Google otra vez).
  return p.p === "fallo" && p.fallo === "F7" && p.sinLista === true;
}

/** La vista de una oferta del piloto, o null si la pantalla no es una. */
export function vistaDelPiloto(pantalla: Pantalla, idioma: Idioma, aparato: TipoDeAparato): Vista | null {
  if (!esOfertaDelPiloto(pantalla)) return null;
  const tx = (clave: ClaveDeLaLlaveCuenta): string => textoDeLaLlaveCuenta(clave, idioma);
  const compu = aparato === "compu";
  const titulo = tx(compu ? "lcTituloCompu" : "lcTituloCelular");
  const ahoraNo = { accion: "ahora-no", texto: tx("lcAhoraNo") } as const;
  const base: Vista = { pantalla: pantalla.p, titulo: null, lineas: [], lista: null, google: null, principal: null, secundario: null, estado: null };
  switch (pantalla.p) {
    case "P0":
      return {
        ...base,
        titulo,
        lineas: [tx(compu ? "lcLineaCompu" : "lcLineaCelular")],
        principal: { accion: "preparar", texto: tx("lcCrear") },
        secundario: ahoraNo,
        ...(pantalla.confirmado ? { estado: tx("lcConfirmado") } : {}),
      };
    case "P0a": {
      // Primero Google: la línea dice por qué. Si fue porque pasó el rato o venció al tocar, lo dice la línea de estado, que se anuncia.
      const porque = pantalla.otraVez ? tx("lcPorSeguridad") : pantalla.antes ? tx("lcPrimero") : null;
      return { ...base, pantalla: pantalla.otraVez ? "F7" : "P0a", titulo, lineas: porque ? [] : [tx("lcPrimero")], google: "crear", secundario: ahoraNo, estado: porque };
    }
    case "fallo":
      return { ...base, pantalla: "F7", titulo, google: "crear", secundario: ahoraNo, estado: tx("lcPorSeguridad") };
    case "P2": {
      const t = tx("lcGuardandoTitulo");
      if (pantalla.fase === "corre") return { ...base, titulo: t, lineas: [tx("lcGuardandoLinea")], principal: { accion: "seguir-creacion", texto: tx("lcGuardandoBoton"), ocupado: true, apagado: true } };
      if (pantalla.fase === "casi-listo") return { ...base, titulo: t, lineas: [tx("lcCasiListo")], principal: { accion: "volver-a-comprobar", texto: tx("lcProbar") } };
      if (pantalla.fase === "otra-pestana") return { ...base, pantalla: "P2-otra-pestana", titulo: t, lineas: [tx("lcOtraPestana")], principal: { accion: "preparar", texto: tx("lcProbar") } };
      return { ...base, titulo: t, lineas: [tx("lcTarda")], principal: { accion: "seguir-creacion", texto: tx("lcProbar") } };
    }
    case "P3": {
      // Mientras se revisa lo último (la unión, los sorteos), sigue diciendo que guarda: el Listo sale una vez, ya listo.
      if (pantalla.revision === "revisando") return { ...base, pantalla: "P3", titulo: tx("lcGuardandoTitulo"), lineas: [tx("lcGuardandoLinea")], principal: { accion: "sellar", texto: tx("lcGuardandoBoton"), ocupado: true, apagado: true } };
      const nombre = (pantalla.nombre ?? "").trim();
      const n = pantalla.sorteos;
      const quedan = n === null || n < 1 ? "" : n === 1 ? tx("lcQuedan1") : tx("lcQuedanN").replace("{n}", String(n));
      // Con la lista lista, la principal sella: es la misma tecla. Sin lista, lleva a armarla. La cifra no se dice con la lista: la
      // tecla ya dice cuántos nombres.
      const sellar = pantalla.sellar?.trim();
      return {
        ...base,
        titulo: nombre ? tx("lcListoNombre").replace("{nombre}", nombre) : tx("lcListo"),
        lineas: [sellar || !quedan ? tx("lcGuardada") : `${tx("lcGuardada")} ${quedan}`],
        principal: sellar ? { accion: "sellar", texto: sellar } : { accion: "armar", texto: tx("lcArmar") },
      };
    }
    default:
      return null;
  }
}
