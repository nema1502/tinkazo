import { t } from "../i18n";
import { PROPUESTA_LUMA } from "./luma";
import { CAMBIO_EL_NOMBRE } from "../nombre/bandera";
import { placaDe } from "../nombre/pieza";
import "../nombre/nombre.css";
import { app } from "../state";
import { elQueSigue } from "../ui/el-que-sigue";
import { mandarTexto } from "../ui/mandar";
import { animar, anunciar, boton, nodo, REBOTE } from "../ui/mundo/piezas";
import { llenar } from "../ui/mundo/textos";
import { crearVentana, type Ventana, yaSeToco } from "../ui/mundo/ventana";
import { pintarQr } from "../ui/qr";
import { seAgranda } from "../ui/qr-tocar";
import { getLang } from "../i18n";
import { CAMBIO_EL_EVENTO, type DeAhora, enPausa, eventoDeAhora, eventoDeAntes, laCuenta, nombreDelEvento, PAUSA_MS, SIN_USAR_MS, sinEvento } from "./cual";
import { alAbrir, cerrarElEvento, comoVa, cuantosSorteos, direccionPara, direccionPuesta, emparejar, empezar, laDeSuNombre, laQueAbreHoy, loQueAbre, losQueEsperan, ponerAlDia, renombrar, sacarLaDireccion, seguirConEste, sinDireccion, sugerir, volverAlDeAntes } from "./juntar";
import { motivoDe } from "../nombre/reglas";
import { te } from "./textos";

/**
 * El nombre del evento arriba de la herramienta y su ventana (#854).
 *
 * Sin nombre, la cinta trae uno puesto y dice para qué es: el evento tiene su enlace. Tocarlo o Usar abren la ventana, que dice cómo queda la dirección y quién la puede ver: recién el toque
 * de ahí la hace pública. Con nombre, dice cuál es y su dirección, y un toque abre la ventana: la dirección en grande, su QR, Mandar, y
 * abajo lo demás. Desde el toque de Sellar hasta que se vio todo, también entre un premio y el que sigue, no se toca, y si no había nombre no
 * aparece nada.
 */
/** Se puede tocar: antes de sellar, o con todo lo que salió ya a la vista. Entre un premio y otro, no. */
const sePuede = (): boolean => (app.frozen ? document.body.hasAttribute("data-mundo-salio") && elQueSigue() === null : !yaSeToco()) && !document.body.hasAttribute("data-mundo-sortea");

const conTexto = (b: HTMLButtonElement, dice: string): HTMLButtonElement => {
  b.textContent = dice;
  return b;
};
const alTocar = (b: HTMLButtonElement, f: () => void): HTMLButtonElement => {
  b.addEventListener("click", f);
  return b;
};

