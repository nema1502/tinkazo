import { cargaOpcional } from "./carga-opcional";
import { noLlego, recargarUnaVez } from "./cura-de-la-carga";
import { avisarError } from "./errores/aviso";
import { initialLang } from "./idioma";
import { MARCA_INGRESAR } from "./ui/cuenta-estado";

/**
 * La portada y la herramienta viven en la misma dirección, y la herramienta es casi todo el peso. Acá se decide cuándo baja y qué se ve
 * mientras tanto:
 *
 *  - Una dirección que va a la herramienta o a un juego (`vaALaHerramienta`) muestra Cargando y la pide enseguida. El vigía ya puso sus
 *    archivos a bajar (`vigia-de-carga.js`).
 *  - Una dirección que trae otra cosa que ella atiende, una sesión guardada o algo pendiente (`necesitaHerramienta`): la portada se queda
 *    a la vista y la herramienta baja por detrás.
 *  - Lo demás: baja con el primer toque que la pide, o sola cuando la portada ya se ve y el celular está libre (`portada-adelanta.ts`). La
 *    portada sigue a la vista, y lo tocado lleva una ruedita hasta que llegue.
 *
 * Si no llega, la página se cura sola una vez (`cura-de-la-carga.ts`), y si tampoco así, el aviso con Recargar lo pone el vigía, que cuida toda
 * la carga: se le avisa con `tinkazo:baja`.
 */
export const alAbrir: {
  /** La portada nueva puede pedir un juego. Sin su bandera no se incluye el selector. */
  juego?: (armada: Promise<unknown>) => void;
  escuchando?: () => void;
  /** La cabecera se volvió a pintar: lo que se había tocado en ella recupera su ruedita. */
  pintada?: () => void;
  temblor?: () => void;
  /** La portada ya arrancó lo suyo (el tema, las palabras que rotan, el conteo de la visita): la herramienta no lo repite. */
  portada?: boolean;
  /** Se tocó Entrar o la cuenta: la herramienta viste las ventanas apenas llega, sin esperar a la calma. */
  entrando?: boolean;
  /** El toque en Entrar o en la cuenta: la huella se pide en ese mismo toque, antes de que llegue la herramienta (#557). */
  alTocarEntrar?: () => void;
} = {};

/** Lo que la portada atiende sola. Las mismas reglas están en `vigia-de-carga.js`, y una prueba las ata. */
const DE_LA_PORTADA = /^#(portada|juegos|confiar|para-quien|preguntas)$/;
const NO_CAMBIAN_NADA = /^(lang|theme|o|nocontar|utm_.*|gclid|fbclid)$/;

/** Si la dirección lleva derecho a la herramienta o a un juego: ahí no hay portada que mirar. Las mismas que abren `initVistas` en main.ts, y `?stand`, que abre `initStand`. */
export function vaALaHerramienta(): boolean {
  const p = new URLSearchParams(location.search);
  return (
    /^#(sortear|mis-sorteos|ta|como-se-usa(-fin)?|lista|mesa|premios|listo|(espectador|participante|juntos)=.*)$/.test(location.hash) ||
    ["demo", "pose", "instant", "equipos", "stand"].some((k) => p.has(k)) ||
    /^(turnos|varias|amigo)$/i.test((p.get("modo") ?? "").trim())
  );
}

/** Si la dirección trae algo que la portada no atiende sola. Una bandera nueva cuenta sin que haya que anotarla. */
export function laDireccionLaPide(): boolean {
  if (location.hash && !DE_LA_PORTADA.test(location.hash)) return true;
  return [...new URLSearchParams(location.search).keys()].some((k) => !NO_CAMBIAN_NADA.test(k));
}

/**
 * Lo que `main.ts` atiende solo al abrir la página, por dónde queda guardado: con cualquiera de estas, la herramienta baja sin esperar un
 * toque. Alcanza con que la clave esté: qué hacer con ella lo decide la herramienta.
 *
 * `portada-pendiente.test.ts` lee las claves que usa el arranque de `main.ts`: una nueva tiene que sumarse acá o decir allá por qué no hace falta.
 */
