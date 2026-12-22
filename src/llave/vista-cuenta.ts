/**
 * Las ofertas de la llave con el piloto de entrar y Tu cuenta (#662), sin DOM: A4 (Usá tu huella o tu PIN, con Crear llave de
 * acceso y Ahora no), A5 (la misma pantalla con el botón de Google, porque falta confirmar que sos vos), A6 (Guardando tu llave) y A7
 * (Listo, con el nombre y los sorteos que quedan). Un título, una línea, una acción principal y Ahora no: ninguna otra salida.
 *
 * Lo demás (los fallos, buscar los sorteos de otra llave, sacar la llave de acá, la llave que sobra) no es una oferta: devuelve null y
 * `vistaDe` la arma como siempre, con las palabras del piloto (`textoDeLaLlaveConPiloto`).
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
      // Otra pestaña ya la guarda: Entendido solo cierra esta pantalla, sin empezar otro guardado acá.
      if (pantalla.fase === "otra-pestana") return { ...base, pantalla: "P2-otra-pestana", titulo: t, lineas: [tx("lcOtraPestana")], principal: { accion: "cerrar", texto: tx("lcEntendido") } };
      return { ...base, titulo: t, lineas: [tx("lcTarda")], principal: { accion: "seguir-creacion", texto: tx("lcProbar") } };
    }
    case "P3": {
      // Mientras se revisa lo último (la unión, los sorteos), sigue diciendo que guarda: el Listo sale una vez, ya listo. Se ve y se lee
      // como Guardando, y es la misma pantalla (P2): así el Listo es otra, y el foco llega a su título y se anuncia.
      if (pantalla.revision === "revisando") return { ...base, pantalla: "P2", titulo: tx("lcGuardandoTitulo"), lineas: [tx("lcGuardandoLinea")], principal: { accion: "sellar", texto: tx("lcGuardandoBoton"), ocupado: true, apagado: true } };
      const nombre = (pantalla.nombre ?? "").trim();
      const n = pantalla.sorteos;
      const quedan = n === null || n < 1 ? "" : n === 1 ? tx("lcQuedan1") : tx("lcQuedanN").replace("{n}", String(n));
      // Con la lista lista, la principal sella: es la misma tecla. Sin lista, lleva a armarla. La cifra no se dice con la lista: la
      // tecla ya dice cuántos nombres. Desde Tu cuenta (`sinLista`) la persona fue a crear su llave: Listo, que cierra y avisa a la
      // página sin llevarla a la lista.
      const sellar = pantalla.sinLista ? undefined : pantalla.sellar?.trim();
      return {
        ...base,
        titulo: nombre ? tx("lcListoNombre").replace("{nombre}", nombre) : tx("lcListo"),
        lineas: [sellar || !quedan ? tx("lcGuardada") : `${tx("lcGuardada")} ${quedan}`],
        principal: sellar ? { accion: "sellar", texto: sellar } : { accion: "armar", texto: tx(pantalla.sinLista ? "lcListo" : "lcArmar") },
        // La cuenta de antes de este navegador es de otro correo y no se unió (#570): lo sigue diciendo, sin la cuenta de siempre.
        ...(pantalla.otraCuenta ? { estado: tx("lcOtroCorreo") } : {}),
      };
    }
    default:
      return null;
  }
}

/**
 * Lo que dice un fallo al guardar la llave con el piloto, si cambia: cancelar el aviso del sistema (F1) dice que la llave de acceso no se
 * creó, sin hablar de desbloqueo (#694). Las acciones son las de siempre. null si el fallo dice lo de siempre.
 */
export function palabrasDelFalloAlGuardar(f: string, idioma: Idioma): { titulo: string; lineas: string[] } | null {
  if (f !== "F1") return null;
  return { titulo: textoDeLaLlaveCuenta("lcNoSeCreo", idioma), lineas: [textoDeLaLlaveCuenta("lcProbaCuandoQuieras", idioma)] };
}
