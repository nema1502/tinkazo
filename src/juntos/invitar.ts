import { mantenerDespierta, soltarDespierta } from "../ui/despierta";
import "./invitar.css";
import { conSalida, conSusEstilos } from "../carga-con-salida";
import { esc } from "../dom";
import { conMundo } from "../games/cara";
import { t } from "../i18n";
import { copiarTexto, mandarTexto } from "../ui/mandar";
import { pintarQr } from "../ui/qr";
import { seAgranda } from "../ui/qr-tocar";
import { CAMBIO_EL_NOMBRE, nombresActivo } from "../nombre/bandera";
import { enElMomento } from "../nombre/momento";
import type { ParteDeLaNoche } from "../nombre/en-la-noche";
import { siguePudiendo } from "./a-tiempo";
import { LO_QUE_HAY_QUE_DECIR } from "./lo-que-hay-que-decir";
import { abrirLaMia, CAMBIO_EL_AVISO, CAMBIO_EL_ENLACE, enlaceDeLaNoche, esLaDeOtraCuenta, hayQueMandarlo, hoyYaNo, pedirElEnlace, sePuedeSeguir, terminarLaNoche, vanAtrasados, yaSeMando } from "./sala";

/**
 * Invitar a mirar: el enlace de la noche, tan grande como entre en la pantalla y a un toque de mandarlo.
 *
 * Va antes de sortear, con la gente llegando: en la sala se escanea desde las sillas, y sin pantalla se manda al grupo. El
 * enlace se pide al abrir y no al tocar Mandar, porque el teléfono solo abre su menú, y el navegador solo abre WhatsApp, si
 * el toque no tuvo que esperar nada (`ui/mandar.ts`).
 *
 * Cuando el enlace ya venía de antes, acá mismo se termina: con dos toques, porque el QR que ya se mandó deja de abrir.
 *
 * Si los celulares van atrasados (el servicio no deja escribir más por un rato, o no hay internet), o el enlace que se mandó
 * quedó viejo o es de otra cuenta, se dice acá, y el botón que abre esta pantalla lleva una marca al lado de la lista. En la espera y en el show no
 * aparece nada.
 */

export const loQueHayQueDecir = (): string | null => (hoyYaNo() ? "jvHoyNo" : vanAtrasados() ? "jvAtraso" : hayQueMandarlo() ? "jvOtroEnlace" : esLaDeOtraCuenta() ? "jvDeOtra" : null);

/** La marca en el botón de invitar, y lo que lee el lector de pantalla. */
function marcarElBoton(): void {
  const boton = document.getElementById("btn-invitar");
  if (!boton) return;
  const que = loQueHayQueDecir();
  const clave = que ?? "jvInvitar";
  boton.classList.toggle("jv-aviso", que !== null);
  boton.dataset.iAria = clave;
  boton.dataset.iTitle = clave;
  boton.setAttribute("aria-label", t(clave));
  boton.title = t(clave);
  let dice = document.getElementById(LO_QUE_HAY_QUE_DECIR);
  if (!dice) {
    dice = document.createElement("p");
    dice.id = LO_QUE_HAY_QUE_DECIR;
    dice.hidden = true;
    document.body.append(dice);
  }
  // Con la clave puesta, el cambio de idioma la vuelve a escribir.
  if (que) dice.dataset.i = que;
  else delete dice.dataset.i;
  dice.textContent = que ? t(que) : "";
}
document.addEventListener(CAMBIO_EL_AVISO, marcarElBoton);
// La noche se pudo retomar antes de que este archivo bajara.
marcarElBoton();

/** El lado del QR: lo que deja la pantalla. En una pantalla ancha, la mitad para él. En una angosta, arriba de los botones. */
export function ladoDelQrDeInvitar(ancho: number, alto: number): number {
  const lado = ancho > 760 && ancho > alto ? Math.min(alto - 96, ancho * 0.5) : Math.min(ancho - 48, alto * (alto < 640 ? 0.36 : 0.46));
  return Math.max(180, Math.floor(lado));
}