export const LO_QUE_ATIENDE_AL_ABRIR: readonly string[] = [
  // Entrar: la ventana que se abre sola, volver de Google, practicar en Prueba y un Salir a medio hacer.
  MARCA_INGRESAR,
  "tinkazo.ingresar.sigue",
  "tinkazo.abrir",
  "tinkazo.entrar.prueba",
  "tinkazo.pollar.salir-pendiente",
  // El ejemplo y el stand, si la página se recargó en ellos, y la lista que otra página dejó para el stand.
  "tinkazo.ensayo",
  "tinkazo.stand",
  "tinkazo.stand-salir",
  "tinkazo.stand-lista",
  "tinkazo.sala",
  // El registro de equipos abierto y la noche en vivo.
  "tinkazo.equipos.sala",
  "tinkazo.juntos",
  "tinkazo.juntos.borrar",
  // La campaña de una empresa: por activar, en curso o a un costado con premios sin mandar, su aviso, y la ventana de Google que deja.
  "tinkazo.campana.borrador",
  "tinkazo.campana.org",
  "tinkazo.campana.sorteos",
  "tinkazo.campana.premio",
  "tinkazo.campana.ventana",
  // Un sello que se mandó y no se sabe si entró.
  "tinkazo.sello.pendiente",
  // Las franjas de quien no entró: el cupón que trajo un enlace, y la elección de seguir sin cuenta.
  "tinkazo.cupon",
  "tinkazo.sin-cuenta",
];

export function hayAlgoPendiente(): boolean {
  try {
    return LO_QUE_ATIENDE_AL_ABRIR.some((k) => sessionStorage.getItem(k) !== null || localStorage.getItem(k) !== null);
  } catch {
    return false;
  }
}

/** Si la herramienta tiene que bajar sin que nadie toque nada. */
export const necesitaHerramienta = (): boolean => laDireccionLaPide() || hayAlgoPendiente();

/** Los botones de la portada que la piden. Entrar, el ejemplo y el stand los cumple `ui/toque-temprano.ts`. La cuenta se vuelve a pintar, y se toca la nueva. */
const TEMPRANOS = "[data-cta-entrar], [data-entrar-ensayo], [data-entrar-stand]";
const DE_LA_CUENTA = "#wallet-box button";

/** El modo (Prueba u Oficial) y la cuenta que dice Entrar, en la cabecera de ahora: cada vez que se pinta son otros botones. */
const EL_MODO = "#wallet-box .netbadge";
const LA_CUENTA = "#wallet-box .cuenta-chip.fuera";

/** Lo tocado que se conserva al volver a cargar, con Recargar o sola. Se escribe recién con ese toque y se lee una sola vez, así no queda para otra visita. */
const LO_TOCADO = "tinkazo.lo-tocado";
/** El botón de la cuenta que dice Entrar vale por el grande: los dos abren la misma ventana. */
const SE_CONSERVA: Readonly<Record<string, string>> = {
  entrar: "[data-cta-entrar], .cuenta-chip.fuera",
  ejemplo: "[data-entrar-ensayo]",
  stand: "[data-entrar-stand]",
  modo: EL_MODO,
};
const queEs = (boton: Element | null): string | undefined => Object.keys(SE_CONSERVA).find((k) => boton?.matches(SE_CONSERVA[k]!));

function conservar(que: string | undefined): void {
  try {
    if (que) sessionStorage.setItem(LO_TOCADO, que);
  } catch {
    /* sin almacén, hay que tocar otra vez */
  }
}

/** Lo que se tocó antes de volver a cargar. */
function loTraido(): string | null {
  try {
    const que = sessionStorage.getItem(LO_TOCADO);
    sessionStorage.removeItem(LO_TOCADO);
    return que;
  } catch {
    return null;
  }
}
/** El botón de la portada que lo cumple. */
function elTemprano(que: string | null): HTMLElement | undefined {
  const botones = [...document.querySelectorAll<HTMLElement>(TEMPRANOS)].filter((b) => queEs(b) === que);
  return botones.find((b) => b.getClientRects().length) ?? botones[0];
}

/** Lo más que la herramienta de quien ya entró espera a que la portada termine de verse. */
export const POR_DETRAS_MS = 3000;

export interface Esperar {
  abrir: () => Promise<unknown>;
  /** Si hay una sesión guardada en este navegador. */
  guardada: () => boolean;
  /** Lo primero que hace falta para entrar, apenas se toca Entrar. */
  prepararIngreso: () => void;
  /** La portada queda a la vista: al abrir la página, o al volver a ella antes de que llegue la herramienta. */
  verPortada?: () => void;
  /** La herramienta no llegó. */
  alFallar?: () => void;
}

/**
 * Un error al armarse la herramienta o la portada llega acá como un import que falló: ya lo atrapó alguien, así que los avisos de
 * `version-nueva.ts` no lo ven. Una descarga que no llegó no es un error del código, y de ella se ocupa el vigía.
 */
export function avisarSiSeRompio(error: unknown): void {
  if (noLlego(error)) return;
  avisarError("SITIO-01", "", error);
}

