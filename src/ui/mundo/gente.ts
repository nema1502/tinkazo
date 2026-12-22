import { getLang, t } from "../../i18n";
import { figuraSvg } from "../../personajes/svg";
import { claveDeQuienLlega, cuadro, leerPersonas, pegarTexto, sacarPersona, sePuedeCambiar, sumarPersonas, type Persona } from "./lista";
import { animar, anunciar, boton, conElDedo, decir, dibujar, enLaCompu, lineaConVuelta, nodo, nombrar, pum, sacudir } from "./piezas";
import { llenar, tx } from "./textos";
import { crearVentana, type Ventana } from "./ventana";

/**
 * Tu gente (#773): la lista de verdad, en renglones con su número, su personaje y su nombre entero. En la compu va siempre a la
 * izquierda, y en el celular en su ventana. Escribir un nombre muestra a su personaje mientras se escribe.
 *
 * Es la sección de la hoja de siempre (`#momento-lista`) con otra cara: los avisos de la lista, las preguntas y las ventanas de Con
 * QR, Luma y participaciones son las mismas y siguen en su lugar. El cuadro de texto también: quien quiere editar todo como texto
 * lo abre en un toque, y mientras tanto queda guardado.
 */
export interface Gente {
  ventana: Ventana;
  pintar(personas: readonly Persona[]): void;
  /** Lleva a sumar gente: abre la ventana en el celular y el foco va al nombre en la compu. */
  abrir(): void;
  /** Pone la sección donde va según el ancho. */
  ubicar(): void;
  /** Suma lo que quedó escrito en el campo sin sumar. Devuelve qué decir de eso, o nada si no había a quién sumar. */
  sumarLoPendiente(): string;
  /** Había `antes` personas y pudo llegar gente de una vez: en el celular, si llegó, la ventana se va sola. */
  llego(antes: number): void;
  soltar(): void;
}

/** Con cuánta gente los dibujos de los renglones se hacen recién cuando el renglón se acerca. */
const DE_A_POCO = 60;

