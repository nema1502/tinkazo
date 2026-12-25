import "./logo-cuadro.css";
import { onLangChange, texto as t } from "../idioma";
import { conSusEstilos } from "../carga-con-salida";
import { alCambiarLogo, huellasGuardadas, logoActual, ponerGuardado, puestoPerdido } from "../logo-guardado";
import { alCambiarLaMarca, conLogoALaMano } from "../marca-de-empresa/puesta";
import { sorteoSinTerminar } from "./en-marcha-para-el-logo";

/**
 * Tu logo en la ficha del sorteo: el cuadro Logo de Opciones que abre la ventana (`logo-ventana.ts`, que baja recién al
 * abrirla). Lo puesto se ve sin abrir nada: el cuadro lleva el logo en lugar del ícono y, si Opciones está plegado, su
 * renglón también. Con un logo puesto Opciones se abre solo: un logo recordado que no se ve saldría en el sorteo de
 * otra comunidad sin que nadie lo note. Si el navegador borró el puesto, el cuadro lleva un reloj y su nombre lo dice.
 * Después de Quitar, el mismo cuadro ofrece Deshacer durante 6 segundos. Si la ventana no baja (el wifi del evento se cayó,
 * o la pestaña quedó abierta de antes de una versión nueva), el cuadro dice Reintentar y guarda la imagen que se eligió: el
 * toque siguiente la vuelve a pedir y la abre con esa imagen. Nunca falla callado.
 *
 * El logo es para un sorteo de empresa: sin una marca puesta (`marca-de-empresa/puesta.ts`) el cuadro no está, y con él se van la
 * ficha de la mesa, el dibujo del renglón y soltar o pegar una imagen, que miran si se ve.
 *
 * Baja recién cuando hay una marca puesta (`marca-de-empresa/traer.ts`). Mientras tanto el cuadro está escondido en el HTML. No es parte del
 * sorteo.
 */

const boton = (): HTMLButtonElement | null => document.getElementById("logo-poner") as HTMLButtonElement | null;
let ultimaHuella: string | null | undefined;
/** Opciones se abrió sola por el logo: si después se elige Amigo secreto, se vuelve a plegar. */
let abrioSola = false;
/** Con Amigo secreto no hay show ni foto, y el cuadro del logo no se ve (styles.css): Opciones no lo ofrece. */
const enAmigo = (): boolean => document.documentElement.dataset.modoLista === "amigo";
let deshacer: { huella: string; t: number } | null = null;
/** La ventana no bajó: el cuadro ofrece Reintentar. `pendiente` es la imagen que se eligió o se soltó, para no perderla. */
let fallo = false;
let pendiente: Blob | null = null;
/** Se tocó Logo con el sorteo sin terminar: durante 4 segundos el cuadro dice Al terminar, y el lector oye por qué. */
let despues = 0;

/** La ventana, pedida antes de hacer falta: al pasar el puntero o el foco por Tu logo, al arrastrar una imagen o con la página quieta. */
let ventana: Promise<typeof import("./logo-ventana")> | null = null;
export const pedirVentana = (): Promise<typeof import("./logo-ventana")> => (ventana ??= conSusEstilos(import("./logo-ventana")).catch((e: unknown) => {
  // Sin red en el evento: la próxima vez se vuelve a pedir.
  ventana = null;
  throw e;
}));

/**
 * La ventana, pedida desde un toque: el cuadro queda ocupado (para el lector, aria-busy) hasta que baja o falla. Con el wifi
 * lento de un evento el toque nunca parece no hacer nada. Si ya bajó, la marca no llega a verse.
 */
let esperando = 0;
function conEspera(): Promise<typeof import("./logo-ventana")> {
  const b = boton();
  esperando++;
  b?.classList.add("bajando");
  b?.setAttribute("aria-busy", "true");
  const fin = (): void => {
    if (--esperando > 0) return;
    b?.classList.remove("bajando");
    b?.removeAttribute("aria-busy");
  };
  const p = pedirVentana();
  p.then(fin, fin);
  return p;
}

