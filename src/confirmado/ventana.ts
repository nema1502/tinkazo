/**
 * La ventana de verificar la cuenta (#849), de Qué se abre a la fiesta, con cada no. Es una sola, y sus pantallas cambian
 * adentro: el foco pasa a la ventana en cada cambio, y así el lector dice el título nuevo. Con Tu cuenta abierta la tapa, y al cerrarse
 * vuelve a donde estaba.
 *
 * Nunca se abre en pleno sorteo: quien la abre sola pasa por `cuandoSePueda`, y cada toque mira `enElSorteo`.
 */
import "./tarjeta.css";
import "./confirmado.css";
import { sinGrabar } from "../ensayo-modo";
import { enNavegadorDeApp } from "../navegador";
import { clave } from "../personajes/clave";
import { app } from "../state";
import { abrirDialogo, copiar, type Dialogo } from "../ui/dialogo";
import { adorno, aMedioTejer, boton, cuadro, foto, h, papelito, persona, pin, telar, tilde, vinilo } from "./dibujos";
import { alAbrirElJuego } from "./enganche";
import { esFinal, loQueSigue, type EnLosDos, PAGINA_DE_DIDIT, pantallaDe, seSigueDeAhi, type CampoDelNombre, type Dia, type FallaDelNombre, type Freno, type Manera, type Pantalla, type Respuesta, type Visto } from "./estado";
import { losQueSeAbren } from "./juegos";
import { decirAhoraNo, faltaEntrar, marcar, marcasDe, yaSeVio } from "./marcas";
import { laPagina } from "./pagina";
import { anotar, AVISO, cuandoSePueda, deEsteAparato, enCompu, enElSorteo, loUltimo, preguntar, seguir, seSigue } from "./seguir";
import { abrir, anular, borrar, mostrar, type Quien } from "./servicio";
import { deLosDos, fecha, idioma, partesDe } from "./textos";
import { tv as tx, type ClaveDeLaVentana as Clave } from "./textos-ventana";

/** Qué versión de la casilla se aceptó. Si ese texto cambia, cambia, y el servicio la tiene que conocer antes. */
export const TEXTO_ACEPTADO = "verificar-2026-12-24";
/** Cuánto se mira si ya está antes de decir que hay que esperar. */
export const SI_YA_ESTA_MS = 6_000;
/** Irse a la página de Didit. Aparte, para las pruebas. */
export const viaje = { a: (url: string): void => location.assign(url) };

interface Vista {
  titulo: string;
  cuerpo: (Node | null)[];
  pie: (Node | null)[];
  /** El título va adentro, debajo del dibujo. */
  dice?: string;
  clase?: string;
}

interface Ventana {
  persona: string | null;
  cual: () => Pantalla;
  ir: (p: Pantalla, con?: ConQue) => void;
  cerrar: () => void;
}
let abierta: Ventana | null = null;
export const hayVentana = (): boolean => abierta !== null;
/** Lo que se está mirando, o null con la ventana cerrada. */
export const pantallaAbierta = (): Pantalla | null => abierta?.cual() ?? null;
export const cerrarLaVentana = (): void => abierta?.cerrar();

/** Espera el resultado con la ventana abierta o cerrada. Cerrada, se abre sola cuando la persona no está haciendo nada. */
export function esperarElResultado(q: Quien): void {
  seguir(q, () => void (hayVentana() || abrirSolo(q)));
}

/** Lo que no es una noticia: lo que quedó a la mitad, lo que ya eligió en otro aparato o volver a invitarla. Está en Tu cuenta. */
const NO_SE_ABREN_SOLAS: readonly Pantalla[] = ["que", "lleno", "hoy", "mitad", "mostrar"];
/** Abre el resultado sin que nadie lo pida: con la persona libre, y nunca a quien dijo Ahora no. */
export function abrirSolo(q: Quien): void {
  cuandoSePueda(() => {
    const v = loUltimo(q.persona);
    if (!v || marcasDe(q.persona).ahoraNo) return;
    if (!NO_SE_ABREN_SOLAS.includes(pantallaDe(v, deEsteAparato(q.persona)))) abrirLoQueToca(q);
    else if (esFinal(v)) yaSeVio(q.persona);
  });
}

/** Hay un resultado a la vista, que se cierra al irse. El de la demostración no es de nadie. */
const seCierraUnResultado = (): boolean => app.frozen !== null && !sinGrabar();
const enApp = (): boolean => enNavegadorDeApp(navigator.userAgent);