export function montarGente(hoja: HTMLElement, seccion: HTMLElement, op: { alTocar: (nombre: string) => void; alLlegar: () => void }): Gente {
  const fuera = new AbortController();
  const en = { signal: fuera.signal };
  let personas: readonly Persona[] = [];
  let habia: ReadonlySet<string> | null = null;
  let pintadas = "";
  /** El renglón de cada persona, por lo que muestra. */
  let porClave = new Map<string, HTMLLIElement>();
  /** La lista de antes de sacar a alguien o de sumar a varios, para volver, y cómo quedó. */
  let vuelta: { antes: string; quedo: string } | null = null;
  let relojCierre = 0;

  const ventana = crearVentana("mundo-gente", "gente", {
    conListo: true,
    // Quien escribió un nombre y tocó Listo quiso sumarlo.
    alSalir: () => {
      sumarLoEscrito();
      return true;
    },
  });
  hoja.append(ventana.caja);

  /* ------------------------------------------------------------------ lo de arriba */
  const cab = nodo("div", "mu-g-cab"), h2 = decir(nodo("h2"), "gente"), numero = nodo("span", "mu-num");
  h2.id = "mundo-gente-lado-t";
  numero.hidden = true;
  const grande = boton("mu-chip mu-solo", "sala", "mundo-gente-grande"), texto = boton("mu-chip mu-solo", "lapiz", "mundo-gente-texto");
  cab.append(h2, numero, texto, grande);

  const forma = nodo("form", "mu-escribe"), campo = nodo("label", "mu-campo"), dibujo = nodo("span", "mu-fig"), nombre = nodo("input"), sumar = decir(boton("mu-boton", "mas"), "momAgregarNombre", "aria");
  dibujo.setAttribute("aria-hidden", "true");
  nombre.id = "mundo-nombre";
  nombre.autocomplete = "off";
  nombre.setAttribute("autocapitalize", "words");
  nombre.setAttribute("enterkeyhint", "done");
  nombre.spellcheck = false;
  decir(decir(nombre, "unNombre", "sitio"), "unNombre", "aria");
  sumar.type = "submit";
  campo.append(dibujo, nombre);
  forma.append(campo, sumar);

  const formas = nodo("div", "mu-formas");
  const deForma = (id: string, ico: string): HTMLButtonElement => {
    const b = boton("mu-boton-2", ico, id);
    b.append(nodo("span"));
    return b;
  };
  const pegar = deForma("mundo-pegar", "pegar"), conQr = deForma("mundo-con-qr", "qr"), archivo = deForma("mundo-archivo", "evento");
  formas.append(pegar, conQr, archivo);
  const { linea, volver, avisar } = lineaConVuelta("mundo-gente-deshacer");
  const arriba = nodo("div", "mu-g-arriba");
  arriba.append(cab, forma, formas, linea);
  seccion.prepend(arriba);

  const renglones = nodo("ol", "mu-renglones");
  renglones.id = "mundo-renglones";
  decir(renglones, "gente", "aria");
  seccion.append(renglones);

  /** Los dibujos de una lista larga se hacen cuando su renglón está por verse. */
  const ojo = typeof IntersectionObserver === "function"
    ? new IntersectionObserver((vistos) => {
        for (const v of vistos) {
          if (!v.isIntersecting || !(v.target instanceof HTMLElement)) continue;
          ojo?.unobserve(v.target);
          figurar(v.target);
        }
      }, { rootMargin: "300px" })
    : null;
  function figurar(li: HTMLElement): void {
    const p = personas[Number(li.dataset.i)];
    if (p) dibujar(li.children[1] as HTMLElement, figuraSvg(p.clave, "chico"));
  }

  function renglon(p: Persona, sePuede: boolean): HTMLLIElement {
    const li = nodo("li"), n = nodo("span", "mu-nu"), fig = nodo("span", "mu-fig"), nom = nodo("span", "mu-nom");
    n.setAttribute("aria-hidden", "true");
    fig.setAttribute("aria-hidden", "true");
    // El nombre de pila, más fuerte. Se parte solo para verlo: el lector lo lee entero.
    const corte = p.dice.indexOf(" ");
    nom.append(nodo("b", "", corte > 0 ? p.dice.slice(0, corte) : p.dice), corte > 0 ? p.dice.slice(corte) : "");
    li.append(n, fig, nom);
    if (p.veces > 1) {
      const x = nodo("span", "mu-x", `x${p.veces}`);
      x.setAttribute("aria-label", tx("veces", { n: p.veces }));
      li.append(x);
    }
    if (sePuede) {
      const b = boton("mu-fuera", "cerrar");
      b.setAttribute("aria-label", tx("sacarA", { nombre: p.dice }));
      li.append(b);
    }
    return li;
  }

  /** Si la lista cambió por otro lado, Deshacer se llevaría también eso: ya no se ofrece. */
  function cuidarLaVuelta(): void {
    if (!vuelta || cuadro()?.value === vuelta.quedo) return;
    vuelta = null;
    const suyo = document.activeElement === volver;
    avisar("");
    if (suyo && !conElDedo()) nombre.focus({ preventScroll: true });
  }

  function pintar(nuevas: readonly Persona[]): void {
    cuidarLaVuelta();
    const sePuede = sePuedeCambiar();
    rotular(sePuede, nuevas.length);
    const comun = `${sePuede}|${getLang()}|`, claves = nuevas.map((p) => `${comun}${p.nombre}|${p.dice}|${p.veces}|${p.clave}`), ahora = claves.join("\n");
    if (ahora === pintadas) return;
    pintadas = ahora;
    personas = nuevas;
    // El renglón de quien sigue es el mismo: con una lista larga, sumar o sacar a alguien no rehace los demás.
    const deAntes = porClave, siguen = new Set(claves);
    for (const [clave, li] of deAntes) if (!siguen.has(clave)) li.remove();
    porClave = new Map();
    const lis = nuevas.map((p, i) => {
      const clave = claves[i] ?? "";
      let li = deAntes.get(clave);
      if (!li) {
        li = renglon(p, sePuede);
        if (nuevas.length > DE_A_POCO && ojo) ojo.observe(li);
        else dibujar(li.children[1] as HTMLElement, figuraSvg(p.clave, "chico"));
      }
      porClave.set(clave, li);
      li.dataset.i = String(i);
      const n = li.firstElementChild;
      if (n && n.textContent !== String(i + 1)) n.textContent = String(i + 1);
      if (renglones.children[i] !== li) renglones.insertBefore(li, renglones.children[i] ?? null);
      return li;
    });
    renglones.classList.toggle("mu-largos", nuevas.length > DE_A_POCO);
    const llegan = habia ? lis.filter((_, i) => !habia?.has(nuevas[i]?.nombre ?? "")) : [];
    llegan.slice(0, 24).forEach((li, i) => void animar(li, [{ opacity: 0, transform: "translateX(-26px)" }, { opacity: 1, transform: "none" }], 260, { delay: Math.min(500, i * 26) }));
    if (llegan.length === 1) llegan[0]?.scrollIntoView?.({ block: "nearest" });
    const cambio = habia !== null && habia.size !== nuevas.length;
    habia = new Set(nuevas.map((p) => p.nombre));
    for (const n of [numero, ventana.numero]) {
      n.textContent = String(nuevas.length);
      n.hidden = nuevas.length === 0;
      if (cambio) pum(n);
    }
    dibujarAlQueLlega();
  }

  function rotular(sePuede: boolean, n: number): void {
    for (const [b, clave] of [[pegar, "momOpPegar"], [conQr, "momConQr"], [archivo, "momDesdeLuma"]] as const) {
      const s = b.firstElementChild;
      if (s && s.textContent !== t(clave)) s.textContent = t(clave);
    }
    forma.hidden = !sePuede;
    pegar.disabled = archivo.disabled = !sePuede;
    // Con QR abre su ventana, si en este sitio hay alguna forma de sumarse sola.
    conQr.hidden = document.body.dataset.ensayo === "1";
    formas.classList.toggle("mu-dos", conQr.hidden);
    grande.hidden = n === 0 || document.getElementById("btn-sala") === null;
    nombrar(grande, t("momMostrarAria"));
    const abierto = seccion.classList.contains("mu-texto");
    nombrar(texto, tx(abierto ? "comoLista" : "comoTexto"));
    texto.setAttribute("aria-pressed", String(abierto));
    texto.dataset.ico = abierto ? "lista" : "lapiz";
  }

  /** El personaje de quien se está escribiendo, en vivo. */
  function dibujarAlQueLlega(): void {
    const v = nombre.value.trim().replace(/\s+/g, " ");
    campo.classList.toggle("mu-vacia", v === "");
    dibujar(dibujo, figuraSvg(v ? claveDeQuienLlega(v) : null, "chico"));
  }

  /** El cuadro de siempre, con todo el texto. */
  function verElTexto(si: boolean): void {
    seccion.classList.toggle("mu-texto", si);
    rotular(sePuedeCambiar(), personas.length);
    const ta = cuadro();
    if (!si || !ta) return;
    // Los nombres en columnas son un dibujo del mismo cuadro: tocarlo pone el cursor.
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(ta.value.length, ta.value.length);
  }

  /** Lo que llegó de una vez (pegado o un archivo) en el celular: la ventana se va sola y se ve a la gente entrar. */
  function llego(antes: number): void {
    clearTimeout(relojCierre);
    relojCierre = window.setTimeout(() => {
      if (personas.length < 2 || personas.length <= antes || !ventana.abierta() || document.querySelector(".modal-back")) return;
      const aviso = [...seccion.querySelectorAll<HTMLElement>("#csv-aviso, #lista-cuidado, #participaciones-aviso, #ya-ganaron")].some((a) => a.getClientRects().length > 0 && a.textContent?.trim());
      if (!aviso) void ventana.cerrar().then(op.alLlegar);
    }, 700);
  }

  /**
   * Suma lo que está escrito: una persona, o varias si las separó con comas, con Deshacer por si la coma era de un solo nombre. Lo
   * que no entra queda en el campo. Devuelve qué decir, o nada si no entró nadie.
   */
  function sumarLoEscrito(): string {
    const antes = cuadro()?.value ?? "";
    const { van, ya, quedan } = sumarPersonas(nombre.value.split(",").map((p) => p.trim().replace(/\s+/g, " ")).filter(Boolean));
    const n = van.length;
    if (!n) {
      if (quedan.length) sacudir(campo);
      else if (ya) {
        avisar(tx("yaEsta", { nombre: ya }));
        op.alTocar(ya);
      }
      return "";
    }
    vuelta = n > 1 ? { antes, quedo: cuadro()?.value ?? "" } : null;
    const hay = leerPersonas().length, dice = n > 1 ? llenar(t("momEntraron"), { n }) : `${van[0]}, ${hay === 1 ? t("momPersonaUna") : llenar(t("momPersonas"), { n: hay })}`;
    avisar(n > 1 ? dice : "", n > 1);
    if (n === 1) anunciar(dice);
    nombre.value = quedan.join(", ");
    dibujarAlQueLlega();
    return dice;
  }

  nombre.addEventListener("input", dibujarAlQueLlega, en);
  // Pegar una lista entera en el lugar de un nombre también vale.
  nombre.addEventListener("paste", (e) => {
    const pegado = e.clipboardData?.getData("text/plain") ?? "";
    if (!/[\n\t]/.test(pegado.trim())) return;
    e.preventDefault();
    const antes = personas.length;
    pegarTexto(pegado);
    llego(antes);
  }, en);
  forma.addEventListener("submit", (e) => {
    e.preventDefault();
    const entro = sumarLoEscrito();
    nombre.focus();
    // Ya estaba, o no es un nombre: queda marcado para escribir otro encima.
    if (!entro) nombre.select();
  }, en);
  pegar.addEventListener("click", () => {
    const antes = personas.length;
    const aMano = (): void => verElTexto(true);
    if (!navigator.clipboard?.readText) return aMano();
    navigator.clipboard.readText().then((s) => {
      if (!s.trim()) return aMano();
      pegarTexto(s);
      llego(antes);
    }, aMano);
  }, en);
  conQr.addEventListener("click", () => document.getElementById("momento-qr")?.click(), en);
  archivo.addEventListener("click", () => document.getElementById("momento-subir")?.click(), en);
  seccion.addEventListener("change", (e) => {
    if (e.target instanceof HTMLInputElement && e.target.type === "file") llego(personas.length);
  }, en);
  // Una ventana de las de siempre se cerró y su botón está escondido: el foco vuelve al que la abrió acá.
  let abrio: HTMLElement | null = null;
  formas.addEventListener("click", (e) => { abrio = (e.target as Element).closest("button"); }, { ...en, capture: true });
  seccion.addEventListener("close", (e) => {
    if (e.target === ventana.caja) return;
    queueMicrotask(() => {
      const foco = document.activeElement;
      if (abrio?.isConnected && (!foco || foco === document.body || foco.getClientRects().length === 0)) abrio.focus({ preventScroll: true });
    });
  }, { ...en, capture: true });

  texto.addEventListener("click", () => {
    const abrir = !seccion.classList.contains("mu-texto");
    verElTexto(abrir);
    if (!abrir) texto.focus({ preventScroll: true });
  }, en);
  grande.addEventListener("click", () => document.getElementById("btn-sala")?.click(), en);

  renglones.addEventListener("click", (e) => {
    const el = e.target as Element, li = el.closest<HTMLElement>("li"), p = personas[Number(li?.dataset.i)];
    if (!li || !p) return;
    if (!el.closest(".mu-fuera")) return op.alTocar(p.nombre);
    void animar(li, [{ transform: "none", opacity: 1 }, { transform: "translateX(60px)", opacity: 0 }], 150).then(() => {
      const i = Number(li.dataset.i);
      const antes = sacarPersona(p.nombre);
      if (antes === null) return;
      vuelta = { antes, quedo: cuadro()?.value ?? "" };
      avisar(llenar(t("momSacado"), { premio: p.dice }), true);
      // Con el teclado se sigue desde el mismo lugar.
      (renglones.children[Math.min(i, renglones.children.length - 1)]?.querySelector<HTMLElement>(".mu-fuera") ?? volver).focus({ preventScroll: true });
    });
  }, en);
  volver.addEventListener("click", () => {
    const ta = cuadro();
    if (!sePuedeCambiar()) return;
    cuidarLaVuelta();
    if (!vuelta || !ta) return;
    ta.value = vuelta.antes;
    vuelta = null;
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    avisar("");
    if (!conElDedo()) nombre.focus({ preventScroll: true });
  }, en);
  dibujarAlQueLlega();

  const lugar = document.createComment("mundo gente");
  seccion.before(lugar);
  return {
    ventana,
    pintar,
    sumarLoPendiente: sumarLoEscrito,
    llego,
    abrir() {
      if (enLaCompu()) {
        for (const b of formas.children) pum(b);
        nombre.focus({ preventScroll: true });
        return;
      }
      ventana.abrir();
    },
    ubicar() {
      const foco = document.activeElement;
      if (enLaCompu()) {
        void ventana.cerrar();
        if (seccion.parentElement !== lugar.parentElement) lugar.after(seccion);
      } else if (seccion.parentElement !== ventana.cuerpo) ventana.cuerpo.append(seccion);
      if (foco instanceof HTMLElement && seccion.contains(foco) && document.activeElement !== foco) foco.focus({ preventScroll: true });
    },
    soltar() {
      clearTimeout(relojCierre);
      fuera.abort();
      ojo?.disconnect();
      // Si la mesa ya se desarmó, su sección no vuelve.
      if (lugar.isConnected && seccion.isConnected) lugar.replaceWith(seccion);
      else lugar.remove();
      seccion.classList.remove("mu-texto");
      arriba.remove();
      renglones.remove();
      ventana.caja.remove();
    },
  };
}