/**
 * Con la página quieta, la ventana se pide sola si quien organiza ya usa logo: así el primer toque la abre al instante. Sin
 * ningún logo, con ahorro de datos o con una conexión lenta, no: ahí la paga el primer toque, que da señal mientras baja, o
 * el puntero al acercarse. Tampoco con el sorteo en marcha: en el wifi de un evento competiría con el sello.
 */
let yaSePidio = false;
function pedirConLaPaginaQuieta(): void {
  if (yaSePidio) return;
  const red = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (red?.saveData || /[23]g/.test(red?.effectiveType ?? "")) return;
  if (!conLogoALaMano() || (!logoActual() && !puestoPerdido() && !yaUsoLaVentana())) return;
  yaSePidio = true;
  const pedir = (): void => {
    if (!sorteoSinTerminar()) void pedirVentana().catch(() => undefined);
  };
  if (typeof requestIdleCallback === "function") requestIdleCallback(pedir, { timeout: 8000 });
  else setTimeout(pedir, 4000);
}

/** Una imagen con un más: el mismo dibujo del cuadro Tu logo. Marcado fijo. */
const ICONO_LOGO =
  '<svg viewBox="0 0 24 24"><path d="M20 12.5V19H4V5h9.5M4 16.2l4.5-4.5 3.6 3.6 3-3 4.9 4.9"/><path d="M18 2.8v6.4M14.8 6h6.4"/></svg>';

function img(src: string, clase: string, alt = ""): HTMLImageElement {
  const i = document.createElement("img");
  i.className = clase;
  i.alt = alt;
  i.src = src;
  return i;
}

/** Pinta el cuadro y el renglón de Opciones con lo que hay puesto. */
function pintar(): void {
  const b = boton();
  if (!b) return;
  const hay = conLogoALaMano();
  // La clase avisa a la mesa y al mundo, que miran las clases del cuadro.
  b.hidden = !hay;
  b.classList.toggle("sin-marca", !hay);
  const a = logoActual(), perdido = !a && puestoPerdido(), dice = b.querySelector<HTMLElement>("[data-i]");
  b.querySelector(".logo-mini")?.remove();
  b.querySelector(".logo-reloj")?.remove();
  const espera = !!despues && !deshacer;
  const reintentar = fallo && !deshacer && !espera;
  b.classList.toggle("con-logo", !!a && !reintentar && !espera);
  b.classList.toggle("perdido", perdido && !espera);
  b.classList.toggle("deshacer", !!deshacer);
  b.classList.toggle("fallo", reintentar);
  b.classList.toggle("despues", espera);
  if (dice) {
    dice.dataset.i = deshacer ? "logoDeshacer" : espera ? "logoDespues" : reintentar ? "logoReintentar" : "logoPoner";
    dice.textContent = t(dice.dataset.i);
  }
  // Con un logo puesto, el lector oye que ya hay uno: la miniatura del cuadro no lleva nombre. Sin logo, el nombre completo
  // de la ficha, que empieza con la palabra que se ve. La clave queda en el cuadro, así el cambio de idioma dice lo mismo.
  const nombre = espera
    ? "logoDespuesAviso"
    : reintentar
      ? "logoNoAbrio"
      : perdido
        ? "logoPerdido"
        : deshacer
          ? null
          : a
            ? "logoPuestoCuadro"
            : "logoPonerAria";
  if (nombre) {
    b.dataset.iAria = nombre;
    b.setAttribute("aria-label", t(nombre));
  } else {
    delete b.dataset.iAria;
    b.removeAttribute("aria-label");
  }
  // El archivo ya pasó por `validarLogo`: una imagen PNG o WebP, que en una etiqueta de imagen no ejecuta nada.
  if (a && !deshacer && !reintentar && !espera) b.prepend(img(`data:${a.logo.t};base64,${a.logo.b}`, "logo-mini"));
  if (perdido && !espera) b.insertAdjacentHTML("afterbegin", '<i class="logo-reloj" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg></i>');
  const det = b.closest("details"), sum = det?.querySelector("summary"), amigo = enAmigo();
  sum?.querySelector(".logo-resumen")?.remove();
  if (!hay) ultimaHuella = null;
  if (amigo || !hay) {
    if (det && abrioSola) det.open = false;
    abrioSola = false;
  } else if (a && sum) sum.append(img(`data:${a.logo.t};base64,${a.logo.b}`, "logo-resumen", t("logoPuesto")));
  // Sin logo, el renglón plegado lleva el ícono de imagen con un más: se ve desde la primera pantalla que ahí se pone el logo.
  else if (sum && !perdido) sum.insertAdjacentHTML("beforeend", `<i class="logo-resumen ico" aria-hidden="true">${ICONO_LOGO}</i>`);
  // Cuando cambia lo puesto (al cargar la página, con Listo o con Deshacer), Opciones se abre para que se vea.
  const huella = a?.huella ?? null;
  if (det && !amigo && hay && (a || perdido) && huella !== ultimaHuella && !det.open) det.open = abrioSola = true;
  ultimaHuella = huella;
}