/** Se va a la página de Didit. Su lista vuelve con la persona (`guardar`), y Ahora no ya no vale: cambió de idea. */
function irse(q: Quien, url: string): void {
  marcar(q.persona, { fue: Date.now(), a: location.hash, volvio: undefined, ahoraNo: undefined, avisado: undefined });
  laPagina()?.guardar();
  viaje.a(url);
}

/** Quedó una abierta que venció: seguir es abrir otra en su lugar. */
const vencio = (v: Visto | null): boolean => v !== null && loQueSigue(v)?.estado === "esperando" && !seSigueDeAhi(v);

/** Sigue con la que quedó abierta. Si ya no hay ninguna, o su enlace venció, empieza de nuevo. */
export function continuar(q: Quien): void {
  if (enElSorteo()) return;
  const v = loUltimo(q.persona), s = v && loQueSigue(v);
  if (s?.estado !== "esperando" || !s.enlace || vencio(v)) abrirVentana(q, "que");
  else if (enApp()) abrirVentana(q, "enapp");
  // Con un resultado a la vista, primero se le dice que se cierra.
  else if (seCierraUnResultado() && pantallaAbierta() !== "mitad") abrirVentana(q, "mitad");
  else irse(q, s.enlace);
}

/** Abre la pantalla que va con lo último que se supo. */
export function abrirLoQueToca(q: Quien): void {
  const v = loUltimo(q.persona);
  if (v) abrirVentana(q, pantallaDe(v, deEsteAparato(q.persona)));
}

/** Lo que trae quien la abre. `revision`: el número con que volvió. `otraVez`: lo que repite Probar de nuevo. */
export interface ConQue {
  revision?: string;
  red?: Quien["red"];
  otraVez?: () => Promise<void>;
}

