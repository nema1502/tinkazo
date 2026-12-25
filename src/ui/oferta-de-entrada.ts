/**
 * Lo que se ofrece una sola vez al entrar o al abrir la herramienta (preparar el aparato, renovar la sesión, el cupón del enlace) va
 * primero, y lo demás que se abre solo espera acá. Si no, compiten: con los pasos de Luma abiertos y el foco en su archivo, preparar el
 * aparato no se ofrecía en esa carga, y aparecía recién antes de sellar, quizá con gente delante (docs/ux.md, principio 9).
 */
let enCurso: Promise<unknown> = Promise.resolve();

/** Lo más que se espera a que se decida qué ofrecer. La lectura de la cuenta corta a los 5 segundos (`TOPE_DE_LA_LECTURA_MS`). */
export const TOPE_DE_LA_OFERTA_MS = 6_000;

/** Se está decidiendo qué ofrecer: `oferta` termina cuando ya se abrió su ventana, o cuando no hay nada que ofrecer. */
export function anotarLaOferta(oferta: Promise<unknown>): void {
  enCurso = oferta.catch(() => undefined);
}

/** Lo anotado, y lo que se haya anotado mientras se esperaba: la página anota que retoma, y el ingreso lo que ofrece. */
async function decidida(): Promise<void> {
  let vista: Promise<unknown>;
  do {
    vista = enCurso;
    await vista;
  } while (vista !== enCurso);
}

const hayVentana = (): boolean => document.querySelector(".in-ventana, .modal-back, .cuenta-lista") !== null;

/**
 * Espera a que se decida qué ofrecer, con tope, y si se abrió una ventana, a que la persona la cierre. Devuelve `false` si no se llegó a
 * decidir: la oferta todavía puede llegar, y lo que se abre solo no se abre, porque la taparía. Y `"cerrada"` si hubo una ventana: el
 * foco de ahora lo dejó ella al cerrarse. No sabe quién la abrió: pudo ser la persona, y eso lo mira quien espera (`luma-ayuda.ts`).
 */
export async function cuandoTermineLaOferta(): Promise<boolean | "cerrada"> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const aTiempo = await Promise.race([decidida().then(() => true), new Promise<false>((r) => (reloj = setTimeout(() => r(false), TOPE_DE_LA_OFERTA_MS)))]);
  clearTimeout(reloj);
  if (!hayVentana()) return aTiempo;
  await new Promise<void>((cerrada) => {
    const mira = new MutationObserver(() => {
      if (hayVentana()) return;
      mira.disconnect();
      cerrada();
    });
    mira.observe(document.body, { childList: true, subtree: true });
  });
  return aTiempo && "cerrada";
}