/** Después de Quitar: el cuadro dice Deshacer durante 6 segundos, con el foco puesto, y un toque lo devuelve. */
export function ofrecerDeshacer(huella: string): void {
  const b = boton();
  if (!b) return;
  if (deshacer) clearTimeout(deshacer.t);
  deshacer = { huella, t: window.setTimeout(soltarDeshacer, 6000) };
  const det = b.closest("details");
  if (det) det.open = true;
  pintar();
  b.focus({ preventScroll: true });
  // En un celular el cuadro queda debajo de la tecla fija: se trae al medio de la pantalla, así Deshacer se ve sin buscarlo.
  const r = b.getBoundingClientRect();
  if (r.top < 0 || r.bottom > innerHeight * 0.7) b.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}
function soltarDeshacer(): void {
  if (!deshacer) return;
  clearTimeout(deshacer.t);
  deshacer = null;
  pintar();
}

/**
 * Se tocó Logo después de Sellar y antes de que salga quien gana: la ventana no se abre (la espera y el show nacerían debajo
 * de ella), pero el toque no queda mudo. El cuadro dice Al terminar durante 4 segundos y el lector oye que el logo de este
 * sorteo ya quedó y que se cambia cuando salga quien gana.
 */
function avisarDespues(): void {
  clearTimeout(despues);
  despues = window.setTimeout(() => {
    despues = 0;
    pintar();
  }, 4000);
  pintar();
  const aviso = document.getElementById("logo-aviso");
  if (aviso) aviso.textContent = t("logoDespuesAviso");
}

/**
 * Si en este navegador ya se trajo un logo alguna vez: entonces hay Tus logos para elegir, y se abre la ventana. Cuenta
 * también un logo confirmado con Listo que nunca se movió y después se quitó: sigue en Tus logos.
 */
function yaUsoLaVentana(): boolean {
  try {
    if (localStorage.getItem("tinkazo.logo.flechas") || localStorage.getItem("tinkazo.logo.movio")) return true;
  } catch {
    return true;
  }
  return huellasGuardadas().some((g) => !g.oculto);
}

/** La ventana no bajó: el cuadro dice Reintentar, el lector lo oye y la imagen elegida queda para el próximo toque. */
function noAbrio(f?: Blob): void {
  if (f) pendiente = f;
  fallo = true;
  pintar();
  const aviso = document.getElementById("logo-aviso");
  if (aviso) aviso.textContent = t("logoNoAbrio");
}
/** La ventana bajó: el cuadro vuelve a ser Tu logo. */
function abrio(): void {
  if (!fallo && !pendiente) return;
  fallo = false;
  pendiente = null;
  pintar();
}

