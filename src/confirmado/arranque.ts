/**
 * Lo que esta carpeta hace sola en la herramienta (#849), con la llave prendida y con alguien adentro: recibir a quien vuelve de Didit,
 * seguir esperando el resultado de quien recargó, y ofrecer el renglón cuando se cierra un resultado. Lo baja `main.ts`, y solo entonces.
 */
import { enPlenoMomento } from "../ingreso/resultado-cerrado";
import { AVISO_MOMENTO } from "../ingreso/tecla";
import { alSalirDelMomento } from "../ui/al-salir-del-momento";
import { esFinal, pantallaDe } from "./estado";
import { marcasDe, tomarLaQueFalta, vaElRenglon, VALE_MS } from "./marcas";
import { laPagina, ponerLaPagina, quienEstaAdentro, type Pagina } from "./pagina";
import { confirmada, cuandoSePueda, deEsteAparato, dejarDeSeguir, enCompu, mirarLaLista, olvidar, preguntar } from "./seguir";

/** Si a quien está adentro ya se le abrieron los juegos: para la fila de los juegos, que lo une `main.ts`. Contesta sin preguntar. */
export const tieneLosDePremio = confirmada;
/** Lo que hace la tarjeta de un juego cerrado: la pantalla que va según cómo está la persona. Sin nadie adentro, primero se entra. */
export async function abrirLosDePremio(): Promise<void> {
  const q = quienEstaAdentro();
  if (!q) return laPagina()?.entrar();
  const [m, r] = await Promise.all([import("./ventana"), preguntar(q)]);
  if (r.tipo === "visto") return m.abrirLoQueToca(q);
  if (r.tipo !== "apagado") m.abrirVentana(q, r.tipo === "sesion" ? "entrar" : r.tipo === "sin-red" ? "sinred" : "nosalio", { otraVez: abrirLosDePremio });
}

/** Volvió de Didit sin su cuenta y recién entra: se sigue desde ahí. */
async function seguirLaQueFalta(): Promise<boolean> {
  const revision = tomarLaQueFalta();
  if (revision) await (await import("./vuelta")).alVolver(revision);
  return revision !== null;
}

/** Esta carga es por el botón de atrás del navegador. */
const conElDeAtras = (): boolean => (performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined)?.type === "back_forward";

let arrancado = false;
export async function arrancar(p: Pagina): Promise<void> {
  ponerLaPagina(p);
  if (arrancado) return;
  arrancado = true;
  mirarLaLista();

  let dejarDeMirar: (() => void) | null = null;
  document.addEventListener(AVISO_MOMENTO, () => {
    // Empezó otro sorteo: lo del anterior se va, y se vuelve a mirar cuando se cierre su resultado.
    document.getElementById("cf-renglon")?.remove();
    dejarDeMirar?.();
    dejarDeMirar = alSalirDelMomento(enPlenoMomento, () => {
      dejarDeMirar = null;
      const q = quienEstaAdentro();
      // A quien ya no le toca no se le baja nada ni se le pregunta nada después de cada sorteo.
      if (q && !confirmada() && vaElRenglon(q.persona)) void import("./renglon").then((m) => m.ofrecerElRenglon(q)).catch(() => undefined);
    }, 1500, 4800);
  });
  document.addEventListener("tinkazo:sesion", () => {
    const q = quienEstaAdentro();
    olvidar(q?.persona ?? null);
    if (q) void seguirLaQueFalta().catch(() => undefined);
    else dejarDeSeguir();
  });

  if (new URLSearchParams(location.search).has("verificationSessionId")) {
    const m = await import("./vuelta"), revision = m.tomarLaRevision();
    if (revision) return m.alVolver(revision);
  }
  const q = quienEstaAdentro();
  if (!q || (await seguirLaQueFalta())) return;
  const { fue, volvio, avisado } = marcasDe(q.persona);
  if (volvio) return void (await import("./ventana")).esperarElResultado(q);
  // En la compu, quien dejó la página del código sigue en su celular: acá se lo espera, en silencio. Al entrar no se abre nada: está en Tu
  // cuenta. Solo si volvió recién, con el botón de atrás, se le dice dónde seguir, y una vez.
  if (fue === undefined || Date.now() - fue > VALE_MS || !enCompu()) return;
  const r = await preguntar(q);
  if (r.tipo !== "visto" || r.visto.estado === "nada") return;
  const m = await import("./ventana");
  if (esFinal(r.visto)) return m.abrirSolo(q);
  m.esperarElResultado(q);
  if (conElDeAtras() && !avisado && pantallaDe(r.visto, deEsteAparato(q.persona)) === "compuespera") cuandoSePueda(() => m.abrirLoQueToca(q), true);
}