export function montarCinta(lugar: HTMLElement, hoja: HTMLElement, ventanas: Ventana[]): { soltar(): void } {
  const fuera = new AbortController();
  /** Se está escribiendo otro nombre para el evento de ahora. */
  let relojDeLaPausa: ReturnType<typeof setTimeout> | undefined, cambiando = false, pintada = "", enVentana = "", mandado = "", sacando: "" | "seguro" | "saca" | "no" = "", cuenta = laCuenta();
  const ventana = crearVentana("mundo-evento", "peLugar", {
    vuelve: "evento-cinta",
    alAbrir: () => pintarVentana(true),
    alCerrar: () => {
      cambiando = false;
      mandado = sacando = "";
    },
  });
  ventanas.push(ventana);
  hoja.append(ventana.caja);
  ventana.caja.classList.add("ea-ventana");

  const abrir = (): void => {
    if (!sePuede()) return;
    emparejar();
    ventana.abrir();
  };
  const aLoEscrito = (): void => {
    const campo = ventana.cuerpo.querySelector("input");
    campo?.focus();
    campo?.select();
  };
  let deLuma = "";
  const aceptar = (nombre: string, puesta: string): void => {
    if (!nombre.trim() || !sePuede()) return;
    if (eventoDeAhora()) renombrar(nombre);
    else empezar(nombre, puesta);
    cambiando = false;
    pintar();
    ventana.abrir();
    pintarVentana(true);
    ventana.cuerpo.querySelector<HTMLElement>(".mu-tecla")?.focus({ preventScroll: true });
    void animar(ventana.cuerpo.querySelector(".nom-placa, .ea-espera"), [{ transform: "scale(.8)", opacity: 0 }, { transform: "none", opacity: 1 }], 360, { easing: REBOTE });
  };

  /* ---------------------------------------------------------------- la cinta */
  const enChico = (e: DeAhora): string => {
    const n = losQueEsperan(e).length;
    if (enPausa(e)) return n ? te("sigueYSuma", { n }) : te("sigue");
    const { como } = comoVa(e);
    if (e.dir) return como === "red" ? te("atrasadaCorta") : `${location.host}/${e.dir}`;
    return te(como === "naciendo" ? "naciendo" : como === "no" ? "elegirDir" : como === "red" ? "sinRed" : "juntos");
  };
  function pintar(): void {
    const e = eventoDeAhora(), libre = sePuede(), propuesto = e ? "" : deLuma || sugerir(getLang()), suyo = nombreDelEvento(app.frozen);
    // En un ejemplo no hay evento. Y sin nombre, entre el toque y lo que salió no aparece nada.
    lugar.hidden = sinEvento();
    const dice = JSON.stringify([e, libre, propuesto, comoVa(), e && enPausa(e), getLang(), suyo]);
    if (dice !== pintada) {
      const teniaElFoco = lugar.contains(document.activeElement);
      pintada = dice;
      lugar.replaceChildren(...(!libre ? (suyo ? [elNombre(suyo, "", false)] : []) : e ? conNombre(e) : sinNombre(propuesto)));
      if (teniaElFoco) lugar.querySelector<HTMLElement>("button:enabled")?.focus({ preventScroll: true });
    }
    // Quien ganó sale con el nombre de su evento arriba (`cinta.css`).
    document.body.toggleAttribute("data-con-nombre", suyo !== "");
    if (suyo) document.body.style.setProperty("--evento", JSON.stringify(suyo));
    else document.body.style.removeProperty("--evento");
    if (ventana.abierta()) pintarVentana();
    // Con la página abierta muchas horas, preguntar si el evento sigue llega solo, antes de sellar.
    clearTimeout(relojDeLaPausa);
    if (e && !enPausa(e)) relojDeLaPausa = setTimeout(pintar, e.t + (e.usado ? PAUSA_MS : SIN_USAR_MS) - Date.now() + 1000);
  }
  const dosRenglones = (b: HTMLButtonElement, arriba: string, abajo: string): HTMLButtonElement => {
    const dos = nodo("span", "ea-dos");
    dos.append(nodo("b", "", arriba), nodo("small", "", abajo));
    b.append(dos);
    return b;
  };
  function sinNombre(propuesto: string): HTMLElement[] {
    const elegir = dosRenglones(alTocar(boton("mu-chip ea-nombre ea-propuesto", "lapiz", "evento-cinta"), () => {
      abrir();
      if (ventana.abierta()) aLoEscrito();
    }), propuesto, te("conEnlace"));
    elegir.setAttribute("aria-label", te("elegir", { nombre: propuesto }));
    elegir.setAttribute("aria-haspopup", "dialog");
    const usar = alTocar(conTexto(boton("mu-chip ea-usar", "", "evento-usar"), te("usar")), () => {
      abrir();
      if (ventana.abierta()) ventana.cuerpo.querySelector<HTMLElement>("#evento-usar-este")?.focus();
    });
    usar.setAttribute("aria-haspopup", "dialog");
    usar.setAttribute("aria-label", `${te("usar")}: ${propuesto}`);
    return [elegir, usar];
  }
  function elNombre(nombre: string, abajo: string, libre: boolean): HTMLButtonElement {
    const b = dosRenglones(alTocar(boton("mu-chip ea-nombre", libre ? "compartir" : "evento", "evento-cinta"), abrir), nombre, abajo);
    b.disabled = !libre;
    if (libre) b.setAttribute("aria-haspopup", "dialog");
    return b;
  }
  function conNombre(e: DeAhora): HTMLElement[] {
    const b = elNombre(e.nombre, enChico(e), true);
    return enPausa(e) ? [b, alTocar(conTexto(boton("mu-chip ea-usar", "", "evento-sigue"), te("seguir")), seguirConEste)] : [b];
  }

  /* -------------------------------------------------------------- la ventana */
  const linea = (dice: string, clase = "ea-linea"): HTMLElement => nodo("p", clase, dice);
  const tecla = (dice: string, ico: string, f: () => void): HTMLButtonElement => alTocar(conTexto(boton("mu-tecla", ico), dice), f);
  const chip = (dice: string, ico: string, f: () => void): HTMLButtonElement => alTocar(conTexto(boton("mu-chip", ico), dice), f);

  function pintarVentana(ya = false): void {
    const e = eventoDeAhora(), escribiendo = !e || cambiando;
    const dice = JSON.stringify(escribiendo ? ["escribe", e?.id, getLang()] : [e, comoVa(e), enPausa(e), loQueAbre(e), cuantosSorteos(e), mandado, sacando, getLang()]);
    // Lo que se está escribiendo no se pierde porque llegó la dirección.
    if (!ya && dice === enVentana) return;
    enVentana = dice;
    const tenia = ventana.cuerpo.contains(document.activeElement);
    ventana.cuerpo.replaceChildren(...(escribiendo ? paraEscribir(e) : elEvento(e)));
    if (tenia) ventana.cuerpo.querySelector<HTMLElement>(".mu-tecla:enabled, button:enabled")?.focus({ preventScroll: true });
  }

  function paraEscribir(e: DeAhora | null): HTMLElement[] {
    const forma = nodo("form", "ea-forma"), etiqueta = nodo("label", "", te("ponerNombre")), caja = nodo("div", "mu-campo"), campo = nodo("input");
    campo.id = "evento-nombre";
    campo.maxLength = 60;
    campo.autocomplete = "off";
    campo.setAttribute("enterkeyhint", "done");
    const puesto = e ? "" : sugerir(getLang());
    campo.value = e?.nombre ?? (deLuma || puesto);
    /** El nombre que ya venía puesto trae la suya, que no es de nadie más. */
    const laPuesta = (): string => (puesto && campo.value.trim() === puesto ? direccionPuesta(puesto) : "");
    etiqueta.htmlFor = campo.id;
    caja.append(campo);
    const queda = nodo("div", "ea-queda"), deja = linea(""), usar = conTexto(boton("mu-tecla", "listo", "evento-usar-este"), te("usarEste"));
    usar.type = "submit";
    // Al que se le sacó la dirección le cambia solo el nombre: no hay ninguna que mostrar ni nadie que la vea.
    const soloElNombre = !!e && sinDireccion(e);
    const mirar = (): void => {
      const dir = soloElNombre ? "" : laPuesta() || direccionPara(campo.value);
      usar.disabled = !campo.value.trim();
      const placa = dir ? placaDe(dir, "") : null;
      placa?.classList.add("borrador");
      queda.replaceChildren(...(placa ? [placa] : []));
      const hoy = e ? laQueAbreHoy(e) : "";
      deja.textContent = hoy && dir !== hoy ? llenar(t("nomCambia"), { dir: hoy }) : "";
    };
    campo.addEventListener("input", mirar);
    mirar();
    forma.addEventListener("submit", (ev) => {
      ev.preventDefault();
      if (e && campo.value.trim() === e.nombre) {
        cambiando = false;
        pintarVentana(true);
      } else aceptar(campo.value, laPuesta());
    });
    forma.append(etiqueta, caja, queda, deja, ...(soloElNombre ? [] : [linea(t("nomSabeEvento"))]), usar);
    const antes = e ? null : eventoDeAntes();
    if (!antes) return [forma];
    return [forma, ...queSigueAbriendo(antes), chip(te("volver", { nombre: antes.nombre }), "volver", () => {
      volverAlDeAntes();
      pintarVentana(true);
    })];
  }

  function queSigueAbriendo(e: DeAhora): HTMLElement[] {
    const dir = laQueAbreHoy(e);
    return dir ? [linea(te("sigueAbriendo", { dir: `${location.host}/${dir}` }))] : [];
  }

  /** Mientras no hay una dirección que muestre lo último no se ofrece mandar nada: la acción grande es la que la consigue. */
  function laDireccion(e: DeAhora): HTMLElement[] {
    const va = comoVa(e), probar = (como = tecla): HTMLElement => como(t("espProbar"), "otra", () => void ponerAlDia());
    if (e.dir) return [placaDe(e.dir, te("mira")), ...(va.como === "red" ? [linea(te("atrasada")), probar(chip)] : []), ...(e.entran ? [linea(te("entran", { n: e.entran }))] : [])];
    if (va.como === "pausa") return [linea(te("sigue"))];
    if (va.como === "quieta") {
      const dir = laDeSuNombre(e), placa = placaDe(dir, "");
      placa.classList.add("borrador");
      return [linea(te("sinDireccion")), placa, tecla(te("ponerDireccion"), "compartir", () => void ponerAlDia(dir))];
    }
    if (va.como === "naciendo") return [linea(te("naciendo"), "ea-espera"), ...queSigueAbriendo(e)];
    if (va.como === "sin") return [linea(te("masTarde")), ...queSigueAbriendo(e), probar()];
    if (va.como !== "no") return [linea(te("dirNoSePudo")), ...queSigueAbriendo(e), probar()];
    const dos = nodo("div", "nom ea-otras");
    dos.append(...va.otras.map((dir) => alTocar(conTexto(boton("nom-otra"), `${location.host}/${dir}`), () => {
      for (const b of dos.querySelectorAll("button")) b.disabled = true;
      void ponerAlDia(dir);
    })));
    return [linea(te(motivoDe(va.dir) ? "noSePuede" : "yaEs")), dos, ...queSigueAbriendo(e)];
  }

  function elEvento(e: DeAhora): HTMLElement[] {
    const abre = loQueAbre(e), n = cuantosSorteos(e), titulo = nodo("h3", "ea-titulo", e.nombre), partes: HTMLElement[] = [titulo, ...laDireccion(e)];
    // Pasaron muchas horas: lo primero es decir si sigue. Con la dirección puesta, Mandar queda igual de grande que siempre.
    const esperan = enPausa(e) ? losQueEsperan(e).length : 0;
    if (esperan) partes.push(linea(te("siSigue", { n: esperan })));
    if (enPausa(e)) partes.push(abre ? chip(te("seguirSi"), "listo", seguirConEste) : tecla(te("seguirSi"), "listo", seguirConEste));
    if (abre) {
      const qr = nodo("img", "ea-qr");
      qr.alt = "";
      qr.width = qr.height = 200;
      void pintarQr(qr, abre, 200);
      seAgranda(qr, "seguir");
      const mandar = tecla(t("cmpMandar"), "compartir", () => void mandarTexto(te("mensaje", { nombre: e.nombre, enlace: abre })).then((r) => {
        mandado = r === "copy" ? te("copiado") : r === null ? abre : "";
        if (mandado) anunciar(mandado);
        pintarVentana();
      }));
      mandar.id = "evento-mandar";
      partes.push(qr, mandar);
      if (mandado) partes.push(linea(mandado, "ea-linea ea-copiable"));
    }
    partes.push(linea(t("nomSabeEvento")), linea(n === 0 ? te("ninguno") : n === 1 ? te("uno") : te("varios", { n }), "ea-linea ea-cuantos"));
    const mas = nodo("div", "ea-mas");
    if (abre) mas.append(chip(te("ver"), "ver", () => void window.open(abre, "_blank", "noopener")));
    mas.append(
      chip(te("cambiar"), "lapiz", () => {
        cambiando = true;
        pintarVentana(true);
        aLoEscrito();
      }),
      chip(te("otro"), "mas", () => {
        cerrarElEvento();
        pintarVentana(true);
        aLoEscrito();
      }),
    );
    if (laQueAbreHoy(e)) {
      // Con dos toques, y lo que pasa se dice antes del segundo.
      const sacar = chip(te(sacando ? "sacarSi" : "sacar"), "borrar", () => {
        const seguro = sacando !== "";
        sacando = seguro ? "saca" : "seguro";
        pintarVentana();
        ventana.cuerpo.querySelector<HTMLElement>("#evento-sacar")?.focus({ preventScroll: true });
        if (seguro) void sacarLaDireccion().catch(() => false).then((ok) => {
          sacando = ok ? "" : "no";
          if (ventana.abierta()) pintarVentana();
        });
      });
      sacar.id = "evento-sacar";
      sacar.disabled = sacando === "saca";
      mas.append(sacar);
      if (sacando) {
        const que = linea(sacando === "no" ? t("nomRed") : t("nomSacarB"));
        que.setAttribute("role", "status");
        partes.push(que);
      }
    }
    partes.push(mas);
    return partes;
  }

  /* ---------------------------------------------------------------- al día */
  const en = { signal: fuera.signal };
  document.addEventListener(PROPUESTA_LUMA, (ev) => {
    deLuma = eventoDeAhora() ? "" : (ev as CustomEvent<string>).detail;
    pintar();
  }, en);
  document.addEventListener(CAMBIO_EL_EVENTO, () => {
    if (eventoDeAhora()) deLuma = "";
    pintar();
  }, en);
  // La dirección también se cambia o se saca al compartir el evento desde Mis sorteos.
  document.addEventListener(CAMBIO_EL_NOMBRE, emparejar, en);
  let pedido = false;
  // El idioma, el sello y lo que ya salió se leen de las marcas de la página, y la cuenta de su botón.
  const mira = new MutationObserver(() => {
    if (pedido) return;
    pedido = true;
    queueMicrotask(() => {
      pedido = false;
      if (!fuera.signal.aborted) alDia();
    });
  });
  /** La cuenta vuelve un rato después de abrir la página: ahí recién se sabe de quién es el evento, y lo que quedó sin llegar a su página llega. */
  function alDia(): void {
    if (cuenta !== laCuenta()) {
      // Entrar no cambia de quién es la lista que se cargó: el nombre propuesto sigue. Con otra cuenta, o al salir, se va.
      if (cuenta) deLuma = "";
      cuenta = laCuenta();
      alAbrir();
    }
    pintar();
  }
  mira.observe(document.body, { attributes: true, attributeFilter: ["data-mundo-sella", "data-mundo-sortea", "data-mundo-despues", "data-mundo-salio", "data-ensayo"] });
  mira.observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  const suBoton = document.getElementById("wallet-box");
  if (suBoton) mira.observe(suBoton, { childList: true });
  for (const x of ["tinkazo:cuenta", "tinkazo:show", "tinkazo:comprobante"]) document.addEventListener(x, alDia, en);
  addEventListener("online", alAbrir, en);
  // El reloj de una página que quedó atrás, o de un celular dormido, no corre: al volver se mira otra vez.
  document.addEventListener("visibilitychange", pintar, en);
  for (const x of ["focus", "pageshow"]) addEventListener(x, pintar, en);
  addEventListener("storage", () => {
    emparejar();
    pintar();
  }, en);
  alAbrir();
  pintar();
  return {
    soltar() {
      fuera.abort();
      clearTimeout(relojDeLaPausa);
      mira.disconnect();
      void ventana.cerrar(true);
      ventana.caja.remove();
      document.body.style.removeProperty("--evento");
      document.body.removeAttribute("data-con-nombre");
    },
  };
}