/**
 * Trae una imagen a la ventana, que se pide si hace falta. La usan el selector de archivo y soltar o pegar en la página
 * (`logo-soltar.ts`). Si la ventana no baja, la imagen no se pierde: queda para Reintentar.
 */
export function traerImagen(f: Blob): void {
  // Con el sorteo en marcha la ventana no se abre: la espera y el show nacerían debajo de ella.
  if (sorteoSinTerminar()) return;
  conEspera().then(
    (m) => {
      // Con el wifi lento la ventana puede bajar después de Sellar: ahí ya no se abre.
      if (sorteoSinTerminar()) return avisarDespues();
      abrio();
      void m.traer(f);
    },
    () => noAbrio(f),
  );
}

/** Abre la ventana. En un celular sin ningún logo, el mismo toque abre la galería: la ventana aparece con la imagen ya acomodada. */
function abrir(): void {
  if (sorteoSinTerminar()) return avisarDespues();
  // Después de una falla, el toque es Reintentar: con la imagen que se había elegido, si había una.
  if (fallo && pendiente) {
    traerImagen(pendiente);
    return;
  }
  const entrada = document.getElementById("logo-input") as HTMLInputElement | null;
  if (!fallo && entrada && !logoActual() && matchMedia("(pointer: coarse)").matches && !yaUsoLaVentana()) {
    entrada.click();
    void pedirVentana().catch(() => undefined);
    return;
  }
  conEspera().then(
    (m) => {
      if (sorteoSinTerminar()) return avisarDespues();
      abrio();
      void m.abrir();
    },
    () => noAbrio(),
  );
}

/** Engancha el cuadro Tu logo. Una vez, al arrancar la página del sorteo. */
export function iniciarLogo(): void {
  const b = boton();
  if (!b) return;
  b.addEventListener("click", () => {
    if (deshacer) {
      const h = deshacer.huella;
      deshacer = null;
      ponerGuardado(h);
      pintar();
      return;
    }
    abrir();
  });
  const entrada = document.getElementById("logo-input") as HTMLInputElement | null;
  entrada?.addEventListener("change", () => {
    const f = entrada.files?.[0];
    entrada.value = "";
    if (f) traerImagen(f);
  });
  // Lo que dice el cuadro cuando la ventana no bajó, para el lector de pantalla.
  if (!document.getElementById("logo-aviso")) {
    const aviso = document.createElement("span");
    aviso.id = "logo-aviso";
    aviso.className = "sr-only";
    aviso.setAttribute("role", "status");
    document.body.append(aviso);
  }
  // Se pide antes de hacer falta, así se abre al instante: con la página quieta, o al acercarse al cuadro.
  pedirConLaPaginaQuieta();
  const antes = (): void => void pedirVentana().catch(() => undefined);
  for (const e of [b, b.closest("details")?.querySelector("summary")]) {
    e?.addEventListener("pointerenter", antes, { once: true });
    e?.addEventListener("focusin", antes, { once: true });
  }
  alCambiarLogo(pintar);
  // La marca puede terminar de bajar después: recién ahí se sabe si hay logo.
  alCambiarLaMarca(() => {
    pintar();
    pedirConLaPaginaQuieta();
  });
  // Si cambia en otra pestaña, se vuelve a leer.
  addEventListener("storage", (e) => {
    if (e.key === "tinkazo.logos") pintar();
  });
  onLangChange(pintar);
  // Entró otra cuenta: la marca es de quien la hizo.
  document.addEventListener("tinkazo:cuenta", pintar);
  // Al elegir Amigo secreto o volver al sorteo (turnos.ts). Si la persona ya tocó Opciones, el pliegue es suyo.
  document.getElementById("turnos-opcion")?.addEventListener("tinkazo:modo", pintar);
  b.closest("details")?.querySelector("summary")?.addEventListener("click", () => (abrioSola = false));
  pintar();
}