export function abrirVentana(q: Quien | null, primera: Pantalla, o: ConQue = {}): void {
  if (enElSorteo()) return;
  if (abierta) {
    if (abierta.persona === (q?.persona ?? null)) return abierta.ir(primera, o);
    abierta.cerrar();
  }
  const red = q?.red ?? o.red ?? "mainnet", de = clave(q?.nombre || q?.persona || "");
  const [primero = "", ...resto] = (q?.nombre ?? "").trim().split(/\s+/);
  const escrito: Record<CampoDelNombre, string> = { nombre: primero, apellido: resto.join(" ") };
  let actual: Pantalla = primera, falla: { campo: CampoDelNombre; que: FallaDelNombre } | null = null;
  let freno: { que: Freno; texto: EnLosDos | null; enlace?: string | null } | null = null, lleno: { abreEl: Dia | null; enlace: string | null } | null = null;
  let deNuevo = false, repetir = o.otraVez ?? (async (): Promise<void> => undefined), reloj: ReturnType<typeof setTimeout> | undefined, viva = true;
  let revision = o.revision, como: Manera = "completo", soltarElMomento: (() => void) | null = null;

  /* ---------------------------------------------------------------- la ventana */
  const tapadas = [...document.querySelectorAll<HTMLElement>(".modal-back:not([inert])")];
  const dlg: Dialogo = abrirDialogo({
    titulo: "",
    onCerrar: () => {
      // Cerró un error después de sacar las fotos: el resultado se sigue esperando.
      if (q && ["sinred", "nosalio"].includes(actual) && yaVolvio()) esperarElResultado(q);
      viva = false;
      abierta = null;
      clearTimeout(reloj);
      soltarElMomento?.();
      document.removeEventListener(AVISO, alSaber);
      removeEventListener("pageshow", alVolverAtras);
      for (const x of tapadas) {
        x.removeAttribute("inert");
        x.classList.remove("cf-tapada");
      }
      // Lo que se tocó pudo cambiar mientras tanto: el foco queda en la ventana que vuelve.
      queueMicrotask(() => {
        if (document.activeElement === document.body) tapadas.at(-1)?.querySelector<HTMLElement>(".modal-card")?.focus({ preventScroll: true });
      });
    },
  });
  const { card, cuerpo, pie } = dlg, titulo = card.querySelector<HTMLElement>(".dlg-h") as HTMLElement;
  card.parentElement?.classList.add("cf-atras");
  for (const x of tapadas) {
    x.setAttribute("inert", "");
    x.classList.add("cf-tapada");
  }
  abierta = { persona: q?.persona ?? null, cual: () => actual, ir, cerrar: dlg.cerrar };

  function pintar(v: Vista): void {
    card.className = `modal-card acct-card dlg-card cf ${v.clase ?? ""}${v.dice === undefined ? "" : " cf-aviso"}`;
    card.dataset.pantalla = actual;
    titulo.textContent = v.titulo;
    const dice = v.dice === undefined ? null : h("div", "cf-dice");
    if (dice) {
      const grande = h("p", "cf-t", v.titulo), p = h("p", "", v.dice ?? "");
      // El título ya lo dice la ventana: acá es para quien la mira.
      grande.setAttribute("aria-hidden", "true");
      p.id = "cf-dice";
      dice.append(grande, p);
    }
    card.toggleAttribute("aria-describedby", dice !== null);
    if (dice) card.setAttribute("aria-describedby", "cf-dice");
    cuerpo.replaceChildren(...[...v.cuerpo, dice].filter((x): x is HTMLElement => x !== null));
    pie.replaceChildren(...v.pie.filter((x): x is Node => x !== null));
    cuerpo.scrollTop = 0;
    card.focus({ preventScroll: true });
  }

  /** Un botón que le pide algo al servicio: dice que está trabajando, y otro toque no lo pide dos veces. */
  let trabajando = false;
  async function trabajar(b: HTMLButtonElement, hacer: () => Promise<void>): Promise<void> {
    if (trabajando) return;
    trabajando = true;
    b.setAttribute("aria-busy", "true");
    try {
      await hacer();
    } finally {
      trabajando = false;
      b.removeAttribute("aria-busy");
    }
  }

  const tecla = (que: Clave, hacer: (b: HTMLButtonElement) => void): HTMLButtonElement => boton("cf-tecla", tx(que), hacer);
  const chata = (que: Clave, hacer: (b: HTMLButtonElement) => void): HTMLButtonElement => boton("cf-chata", tx(que), hacer);
  const suelto = (que: Clave, hacer: (b: HTMLButtonElement) => void): HTMLButtonElement => boton("cf-suelto", tx(que), hacer);
  const ahoraNo = (): HTMLButtonElement =>
    suelto("no", () => {
      if (q) decirAhoraNo(q.persona);
      dlg.cerrar();
      document.dispatchEvent(new Event(AVISO));
    });
  /** Ya sacó las fotos: lo que falta es el resultado, y Ahora no lo dejaría de esperar. */
  const yaVolvio = (): boolean => q !== null && marcasDe(q.persona).volvio === true;
  const igual = (): HTMLElement => h("p", "cf-igual", tx("igual"));
  const cerrar = (): void => dlg.cerrar();

  /* ---------------------------------------------------------------- lo que contesta el servicio */
  function tratar(r: Respuesta, otraVez: () => Promise<void>): void {
    if (!viva) return;
    if (q) anotar(q, r);
    repetir = otraVez;
    if (r.tipo === "visto") return q ? ir(pantallaDe(r.visto, deEsteAparato(q.persona))) : cerrar();
    if (r.tipo === "nombre") {
      falla = r;
      return ir("nombre");
    }
    if (r.tipo === "freno") freno = r;
    if (r.tipo === "lleno") lleno = r;
    if (r.tipo === "ya-esta") return void (q && preguntar(q).then((x) => tratar(x.tipo === "ya-esta" ? { tipo: "fallo" } : x, otraVez)));
    if (r.tipo === "apagado") return cerrar();
    ir(({ freno: "hoy", lleno: "lleno", "otra-cuenta": "otracuenta", sesion: "entrar", anulada: "anulada", "sin-red": "sinred", fallo: "nosalio" } as const)[r.tipo]);
  }

  async function empezarLaRevision(): Promise<void> {
    if (!q) return;
    falla = null;
    const vuelta = laPagina() ? location.pathname : "/";
    const r = await abrir(q, { nombre: escrito.nombre.trim(), apellido: escrito.apellido.trim(), idioma: idioma(), vuelta, texto: TEXTO_ACEPTADO, ...(deNuevo || vencio(loUltimo(q.persona)) ? { deNuevo: true } : {}) });
    if (!viva) return;
    const s = r.tipo === "visto" ? loQueSigue(r.visto) : null;
    if (s?.estado === "esperando") {
      anotar(q, r);
      // Sin un enlace que sirva no hay adónde ir.
      return s.enlace ? irse(q, s.enlace) : tratar({ tipo: "fallo" }, empezarLaRevision);
    }
    tratar(r, empezarLaRevision);
  }

  /** Volvió con el botón de atrás del navegador, y la página es la misma de antes: el toque de Seguir quedó a medias. */
  function alVolverAtras(e: PageTransitionEvent): void {
    if (!e.persisted || !q) return;
    void preguntar(q).then((r) => tratar(r, async () => tratar(await preguntar(q), repetir)));
  }

  function alSaber(): void {
    const v = q && loUltimo(q.persona);
    if (!v || !q || !["vuelta", "espera", "compuespera", "volver"].includes(actual)) return;
    const toca = pantallaDe(v, deEsteAparato(q.persona));
    if (toca !== actual && (esFinal(v) || toca === "volver" || (actual === "compuespera" && toca === "mitad"))) ir(toca);
  }

  /* ---------------------------------------------------------------- las pantallas */
  function elNombre(mal: boolean): Vista {
    const ojo = h("p", "cf-ojo", falla ? tx(falla.que === "falta" ? "falta" : falla.que === "largo" ? "largo" : "letras") : mal ? tx("nomp") : "");
    ojo.id = "cf-ojo";
    ojo.setAttribute("role", "status");
    const seguirConEsto = tecla(mal ? "otra" : "seguir", (b) => {
      const vacio = (["nombre", "apellido"] as const).find((c) => !escrito[c].trim());
      if (vacio) return marcarElCampo(vacio, "falta");
      void trabajar(b, empezarLaRevision);
    });
    const campos = {} as Record<CampoDelNombre, HTMLInputElement>;
    const campo = (c: CampoDelNombre, dice: Clave, completa: AutoFill): HTMLElement => {
      const i = (campos[c] = h("input"));
      Object.assign(i, { id: `cf-${c}`, type: "text", value: escrito[c], autocomplete: completa, spellcheck: false, maxLength: 80 });
      i.setAttribute("autocapitalize", "words");
      if (falla?.campo === c || (mal && !falla)) i.setAttribute("aria-invalid", "true");
      if (ojo.textContent) i.setAttribute("aria-describedby", "cf-ojo");
      i.addEventListener("input", () => {
        escrito[c] = i.value;
        i.removeAttribute("aria-invalid");
      });
      i.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" || e.isComposing) return;
        e.preventDefault();
        if (c === "nombre") campos.apellido.focus();
        else pie.querySelector<HTMLElement>(".cf-tecla")?.click();
      });
      const l = h("label", "", tx(dice));
      l.htmlFor = i.id;
      return h("div", "", l, i);
    };
    function marcarElCampo(c: CampoDelNombre, que: FallaDelNombre): void {
      falla = { campo: c, que };
      ojo.textContent = tx("falta");
      campos[c].setAttribute("aria-invalid", "true");
      campos[c].setAttribute("aria-describedby", "cf-ojo");
      campos[c].focus();
    }
    const adonde = h("p", "cf-adonde", vinilo("/iconos/celular.webp"));
    const [va = "", despues = ""] = tx("didit").split("{d}"), avisa = q && loUltimo(q.persona)?.antes;
    // Lo que conviene saber antes de ir, con las palabras del servicio. En la compu, donde es fácil cambiar de aparato, va siempre.
    // Al corregir el nombre eso ya se leyó. Que se va a otra página, y que se cierra un resultado, se dice siempre.
    const antes = mal ? "" : avisa ? deLosDos(avisa) : enCompu() ? tx("juntos") : "";
    adonde.append(h("span", "", va, h("b", "", PAGINA_DE_DIDIT), despues, ...[antes, seCierraUnResultado() ? tx("seCierra") : ""].filter(Boolean).map((x) => h("span", "cf-antes", x))));
    return {
      titulo: tx(mal ? "nomt" : "nom"),
      clase: "cf-nombre",
      cuerpo: [h("div", "cf-hojita", aMedioTejer(), h("div", "cf-campos", campo("nombre", "nomN", "given-name"), campo("apellido", "nomA", "family-name"))), ojo, adonde],
      pie: [seguirConEsto, ahoraNo(), mal && !seCierraUnResultado() ? igual() : null],
    };
  }

  function queSeAbre(): Vista {
    const juegos = losQueSeAbren(), renglon = (dibujo: Node, a: Clave, b: Clave): HTMLElement => h("li", "", dibujo, h("div", "", h("b", "", tx(a)), h("span", "", tx(b))));
    const acepta = h("input"), dice = h("span", "", tx("acepto")), casilla = h("label", "cf-casilla", acepta, tilde(), dice);
    const empezar = tecla("empezar", () => {
      if (acepta.checked) return ir("nombre");
      // Con un toque el foco no se ve: la casilla que falta se marca.
      casilla.classList.add("cf-falta");
      acepta.focus();
    });
    acepta.type = "checkbox";
    dice.id = "cf-acepto";
    empezar.setAttribute("aria-disabled", "true");
    empezar.setAttribute("aria-describedby", dice.id);
    acepta.addEventListener("change", () => {
      casilla.classList.remove("cf-falta");
      empezar.setAttribute("aria-disabled", String(!acepta.checked));
    });
    const dibujo = adorno("cf-abre", ...(juegos.length ? [h("div", `cf-par${juegos.length === 1 ? " cf-una" : ""}`, ...juegos.map((j) => h("span", "cf-carrera", foto(j.tarjeta), h("b", "", j.nombre[idioma()]))))] : []), h("div", "cf-flota", pin()));
    return {
      titulo: tx("t"),
      clase: juegos.length ? "cf-que" : "cf-que cf-sin-juegos",
      cuerpo: [dibujo, h("ul", "cf-tres", renglon(vinilo("/cosas/lista.webp"), "n1", "n1p"), renglon(vinilo("/premios/camara.webp"), "n2", "n2p"), renglon(vinilo("/iconos/candado.webp"), "n3", "n3p"))],
      pie: [casilla, empezar, ahoraNo()],
    };
  }

  function comoSeVe(): Vista {
    const v = q && loUltimo(q.persona), l = v?.estado === "lista" ? v : null, nombres: Record<Manera, string> = { completo: l?.nombre ?? "", corto: l?.corto ?? "", nada: tx("nada") };
    como = l?.mostrar ?? "completo";
    const muestra = h("div", "cf-muestra"), pinta = (): void =>
      muestra.replaceChildren(como === "nada" ? h("p", "cf-vacio", tx("nadap")) : h("div", "cf-conf", pin(), h("div", "", h("small", "", tx("quien")), h("b", "", tx("verificada").replace("{n}", () => nombres[como])))));
    pinta();
    const grupo = h("div", "cf-opciones", ...(["completo", "corto", "nada"] as const).map((m) => {
      const i = h("input");
      Object.assign(i, { type: "radio", name: "cf-como", value: m, checked: m === como });
      i.addEventListener("change", () => {
        como = m;
        pinta();
      });
      return h("label", "", i, h("i"), h("span", "", nombres[m]));
    }));
    grupo.setAttribute("role", "radiogroup");
    grupo.setAttribute("aria-label", tx("como"));
    return { titulo: tx("como"), clase: "cf-como", cuerpo: [muestra, grupo], pie: [tecla("bien", (b) => void trabajar(b, guardarComoSeVe)), suelto("borrar", () => ir("borrar"))] };
  }
  async function guardarComoSeVe(): Promise<void> {
    if (!q) return;
    const r = await mostrar(q, como);
    if (!viva) return;
    if (r.tipo !== "visto") return tratar(r, guardarComoSeVe);
    anotar(q, r);
    cerrar();
  }

  /** Borrar el nombre es una pregunta, y borrar todo es otra: ahí se dice qué se pierde. A quien ya borró su nombre le queda solo la segunda. */
  function borrarlo(todo: boolean): Vista {
    const v = q && loUltimo(q.persona), tieneNombre = v?.estado === "lista" && v.nombre !== null, conNombre = tieneNombre && !todo;
    const borrarAhora = (todo: boolean) => async (): Promise<void> => {
      if (!q) return;
      const r = await borrar(q, todo);
      if (!viva) return;
      if (r.tipo !== "visto") return tratar(r, borrarAhora(todo));
      // Con todo borrado, la próxima vez es como la primera.
      if (todo) marcar(q.persona, { fiesta: undefined, ahoraNo: true });
      anotar(q, r);
      cerrar();
    };
    return {
      titulo: tx(conNombre ? "borrart" : "todot"),
      dice: tx(conNombre ? "borrarp" : "todop"),
      cuerpo: [cuadro({ llama: "saluda", dentro: adorno("cf-suelta", pin()) })],
      pie: [tecla("dejarlo", () => (tieneNombre ? ir("mostrar") : cerrar())), chata(conNombre ? "borrarsi" : "borrarTodo", (b) => void trabajar(b, borrarAhora(!conNombre))), conNombre ? suelto("todo", () => ir("borrartodo")) : null],
    };
  }

  const reintentar = (): HTMLButtonElement => tecla("otra", (b) => void trabajar(b, () => repetir()));
  const dejarlo = (): HTMLButtonElement => (yaVolvio() ? suelto("usar", cerrar) : ahoraNo());
  const probarDeNuevo = (): (Node | null)[] => [tecla("otra", () => ir("nombre")), ahoraNo(), igual()];
  /** Quien hizo la revisión de otra cuenta la deshace, con el número con que volvió. */
  const anularla = async (): Promise<void> => {
    if (!revision) return;
    const r = await anular(red, revision);
    // Ya no hay nada que seguir al entrar.
    if (r.tipo === "anulada") faltaEntrar(null);
    tratar(r, anularla);
  };
  const celular = (): HTMLElement => adorno("cf-tel", vinilo("/iconos/celular.webp"));
  const aviso = (t: Clave, dice: string, dibujo: Node, ...abajo: (Node | null)[]): Vista => ({ titulo: tx(t), dice, cuerpo: [dibujo], pie: abajo });
  const TITULO_DEL_FRENO: Record<Freno, Clave> = { persona: "hoy", conexion: "hoy", dia: "hoy", mes: "mes", hora: "hora", pausado: "pausado" };
  /** La que ya tenía abierta sigue valiendo: se puede terminar igual. */
  const conLaDeAntes = (enlace: string | null | undefined): Node[] => (enlace ? [tecla("seguir", () => q && irse(q, enlace)), suelto("ok", cerrar)] : [tecla("ok", cerrar)]);

  /** Este mes no queda lugar. */
  const sinLugar = (): boolean => (q && loUltimo(q.persona)?.hay) === false;
  const frenado = (): { que: Freno; texto: EnLosDos | null } | null => (q && loUltimo(q.persona)?.frenado) ?? null;
  const diceElFreno = (f: { que: Freno; texto: EnLosDos | null } | null): string => (f?.texto ? deLosDos(f.texto) : tx(f?.que === "pausado" ? "pausadop" : "hoyp"));
  const cuandoAbre = (): Dia | null => lleno?.abreEl ?? (q && loUltimo(q.persona)?.abreEl) ?? null;
  const diceLoLleno = (): string => {
    const abre = cuandoAbre();
    return abre ? tx("llenop").replace("{f}", fecha(abre)) : tx("pausadop");
  };
  const quedo = (): ReturnType<typeof loQueSigue> => {
    const v = q && loUltimo(q.persona);
    return v && loQueSigue(v);
  };
  /** Cierra esta ventana y Tu cuenta, si estaba atrás. */
  const dejarTuCuenta = (): void => {
    cerrar();
    for (const x of tapadas) x.querySelector<HTMLElement>(".acct-x")?.click();
  };
  const entrar = (): void => {
    dejarTuCuenta();
    laPagina()?.entrar();
  };
  const otraMas = (): void => {
    deNuevo = true;
    ir("nombre");
  };

  const VISTAS: Record<Exclude<Pantalla, "momento">, () => Vista> = {
    que: queSeAbre,
    nombre: () => elNombre(false),
    // Si hoy no puede abrir otra, no se le pide que lo corrija para nada.
    otronombre: () => (frenado() || sinLugar() ? aviso("nomt", frenado() ? diceElFreno(frenado()) : diceLoLleno(), cuadro({ llama: "espera", dentro: papelito() }), tecla("ok", cerrar), igual()) : elNombre(true)),
    enapp: () => aviso("t", tx("enApp"), cuadro({ noche: true, llama: "saluda", dentro: celular() }), tecla("copiar", (b) => void copiar(b, `${location.origin}/#sortear`)), ahoraNo()),
    vuelta: () => aviso("vuelta", tx("vueltap"), telar(), tecla("usar", cerrar)),
    espera: () => aviso("casi", tx("casip"), telar(), tecla("usar", cerrar)),
    compuespera: () => {
      const s = quedo();
      return aviso("cel", tx("celp"), cuadro({ noche: true, llama: "espera", dentro: celular() }), tecla("usar", cerrar), q && s?.estado === "esperando" && s.enlace ? suelto("alCodigo", () => continuar(q)) : null);
    },
    celfin: () => aviso("casi", tx("finp"), cuadro({ noche: true, llama: "festeja", sola: true }), tecla(laPagina() ? "entrarb" : "ok", entrar), revision ? suelto("ajeno", (b) => void trabajar(b, anularla)) : null),
    volver: () => {
      const s = quedo(), v = s?.estado === "volver" ? s : null, dibujo = cuadro({ noche: true, llama: "saluda", dentro: celular() });
      // Si no se pudo comparar, volver no arregla nada: lo que sirve es hacer otra.
      if (v?.falta === "comparar") return aviso("volver2", v.texto ? deLosDos(v.texto) : tx("volver2p"), dibujo, tecla("denuevo", otraMas), suelto("usar", cerrar));
      return aviso("casi", v?.texto ? deLosDos(v.texto) : tx("volverp"), dibujo, tecla("usar", cerrar), suelto("denuevo", otraMas));
    },
    nofue: () => {
      const s = quedo(), n = s?.estado === "no" ? s : null, sabe = n !== null && n.motivo !== "otro";
      return aviso(sabe ? "volver2" : "estavez", n?.texto ? deLosDos(n.texto) : tx(sabe ? "volver2p" : "nofuep"), cuadro({ noche: true, llama: "saluda", dentro: celular() }), ...probarDeNuevo());
    },
    otracuenta: () => aviso("otrac", tx("otracp"), cuadro({ llama: "espera", dentro: papelito() }), tecla("fuiyo", () => ir("fuiyo")), chata("anular", (b) => void trabajar(b, anularla))),
    // Cerrar no la termina: hay que entrar con la cuenta que la empezó. El número queda en la pestaña y, apenas entra, sigue sola.
    fuiyo: () =>
      aviso("volver", tx("fuiyop"), cuadro({ noche: true, llama: "saluda", dentro: celular() }), tecla(laPagina() ? "otraCuenta" : "ok", () => {
        const p = laPagina();
        if (p && revision) faltaEntrar(revision);
        dejarTuCuenta();
        p?.cambiarDeCuenta();
      }), suelto("usar", cerrar)),
    anulada: () => aviso("anulada", tx("anuladap"), cuadro({ noche: true, llama: "saluda", sola: true }), tecla("usar", cerrar)),
    mostrar: comoSeVe,
    borrar: () => borrarlo(false),
    borrartodo: () => borrarlo(true),
    noseleyo: () => aviso("movida", tx("movidap"), cuadro({ llama: "preocupa", clase: "cf-mira", dentro: h("div", "", vinilo("/premios/camara.webp"), h("i"), h("i"), h("i"), h("i")) }), ...probarDeNuevo()),
    cara: () => aviso("estavez", tx("estavezp"), cuadro({ llama: "preocupa", dentro: persona(de, "cf-cara") }), ...probarDeNuevo()),
    vencido: () => aviso("ven", tx("venp"), cuadro({ llama: "espera", dentro: papelito(tx("vence")) }), ...probarDeNuevo()),
    menor: () =>
      aviso("men", tx("menp"), cuadro({ llama: "saluda", sola: true }), tecla(laPagina() ? "menb" : "ok", () => {
        dejarTuCuenta();
        laPagina()?.elegirJuego();
      })),
    mitad: () => aviso("mitad", tx(!seSigueDeAhi(q && loUltimo(q.persona)) ? "mitad2p" : seCierraUnResultado() ? "seCierra" : "mitadp"), cuadro({ llama: "saluda", dentro: adorno("cf-suelta", aMedioTejer()) }), tecla("seguir", () => q && continuar(q)), ahoraNo(), igual()),
    hoy: () => aviso(TITULO_DEL_FRENO[(freno ?? frenado())?.que ?? "persona"], diceElFreno(freno ?? frenado()), cuadro({ noche: true, llama: "espera", sola: true }), ...conLaDeAntes(freno?.enlace)),
    lleno: () => {
      const abre = cuandoAbre();
      // Se dejó de abrir a mano: no hay una fecha que prometer.
      if (!abre) return aviso("pausado", tx("pausadop"), cuadro({ noche: true, llama: "espera", sola: true }), tecla("ok", cerrar));
      const { mes, numero } = partesDe(abre);
      return aviso("lleno", diceLoLleno(), cuadro({ noche: true, llama: "espera", dentro: adorno("cf-hoja", h("span", "", h("em", "", mes)), h("strong", "", String(numero))) }), ...conLaDeAntes(lleno?.enlace));
    },
    sinred: () => aviso("red", tx("redp"), cuadro({ noche: true, llama: "preocupa", sola: true }), reintentar(), dejarlo(), igual()),
    nosalio: () => aviso("nosalio", tx("nosaliop"), cuadro({ noche: true, llama: "preocupa", sola: true }), reintentar(), dejarlo(), igual()),
    entrar: () =>
      aviso("entrar", tx("entrarp"), cuadro({ noche: true, llama: "saluda", sola: true }), tecla(laPagina() ? "entrarb" : "ok", entrar)),
  };

  async function fiesta(): Promise<void> {
    const v = q && loUltimo(q.persona);
    if (!q || v?.estado !== "lista" || !v.nombre) return cerrar();
    // Mientras baja, el prendedor se sigue tejiendo. Que volvió se le dice solo a quien acaba de volver, y no a quien la abre desde Tu cuenta.
    if (!cuerpo.querySelector(".cf-telar")) pintar((yaVolvio() ? VISTAS.vuelta : VISTAS.espera)());
    let m: typeof import("./momento");
    try {
      m = await import("./momento");
    } catch {
      // Sin la fiesta, lo que importa igual está: cómo se ve su nombre.
      return viva ? ir("mostrar") : undefined;
    }
    const lista = await m.preparar(de);
    if (!viva || actual !== "momento") return;
    marcar(q.persona, { fiesta: true, fue: undefined, a: undefined, volvio: undefined });
    como = "completo";
    const corto = v.corto ?? v.nombre, abrirlo = alAbrirElJuego(), primero = losQueSeAbren()[0];
    pintar({ titulo: tx("listo"), cuerpo: [], pie: [], clase: "cf-fiesta" });
    soltarElMomento = m.montar({
      cuerpo,
      pie,
      lista,
      nombre: v.nombre,
      corto,
      elegir: (cual) => void (como = cual),
      bien: (b) => void trabajar(b, guardarComoSeVe),
      // Primero se guarda cómo se ve su nombre, que es lo que acaba de leer, y después se abre el juego.
      ver: abrirlo && primero ? (b) => void trabajar(b, async () => {
        await guardarComoSeVe();
        if (viva) return;
        dejarTuCuenta();
        abrirlo(primero.id);
      }) : null,
    });
  }

  function ir(p: Pantalla, con: ConQue = {}): void {
    if (!viva) return;
    if (con.revision) revision = con.revision;
    if (con.otraVez) repetir = con.otraVez;
    clearTimeout(reloj);
    soltarElMomento?.();
    soltarElMomento = null;
    // Lo que hoy no se puede se dice antes de que acepte y escriba nada.
    if (frenado() && (p === "que" || p === "nombre")) {
      freno = null;
      p = "hoy";
    } else if (sinLugar() && (p === "que" || p === "nombre")) {
      lleno = null;
      p = "lleno";
      // En el navegador de otra app no hay con qué sacar las fotos.
    } else if (enApp() && (p === "que" || p === "nombre" || p === "otronombre")) p = "enapp";
    actual = p;
    if (p === "momento") return void fiesta();
    pintar(VISTAS[p]());
    // Con el campo marcado, el foco va a corregirlo.
    if (p === "nombre" && falla) cuerpo.querySelector<HTMLElement>(`#cf-${falla.campo}`)?.focus();
    if (p === "vuelta") reloj = setTimeout(() => actual === "vuelta" && ir("espera"), SI_YA_ESTA_MS);
    // Lo que promete el resultado lo sigue preguntando, se haya llegado como se haya llegado.
    if (q && ["espera", "compuespera", "volver"].includes(p) && !seSigue(q.persona)) esperarElResultado(q);
    if (q && p === "compuespera") marcar(q.persona, { avisado: true });
    // La fiesta puede venir enseguida: lo suyo baja mientras se espera.
    if (["vuelta", "espera", "compuespera"].includes(p)) void import("./momento").then((m) => m.adelantar(de)).catch(() => undefined);
    // El no ya se leyó: al recargar no vuelve a salir solo. Lo que quedó a medias, solo si de verdad terminó.
    const v = q && loUltimo(q.persona);
    if (q && (["noseleyo", "cara", "nofue", "otronombre", "vencido", "mostrar"].includes(p) || (["mitad", "hoy"].includes(p) && v && esFinal(v)))) yaSeVio(q.persona);
    // A quien es menor no se la vuelve a invitar cuando el servicio olvida esa respuesta. Queda el botón chico, y no se anota por qué.
    if (q && p === "menor") decirAhoraNo(q.persona);
    if (q && p === "mostrar" && v?.estado === "lista" && v.mostrar !== null) marcar(q.persona, { fiesta: true });
  }

  document.addEventListener(AVISO, alSaber);
  addEventListener("pageshow", alVolverAtras);
  ir(primera);
}