/** Un solo arranque, aunque se toque más de una vez. Los enlaces normales siguen a cargo del navegador. */
export function esperarHerramienta({ abrir, guardada, prepararIngreso, verPortada, alFallar }: Esperar): () => void {
  let carga: Promise<unknown> | undefined;
  let fallo = false;
  /** El botón de la cabecera que se tocó, por cómo se lo encuentra: al llegar la herramienta se toca el suyo. */
  let pendiente: string | null = null;
  /** El último enlace tocado, y si con él se va a la herramienta mientras la portada sigue a la vista. */
  let enlace: HTMLAnchorElement | null = null;
  let yendo = false;
  /** Lo que lleva la ruedita. */
  let ocupado: Element | null = null;
  /** Lo último que se tocó y sigue sin cumplirse, también después de un fallo. */
  let ultimo: string | undefined;
  let preparado = false;
  const preparar = (): void => {
    if (!preparado) prepararIngreso();
    preparado = alAbrir.entrando = true;
  };
  const adelantar = (e: PointerEvent): void => {
    if (e.target instanceof Element && e.target.closest("[data-cta-entrar], #wallet-box .cuenta-chip")) preparar();
  };
  const soltar = (): void => {
    document.removeEventListener("pointerdown", adelantar);
    document.removeEventListener("click", tocar, true);
    removeEventListener("hashchange", navegar);
    removeEventListener("popstate", navegar);
    removeEventListener("storage", sesion);
    delete alAbrir.escuchando;
    delete alAbrir.pintada;
  };
  const cargando = (): string => (initialLang() === "en" ? "Loading..." : "Cargando...");
  /** La palabra para quien no ve la pantalla, o nada. */
  const decir = (que: string): void => {
    const aviso = document.getElementById("toque-aviso");
    if (!aviso) return;
    aviso.lang = initialLang();
    aviso.textContent = que;
  };
  const ocupar = (que: Element): void => {
    ocupado = que;
    que.setAttribute("aria-busy", "true");
    decir(cargando());
  };
  const olvidar = (): void => {
    ocupado?.removeAttribute("aria-busy");
    ocupado = pendiente = null;
    ultimo = undefined;
    yendo = false;
    for (const b of document.querySelectorAll("[data-tocado]")) b.removeAttribute("data-tocado");
    decir("");
  };
  const cargar = (): void => {
    if (carga) return;
    const baja = abrir();
    // El aviso de que no llegó es uno solo, el del vigía: sin esto salía también la cinta de versión nueva.
    void cargaOpcional(baja);
    // Una descarga cortada se cura sola. Mientras tanto sigue en camino: lo que se toque lleva su ruedita y lo cumple la página que vuelve.
    carga = baja.catch(async (error: unknown) => {
      if (noLlego(error) && (await recargarUnaVez(() => conservar(ultimo)))) return new Promise(() => {});
      throw error;
    });
    document.dispatchEvent(new CustomEvent("tinkazo:baja", { detail: carga }));
    carga.then(
      () => {
        soltar();
        const boton = pendiente;
        ocupado?.removeAttribute("aria-busy");
        ocupado = pendiente = null;
        decir("");
        // También si mientras tanto pasó a la herramienta: el botón está en las dos. Con algo ya abierto encima, no.
        if (!boton || document.querySelector("dialog[open], .modal-back, .ent-velo")) return;
        // La cuenta se vuelve a pintar con la sesión real: el botón original ya no existe.
        document.querySelector<HTMLElement>(boton)?.click();
      },
      (error: unknown) => {
        fallo = true;
        avisarSiSeRompio(error);
        const que = ultimo;
        olvidar();
        ultimo = que;
        alFallar?.();
      },
    );
  };
  /**
   * Ya falló, y curarse sola no alcanzó. No se promete nada de nuevo, se lleva a la salida. El aviso de actualizar el navegador no tiene
   * botón: ahí el foco va al aviso, que se vuelve a leer y se ve marcado.
   */
  const aRecargar = (): void => {
    const aviso = document.getElementById("aviso-carga");
    const boton = aviso?.querySelector("button");
    if (boton || !aviso) return boton?.focus();
    aviso.tabIndex = -1;
    aviso.style.outline = "4px solid";
    aviso.focus();
  };
  const ver = (vista: "cargando" | "portada"): void => {
    const { dataset } = document.body;
    dataset.vista = vista;
    if (vista === "cargando") dataset.esperaDirecta = cargando();
    else {
      delete dataset.esperaDirecta;
      verPortada?.();
    }
  };
  const porDetras = (): void => {
    if (document.readyState === "complete") return cargar();
    // Primero la portada: su foto y sus letras no compiten con la herramienta.
    addEventListener("load", cargar, { once: true });
    setTimeout(cargar, POR_DETRAS_MS);
  };
  const navegar = (): void => {
    const tocado = enlace?.hash === location.hash ? enlace : null;
    // El navegador avisa dos veces por un toque (`popstate` y `hashchange`).
    if (yendo && tocado && vaALaHerramienta()) return;
    olvidar();
    if (!vaALaHerramienta()) {
      enlace = null;
      if (document.body.dataset.vista !== "portada") ver("portada");
      if (necesitaHerramienta()) cargar();
    } else if (fallo) aRecargar();
    else if (tocado && document.body.dataset.vista === "portada") {
      // Quien la está mirando no la pierde por tocar Sortear: la herramienta la reemplaza cuando llega.
      yendo = true;
      // La lista de Más se cierra con el toque: ahí la señal va en su botón. En la compu no hay botón, y los enlaces están en la fila.
      const mas = tocado.closest(".mas")?.querySelector(".mas-btn");
      ocupar(mas?.getClientRects().length ? mas : tocado);
      cargar();
    } else {
      if (document.body.dataset.vista !== "cargando") {
        ver("cargando");
        scrollTo(0, 0);
      }
      decir(cargando());
      cargar();
    }
  };
  const sesion = (): void => {
    if (guardada()) cargar();
  };
  const tocar = (e: MouseEvent): void => {
    // Tocar un texto o la foto no es hacer otra cosa, y deslizar tampoco: el toque sigue en pie, como en el vigía.
    const boton = e.target instanceof Element ? e.target.closest<HTMLElement>("a, button, summary") : null;
    if (!boton) return;
    if (boton.closest("#aviso-carga")) return conservar(ultimo);
    const temprano = boton.matches(TEMPRANOS);
    if (!temprano && !boton.matches(DE_LA_CUENTA)) {
      enlace = boton instanceof HTMLAnchorElement ? boton : null;
      // Ya se está yendo a la herramienta, y la dirección lo dice: elegir otro idioma no lo cambia. Un enlace a otra parte pasa por `navegar`.
      if (!yendo) olvidar();
      // El mismo enlace otra vez no cambia la dirección y el navegador no avisa: se atiende acá.
      if (enlace?.hash === location.hash && vaALaHerramienta()) navegar();
      return;
    }
    // Tocó Sortear y después Entrar, sin salir de la portada: vale lo último, y se cumple en la portada. La cuenta se abre en las dos. Se mira
    // la dirección: tocar la cuenta en el medio, o que la herramienta no llegue, no saca lo que dejó Sortear.
    if (temprano && document.body.dataset.vista === "portada" && vaALaHerramienta()) history.replaceState(history.state, "", location.pathname + location.search);
    olvidar();
    ultimo = queEs(boton);
    e.preventDefault();
    if (fallo) return aRecargar();
    if (boton.matches("[data-cta-entrar], .cuenta-chip")) preparar();
    if ((import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") && boton.matches("[data-cta-entrar], .cuenta-chip")) alAbrir.alTocarEntrar?.();
    // El mismo mecanismo que usa el vigía. Solo ui/toque-temprano.ts cumple ese toque.
    if (temprano) {
      boton.dataset.tocado = "";
      decir(cargando());
    } else {
      pendiente = boton.matches(EL_MODO) ? EL_MODO : LA_CUENTA;
      ocupar(boton);
    }
    cargar();
  };
  alAbrir.escuchando = soltar;
  alAbrir.pintada = () => {
    const boton = pendiente && document.querySelector(pendiente);
    if (boton) ocupar(boton);
  };
  document.addEventListener("pointerdown", adelantar, { passive: true });
  document.addEventListener("click", tocar, true);
  addEventListener("hashchange", navegar);
  addEventListener("popstate", navegar);
  addEventListener("storage", sesion);
  // El aviso de ?nocontar se pinta antes de que llegue el diccionario.
  document.documentElement.lang = initialLang();
  // Sin esperar ningún import: al recibir load, el vigía comprueba que la entrada eligió una vista.
  const directa = vaALaHerramienta();
  ver(directa ? "cargando" : "portada");
  const traido = loTraido();
  if (!document.querySelector("[data-tocado]")) {
    const boton = directa ? undefined : elTemprano(traido);
    if (boton) boton.dataset.tocado = "";
    // Lo de la cabecera lo cumple la herramienta en cualquier vista. En la portada, Entrar lo cumple el botón grande.
    else if (traido === "modo" || (directa && traido === "entrar")) pendiente = traido === "modo" ? EL_MODO : LA_CUENTA;
    if (boton || pendiente) {
      ultimo = traido!;
      decir(cargando());
    }
  }
  ultimo ??= queEs(document.querySelector("[data-tocado]"));
  // El vigía ya registró un toque: lo cumple ui/toque-temprano.ts con sus comprobaciones habituales.
  if (pendiente === LA_CUENTA || document.querySelector("[data-tocado][data-cta-entrar]")) preparar();
  if ((import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") && (pendiente === LA_CUENTA || document.querySelector("[data-tocado][data-cta-entrar]"))) alAbrir.alTocarEntrar?.();
  if (pendiente || document.querySelector("[data-tocado]") || necesitaHerramienta()) cargar();
  else if (guardada()) porDetras();
  return cargar;
}
