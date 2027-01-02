/**
 * La huella que no abre ninguna ventana. Pasa en algunos celulares: el navegador toma el pedido, no muestra nada y tampoco da un error, y la
 * página queda esperando hasta su corte. Acá, si pasan unos segundos y de verdad no se abrió nada, aparece un botón que corta ese pedido y lo
 * hace otra vez en el mismo toque. Quien había pedido la huella no se entera: recibe la respuesta del pedido que salió.
 *
 * Nunca se pide otra sola, y nunca se apura a quien está poniendo su huella o creando su PIN: con una ventana del sistema encima la página no
 * tiene el foco, y entonces el botón espera mucho más.
 */
import { getLang } from "../idioma";
import type { Credenciales } from "./ceremonia";

/** Con la página adelante no hay ninguna ventana abierta: se ofrece enseguida. Con algo encima, recién después de un buen rato. */
export const SIN_VENTANA_MS = 8_000;
export const CON_ALGO_ENCIMA_MS = 30_000;
export const ID_DE_OTRA_VEZ = "huella-otra-vez";
export const TEXTO_DE_OTRA_VEZ = { es: "No se abrió nada. Tocá otra vez.", en: "Nothing opened. Tap again." } as const;

/** Pone el botón donde está mirando la persona: en la pantalla de preparar el aparato o, al sellar, debajo de la tecla. Devuelve cómo sacarlo. */
function ofrecer(pedir: () => void): () => void {
  const pantalla = document.querySelector(".ll-aparato .cl-accion");
  const tecla = document.getElementById("btn-freeze");
  const b = document.createElement("button");
  b.type = "button";
  b.id = ID_DE_OTRA_VEZ;
  b.className = pantalla ? "cl-principal" : "ghost";
  b.textContent = TEXTO_DE_OTRA_VEZ[getLang()];
  b.addEventListener("click", pedir);
  document.getElementById(ID_DE_OTRA_VEZ)?.remove();
  // Mientras se ofrece, el botón que dice que está esperando deja su lugar: una sola acción.
  const ocupado = pantalla?.querySelector<HTMLButtonElement>(".cl-principal:disabled:not([hidden])") ?? null;
  if (ocupado) ocupado.hidden = true;
  if (pantalla) pantalla.prepend(b);
  else (tecla?.closest(".sellar-acciones") ?? tecla)?.after(b);
  b.focus({ preventScroll: true });
  return () => {
    if (ocupado) ocupado.hidden = false;
    b.remove();
  };
}

function conOtraVez<O extends { signal?: AbortSignal }>(pedirla: (o: O) => Promise<Credential | null>, o: O): Promise<Credential | null> {
  return new Promise((listo, no) => {
    let corte = new AbortController();
    let vuelta = 0;
    let reloj: ReturnType<typeof setInterval> | undefined;
    let sacar: (() => void) | null = null;
    const quieto = (): void => {
      clearInterval(reloj);
      sacar?.();
      sacar = null;
    };
    const pedir = (): void => {
      quieto();
      corte.abort();
      corte = new AbortController();
      const esta = ++vuelta;
      const terminar = (contar: () => void): void => {
        // Lo que conteste un pedido que la persona cambió por otro no le llega a nadie.
        if (esta !== vuelta) return;
        quieto();
        contar();
      };
      let va = 0;
      reloj = setInterval(() => {
        va += 1_000;
        if (va < SIN_VENTANA_MS || (va < CON_ALGO_ENCIMA_MS && !document.hasFocus())) return;
        clearInterval(reloj);
        sacar = ofrecer(pedir);
      }, 1_000);
      pedirla({ ...o, signal: corte.signal }).then(
        (c) => terminar(() => listo(c)),
        (e: unknown) => terminar(() => no(e)),
      );
    };
    // El corte de quien la pidió vale para el pedido que esté en camino, y saca el botón.
    o.signal?.addEventListener(
      "abort",
      () => {
        quieto();
        corte.abort();
      },
      { once: true },
    );
    pedir();
  });
}

/** Lo mismo que `navigator.credentials`, con el botón para pedirla otra vez. El pedido sale en el mismo turno, como siempre. */
export function credencialesConOtraVez(deQuien: () => Credenciales = () => navigator.credentials as unknown as Credenciales): Credenciales {
  return {
    create: (o: CredentialCreationOptions = {}) => conOtraVez((x) => deQuien().create(x), o),
    get: (o: CredentialRequestOptions = {}) => conOtraVez((x) => deQuien().get(x), o),
  };
}
