/**
 * Lo que se ve en cada paso: la llama, un título, lo justo para leer y una sola acción principal.
 *
 * Todo se escribe con `textContent`, y la política de la página no deja armar HTML desde un texto. Al cambiar de paso el foco va al título, así un
 * lector de pantalla lee dónde está.
 */
import type { Camino, Envio, Estado, FallaAlPegar, PedidoVivo } from "./camino";
import { LLAMAS, type Pose } from "./llamas";
import type { Lugar } from "./lugar";
import { enDolares, enPartes, enPedazos, enTiempo, type Idioma, TEXTOS, type Textos } from "./textos";

export interface Aparato {
  /** El compartir del teléfono, o null si no lo tiene. */
  compartir: ((texto: string) => Promise<void>) | null;
  copiar(texto: string): Promise<void>;
  /** Lo que está copiado. Lanza si el navegador no deja. */
  loCopiado(): Promise<string>;
  /** La página está a la vista y con el foco: si se abrió la ventana de la huella, no lo tiene. */
  tieneElFoco(): boolean;
}

export interface Entorno {
  raiz: HTMLElement;
  lugar: Lugar;
  camino: Camino;
  aparato: Aparato;
  idioma: Idioma;
}

/** Desde cuándo se ofrece No me apareció nada: a los pocos segundos si la página nunca perdió el foco, y a los treinta pase lo que pase. */
const SIN_VENTANA_S = 8;
const DEMASIADO_S = 30;
/** Desde cuándo se dice que lo que se espera está tardando: nadie se queda mirando una ruedita sin saber qué pasa. */
const TARDA_S = 15;

const POSE: Record<Estado["en"], Pose> = {
  "otro-navegador": "preocupa",
  "otro-lugar": "preocupa",
  inicio: "saluda",
  huella: "espera",
  trabajando: "espera",
  "sin-cuenta": "preocupa",
  "no-abre": "preocupa",
  "no-se-sabe": "preocupa",
  "mi-direccion": "anima",
  hay: "anima",
  dudosa: "preocupa",
  vacia: "preocupa",
  "a-donde": "anima",
  "sin-lugar": "anima",
  pegar: "anima",
  confirmar: "espera",
  "falta-una": "anima",
  "falta-pagar": "preocupa",
  "para-otro": "anima",
  pedido: "espera",
  "no-salio": "preocupa",
  "no-se-sabe-si-salio": "preocupa",
  listo: "festeja",
  "llego-la-prueba": "anima",
  "no-llego": "preocupa",
  ayudar: "saluda",
  "ayudar-ver": "anima",
};

/** Se festeja cuando llegaron, y no mientras van en camino. */
function poseDe(e: Estado): Pose {
  if (e.en === "vacia" && e.yaSaco) return "festeja";
  if (e.en === "listo" && !e.llego && !e.ajeno) return e.tarda ? "espera" : "anima";
  return POSE[e.en];
}

/** En cuál de los tres pasos está: poner la huella, ver cuánto hay o sacar todo. Quien ayuda no está en ninguno. */
function pasoDe(e: Estado, ayudando: boolean): 1 | 2 | 3 | null {
  if (ayudando) return null;
  switch (e.en) {
    case "inicio":
    case "sin-cuenta":
    case "no-abre":
    case "mi-direccion":
      return 1;
    case "hay":
    case "dudosa":
      return 2;
    case "vacia":
      return e.yaSaco ? null : 2;
    case "a-donde":
    case "sin-lugar":
    case "pegar":
    case "confirmar":
    case "falta-una":
    case "falta-pagar":
    case "para-otro":
    case "pedido":
      return 3;
    default:
      return null;
  }
}

export interface Pantalla {
  pintar(e: Estado): void;
  /** Deja de mirar el reloj: la página se va. */
  irse(): void;
}

