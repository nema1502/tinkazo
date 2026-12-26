import { getLang, t } from "../../i18n";
import { modesVisible } from "../../modos/bandera";
import { app } from "../../state";
import { claveDeQuienLlega, cuadro, esNombre, LARGO, leerPersonas, pegarTexto, sacarPersona, sePuedeCambiar, sumarPersonas, type Persona } from "./lista";
import { alIrse, animar, anunciar, boton, campoDe, conElDedo, decir, enLaCompu, lineaConVuelta, nodo, nombrar, pum, reponerLoEscrito, sacudir } from "./piezas";
import { aSuFigura, esRetrato, ponerPersona } from "./retratos";
import { llenar, tx } from "./textos";
import { crearVentana, yaSeToco, type Ventana } from "./ventana";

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
  /**
   * Lo que quedó escrito sin sumar, en el toque de Sortear: quien es alguien entra, y se devuelve qué decir arriba de la tecla (ese
   * toque todavía no sella). Lo que no es un nombre no frena a nadie: devuelve nada, no dice nada y se sortea.
   */
  antesDeSellar(): string;
  /** Había `antes` personas y pudo llegar gente de una vez: en el celular, si llegó, la ventana se va sola. */
  llego(antes: number): void;
  soltar(): void;
}

/** Con cuánta gente los dibujos de los renglones se hacen recién cuando el renglón se acerca. */
const DE_A_POCO = 60;
/** Cuánto se espera sin una letra más para decir que lo escrito es muy corto: todos los nombres empiezan con una sola. */
const PAUSA_MS = 1500;
/** Lo que mide cada persona en su renglón y en el campo (ventanas.css). */
const EN_EL_RENGLON = 46, EN_EL_CAMPO = 50;
/** Mientras se escribe se ve la figura de cada letra, y el retrato recién al parar: hacer uno por letra no sirve a nadie. */
const RETRATO_MS = 280;

