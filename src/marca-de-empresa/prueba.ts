import "./prueba.css";
import type { LogoDelFormulario } from "../campana/crear/estado";
import { conPremio, gente, papelitos, rayos } from "../sitio/piezas";
import { conSombra } from "../sitio/sombra";
import { elDeLogo, traeArchivos } from "../logo-soltado";
import { cerrarAlTocarElFondo, fueraDelPanel } from "../ui/fondo";
import { CODIGO } from "./dibujo";
import { dibujo, imagenDe, nodo } from "./mapa";
import { MAXIMO_DEL_NOMBRE } from "./marca";
import { tc } from "./textos-camino";

/**
 * La prueba con su marca: escribe cómo se llama su negocio, pone su logo si quiere, y se ve en los tres lugares donde sale de verdad: el
 * cartel con el código, el celular de la gente y quien ganó. No pide cuenta y no manda nada a ningún lado. Las tres escenas son dibujos con
 * nombres inventados, y nunca pasan solas: avanza quien mira, a su ritmo.
 */
const ESCENAS = 3;

export interface OpcionesDeLaPrueba {
  nombre: string;
  logo: LogoDelFormulario | null;
  achicar: (archivo: Blob) => Promise<LogoDelFormulario | null>;
  /** El logo como sale de verdad: uno claro va sobre su placa de noche, que en el cartel y en el celular es lo que lo deja ver. */
  vestir: (logo: LogoDelFormulario) => Promise<LogoDelFormulario>;
  /**
   * El editor del logo, el mismo de la primera parada, con esta imagen o con el logo que ya está: una foto se recorta y se le saca el fondo
   * ahí. Falla si no pudo bajar, y entonces la imagen se achica sola. Sin él (la demostración), también.
   */
  editar?: (o: { imagen?: Blob; logo: LogoDelFormulario | null; listo: (logo: LogoDelFormulario | null) => void; alAbrir: () => boolean; cerrado: () => void }) => Promise<void>;
  /** Sigue armando la campaña con lo que probó. */
  seguir: (nombre: string, logo: LogoDelFormulario | null) => void;
  /** Lo que va poniendo, para no perderlo si el celular recarga la página al volver de la cámara. Null al salir. */
  anotar?: (lo: { nombre: string; logo: LogoDelFormulario | null } | null) => void;
  cerrar: (nombre: string, logo: LogoDelFormulario | null) => void;
}