/** Conecta Mandar y Copiar con el enlace que haya en ese momento. Lo usan esta pantalla y la lista en grande (`ui/sala.ts`). */
export function conectarMandar(mandar: HTMLButtonElement, copiar: HTMLButtonElement, enlace: () => string | null, aMano: (url: string) => void): void {
  const dicho = (b: HTMLButtonElement, clave: string): void => {
    b.textContent = t(clave);
  };
  mandar.addEventListener("click", () => {
    const url = enlace();
    if (!url) return;
    void mandarTexto(t("jvMandarMsg").replace("{enlace}", () => url)).then((r) => {
      if (r === "native" || r === "whatsapp") dicho(mandar, "salaEnviado");
      else if (r === "copy") dicho(mandar, "salaCopiado");
      else if (r === null) aMano(url);
    });
  });
  copiar.addEventListener("click", () => {
    const url = enlace();
    if (!url) return;
    void copiarTexto(url).then((ok) => (ok ? dicho(copiar, "salaCopiado") : aMano(url)));
  });
}

/** Abre la invitación. `desde`: el botón que la abrió, adonde vuelve el foco al cerrar. */
export async function invitarAMirar(desde: HTMLElement | null = null): Promise<void> {
  const aTiempo = siguePudiendo();
  if (conMundo()) {
    const grande = await conSalida(conSusEstilos(import("./mundo/pantalla")), (m) => m, () => null);
    if (!aTiempo()) return;
    if (grande) return grande.abrirPantalla(desde);
    // No bajó: sigue esta, que ya está acá, dice qué pasa y deja probar de nuevo.
  }
  if (document.querySelector(".jv-invitar")) return;
  const yaEstaba = enlaceDeLaNoche() !== null;
  const capa = document.createElement("div");
  capa.className = "jv-invitar";
  capa.setAttribute("role", "dialog");
  capa.setAttribute("aria-modal", "true");
  capa.setAttribute("aria-labelledby", "jv-invitar-t");
  capa.innerHTML =
    `<div class="jv-invitar-qr"><img alt="${esc(t("jvInvitarT"))}" hidden /><p class="jv-invitar-estado" role="status">${esc(t("espQrPreparando"))}</p></div>` +
    `<div class="jv-invitar-lado"><h2 id="jv-invitar-t">${esc(t("jvInvitarT"))}</h2><p>${esc(t("jvInvitarB"))}</p>` +
    (nombresActivo() ? `<div class="nom-lugar"${enElMomento() ? "" : " data-reservado"}></div>` : "") +
    `<div class="jv-invitar-acc"><button class="primary" type="button" data-mandar data-ico="compartir" disabled>${esc(t("jvMandar"))}</button>` +
    `<button class="ghost" type="button" data-copiar data-ico="copiar" disabled>${esc(t("salaCopiarEnlace"))}</button>` +
    `<button class="primary" type="button" data-grande data-ico="ampliar" hidden>${esc(t("salaBtn"))}</button>` +
    `<button class="ghost" type="button" data-cerrar data-ico="cerrar">${esc(t("salaCerrar"))}</button></div>` +
    `<p class="jv-invitar-aviso" role="status"></p>` +
    `<p class="jv-invitar-chica">${esc(t("jvPrendido"))} <span data-que-ven>${esc(t("jvVenLaLista"))}</span></p>` +
    (yaEstaba ? `<div class="jv-invitar-fin"><button class="ghost" type="button" data-terminar>${esc(t("jvTerminar"))}</button><p class="jv-invitar-chica" role="status"></p></div>` : "") +
    `</div>`;
  document.body.appendChild(capa);
  mantenerDespierta("invitar");
  const img = capa.querySelector("img") as HTMLImageElement;
  const estado = capa.querySelector<HTMLElement>(".jv-invitar-estado") as HTMLElement;
  const mandar = capa.querySelector<HTMLButtonElement>("[data-mandar]") as HTMLButtonElement;
  const copiar = capa.querySelector<HTMLButtonElement>("[data-copiar]") as HTMLButtonElement;
  const salir = capa.querySelector<HTMLButtonElement>("[data-cerrar]") as HTMLButtonElement;
  const grande = capa.querySelector<HTMLButtonElement>("[data-grande]") as HTMLButtonElement;
  const terminar = capa.querySelector<HTMLButtonElement>("[data-terminar]");
  seAgranda(img, "seguir");
  salir.focus({ preventScroll: true });
  /** El nombre del enlace y cuántos entraron (`nombre/en-la-noche.ts`), si están prendidos. */
  let parte: ParteDeLaNoche | null = null;
  // Baja mientras se pide el enlace, para estar en su lugar cuando Mandar se puede tocar: los botones no se corren abajo del dedo.
  // Si tarda más no frena nada: Mandar ya manda el enlace, y su lugar está guardado (`invitar.css`).
  const lugar = capa.querySelector(".nom-lugar");
  let ponerLaParte: ((lugar: Element) => ParteDeLaNoche) | null = null;
  let hayEnlace = false;
  /** Lo que ve quien entra: con el QR, la lista. Por el nombre, recién con el resultado. */
  const decirQueVen = (): void => {
    const que = capa.querySelector<HTMLElement>("[data-que-ven]");
    if (que) que.textContent = t(parte?.url() ? "jvVenConNombre" : "jvVenLaLista");
  };
  const ponerElNombre = (): void => {
    if (!parte && ponerLaParte && hayEnlace && lugar && capa.isConnected) parte = ponerLaParte(lugar);
    decirQueVen();
  };
  if (lugar) {
    void conSalida(import("../nombre/en-la-noche"), (m) => {
      ponerLaParte = m.ponerEnInvitar;
      ponerElNombre();
    }, () => lugar.remove());
  }

  // El lugar del QR, guardado antes de que esté: si no, al llegar parte el título en dos renglones y corre los botones.
  const guardarElLugar = (): void => {
    const caja = capa.querySelector<HTMLElement>(".jv-invitar-qr");
    if (caja) caja.style.minWidth = caja.style.minHeight = `${ladoDelQrDeInvitar(innerWidth, innerHeight)}px`;
  };
  guardarElLugar();
  const dibujar = async (): Promise<void> => {
    const url = enlaceDeLaNoche();
    if (!url || !capa.isConnected) return;
    if (!(await pintarQr(img, url, ladoDelQrDeInvitar(innerWidth, innerHeight)))) return;
    img.hidden = false;
    estado.textContent = "";
  };
  const alCambiar = (): void => {
    guardarElLugar();
    void dibujar();
  };
  const aviso = capa.querySelector<HTMLElement>(".jv-invitar-aviso") as HTMLElement;
  const decirElAviso = (): void => {
    const clave = loQueHayQueDecir();
    aviso.textContent = clave ? t(clave) : "";
  };
  decirElAviso();
  const cerrar = (conFoco = true): void => {
    capa.remove();
    soltarDespierta("invitar");
    parte?.quitar();
    removeEventListener("keydown", tecla, true);
    removeEventListener("resize", alCambiar);
    document.removeEventListener(CAMBIO_EL_ENLACE, alCambiar);
    document.removeEventListener(CAMBIO_EL_AVISO, decirElAviso);
    document.removeEventListener(CAMBIO_EL_NOMBRE, decirQueVen);
    document.removeEventListener("tinkazo:show", salioElSorteo);
    mira.disconnect();
    if (conFoco && desde?.isConnected) desde.focus({ preventScroll: true });
  };
  // Sale lo del sorteo: esta pantalla nunca queda encima, y el foco es de lo que salió.
  const salioElSorteo = (): void => cerrar(false);
  const mira = new MutationObserver(() => void (aTiempo() || salioElSorteo()));
  const tecla = (e: KeyboardEvent): void => {
    // Alguien sacó la pantalla sin cerrarla: sus teclas no son de nadie.
    if (!capa.isConnected) {
      cerrar();
      return;
    }
    if (e.key === "Escape") {
      // Solo esta: debajo puede estar el resultado en grande, que también se cierra con Escape.
      e.stopImmediatePropagation();
      cerrar();
      return;
    }
    // El foco recorre solo los botones de esta pantalla: detrás está la herramienta.
    if (e.key !== "Tab") return;
    // Mientras se elige el nombre los demás no se ven (`nombre/nombre.css`).
    const deAca = parte?.eligiendo() ? [] : [img, mandar, copiar, grande, salir, ...(terminar ? [terminar] : [])].filter((b) => !(b as HTMLButtonElement).disabled && !b.hidden);
    const botones = [...(parte?.controles() ?? []), ...deAca];
    const i = botones.indexOf(document.activeElement as HTMLElement);
    e.preventDefault();
    e.stopImmediatePropagation();
    botones[(i + (e.shiftKey ? -1 : 1) + botones.length) % botones.length]?.focus();
  };
  addEventListener("keydown", tecla, true);
  addEventListener("resize", alCambiar);
  document.addEventListener(CAMBIO_EL_ENLACE, alCambiar);
  document.addEventListener(CAMBIO_EL_AVISO, decirElAviso);
  document.addEventListener(CAMBIO_EL_NOMBRE, decirQueVen);
  document.addEventListener("tinkazo:show", salioElSorteo);
  mira.observe(document.body, { childList: true });
  const estadio = document.getElementById("stadium");
  if (estadio) mira.observe(estadio, { attributeFilter: ["style"] });
  salir.addEventListener("click", () => cerrar());
  grande.addEventListener("click", () => {
    cerrar();
    void import("../ui/sala").then((m) => m.mostrarLista(desde));
  });
  let seguro = false;
  terminar?.addEventListener("click", () => {
    if (seguro) {
      void terminarLaNoche();
      cerrar();
      return;
    }
    // Lo que pasa se dice antes del segundo toque.
    seguro = true;
    terminar.textContent = t("jvTerminarSi");
    const que = capa.querySelector(".jv-invitar-fin p");
    if (que) que.textContent = t("jvTerminarB");
  });
  conectarMandar(mandar, copiar, () => parte?.url() ?? enlaceDeLaNoche(), (url) => {
    let campo = capa.querySelector<HTMLInputElement>("input.sala-a-mano");
    if (!campo) {
      campo = document.createElement("input");
      campo.className = "sala-a-mano";
      campo.readOnly = true;
      campo.setAttribute("aria-label", t("salaCopiarEnlace"));
      capa.querySelector(".jv-invitar-acc")?.after(campo);
    }
    campo.value = url;
    campo.select();
  });

  // Lo mandó o lo copió: ya no hay nada que avisarle.
  for (const b of [mandar, copiar]) b.addEventListener("click", yaSeMando);

  const preparar = async (pedir = pedirElEnlace): Promise<void> => {
    estado.textContent = t("espQrPreparando");
    const url = await pedir();
    if (!capa.isConnected) return;
    if (!url && sePuedeSeguir() && esLaDeOtraCuenta()) {
      // Abrir otro termina el que ya se mandó: se dice, y lo decide el segundo toque.
      estado.textContent = "";
      const abrir = document.createElement("button");
      abrir.type = "button";
      abrir.className = "primary";
      abrir.dataset.abrir = "";
      abrir.textContent = t("jvDeOtraAbrir");
      let dicho = false;
      abrir.addEventListener("click", () => {
        if (!dicho) {
          dicho = true;
          abrir.textContent = t("jvDeOtraSi");
          aviso.textContent = t("jvDeOtraB");
          return;
        }
        abrir.remove();
        aviso.textContent = "";
        void preparar(abrirLaMia);
      });
      estado.after(abrir);
      return;
    }
    if (!url && !sePuedeSeguir()) {
      // Un Amigo secreto, una campaña, u otra red: no es la conexión, y probar de nuevo no lo arregla. Queda la lista en grande.
      capa.dataset.sin = "";
      aviso.textContent = "";
      estado.textContent = "";
      (capa.querySelector("h2") as HTMLElement).textContent = t("jvAcaNo");
      copiar.hidden = true;
      mandar.hidden = true;
      grande.hidden = false;
      grande.focus({ preventScroll: true });
      return;
    }
    if (!url) {
      estado.textContent = t("jvFallo");
      const otra = document.createElement("button");
      otra.type = "button";
      otra.className = "primary";
      otra.textContent = t("espProbar");
      otra.addEventListener("click", () => {
        otra.remove();
        void preparar();
      });
      estado.after(otra);
      return;
    }
    hayEnlace = true;
    ponerElNombre();
    mandar.disabled = false;
    copiar.disabled = false;
    await dibujar();
    if (document.activeElement === salir) mandar.focus({ preventScroll: true });
  };
  await preparar();
}
