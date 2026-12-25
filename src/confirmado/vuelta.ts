/**
 * La vuelta de la página de Didit (#849). Se la reconoce por el número de la revisión, que Didit suma a la dirección: se lee y se saca de la
 * barra enseguida, así no queda en el historial ni en un enlace copiado.
 *
 * Con la sesión de quien empezó, se avisa que volvió y se espera el resultado. Sin sesión (sacó las fotos en el celular y la cuenta está
 * en la compu, o la suya venció) falta entrar en ese aparato: el número queda en la pestaña y, apenas entra, se sigue desde acá. Antes de eso
 * nunca se muestra un nombre, porque quien sostiene ese celular puede ser otra persona.
 */
import { esFinal } from "./estado";
import { alguienFue, faltaEntrar, marcar, marcasDe, volvioSinCuenta } from "./marcas";
import { laPagina, quienEstaAdentro } from "./pagina";
import { volvio } from "./pedidos";
import { anotar, cuandoSePueda, loUltimo } from "./seguir";
import type { Quien } from "./servicio";
import { abrirLoQueToca, abrirSolo, abrirVentana, esperarElResultado, pantallaAbierta } from "./ventana";
import { reemplazarPagina } from "../se-va";

const REVISION = "verificationSessionId";
const NUMERO = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** Las vistas de la herramienta (`main.ts`): a otro lado no se lleva a nadie. */
const DE_LA_HERRAMIENTA = /^#(?:sortear|mis-sorteos|lista|premios|listo)$/;
/** Cuánto se espera a que vuelva la cuenta guardada, si quien se fue era de este aparato. */
export const ESPERA_LA_CUENTA_MS = 8_000;

/** El número con que volvió, sacándolo de la dirección con lo demás que suma Didit. Null si no viene de ahí. */
export function tomarLaRevision(): string | null {
  const u = new URL(location.href), id = u.searchParams.get(REVISION);
  if (id === null) return null;
  u.searchParams.delete(REVISION);
  u.searchParams.delete("status");
  history.replaceState(history.state, "", `${u.pathname}${u.search}${u.hash}`);
  return NUMERO.test(id) ? id.toLowerCase() : null;
}

/** La cuenta de quien volvió. Si se fue desde este aparato y su cuenta todavía está volviendo, se la espera. */
async function quienVolvio(): Promise<Quien | null> {
  const ya = quienEstaAdentro();
  if (ya || !alguienFue()) return ya;
  const hasta = Date.now() + ESPERA_LA_CUENTA_MS;
  while (Date.now() < hasta) {
    await new Promise((r) => setTimeout(r, 200));
    const q = quienEstaAdentro();
    if (q || laPagina()?.retomando() === false) return q;
  }
  return null;
}

export async function alVolver(revision: string): Promise<void> {
  const q = await quienVolvio(), red = laPagina()?.red ?? "mainnet";
  if (!q) {
    faltaEntrar(revision);
    volvioSinCuenta();
    return cuandoSePueda(() => abrirVentana(null, alguienFue() ? "entrar" : "celfin", { revision, red }), true);
  }
  const { a } = marcasDe(q.persona);
  marcar(q.persona, { volvio: true });
  // Vuelve a la vista de donde salió, con su lista.
  if (a && DE_LA_HERRAMIENTA.test(a)) reemplazarPagina(a);
  let seAbrio = false;
  cuandoSePueda(() => {
    seAbrio = true;
    abrirVentana(q, "vuelta");
  }, true);
  /** La cerró y siguió en lo suyo: desde ahí nada se le vuelve a abrir encima de la lista. */
  const laCerro = (): boolean => seAbrio && pantallaAbierta() === null;
  const avisarle = async (): Promise<void> => {
    const r = anotar(q, await volvio(q, revision)), ahora = pantallaAbierta(), estaba = ahora !== null && ["sinred", "nosalio", "entrar"].includes(ahora);
    if (r.tipo === "visto") {
      // Con el resultado puesto, la ventana que espera pasa sola. La que se cerró, o la que había quedado en un error, no.
      if (!esFinal(r.visto)) {
        if (estaba) abrirVentana(q, "espera");
        esperarElResultado(q);
      } else if (laCerro()) abrirSolo(q);
      else if (ahora === null || estaba) cuandoSePueda(() => abrirLoQueToca(q), true);
      return;
    }
    if (r.tipo !== "otra-cuenta" && r.tipo !== "sesion") {
      // Mientras el aviso viajaba se preguntó aparte. Si por ahí ya se supo cómo salió, este error no le tapa la noticia.
      const sabido = loUltimo(q.persona);
      if (sabido && esFinal(sabido)) return void (!laCerro() && (ahora === null || estaba) && cuandoSePueda(() => abrirLoQueToca(q), true));
      if (ahora !== null && !estaba && ahora !== "vuelta" && ahora !== "espera") return;
    }
    const donde = r.tipo === "otra-cuenta" ? "otracuenta" : r.tipo === "sesion" ? "entrar" : r.tipo === "sin-red" ? "sinred" : r.tipo === "apagado" ? null : "nosalio";
    if (r.tipo === "otra-cuenta") marcar(q.persona, { volvio: undefined });
    // Falta entrar de nuevo: el número queda en la pestaña, y apenas entra sigue desde acá, también con otra cuenta.
    if (r.tipo === "sesion") faltaEntrar(revision);
    // Con la ventana cerrada un error no se abre solo: se sigue preguntando. Lo que se empezó desde otra cuenta se dice igual, en un rato libre,
    // porque es la única vez que se puede anular.
    if (laCerro() && r.tipo !== "otra-cuenta") return void ((r.tipo === "sin-red" || r.tipo === "fallo") && esperarElResultado(q));
    if (donde) cuandoSePueda(() => abrirVentana(q, donde, { revision, red, otraVez: avisarle }), !laCerro());
  };
  await avisarle();
}