export function abrirPrueba(o: OpcionesDeLaPrueba): void {
  let { nombre, logo } = o, turno = 0;
  const d = nodo("dialog", "prueba"), cabeza = nodo("div", "prueba-cabeza"), titulo = nodo("h2", "", tc("pruebaT")), x = nodo("button", "prueba-x"), cuerpo = nodo("div", "prueba-cuerpo");
  d.id = "prueba";
  titulo.id = "prueba-t";
  titulo.tabIndex = -1;
  d.setAttribute("aria-labelledby", titulo.id);
  x.type = "button";
  x.id = "prueba-x";
  x.setAttribute("aria-label", tc("cerrar"));
  x.append(dibujo("", '<svg viewBox="0 0 24 24" focusable="false"><path fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" d="M6 6l12 12M18 6L6 18"/></svg>'));
  cabeza.append(titulo, x);
  d.append(cabeza, cuerpo);

  const sacar = (): void => {
    turno += 1;
    if (typeof d.close === "function" && d.open) d.close();
    d.remove();
    o.anotar?.(null);
  };
  const cerrar = (): void => {
    sacar();
    o.cerrar(nombre.trim(), logo);
  };
  x.addEventListener("click", cerrar);
  d.addEventListener("cancel", (e) => {
    // Volver de las fotos sin elegir ninguna también avisa así, desde el campo: la prueba sigue abierta.
    if (e.target !== d) return;
    e.preventDefault();
    cerrar();
  });

  const boton = (id: string, clase: string, dice: string, alTocar: () => void): HTMLButtonElement => {
    const b = nodo("button", clase, dice);
    b.type = "button";
    b.id = id;
    b.addEventListener("click", alTocar);
    return b;
  };

  const mostrar = (): void => {
    if (!d.isConnected || d.open) return;
    if (typeof d.showModal === "function") d.showModal();
    else d.setAttribute("open", "");
  };

  const anotar = (): void => o.anotar?.({ nombre, logo });
  /** Cada imagen que se elige. Leerla tarda, y vale la última: pasar de pantalla mientras tanto no la descarta. */
  let eleccion = 0;
  /** Dibuja otra vez lo que está a la vista, con el logo que hay o con lo que falló. Lo pone cada pantalla. */
  let refrescar: (fallo?: string) => void = () => undefined;
  const sinMoverElFoco = (fallo = ""): void => {
    const foco = document.activeElement?.id;
    refrescar(fallo);
    if (foco) document.getElementById(foco)?.focus({ preventScroll: true });
  };
  /** Uno claro toma su placa apenas se lee. Mientras tanto ya se ve el que se eligió. */
  const vestir = (): void => {
    const elegido = logo;
    if (!elegido) return;
    void o.vestir(elegido).catch(() => elegido).then((l) => {
      if (!d.isConnected || logo !== elegido || l === elegido) return;
      logo = l;
      anotar();
      sinMoverElFoco();
    });
  };

  /** Lo que se hace con una imagen elegida o soltada, mientras a la vista está el botón del logo. */
  let tomar: ((elegido: File) => void) | null = null;
  d.addEventListener("dragover", (e) => {
    if (traeArchivos(e.dataTransfer)) e.preventDefault();
  });
  d.addEventListener("drop", (e) => {
    if (!traeArchivos(e.dataTransfer)) return;
    e.preventDefault();
    const elegido = elDeLogo(e.dataTransfer);
    if (elegido) tomar?.(elegido);
  });

  /** El botón de poner o cambiar el logo, con su archivo. `listo` recibe qué falló, o nada, con el logo ya puesto. */
  function ponerElLogo(listo: (fallo: string) => void): HTMLElement[] {
    const archivo = nodo("input");
    archivo.type = "file";
    archivo.accept = "image/*,.svg";
    archivo.hidden = true;
    archivo.id = "prueba-archivo";
    // Con un logo puesto, el editor: ahí se arregla o se elige otro.
    const poner = boton("prueba-logo", "prueba-otra", tc(logo ? "logoOtro" : "logo"), () => {
      if (logo && o.editar) return void editar();
      anotar();
      archivo.click();
    });
    refrescar = (fallo = "") => {
      poner.removeAttribute("aria-busy");
      poner.textContent = tc(logo ? "logoOtro" : "logo");
      listo(fallo);
    };
    const achicar = (elegido: Blob): void => {
      const esta = ++eleccion;
      poner.setAttribute("aria-busy", "true");
      void o.achicar(elegido).catch(() => null).then((chico) => {
        if (!d.isConnected || esta !== eleccion) return;
        if (!chico) return sinMoverElFoco(tc("logoMal"));
        logo = chico;
        anotar();
        sinMoverElFoco();
        vestir();
      });
    };
    /** El editor tapa la página entera: la prueba se aparta mientras tanto, y vuelve con el logo ya puesto. */
    const editar = async (imagen?: Blob): Promise<void> => {
      const este = ++turno, esta = ++eleccion;
      anotar();
      poner.setAttribute("aria-busy", "true");
      try {
        await o.editar?.({
          ...(imagen ? { imagen } : {}),
          logo,
          listo: (l) => {
            logo = l;
            anotar();
          },
          alAbrir: () => {
            // Se cerró la prueba mientras bajaba, o se pasó de pantalla sin una imagen elegida: el editor ya no se abre.
            if (!d.isConnected || esta !== eleccion || (!imagen && este !== turno)) return false;
            if (typeof d.close === "function") d.close();
            return true;
          },
          cerrado: () => {
            if (!d.isConnected) return;
            mostrar();
            refrescar();
            document.getElementById("prueba-logo")?.focus({ preventScroll: true });
            vestir();
          },
        });
      } catch {
        poner.removeAttribute("aria-busy");
        mostrar();
        if (!d.isConnected || esta !== eleccion) return;
        if (imagen) return achicar(imagen);
        if (este === turno) listo(tc("editorNo"));
        return;
      }
      poner.removeAttribute("aria-busy");
    };
    tomar = (elegido) => {
      if (o.editar) return void editar(elegido);
      achicar(elegido);
    };
    archivo.addEventListener("change", () => {
      const elegido = archivo.files?.[0];
      archivo.value = "";
      if (elegido) tomar?.(elegido);
    });
    return [poner, archivo];
  }

  /* --- cómo se llama --- */

  function pedir(): void {
    titulo.textContent = tc("pruebaT");
    const linea = nodo("p", "prueba-linea", tc("pruebaB")), campo = nodo("label", "prueba-campo"), entrada = nodo("input"), falta = nodo("p", "prueba-falta");
    entrada.id = "prueba-nombre";
    entrada.type = "text";
    entrada.maxLength = MAXIMO_DEL_NOMBRE;
    entrada.autocomplete = "organization";
    entrada.value = nombre;
    entrada.setAttribute("enterkeyhint", "go");
    entrada.setAttribute("aria-describedby", "prueba-falta");
    entrada.addEventListener("input", () => {
      nombre = entrada.value;
      anotar();
      falta.textContent = "";
      entrada.removeAttribute("aria-invalid");
    });
    entrada.addEventListener("keydown", (e) => {
      if (e.key === "Enter") ver();
    });
    falta.id = "prueba-falta";
    falta.setAttribute("role", "alert");
    campo.append(nodo("span", "", tc("nombre")), entrada);
    const muestra = nodo("span", "prueba-muestra");
    const pintarLogo = (): void => {
      const img = imagenDe(logo, "");
      muestra.replaceChildren(...(img ? [img] : []));
      muestra.hidden = !img;
    };
    pintarLogo();
    const fila = nodo("div", "prueba-fila");
    fila.append(
      muestra,
      ...ponerElLogo((fallo) => {
        falta.textContent = fallo;
        pintarLogo();
      }),
    );
    const ver = (): void => {
      if (nombre.trim() === "") {
        falta.textContent = tc("faltaNombre");
        entrada.setAttribute("aria-invalid", "true");
        entrada.focus();
        return;
      }
      escena(0);
    };
    cuerpo.replaceChildren(linea, campo, fila, falta, boton("prueba-ver", "mapa-tecla", tc("ver"), ver));
    entrada.focus({ preventScroll: true });
  }

  /* --- las tres escenas --- */

  /** Su marca: el logo y, si no hay, el nombre. Con el logo puesto, el nombre lo dice el renglón de abajo. */
  function suMarca(clase: string): HTMLElement {
    const e = nodo("span", clase), img = imagenDe(logo, "");
    e.append(img ?? nodo("b", "", nombre.trim()));
    if (nombre.trim().length > 14) e.classList.add("prueba-largo");
    return e;
  }
  const sorteoDe = (): string => tc("sorteoDe", { marca: nombre.trim() });

  const DIBUJAR: readonly (() => HTMLElement)[] = [
    () => {
      const e = nodo("div", "prueba-cartel"), lona = nodo("div", "prueba-lona"), dice = nodo("span", "prueba-lona-dice");
      dice.append(suMarca("prueba-marca"), nodo("strong", "", tc("escanea")));
      lona.append(dice, dibujo("prueba-codigo", CODIGO));
      e.append(lona, dibujo("prueba-gente", gente([5, 6])));
      return e;
    },
    () => {
      const e = nodo("div", "prueba-en-celular"), celular = nodo("div", "prueba-celular");
      // Sin logo, el nombre ya lo dice el renglón: no va dos veces.
      if (logo) celular.append(suMarca("prueba-marca"));
      celular.append(nodo("strong", "", sorteoDe()), dibujo("prueba-premio", conPremio("Carla Vargas", "sorpresa", { muestra: "al momento" })), nodo("span", "prueba-anotarme", tc("anotarme")));
      e.append(celular);
      return e;
    },
    () => {
      const e = nodo("div", "prueba-gana"), placa = nodo("div", "prueba-placa");
      placa.append(nodo("strong", "", "Nora Flores"), nodo("span", "", tc("gano", { marca: nombre.trim() })));
      e.append(dibujo("prueba-rayos", `${rayos()}${papelitos(20)}`), suMarca("prueba-marca"), dibujo("prueba-quien", conPremio("Nora Flores", "sorpresa", { oro: true, muestra: "al momento" })), placa);
      return e;
    },
  ];
  const DICE = ["cartelT", "celularT", "ganaT"] as const;

  function escena(n: number): void {
    turno += 1;
    tomar = null;
    titulo.textContent = tc(DICE[n] ?? "ganaT");
    const caja = nodo("div", "prueba-escena"), dibujada = DIBUJAR[n]?.() ?? nodo("div"), puntos = nodo("p", "prueba-puntos"), fila = nodo("div", "prueba-fila");
    conSombra(dibujada);
    // La escena es un dibujo: lo que muestra lo dice el título, con su nombre.
    dibujada.setAttribute("aria-hidden", "true");
    caja.append(dibujada);
    puntos.append(nodo("span", "sr-only", tc("escena", { n: String(n + 1) })));
    for (let i = 0; i < ESCENAS; i++) {
      const p = nodo("i", i < n ? "ya" : i === n ? "va" : "");
      p.setAttribute("aria-hidden", "true");
      puntos.append(p);
    }
    const falta = nodo("p", "prueba-falta"), deNuevo = (fallo = ""): void => void (fallo ? (falta.textContent = fallo) : escena(n));
    falta.setAttribute("role", "alert");
    refrescar = deNuevo;
    if (n < ESCENAS - 1) {
      // El logo se pone o se cambia acá mismo: una foto que salió mal no obliga a empezar de nuevo.
      fila.append(...ponerElLogo(deNuevo));
      fila.append(boton("prueba-siguiente", "mapa-tecla", tc("siguiente"), () => escena(n + 1)));
    } else {
      fila.append(
        boton("prueba-otra-vez", "prueba-otra", tc("otraVez"), () => escena(0)),
        boton("prueba-mia", "mapa-tecla", tc("mia"), () => {
          sacar();
          o.seguir(nombre.trim(), logo);
        }),
      );
    }
    cuerpo.replaceChildren(caja, puntos, falta, fila);
    titulo.focus({ preventScroll: true });
  }

  document.body.append(d);
  const recien = cerrarAlTocarElFondo(d, cerrar, { esFondo: fueraDelPanel(d), soloConToque: true });
  recien();
  mostrar();
  if (nombre.trim()) escena(0);
  else pedir();
}