export function montar({ raiz, lugar, camino, aparato, idioma: alEmpezar }: Entorno): Pantalla {
  const doc = raiz.ownerDocument;
  let idioma = alEmpezar;
  let t: Textos = TEXTOS[idioma];
  let visto: Estado = camino.estado;
  let ayudando = false;
  let reloj: ReturnType<typeof setInterval> | null = null;

  // ---------- las piezas ----------

  const nodo = <K extends keyof HTMLElementTagNameMap>(etiqueta: K, clase = "", ...hijos: (Node | string)[]): HTMLElementTagNameMap[K] => {
    const n = doc.createElement(etiqueta);
    if (clase) n.className = clase;
    n.append(...hijos);
    return n;
  };
  const texto = (s: string, clase = ""): HTMLElement => nodo("p", clase, s);
  const boton = (s: string, hacer: () => unknown, clase = "otro"): HTMLButtonElement => {
    const b = nodo("button", clase, s);
    b.type = "button";
    b.addEventListener("click", () => void hacer());
    return b;
  };
  const tecla = (s: string, hacer: () => unknown): HTMLButtonElement => boton(s, hacer, "tecla");
  const volver = (): HTMLButtonElement => boton(t.volver, () => camino.volver(), "suave");
  const dinero = (monto: bigint, como: "tiene" | "cuesta" = "tiene"): string => enDolares(monto, idioma, como);
  /** El monto en grande. Se lee de corrido con lo de antes. */
  const grande = (monto: bigint): HTMLElement => {
    const { numero, palabra } = enPartes(monto, idioma);
    return nodo("span", "monto", nodo("span", "numero", numero), ` ${palabra}`);
  };

  const cabeza = nodo("header");
  const caja = nodo("main", "tarjeta");
  /** Vive siempre en la página: un lector de pantalla lee lo que cambia adentro, y no un aviso recién puesto. */
  const aviso = nodo("p", "dicho");
  aviso.setAttribute("role", "status");
  const aMano = nodo("pre", "a-mano");
  const pie = nodo("footer");
  raiz.replaceChildren(cabeza, caja, aviso, aMano, pie);

  const decir = (s: string, paraCopiar = ""): void => {
    aviso.textContent = s;
    aMano.textContent = paraCopiar;
  };
  const copiar = async (que: string): Promise<void> => {
    try {
      await aparato.copiar(que);
      decir(t.copiado);
    } catch {
      decir(t.noSePudoCopiar, que);
    }
  };
  const mandar = async (que: string): Promise<void> => {
    if (!aparato.compartir) return copiar(que);
    try {
      await aparato.compartir(que);
    } catch (e) {
      // Cerró el compartir del teléfono: no hay nada que decirle.
      if (!(e instanceof Error && e.name === "AbortError")) await copiar(que);
    }
  };

  /** La dirección en pedazos, con el principio y el final más fuertes, que es lo que se compara. Un lector de pantalla lee solo esos dos. */
  const direccion = (a: string): HTMLElement => {
    const pedazos = enPedazos(a), ultimo = pedazos.length - 1;
    const d = nodo("p", "direccion", ...pedazos.map((p, i) => nodo("span", i === 0 || i === ultimo ? "punta" : "", p)));
    d.setAttribute("translate", "no");
    return d;
  };
  const puntas = (a: string): [string, string] => {
    const p = enPedazos(a);
    return [p[0] ?? "", a.slice(-4)];
  };

  const comprobante = (h: string | null, clase = "tecla"): HTMLElement[] => (h ? [boton(t.copiarComprobante, () => copiar(`${h.startsWith("0x") ? lugar.mirar.base : lugar.mirar.stellar}${h}`), clase)] : []);

  /** El cuadro donde se pega algo. Con el cuadro vacío, la tecla trae lo que está copiado y sigue sola. */
  const pegable = (o: { etiqueta: string; valor: string; falla: string | null; seguir: string; alSeguir: (s: string) => unknown }): HTMLElement[] => {
    const campo = nodo("textarea");
    campo.id = "campo";
    campo.rows = 3;
    campo.value = o.valor;
    for (const [k, v] of [["autocomplete", "off"], ["autocapitalize", "off"], ["autocorrect", "off"], ["spellcheck", "false"], ["translate", "no"]] as const) campo.setAttribute(k, v);
    const etiqueta = nodo("label", "", o.etiqueta);
    etiqueta.htmlFor = campo.id;
    const seguir = tecla("", async () => {
      if (campo.value.trim() === "") {
        try {
          campo.value = await aparato.loCopiado();
        } catch {
          campo.focus();
          return decir(t.pegarAMano);
        }
      }
      o.alSeguir(campo.value);
    });
    const comoSigue = (): void => void (seguir.textContent = campo.value.trim() === "" ? t.pegar : o.seguir);
    campo.addEventListener("input", comoSigue);
    campo.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || campo.value.trim() === "") return;
      e.preventDefault();
      o.alSeguir(campo.value);
    });
    comoSigue();
    const falla = texto(o.falla ?? "", "falla");
    falla.id = "falla";
    if (o.falla) {
      campo.setAttribute("aria-invalid", "true");
      campo.setAttribute("aria-describedby", falla.id);
    }
    return [...(o.falla ? [falla] : []), nodo("div", "campo", etiqueta, campo), seguir];
  };

  const fallaDe = (f: FallaAlPegar | null, por: Envio["por"]): string | null => (f === null ? null : f === "no-es" && por === "casa" ? t.noEsDeBase : t.falla[f]);

  // ---------- cada paso ----------

  const titulo = (...hijos: (Node | string)[]): HTMLElement => {
    const h = nodo("h1", "", ...hijos);
    h.tabIndex = -1;
    return h;
  };
  /** Lo que dice el aviso con que se vuelve a una pantalla. */
  const conAviso = (e: Estado): HTMLElement[] => ("aviso" in e && e.aviso ? [texto(t.aviso[e.aviso], "falla")] : []);

  /** Un pedido que ya pasó sigue valiendo aunque vuelva atrás o cambie la dirección: se lo recuerda mientras dura. */
  const pedidoVivo = (p: PedidoVivo | undefined): HTMLElement[] => (p ? [texto(t.pedidoVivo(dinero(p.monto), puntas(p.a)[1], enTiempo(p.minutos, idioma)), "falla")] : []);

  const confirmar = (envio: Envio, e: Extract<Estado, { en: "confirmar" }>): HTMLElement[] => {
    const casa = envio.por === "casa", [principio, fin] = puntas(envio.a), sinSaber = envio.ojo === "sin-saber-de-quien", parece = envio.ojo === "parece-de-una-casa";
    return [
      titulo(envio.esPrueba ? t.confirmarPruebaT : t.confirmarT),
      ...conAviso(e),
      ...pedidoVivo(e.pedido),
      ...(parece ? [texto(envio.esPrueba ? t.pareceDeUnaCasaConPrueba : t.pareceDeUnaCasa, "falla")] : []),
      ...(envio.esPrueba && !sinSaber && !parece ? [texto(t.confirmarPrueba[envio.por])] : []),
      nodo("div", "recibo", grande(envio.monto), texto(t.va[envio.por], "chico"), direccion(envio.a)),
      texto(envio.ojo === "sin-control" ? t.sinControl(principio, fin) : t.compara(principio, fin)),
      ...(sinSaber ? [texto(envio.esPrueba ? t.sinSaberConPrueba : t.sinSaberDeQuien, "falla")] : []),
      texto(`${casa ? t.teLlegan(dinero(envio.monto - envio.costo), dinero(envio.costo, "cuesta")) : t.noCuesta} ${t.sinVuelta}`),
      tecla(casa ? t.preparar(dinero(envio.monto)) : envio.esPrueba ? t.mandar(dinero(envio.monto)) : t.siMandar, () => camino.confirmar()),
      // Con la sospecha no se ofrece mandar todo de una: se ofrece el camino que sí llega a una casa de cambio.
      ...(parece ? [boton(t.esDeMiCasa, () => camino.elegir("casa"))] : envio.esPrueba ? [boton(t.todoDeUna, () => camino.todoDeUna())] : []),
      boton(t.otraDireccion, () => camino.volver(), "suave"),
    ];
  };

  const contenido = (e: Estado): HTMLElement[] => {
    switch (e.en) {
      case "otro-navegador":
        return [titulo(t.otroNavegadorT), texto(t.otroNavegador), tecla(t.copiarDireccion, () => copiar(lugar.direccion)), boton(t.ayudarBoton, () => camino.ayudar(), "suave")];
      case "otro-lugar":
        return [titulo(t.otroLugarT), texto(t.otroLugar(lugar.direccion.replace(/^https?:\/\//, ""))), tecla(t.copiarDireccion, () => copiar(lugar.direccion))];
      case "inicio":
        return [titulo(t.inicioT), ...(e.aviso ? conAviso(e) : [texto(t.inicio)]), tecla(t.soyYo, () => camino.entrar()), boton(t.ayudarBoton, () => camino.ayudar(), "suave")];
      case "huella": {
        const nada = boton(t.noAparecio, () => camino.dejarDeEsperar());
        nada.hidden = true;
        vigilarLaVentana(nada);
        return [titulo(t.huellaT), texto(t.huella), nada];
      }
      case "trabajando": {
        const dice = { buscando: t.buscandoT, mirando: t.mirandoT, preparando: t.preparandoT, mandando: t.mandandoT, anulando: t.anulandoT }[e.que];
        const [normal, siTarda] = e.que === "mandando" ? [t.siCerras, t.siCerrasTarda] : [t.unosSegundos, t.sigueTardando];
        const ruedita = nodo("div", "espera"), abajo = texto(normal);
        ruedita.setAttribute("aria-hidden", "true");
        abajo.setAttribute("role", "status");
        cadaSegundo((pasaron) => {
          if (pasaron < TARDA_S) return false;
          abajo.textContent = siTarda;
          return true;
        });
        return [titulo(dice), abajo, ruedita];
      }
      case "sin-cuenta":
      case "no-abre":
        return [titulo(e.en === "no-abre" ? t.noAbreT : t.sinCuentaT), texto(e.en === "no-abre" ? t.noAbre : t.sinCuenta), tecla(t.probarConOtra, () => camino.entrar()), boton(t.tengoLaDireccion, () => camino.decirMiDireccion())];
      case "mi-direccion":
        return [titulo(t.miDireccionT), texto(t.miDireccion), ...pegable({ etiqueta: t.direccion, valor: "", falla: e.falla && (e.falla === "no-es" ? t.miDireccionMal : t.falla[e.falla]), seguir: t.buscar, alSeguir: (s) => camino.buscarMiDireccion(s) }), volver()];
      case "no-se-sabe":
        return [titulo(t.noSeSabeT), texto(t.noSeSabe), tecla(t.mirarDeNuevo, () => camino.mirarDeNuevo()), boton(t.conOtraCuenta, () => camino.entrar())];
      case "hay":
        return [
          titulo(nodo("span", "antes", t.tenes), " ", grande(e.monto)),
          ...conAviso(e),
          texto(t.hay),
          ...(e.solo ? [texto(t.haySolo, "chico")] : []),
          tecla(t.sacarTodo, () => camino.sacar()),
          ...pedidoVivo(e.pedido),
          ...(e.pedido ? [boton(t.anularPedido, () => camino.anularElPedido())] : []),
        ];
      case "dudosa": {
        const seguro = e.montos[0] > 0n ? e.montos[0] : e.montos[1];
        return [titulo(t.dudosaT), texto(t.dudosa(dinero(e.montos[0]), dinero(e.montos[1]))), tecla(t.mirarDeNuevo, () => camino.mirarDeNuevo()), boton(t.sacarEsto(dinero(seguro)), () => camino.sacar())];
      }
      case "vacia":
        if (e.yaSaco) return [titulo(t.yaSacoT), texto(t.yaSaco), tecla(t.volverAlPrincipio, () => camino.empezarDeNuevo())];
        return [titulo(t.vaciaT), texto(t.vacia), tecla(t.tengoLaDireccion, () => camino.decirMiDireccion()), boton(t.conOtraCuenta, () => camino.entrar())];
      case "a-donde": {
        const opcion = (s: string, para: string, por: Envio["por"]): HTMLElement => {
          const b = boton("", () => camino.elegir(por), "opcion");
          b.append(nodo("strong", "", s), nodo("span", "", para));
          return b;
        };
        return [titulo(t.aDondeT), opcion(t.aMiCasa, t.aMiCasaPara, "casa"), opcion(t.aMiCuenta, t.aMiCuentaPara, "cuenta"), boton(t.ningunaDeLasDos, () => camino.sinLugar(), "suave"), volver()];
      }
      case "sin-lugar":
        return [titulo(t.sinLugarT), texto(t.sinLugar), texto(t.sinLugarComo), tecla(t.entendido, () => camino.volver())];
      case "pegar":
        return [
          titulo(t.pegarT[e.por]),
          ...(e.por === "casa" ? [nodo("ol", "lista", ...t.pasosDeLaCasa.map((p) => nodo("li", "", p)))] : [texto(t.pegarCuenta)]),
          ...pegable({ etiqueta: t.direccion, valor: e.falla === "es-de-base" ? "" : e.texto, falla: fallaDe(e.falla, e.por), seguir: t.seguir, alSeguir: (s) => camino.pegar(s) }),
          // Lo que era de una casa de cambio va derecho por ahí, sin volver a pegarlo.
          ...(e.falla === "es-de-base" || e.falla === "de-una-casa" ? [boton(t.esDeMiCasa, () => camino.elegir("casa", e.texto))] : []),
          volver(),
        ];
      case "confirmar":
        return confirmar(e.envio, e);
      case "falta-una":
        return [titulo(t.faltaUnaT), ...conAviso(e), texto(e.aviso === "costo-de-nuevo" ? t.teLlegan(dinero(e.envio.monto - e.envio.costo), dinero(e.envio.costo, "cuesta")) : t.faltaUna), tecla(t.mandar(dinero(e.envio.monto)), () => camino.confirmarLaSegunda()), volver()];
      case "falta-pagar": {
        const varial = e.conOtra ? [tecla(t.conVarial, () => camino.pagarConOtra())] : [];
        const otro = e.ajeno ? [] : [boton(t.pedirAyuda, () => camino.pedirAyuda(), e.conOtra ? "otro" : "tecla")];
        const deNuevo = boton(t.probarDeNuevo, () => camino.probarDeNuevo(), e.ajeno && !e.conOtra ? "tecla" : "otro");
        return [titulo(t.faltaPagarT), ...conAviso(e), texto(e.ajeno ? t.faltaPagarAjeno : t.faltaPagar), ...varial, ...otro, deNuevo, volver()];
      }
      case "para-otro":
        return [titulo(e.falta === 1 && e.envio.por === "casa" ? t.faltaUnaT : t.paraOtroT), ...conAviso(e), texto(e.falta === 1 && e.envio.por === "casa" ? t.paraOtroFalta : t.paraOtro[e.envio.por]), tecla(t.soyYo, () => camino.firmarParaOtro()), volver()];
      case "pedido": {
        const entero = `${t.mensajeDelPedido(lugar.direccion, e.envio.por)}\n\n${e.texto}`;
        return [titulo(t.pedidoT), texto(t.pedido[e.envio.por]), tecla(aparato.compartir ? t.compartirPedido : t.copiarPedido, () => mandar(entero)), texto(t.esperandoAlOtro, "chico"), volver()];
      }
      case "no-salio":
        return [titulo(t.noSalioT), texto(e.ajeno ? t.noSalioAjeno : t.noSalio[e.porque]), e.ajeno ? tecla(t.ayudarAOtra, () => camino.ayudar()) : e.porque === "no-abre" ? tecla(t.volverAlPrincipio, () => camino.empezarDeNuevo()) : tecla(t.probarDeNuevo, () => camino.volver())];
      case "no-se-sabe-si-salio":
        return [
          titulo(t.noSeSabeSiSalioT),
          texto(e.ajeno ? t.noSeSabeSiSalioAjeno : t.noSeSabeSiSalio),
          tecla(t.mirarDeNuevo, () => camino.mirarDeNuevo()),
          // Con un servidor que no vuelve no se sabe nunca: cuánto queda en la cuenta también lo dice.
          e.ajeno ? boton(t.ayudarAOtra, () => camino.ayudar()) : boton(t.verLoQueQueda, () => camino.volver()),
        ];
      case "listo": {
        const { envio, comprobante: h } = e;
        if (e.ajeno) return [titulo(t.ayudarListoT), texto(t.ayudarListo), ...comprobante(h), boton(t.ayudarAOtra, () => camino.ayudar(), h ? "otro" : "tecla")];
        const resto = envio.esPrueba ? boton(t.yaLoVeo, () => camino.mandarElResto(envio.a), h ? "otro" : "tecla") : boton(t.verLoQueQueda, () => camino.volver(), h ? "suave" : "tecla");
        if (envio.por === "cuenta") return [titulo(t.listoT), texto(t.listoCuenta(dinero(envio.monto))), ...comprobante(h), resto];
        if (e.llego) return [titulo(t.llegoT), texto(t.llego(dinero(envio.monto - envio.costo))), ...comprobante(h), resto];
        if (e.datos) {
          const { datos } = e, seguir = boton(envio.esPrueba ? t.mandarAOtroLado : t.verLoQueQueda, () => camino.volver(), "suave");
          return [titulo(t.sinTerminarT), texto(t.sinTerminar), tecla(t.copiarDatos, () => copiar(`${t.paraTerminar}\n\n${datos}`)), ...comprobante(h, "otro"), seguir];
        }
        // Del dólar que va primero se habla en singular, y se dice que el resto sigue en la cuenta.
        if (!envio.esPrueba) return [titulo(e.tarda ? t.tardaT : t.enCaminoT), texto(e.tarda ? t.tarda : h ? t.enCamino : t.enCaminoSinComprobante), ...comprobante(h), resto];
        const aOtroLado = e.tarda ? [boton(t.mandarAOtroLado, () => camino.volver(), "suave")] : [];
        return [titulo(e.tarda ? t.tardaLaPruebaT : t.enCaminoLaPruebaT), texto(e.tarda ? t.tardaLaPrueba : t.enCaminoLaPrueba), ...comprobante(h), resto, ...aOtroLado];
      }
      case "llego-la-prueba":
        return [
          titulo(t.llegoLaPruebaT[e.envio.por](dinero(e.envio.monto - e.envio.costo))),
          texto(e.envio.por === "casa" ? t.llegoLaPrueba(dinero(e.envio.costo, "cuesta")) : t.llegoLaPruebaCuenta),
          tecla(t.siElResto, () => camino.mandarElResto(e.envio.a)),
          boton(t.noMeLlego, () => camino.noMeLlego()),
        ];
      case "no-llego":
        return [titulo(t.noLlegoT), texto(e.envio.por === "cuenta" ? t.noLlegoCuenta : (e.comprobante ? t.noLlego : t.noLlegoSinComprobante)(dinero(e.envio.monto - e.envio.costo))), ...comprobante(e.comprobante), boton(t.mandarAOtroLado, () => camino.volver(), e.comprobante ? "otro" : "tecla")];
      case "ayudar":
        return [titulo(t.ayudarT), texto(t.ayudar), ...pegable({ etiqueta: t.elPedido, valor: "", falla: e.falla && t.fallaDelPedido[e.falla], seguir: t.verElPedido, alSeguir: (s) => camino.verPedido(s) }), volver()];
      case "ayudar-ver":
        return [titulo(t.ayudarVerT(dinero(e.envio.monto))), texto(t.ayudarVer(e.de.slice(-4), e.envio.a.slice(-4))), nodo("div", "recibo", texto(t.vanA, "chico"), direccion(e.envio.a)), tecla(t.mandarlo, () => camino.mandarElPedido()), boton(t.volver, () => camino.ayudar(), "suave")];
    }
  };

  // ---------- lo que se demora ----------

  const soltarElReloj = (): void => {
    if (reloj !== null) clearInterval(reloj);
    reloj = null;
  };
  /** Llama a `mirar` una vez por segundo, con los que pasaron, hasta que conteste que sí o cambie la pantalla. */
  function cadaSegundo(mirar: (pasaron: number) => boolean): void {
    soltarElReloj();
    let pasaron = 0;
    reloj = setInterval(() => void (mirar(++pasaron) && soltarElReloj()), 1000);
  }
  /** La ventana de la huella puede no aparecer nunca, sin error y sin aviso. */
  function vigilarLaVentana(nada: HTMLButtonElement): void {
    let conFoco = 0;
    cadaSegundo((pasaron) => {
      conFoco = aparato.tieneElFoco() ? conFoco + 1 : 0;
      if (conFoco < SIN_VENTANA_S && pasaron < DEMASIADO_S) return false;
      nada.hidden = false;
      // Un botón que aparece no se oye: se dice.
      decir(t.siNoAparecio);
      return true;
    });
  }

  // ---------- pintar ----------

  /** La silueta de siempre, que viene dibujada en la página. */
  const logo = (): Node[] => {
    const copia = doc.getElementById("logo")?.cloneNode(true) as Element | undefined;
    copia?.removeAttribute("id");
    return copia ? [copia] : [];
  };

  function pintarTodo(e: Estado, conFoco: boolean): void {
    soltarElReloj();
    t = TEXTOS[idioma];
    doc.documentElement.lang = idioma;
    doc.title = `${t.deQueEs} | Tinkazo`;
    ayudando = e.en === "ayudar" || e.en === "ayudar-ver" || (ayudando && e.en !== "inicio");
    decir("");

    const marca = nodo("p", "marca", ...logo(), nodo("span", "", "Tinka", nodo("b", "", "zo")));
    const otra = boton(t.otraLengua, () => {
      // Lo que estaba pegado no se pierde por cambiar de lengua.
      const campo = caja.querySelector("textarea")?.value;
      idioma = idioma === "es" ? "en" : "es";
      pintarTodo(visto, false);
      const nuevo = caja.querySelector("textarea");
      if (campo && nuevo) {
        nuevo.value = campo;
        nuevo.dispatchEvent(new Event("input"));
      }
      cabeza.querySelector("button")?.focus();
    }, "suave");
    otra.lang = idioma === "es" ? "en" : "es";
    cabeza.replaceChildren(marca, otra, ...(lugar.dolares.nombre === "testnet" ? [nodo("p", "de-prueba", t.dePrueba)] : []));

    const paso = pasoDe(e, ayudando);
    const llama = nodo("img", "llama");
    llama.alt = "";
    llama.width = llama.height = 480;
    llama.dataset.pose = poseDe(e);
    llama.src = LLAMAS[poseDe(e)];
    const cuerpo = contenido(e);
    caja.dataset.en = e.en;
    caja.replaceChildren(llama, ...(paso === null ? [] : [texto(t.paso(paso), "paso")]), ...cuerpo);
    // El foco va al título, que muchas veces es el mismo de antes: con él se lee también el motivo por el que se volvió a esta pantalla.
    const motivos = [...caja.querySelectorAll<HTMLElement>(".falla")].map((m, i) => (m.id ||= `motivo-${i}`));
    if (motivos.length > 0) caja.querySelector("h1")?.setAttribute("aria-describedby", motivos.join(" "));
    pie.replaceChildren(texto(t.pie));
    if (conFoco) caja.querySelector<HTMLElement>("h1")?.focus();
  }

  pintarTodo(visto, false);
  return {
    pintar(e) {
      visto = e;
      pintarTodo(e, true);
    },
    irse: soltarElReloj,
  };
}