export function montarGente(hoja: HTMLElement, seccion: HTMLElement, op: {
  alTocar: (nombre: string) => void;
  alLlegar: () => void;
  /** Otra manera de sacar a alguien, con su propio Deshacer. Dice si se ocupó. */
  sacar?: (nombre: string) => boolean;
  /** Qué decir del toque que falta, después de sumar lo que estaba escrito. */
  otraVez?: (entro: string) => string;
}): Gente {
  const fuera = new AbortController();
  const en = { signal: fuera.signal };
  let personas: readonly Persona[] = [];
  let habia: ReadonlySet<string> | null = null;
  let pintadas = "";
  /** El renglón de cada persona, por lo que muestra. */
  let porClave = new Map<string, HTMLLIElement>();
  /** La lista de antes de sacar a alguien o de sumar a varios, para volver, y cómo quedó. */
  let vuelta: { antes: string; quedo: string } | null = null;
  let relojCierre = 0, relojPausa = 0, relojRetrato = 0;
  /** Lo que dice la línea: lo que pasó, con su Deshacer, y por qué no entra lo que está escrito. */
  let paso = "", motivo = "";
  /** Por qué no entró lo último que se escribió, y lo que estaba escrito al decirlo. */
  let porQue = "", dicho = "";

  const ventana = crearVentana("mundo-gente", "gente", {
    conListo: true,
    vuelve: "mundo-cuantas",
    // Quien escribió un nombre y tocó Listo quiso sumarlo. Si no es un nombre, queda abierta con el porqué, y el toque que sigue la cierra.
    alSalir: () => {
      sumarLoEscrito();
      const seCierra = !porQue || dicho === nombre.value;
      dicho = nombre.value;
      return seCierra;
    },
    alAbrir: () => {
      dicho = "";
      pintarRenglones();
    },
  });
  hoja.append(ventana.caja);

  /* ------------------------------------------------------------------ lo de arriba */
  const cab = nodo("div", "mu-g-cab"), h2 = decir(nodo("h2"), "gente"), numero = nodo("span", "mu-num");
  h2.id = "mundo-gente-lado-t";
  numero.hidden = true;
  const grande = boton("mu-chip mu-solo", "sala", "mundo-gente-grande"), texto = boton("mu-chip mu-solo", "lapiz", "mundo-gente-texto");
  cab.append(h2, numero, texto, grande);

  const forma = nodo("form", "mu-escribe"), campo = nodo("label", "mu-campo"), dibujo = nodo("span", "mu-fig"), nombre = campoDe("mundo-nombre", "unNombre"), sumar = decir(boton("mu-boton mu-sumar", "mas"), "evnSumarBtn");
  dibujo.setAttribute("aria-hidden", "true");
  nombre.setAttribute("autocapitalize", "words");
  nombre.spellcheck = false;
  sumar.type = "submit";
  campo.append(dibujo, nombre);
  forma.append(campo, sumar);

  const formas = nodo("div", "mu-formas");
  const deForma = (id: string, ico: string): HTMLButtonElement => {
    const b = boton("mu-boton-2", ico, id);
    b.append(nodo("span"));
    return b;
  };
  const pegar = deForma("mundo-pegar", "pegar"), conQr = deForma("mundo-con-qr", "qr"), archivo = deForma("mundo-archivo", "evento"), varias = deForma("mundo-varias", "veces"), mia = deForma("mundo-mi-lista", "lista"), cerrada = deForma("mundo-lista-cerrada", "candado");
  formas.append(pegar, conQr, archivo, varias, mia, cerrada);
  const { linea, volver, avisar } = lineaConVuelta("mundo-gente-deshacer");
  const arriba = nodo("div", "mu-g-arriba");
  arriba.append(cab, forma, formas, linea);
  /** Con la lista sellada se tocó Lista cerrada: la línea dice por qué no se puede cambiar, y cuándo sí. */
  let porque = false;
  seccion.prepend(arriba);
  function pintarLinea(): void {
    avisar([motivo ? paso.replace(/[^.]$/, "$&.") : paso, motivo].filter(Boolean).join(" "), vuelta !== null);
  }

  const renglones = nodo("ol", "mu-renglones");
  renglones.id = "mundo-renglones";
  decir(renglones, "gente", "aria");
  // Las flechas son del teclado: con el dedo, el lector pasa deslizando.
  if (!conElDedo()) {
    const pista = decir(nodo("p"), "flechas");
    pista.id = "mundo-gente-flechas";
    pista.hidden = true;
    arriba.append(pista);
    renglones.setAttribute("aria-describedby", pista.id);
  }
  seccion.append(renglones);

  /** Los dibujos de una lista larga se hacen cuando su renglón está por verse. */
  const ojo = typeof IntersectionObserver === "function"
    ? new IntersectionObserver((vistos) => {
        for (const v of vistos) {
          if (!(v.target instanceof HTMLElement)) continue;
          if (v.isIntersecting) figurar(v.target);
          // Lejos de la vista queda la sombra: con 2.000 personas, un lienzo por cada una es más memoria de la que tiene un celular.
          else aSuFigura(v.target.children[1] as HTMLElement);
        }
      }, { rootMargin: "300px" })
    : null;
  function figurar(li: HTMLElement): void {
    const p = personas[Number(li.dataset.i)];
    if (p && !esRetrato(li.children[1] ?? null)) ponerPersona(li.children[1] as HTMLElement, p.clave, { lado: EN_EL_RENGLON });
  }

  /** Los de sacar a alguien son una sola parada del Tab, y entre ellos se pasa con las flechas: con 180 personas la tecla quedaba a 180 toques. */
  let parada: HTMLElement | null = null;
  function parar(b: HTMLElement | null): void {
    if (b === parada) return;
    if (parada) parada.tabIndex = -1;
    parada = b;
    if (b) b.tabIndex = 0;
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
      b.tabIndex = -1;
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
    paso = "";
    pintarLinea();
    if (suyo && !conElDedo()) nombre.focus({ preventScroll: true });
  }

  function pintar(nuevas: readonly Persona[]): void {
    cuidarLaVuelta();
    const otra = nuevas !== personas;
    personas = nuevas;
    rotular(sePuedeCambiar(), nuevas.length);
    pintarRenglones();
    if (!otra) return;
    const cambio = habia !== null && habia.size !== nuevas.length;
    habia = new Set(nuevas.map((p) => p.nombre));
    for (const n of [numero, ventana.numero]) {
      n.textContent = String(nuevas.length);
      n.hidden = nuevas.length === 0;
      if (cambio) pum(n);
    }
    dibujarAlQueLlega();
  }

  /** Los renglones. En el celular, los de una lista larga se arman recién al abrir la ventana: cerrada no los ve nadie. */
  function pintarRenglones(): void {
    const nuevas = personas, sePuede = sePuedeCambiar();
    if (nuevas.length > DE_A_POCO && !enLaCompu() && !ventana.abierta()) return;
    const comun = `${sePuede}|${getLang()}|`, claves = nuevas.map((p) => `${comun}${p.nombre}|${p.dice}|${p.veces}|${p.clave}`), ahora = claves.join("\n");
    if (ahora === pintadas) return;
    pintadas = ahora;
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
        else ponerPersona(li.children[1] as HTMLElement, p.clave, { lado: EN_EL_RENGLON });
      }
      porClave.set(clave, li);
      li.dataset.i = String(i);
      const n = li.firstElementChild;
      if (n && n.textContent !== String(i + 1)) n.textContent = String(i + 1);
      if (renglones.children[i] !== li) renglones.insertBefore(li, renglones.children[i] ?? null);
      return li;
    });
    if (!renglones.contains(parada)) parar(renglones.querySelector<HTMLElement>(".mu-fuera"));
    renglones.classList.toggle("mu-largos", nuevas.length > DE_A_POCO);
    const llegan = habia ? lis.filter((_, i) => !habia?.has(nuevas[i]?.nombre ?? "")) : [];
    llegan.slice(0, 24).forEach((li, i) => void animar(li, [{ opacity: 0, transform: "translateX(-26px)" }, { opacity: 1, transform: "none" }], 260, { delay: Math.min(500, i * 26) }));
    if (llegan.length === 1) llegan[0]?.scrollIntoView?.({ block: "nearest" });
  }

  function rotular(sePuede: boolean, n: number): void {
    for (const [b, clave] of [[pegar, "momOpPegar"], [conQr, "momConQr"], [archivo, "momDesdeLuma"], [varias, "varias"], [mia, "ensFinCta"], [cerrada, "p2"]] as const) {
      const s = b.firstElementChild;
      if (s && s.textContent !== tx(clave)) s.textContent = tx(clave);
    }
    forma.hidden = !sePuede;
    pegar.disabled = archivo.disabled = !sePuede;
    // La lista del ejemplo no se toca: en vez de sumar gente o editarla se ofrece sortear con la propia, hasta que se sella.
    const ejemplo = document.body.dataset.ensayo === "1";
    pegar.hidden = conQr.hidden = archivo.hidden = texto.hidden = ejemplo;
    mia.hidden = !ejemplo || !!app.frozen;
    // Con `remove`, sacar una clase que no está igual avisa que cambió: el mundo lo oía, se pintaba de nuevo y no paraba más.
    if (ejemplo) seccion.classList.toggle("mu-texto", false);
    // Que alguien juegue varias veces se cambia donde está la gente. Su ventana la abre el cuadro de siempre, que acá no se ve.
    const deSiempre = document.getElementById("btn-varias") as HTMLButtonElement | null;
    varias.hidden = ejemplo || !modesVisible() || !deSiempre || deSiempre.hidden || deSiempre.disabled;
    // Dos o cuatro, de a dos por fila. Tres, en una.
    formas.classList.toggle("mu-dos", conQr.hidden === varias.hidden);
    // Sellada va Lista cerrada (`p2`), que dice por qué no se cambia. Mostrarla en grande a la sala sigue en la esquina.
    const sinNadie = !n || !document.getElementById("btn-sala"), sellada = !!app.frozen;
    grande.hidden = sinNadie;
    cerrada.hidden = sinNadie || !sellada;
    // Lo que se dijo armando la lista ya no vale, ni su Deshacer. Con el sorteo hecho, por qué está cerrada tampoco.
    if (sellada || porque) avisar((porque &&= sellada && !app.drawn) ? t("momPorQueCerrada") : "");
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
    const suya = v ? claveDeQuienLlega(v) : null;
    clearTimeout(relojRetrato);
    ponerPersona(dibujo, suya, { lado: EN_EL_CAMPO }, false);
    if (suya) relojRetrato = window.setTimeout(() => ponerPersona(dibujo, suya, { lado: EN_EL_CAMPO }), RETRATO_MS);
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
      const n = personas.length - antes;
      // Quien ya está escribiendo a otra persona sigue en lo suyo.
      if (personas.length < 2 || n <= 0 || nombre.value.trim() || !ventana.abierta() || document.querySelector(".modal-back, .ent-velo")) return;
      const aviso = [...seccion.querySelectorAll<HTMLElement>("#csv-aviso, #lista-nueva, #lista-cuidado, #participaciones-aviso, #ya-ganaron")].some((a) => a.getClientRects().length > 0 && a.textContent?.trim());
      if (aviso) return;
      void ventana.cerrar().then(() => {
        anunciar(n > 1 ? llenar(t("momEntraron"), { n }) : (personas[personas.length - 1]?.dice ?? ""));
        op.alLlegar();
      });
    }, 700);
  }

  const loEscrito = (): string[] => nombre.value.split(",").map((p) => p.trim().replace(/\s+/g, " ")).filter(Boolean);
  /** Por qué no entra algo de lo escrito, o nada. */
  function porQueNo(partes: readonly string[]): string {
    const no = partes.find((p) => !esNombre(p));
    return no ? tx(no.length > LARGO ? "largo" : "corto") : "";
  }

  /**
   * Suma lo que está escrito: una persona, o varias si las separó con comas, con Deshacer por si la coma era de un solo nombre. Lo
   * que no entra queda en el campo, y se dice por qué. Devuelve qué decir de los que entraron, o nada si no entró nadie. `alSortear`:
   * si no entra nadie, el toque sigue y no se dice nada.
   */
  function sumarLoEscrito(alSortear = false): string {
    const antes = cuadro()?.value ?? "";
    const { van, ya, quedan } = sumarPersonas(loEscrito());
    const n = van.length;
    porQue = sePuedeCambiar() ? porQueNo(quedan) : "";
    if (!n) {
      if (alSortear) return "";
      clearTimeout(relojPausa);
      if (porQue || ya) {
        motivo = porQue || tx("yaEsta", { nombre: ya });
        pintarLinea();
      }
      if (porQue) sacudir(campo);
      else if (ya) op.alTocar(ya);
      return "";
    }
    clearTimeout(relojPausa);
    vuelta = n > 1 ? { antes, quedo: cuadro()?.value ?? "" } : null;
    const hay = leerPersonas().length, dice = n > 1 ? llenar(t("momEntraron"), { n }) : `${van[0]}, ${hay === 1 ? t("momPersonaUna") : llenar(t("momPersonas"), { n: hay })}`;
    paso = n > 1 ? dice : "";
    motivo = porQue;
    pintarLinea();
    if (n === 1) anunciar(dice);
    nombre.value = quedan.join(", ");
    dibujarAlQueLlega();
    return dice;
  }

  const guardar = reponerLoEscrito(nombre);
  alIrse(() => guardar(), en);
  /** Lo que no va a entrar se avisa mientras se escribe, y no en el toque de Sortear: lo muy largo ya, y lo muy corto en la pausa. */
  function revisarLoEscrito(): void {
    clearTimeout(relojPausa);
    const dice = porQueNo(loEscrito()), corto = dice === tx("corto"), ahora = corto ? "" : dice;
    if (motivo !== ahora) {
      motivo = ahora;
      pintarLinea();
    }
    if (corto) relojPausa = window.setTimeout(() => {
      if (yaSeToco()) return;
      motivo = dice;
      pintarLinea();
    }, PAUSA_MS);
  }
  nombre.addEventListener("input", () => {
    dibujarAlQueLlega();
    revisarLoEscrito();
  }, en);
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
  // Cada uno toca el de siempre. El de mi lista es el botón del final del ejemplo: sale de él y vuelve la lista de antes.
  for (const [b, id] of [[conQr, "momento-qr"], [archivo, "momento-subir"], [varias, "btn-varias"], [mia, "ens-mio"], [grande, "btn-sala"]] as const) b.addEventListener("click", () => document.getElementById(id)?.click(), en);
  // Lista cerrada muestra a la gente, que está debajo, y dice por qué ya no se cambia. Con el sorteo hecho, la abre en grande.
  cerrada.addEventListener("click", () => {
    if (app.drawn) return grande.click();
    verElTexto(false);
    porque = true;
    rotular(false, personas.length);
    linea.scrollIntoView?.({ block: "nearest" });
  }, en);
  seccion.addEventListener("change", (e) => {
    if (e.target instanceof HTMLInputElement && e.target.type === "file") llego(personas.length);
  }, en);
  // Una ventana de las de siempre se cerró y su botón está escondido: el foco vuelve al que la abrió acá.
  let abrio: HTMLElement | null = null;
  formas.addEventListener("click", (e) => { abrio = (e.target as Element).closest("button"); }, { ...en, capture: true });
  seccion.addEventListener("close", ({ target }) => {
    if (target === ventana.caja) return;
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

  renglones.addEventListener("click", (e) => {
    const el = e.target as Element, li = el.closest<HTMLElement>("li"), p = personas[Number(li?.dataset.i)];
    if (!li || !p) return;
    if (!el.closest(".mu-fuera")) return op.alTocar(p.nombre);
    // Ya se está yendo: el segundo toque de un doble toque no es para nadie más.
    if (li.dataset.sale) return;
    li.dataset.sale = "1";
    void animar(li, [{ transform: "none", opacity: 1 }, { transform: "translateX(60px)", opacity: 0 }], 150).then(() => {
      const i = Number(li.dataset.i);
      const deOtro = op.sacar?.(p.nombre) === true, antes = deOtro ? "" : sacarPersona(p.nombre);
      if (antes === null) {
        delete li.dataset.sale;
        return;
      }
      vuelta = deOtro ? null : { antes, quedo: cuadro()?.value ?? "" };
      paso = deOtro ? "" : llenar(t("momSacado"), { premio: p.dice });
      pintarLinea();
      // Con el teclado se sigue desde el mismo lugar, ya con la lista de ahora: el renglón que se va no puede quedarse con el foco.
      pintar(leerPersonas());
      (renglones.children[Math.min(i, renglones.children.length - 1)]?.querySelector<HTMLElement>(".mu-fuera") ?? volver).focus({ preventScroll: true });
    });
  }, en);
  renglones.addEventListener("focusin", (e) => parar((e.target as Element).closest<HTMLElement>(".mu-fuera")), en);
  renglones.addEventListener("keydown", (e) => {
    const b = (e.target as Element).closest<HTMLElement>(".mu-fuera"), i = Number(b?.closest("li")?.dataset.i);
    if (!b || e.altKey || e.ctrlKey || e.metaKey) return;
    const saca = e.key === "Delete" || e.key === "Backspace";
    if (saca || (e.repeat && e.key === "Enter")) {
      e.preventDefault();
      // La tecla que queda apretada saca a uno solo: el foco ya pasó al renglón que sigue.
      return e.repeat ? undefined : b.click();
    }
    const a = ({ ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: renglones.children.length - 1 } as Record<string, number | undefined>)[e.key];
    if (a === undefined) return;
    e.preventDefault();
    renglones.children[a]?.querySelector<HTMLElement>(".mu-fuera")?.focus();
  }, en);
  volver.addEventListener("click", () => {
    const ta = cuadro();
    if (!sePuedeCambiar()) return;
    cuidarLaVuelta();
    if (!vuelta || !ta) return;
    ta.value = vuelta.antes;
    vuelta = null;
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    paso = "";
    pintarLinea();
    if (!conElDedo()) nombre.focus({ preventScroll: true });
  }, en);
  dibujarAlQueLlega();
  revisarLoEscrito();

  const lugar = document.createComment("mundo gente");
  seccion.before(lugar);
  return {
    ventana,
    pintar,
    antesDeSellar() {
      const entro = sumarLoEscrito(true);
      const dice = `${entro}. ${porQue}`.trim();
      return entro && (op.otraVez?.(dice) ?? tx("otraVez", { entro: dice }));
    },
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
      // Una ventana abierta desde acá se mudaba con la sección y quedaba cortada: al girar el aparato se cierra. La de participaciones se
      // cierra con su Listo: si no, su botón la cree abierta y el toque siguiente no hace nada.
      for (const d of seccion.querySelectorAll<HTMLDialogElement>("dialog[open]")) {
        d.querySelector<HTMLElement>("#btn-varias-listo")?.click();
        if (d.open) d.close();
      }
      const foco = document.activeElement;
      if (enLaCompu()) {
        void ventana.cerrar();
        if (seccion.parentElement !== lugar.parentElement) lugar.after(seccion);
      } else if (seccion.parentElement !== ventana.cuerpo) ventana.cuerpo.append(seccion);
      if (foco instanceof HTMLElement && seccion.contains(foco) && document.activeElement !== foco) foco.focus({ preventScroll: true });
    },
    soltar() {
      clearTimeout(relojCierre);
      clearTimeout(relojPausa);
      clearTimeout(relojRetrato);
      guardar();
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
