/**
 * Tu cuenta con el ingreso propio (#557), que se entiende de una mirada (#854). De arriba para abajo: la persona (su muñeco lo pone la
 * cara nueva, `src/ui/ventanas/vestir.ts`), lo que le queda en grande y una sola vez, sus puertas (Mis sorteos, Mis dólares y la que ponga
 * `puertas.ts`), la línea de este aparato y Salir.
 *
 * Mis dólares y los aparatos se abren en esta misma ventana, con Volver. Los dólares están en la cuenta de siempre de la persona, que se abre
 * entrando otra vez con Google: eso se dice al tocar Mis dólares, y no antes. Lo de otra cuenta de antes sin unir lo dice Mis sorteos, que es
 * donde faltan esos sorteos (`por-unir.ts`): su puerta lo marca con Faltan algunos.
 *
 * Lo que se sabe con la página quieta (`tecla.ts`) se ve al abrir. Lo demás llega después a un lugar que ya estaba guardado.
 */
import "./ingreso.css";
import "../premios-vivos/premios-vivos.css";
import "../ui/aparatos.css";
import { textoDeComprar } from "../comprar-textos";
import { lugarDeConfirmado } from "../confirmado/lugar";
import { avisarError } from "../errores/aviso";
import { hablarDeEventos, teclaDelMes } from "../evento-textos";
import { getLang } from "../i18n";
import { iconoSvg } from "../iconos-vivos/svg";
import { cargarLlave } from "../llave/carga";
import type { LlaveDeLaPagina, LoDeTuCuenta } from "../llave/pagina";
import { hayCuentaGuardada, misCuentas } from "../llave/sin-resolver";
import { abrirElPedido, abrirPorCorreo, lineaParaPedir, mesRecibido, sePuedePedir, textoDePedir } from "../pedir-eventos";
import { premioSvg } from "../premios-vivos/svg";
import { olvidarQueEntraParaElAviso } from "../ui/aviso-anterior-a-la-vista";
import { compraConDolaresActiva } from "../stellar/compra-config";
import { abrirDialogo } from "../ui/dialogo";
import { abrirLaPlataAlEntrar, dolaresDe, irAMisDolares, seAbreGoogle } from "./plata";
import { hayPorUnir } from "./por-unir";
import { laPuertaDeLaEmpresa } from "./puertas";
import { enPlenoMomento } from "./resultado-cerrado";
import { AVISO_LEIDO, enElMomento, ETIQUETA_PROPIA, estadoDe, eventoLeido, hacerDeLaTecla, loQueLeQueda, tipoDelAparato } from "./tecla";
import { textoDelIngreso, type ClaveDelIngreso } from "./textos";
import { prepararAManoPara } from "./vuelta-de-la-llave";

export interface DatosDeTuCuenta {
  nombre: string;
  foto: string;
  correo: string;
  salir: () => void;
  /** Quién está adentro (la clave de su sesión) y en qué red: para saber lo que le queda y si este aparato está listo. */
  persona?: string;
  red?: string;
  /** false: este armado no tiene la cuenta de los dólares, y Mis dólares no va (prometería una ventana que no hay). */
  conDolares?: boolean;
}

type Sabido = Extract<LoDeTuCuenta, { tipo: "sabido" }>;
/**
 * Lo que se muestra de los eventos. `esperando`: todavía no se supo nada. `nada`: la persona no preparó ningún aparato. Sus sorteos, si
 * tiene, están en su otra cuenta, así que ni el número ni los gratis de acá son para ella: pedirlos le gastaría el regalo en una cuenta
 * que no usa.
 */
type LoQueSeVe = Pick<Sabido, "quedan" | "sigueAbierto" | "regalo"> | "esperando" | "nada" | "entrar" | "sin-respuesta";

const nodo = <K extends keyof HTMLElementTagNameMap>(etiqueta: K, clase = "", texto = ""): HTMLElementTagNameMap[K] => {
  const x = document.createElement(etiqueta);
  if (clase) x.className = clase;
  x.textContent = texto;
  return x;
};
const boton = (clase: string, texto: string, alTocar: () => void): HTMLButtonElement => {
  const b = nodo("button", clase, texto);
  b.type = "button";
  b.addEventListener("click", alTocar);
  return b;
};

/** El módulo de la llave, si ya bajó o si baja ahora. */
async function laLlaveDeTuCuenta(): Promise<{ lp: LlaveDeLaPagina; acciones: ReturnType<typeof import("../ui/llave-sello").accionesSinLista> } | null> {
  try {
    const [ls] = await Promise.all([import("../ui/llave-sello"), cargarLlave()]);
    const lp = ls.laLlave();
    return lp ? { lp, acciones: ls.accionesSinLista(null) } : null;
  } catch {
    return null;
  }
}

export function abrirTuCuenta(d: DatosDeTuCuenta): void {
  const idioma = getLang() === "en" ? "en" : "es";
  const tx = (clave: ClaveDelIngreso): string => textoDelIngreso(clave, idioma);
  const { persona = null, red = null } = d;
  const esCompu = tipoDelAparato() === "compu";
  /** Se cierra para salir o para abrir otra cuenta suya: es el camino de quien vino a cambiar de cuenta. */
  let cambia = false;
  const dlg = abrirDialogo({
    titulo: tx("inCuentaTitulo"),
    // Si la cerró sin cambiar nada, quien entre después no entra para guardar el sorteo de antes (issue 740).
    onCerrar: () => {
      document.removeEventListener(AVISO_LEIDO, alLeer);
      if (!cambia) olvidarQueEntraParaElAviso();
    },
  });
  const cerrarParaCambiar = (): void => {
    cambia = true;
    dlg.cerrar();
  };
  dlg.cuerpo.classList.add("in-cuenta");
  const titulo = dlg.card.querySelector<HTMLElement>(".dlg-h");

  /* ---------------------------------------------------------------- lo que se sabe */
  let sabido: Sabido | null = null;
  let dolares: string | null = null;
  /** El número de la última pregunta: lo que conteste una anterior ya no vale. */
  let pregunta = 0;
  let fallo: "entrar" | "sin-respuesta" | null = null;
  /** Cómo salió pedir los gratis, si no llegaron. */
  let aviso: { aviso: string | null; codigo?: string } | null = null;
  /** Lo que dice el botón de los packs de eventos (#486), si hoy se ofrecen. Nulo, Tu cuenta es la de siempre. */
  let delPack: string | null = null;
  /** La línea de lo que le quedó en su cuenta para pagar (#486), si quedó algo. */
  let deLoQueQuedo: HTMLElement | null = null;
  /** Los gratis ya llegaron y falta volver a leer: lo de antes no sabe de ellos, y ofrecerlos otra vez confunde. */
  let recibidos = false;

  /** Este aparato tiene la llave de la persona. */
  const conLlaveAca = (): boolean => !!persona && !!red && hayCuentaGuardada(red as "mainnet" | "testnet", localStorage, persona);
  /** El servicio dijo que la sesión se cortó: lo leído antes ya no vale, ni que este aparato esté listo. En pleno sorteo no se pide nada. */
  const porConfirmar = (): boolean => fallo === "entrar" && !enPlenoMomento();

  /** Lo que se leyó con la página quieta, para la primera pintada. */
  function loLeido(): LoQueSeVe {
    const quedan = persona ? loQueLeQueda(persona) : null;
    if (!persona || !red || quedan === null) return "esperando";
    // Esa lectura anotó todos sus aparatos: sin ninguno, no preparó nunca. Con alguno de otro lado, falta saber si sigue listo.
    if (!conLlaveAca()) return misCuentas(red, persona, localStorage).cuentas.length ? "esperando" : "nada";
    const e = estadoDe({ red, sesion: { label: ETIQUETA_PROPIA, address: persona }, retomando: false, llave: false, ganadores: 1 });
    const evento = eventoLeido(persona);
    if (evento) hablarDeEventos(evento.prendida);
    return { quedan, sigueAbierto: quedan === 0 && !!evento?.abierto && evento.abierto.quedan > 0 && evento.abierto.termina > Date.now(), regalo: e.delMes ? "mes" : null };
  }
  const loQueSeVe = (): LoQueSeVe => {
    if (sabido) return sabido.aparatos > 0 || conLlaveAca() ? sabido : "nada";
    const leido = recibidos ? "esperando" : loLeido();
    if (leido === "nada") return leido;
    if (porConfirmar()) return "entrar";
    return leido === "esperando" && fallo ? fallo : leido;
  };

  async function preguntar(): Promise<void> {
    const esta = ++pregunta;
    fallo = null;
    pintarEventos();
    const ll = await laLlaveDeTuCuenta();
    const r: LoDeTuCuenta = ll ? await ll.lp.loDeTuCuenta() : { tipo: "sin-respuesta" };
    if (esta !== pregunta) return;
    if (r.tipo === "sabido") {
      sabido = r;
      recibidos = false;
    } else {
      fallo = r.tipo;
      if (r.tipo === "entrar" || recibidos) sabido = null;
    }
    if (!dlg.card.isConnected) return;
    pintarEventos();
    pintarAparato();
    pintarFaltanAlgunos();
    if (!sabido || d.conDolares === false || !red) return;
    dolares = await dolaresDe(red === "mainnet" ? "mainnet" : "testnet", sabido.cuentas, idioma);
    if (esta === pregunta) pintarDolares();
  }

  /* ---------------------------------------------------------------- lo que le queda */
  const eventos = nodo("section", "in-eventos");
  eventos.innerHTML = iconoSvg("estrella", "in-estrella");
  const dice = nodo("p", "in-cuantos");
  dice.setAttribute("role", "status");
  dice.tabIndex = -1;
  const lugarDelBoton = nodo("div", "in-eventos-boton");
  const como = nodo("p", "in-aviso");
  como.setAttribute("role", "status");
  const textoDeEventos = nodo("div", "in-eventos-texto");
  textoDeEventos.append(dice, lugarDelBoton);
  eventos.append(textoDeEventos, como);
  /** Sin eventos: cuándo tiene más y, después de tocar Quiero más eventos, a dónde escribir si no se abrió. */
  const cuando = (import.meta.env.VITE_PEDIR_EVENTOS === "1" || !!import.meta.env.VITE_WHATSAPP_EVENTOS) && sePuedePedir() ? nodo("p", "in-aviso in-cuando") : null;
  if (import.meta.env.VITE_PEDIR_EVENTOS === "1" || !!import.meta.env.VITE_WHATSAPP_EVENTOS) cuando?.setAttribute("role", "status");
  if ((import.meta.env.VITE_PEDIR_EVENTOS === "1" || !!import.meta.env.VITE_WHATSAPP_EVENTOS) && cuando) como.before(cuando);
  /** El mismo mensaje por correo: debajo de esa línea, después de tocar Quiero más eventos. */
  const porCorreo = (import.meta.env.VITE_PEDIR_EVENTOS === "1" || !!import.meta.env.VITE_WHATSAPP_EVENTOS) && cuando ? boton("mini ghost in-por-correo", textoDePedir("porCorreo", idioma), () => fueraDelMomento(() => abrirPorCorreo(idioma))) : null;
  if ((import.meta.env.VITE_PEDIR_EVENTOS === "1" || !!import.meta.env.VITE_WHATSAPP_EVENTOS) && porCorreo) porCorreo.style.cssText = "grid-column:1/-1;justify-self:start";

  function pintarEventos(): void {
    if (import.meta.env.VITE_PACKS_QR === "1" || import.meta.env.VITE_PACKS_QR === "piloto") ponerLoQueQuedo();
    const v = loQueSeVe();
    if (v === "nada") {
      // Se va con el foco adentro (el Probar de nuevo que se tocó): queda en Tu cuenta.
      const teniaElFoco = eventos.contains(document.activeElement);
      eventos.hidden = true;
      eventos.removeAttribute("data-espera");
      if (teniaElFoco) dlg.card.focus({ preventScroll: true });
      return;
    }
    eventos.hidden = false;
    const espera = v === "esperando";
    eventos.toggleAttribute("data-espera", espera);
    const numero = typeof v === "object" && v.quedan > 0 ? v.quedan : 0;
    // Se escribe solo si cambió: el lector lo dice una vez.
    const chico = numero ? tx(numero === 1 ? "inTeQueda" : "inTeQuedan") : "";
    const grande = numero
      ? numero === 1 ? tx("inCuantos1") : tx("inCuantosN").replace("{n}", String(numero))
      : espera ? tx("inEspera")
      : v === "entrar" ? tx("inParaVerlos")
      : v === "sin-respuesta" ? tx("inNoVimos")
      : v.sigueAbierto ? tx("inEventoAbierto")
      : tx(v.regalo ? "inDeRegalo" : "inNoTeQuedan");
    if (dice.dataset.dice !== chico + grande) {
      dice.dataset.dice = chico + grande;
      dice.replaceChildren(...(chico ? [nodo("span", "", chico), " "] : []), nodo("b", "in-cuanto", grande));
      dice.classList.toggle("in-numero", numero > 0);
    }
    pintarElBoton(v);
    pintarElAviso();
  }

  /** Como los botones que ofrecen algo: en el momento del sorteo no está. */
  function ponerLoQueQuedo(): void {
    if (enPlenoMomento()) deLoQueQuedo?.remove();
    else if (deLoQueQuedo && !deLoQueQuedo.isConnected && dlg.card.isConnected) eventos.after(deLoQueQuedo);
  }

  /** Por qué no llegaron los gratis. Como el número, se escribe solo si cambió: el lector lo dice una vez y el error se avisa una vez. */
  function pintarElAviso(): void {
    const texto = aviso?.aviso ?? "";
    if ((como.dataset.dice ?? "") === texto) return;
    como.dataset.dice = texto;
    como.textContent = texto;
    if (aviso?.codigo) avisarError(aviso.codigo, "cuenta", undefined, como);
  }

  /** Lo que se puede hacer con lo que le queda: una cosa sola, y nada hasta que se cierra el resultado del sorteo. */
  function pintarElBoton(v: Exclude<LoQueSeVe, "nada">): void {
    const que =
      v === "sin-respuesta" ? "otra-vez"
      : enPlenoMomento() || v === "esperando" ? null
      : v === "entrar" ? "entrar"
      : v.regalo ? "recibir"
      : v.quedan === 0 && !v.sigueAbierto && (import.meta.env.VITE_PEDIR_EVENTOS === "1" || !!import.meta.env.VITE_WHATSAPP_EVENTOS) && cuando ? "pedir"
      : (import.meta.env.VITE_PACKS_QR === "1" || import.meta.env.VITE_PACKS_QR === "piloto") && delPack ? "pack"
      : v.quedan === 0 && !v.sigueAbierto ? "sumar"
      : import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && compraConDolaresActiva() ? "sumar"
      : null;
    if ((import.meta.env.VITE_PEDIR_EVENTOS === "1" || !!import.meta.env.VITE_WHATSAPP_EVENTOS) && cuando && !(que === "pedir" && cuando.dataset.pedido)) {
      delete cuando.dataset.pedido;
      porCorreo?.remove();
      const linea = que === "pedir" ? lineaParaPedir(idioma, mesRecibido(persona, Date.now())) : "";
      if (cuando.textContent !== linea) cuando.textContent = linea;
    }
    if ((lugarDelBoton.dataset.que ?? "") === (que ?? "") && !((import.meta.env.VITE_PACKS_QR === "1" || import.meta.env.VITE_PACKS_QR === "piloto") && (que === "pack" || que === "pedir") && (lugarDelBoton.dataset.pack ?? "") !== (delPack ?? ""))) return;
    const teniaElFoco = lugarDelBoton.contains(document.activeElement);
    lugarDelBoton.dataset.que = que ?? "";
    if (import.meta.env.VITE_PACKS_QR === "1" || import.meta.env.VITE_PACKS_QR === "piloto") lugarDelBoton.dataset.pack = delPack ?? "";
    const primero = typeof v === "object" && v.regalo === "primero";
    const b =
      que === "otra-vez" ? boton("mini solid", tx("inProbar"), () => void preguntar())
      : que === "entrar" ? boton("mini solid", tx("inPlataEntrar"), confirmarQuienEs)
      : que === "recibir" ? boton("mini solid", primero ? tx("inRecibirPrimeros") : (teclaDelMes(idioma) ?? tx("inTeclaRecibir")), () => void recibir())
      : (import.meta.env.VITE_PACKS_QR === "1" || import.meta.env.VITE_PACKS_QR === "piloto") && que === "pack" ? boton("mini solid", delPack ?? "", () => fueraDelMomento(() => {
          dlg.cerrar();
          hacerDeLaTecla("abrir-sumar");
        }))
      : que === "sumar" ? boton("mini solid", tx("inTeclaSumar"), () => fueraDelMomento(() => {
          dlg.cerrar();
          hacerDeLaTecla("abrir-sumar");
        }))
      : (import.meta.env.VITE_PEDIR_EVENTOS === "1" || !!import.meta.env.VITE_WHATSAPP_EVENTOS) && que === "pedir" ? boton("mini solid", textoDePedir("boton", idioma), () => fueraDelMomento(() => {
          abrirElPedido(idioma);
          if (!cuando) return;
          cuando.dataset.pedido = "1";
          cuando.textContent = textoDePedir("noSeAbrio", idioma);
          if (porCorreo) cuando.after(porCorreo);
        }))
      : null;
    lugarDelBoton.replaceChildren(...(b ? [b] : []));
    if (import.meta.env.VITE_PEDIR_EVENTOS === "1" || !!import.meta.env.VITE_WHATSAPP_EVENTOS) {
      lugarDelBoton.style.cssText = que === "pedir" ? "display:flex;flex-wrap:wrap;gap:12px" : "";
      // Con la compra a la vista, al lado va Sumar: adentro están comprar y el cupón (#725). Con los packs, lo mismo (#486).
      if ((import.meta.env.VITE_PACKS_QR === "1" || import.meta.env.VITE_PACKS_QR === "piloto") && que === "pedir" && delPack) lugarDelBoton.append(boton("mini ghost", delPack, () => fueraDelMomento(() => {
        dlg.cerrar();
        hacerDeLaTecla("abrir-sumar");
      })));
      else if (import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && que === "pedir" && compraConDolaresActiva()) lugarDelBoton.append(boton("mini ghost", tx("inTeclaSumar"), () => fueraDelMomento(() => {
        dlg.cerrar();
        hacerDeLaTecla("abrir-sumar");
      })));
      else if (que === "pedir") lugarDelBoton.append(boton("mini ghost", textoDePedir("cupon", idioma), () => fueraDelMomento(() => {
        dlg.cerrar();
        hacerDeLaTecla("abrir-cupon");
      })));
    }
    // El botón que se tocó se fue: el foco queda en lo que dice ahora.
    if (teniaElFoco) (b ?? dice).focus({ preventScroll: true });
  }

  /** Si el sorteo empezó con Tu cuenta abierta, lo que abre otra pantalla espera: el botón se va, y el foco queda en Tu cuenta. */
  function fueraDelMomento(f: () => void, enMomento: () => boolean = enPlenoMomento): void {
    if (!enMomento()) return f();
    dlg.card.focus({ preventScroll: true });
    pintarEventos();
    pintarAparato();
  }

  function confirmarQuienEs(): void {
    fueraDelMomento(() => void laLlaveDeTuCuenta().then((ll) => ll?.lp.buscarMisCuentas({ ...ll.acciones, volverA: dice }, () => void preguntar())));
  }

  async function recibir(): Promise<void> {
    if (enPlenoMomento()) return fueraDelMomento(() => undefined);
    const b = lugarDelBoton.querySelector("button");
    if (!b || b.disabled) return;
    b.setAttribute("aria-busy", "true");
    b.disabled = true;
    aviso = null;
    pintarElAviso();
    const ll = await laLlaveDeTuCuenta();
    aviso = ll ? await ll.lp.pedirLosGratis() : { aviso: tx("inRegaloNoSalio"), codigo: "LLAVE-08" };
    recibidos = aviso.aviso === null;
    // La tecla de la herramienta también tiene que saber cuántos hay.
    hacerDeLaTecla("releer");
    // Hasta saber cómo quedó, el botón sigue apagado: un segundo toque no los pide otra vez.
    await preguntar();
    b.disabled = false;
    b.removeAttribute("aria-busy");
    // Apagado perdió el foco: si no se fue a otro lado, vuelve al botón, o al número si el botón ya no está.
    if (document.activeElement === document.body) (b.isConnected ? b : dice).focus({ preventScroll: true });
  }

  /* ---------------------------------------------------------------- las puertas */
  function puerta(id: string, dibujo: string, texto: string, alTocar: () => void): HTMLButtonElement {
    const b = boton("in-puerta", "", alTocar);
    b.id = id;
    b.innerHTML = dibujo;
    b.append(nodo("b", "", texto));
    return b;
  }
  const puertas = nodo("div", "in-puertas");
  const misSorteos = puerta("in-mis-sorteos", premioSvg("foto"), tx("inMisSorteos"), () => {
    dlg.cerrar();
    if (location.hash !== "#mis-sorteos") location.hash = "#mis-sorteos";
  });
  puertas.append(misSorteos);
  /** Le faltan los de una cuenta de antes: la puerta donde se traen lo dice, en un lugar que ya estaba. */
  function pintarFaltanAlgunos(): void {
    const puesta = misSorteos.querySelector(".in-faltan");
    if (!red || !hayPorUnir(red, persona, localStorage)) puesta?.remove();
    else if (!puesta) misSorteos.append(nodo("span", "in-faltan", tx("inFaltanAlgunos")));
  }
  const plata = d.conDolares === false ? null : puerta("in-mi-plata", premioSvg("usdc"), tx("inMisDolares"), () => ver("plata"));
  if (plata) puertas.append(plata);
  // Soy una empresa: la pone su módulo con `ponerLaPuertaDeLaEmpresa` (`puertas.ts`). Sin ella, dos puertas.
  const empresa = laPuertaDeLaEmpresa({ persona, red });
  if (empresa) {
    puertas.append(
      puerta("in-mi-empresa", empresa.dibujo, empresa.texto, () => {
        dlg.cerrar();
        empresa.abrir();
      }),
    );
  }
  function pintarDolares(): void {
    if (!plata || dolares === null || plata.querySelector(".in-dolares")) return;
    plata.append(nodo("span", "in-dolares", dolares));
  }

  /* ---------------------------------------------------------------- este aparato */
  const aparato = nodo("div", "in-aparato");
  let paraCual: "celular" | "compu" | null = null;
  const preparar = boton("mini solid", "", () =>
    // Preparar espera además a la lista siguiente, como en la tecla.
    fueraDelMomento(() => {
      dlg.cerrar();
      hacerDeLaTecla("abrir-preparar");
    }, enElMomento),
  );
  preparar.id = "in-preparar";
  const lineaDeAparatos = boton("in-este", "", () => ver("aparatos"));
  lineaDeAparatos.id = "in-aparatos";
  /**
   * Este aparato listo, o el botón que lo prepara. Con la sesión por confirmar no se sabe si sigue listo, pero la lista sigue a un toque:
   * desde ahí se saca. Si todavía no se sabe, su lugar queda guardado (#737). Los dos botones son siempre los
   * mismos: cuando llega un dato, el que ya estaba no pierde el foco ni el toque.
   */
  function pintarAparato(): void {
    const teniaElFoco = aparato.contains(document.activeElement);
    const aca = conLlaveAca();
    const falta = red ? prepararAManoPara(red, persona) : null;
    if (falta && falta !== paraCual) preparar.textContent = tx(falta === "compu" ? "inTeclaCompu" : "inTeclaCelular");
    paraCual = falta ?? paraCual;
    if (!falta) preparar.remove();
    else if (!preparar.parentElement) aparato.prepend(preparar);
    const dice = aca && !porConfirmar() ? tx(esCompu ? "inEstaCompuLista" : "inEsteCelularListo") : aca || (sabido?.aparatos ?? 0) > 0 ? tx("inTusAparatos") : "";
    if (dice && dice !== lineaDeAparatos.textContent) lineaDeAparatos.textContent = dice;
    if (!dice) lineaDeAparatos.remove();
    else if (!lineaDeAparatos.parentElement) aparato.append(lineaDeAparatos);
    if (teniaElFoco && !aparato.contains(document.activeElement)) dlg.card.focus({ preventScroll: true });
  }
  function alLeer(): void {
    pintarEventos();
    pintarAparato();
    pintarFaltanAlgunos();
    if (fallo === "entrar") void otraVezSiHaySesion();
  }
  /** Tu cuenta preguntó antes de que la página pusiera la sesión de la persona: si ahora está, pregunta otra vez en lugar de pedir Google. */
  async function otraVezSiHaySesion(): Promise<void> {
    const esta = pregunta;
    const m = await cargarLlave().catch(() => null);
    if (esta !== pregunta || !dlg.card.isConnected || !red || !persona) return;
    if (m?.sesionGuardada(red as "mainnet" | "testnet", Date.now(), undefined, undefined, persona)) await preguntar();
  }

  /* ---------------------------------------------------------------- las tres vistas */
  const quien = nodo("div", "in-quien");
  if (d.foto) {
    const img = nodo("img");
    img.src = d.foto;
    img.alt = "";
    img.width = 48;
    img.height = 48;
    img.referrerPolicy = "no-referrer";
    img.addEventListener("error", () => img.remove());
    quien.append(img);
  }
  const nombre = d.nombre.trim();
  const textos = nodo("div");
  textos.append(nodo("strong", "", nombre || d.correo), ...(nombre && d.correo ? [nodo("span", "", d.correo)] : []));
  // Muy largos se cortan para que lo demás entre sin deslizar: enteros, al dejar el mouse encima.
  textos.title = [nombre, d.correo].filter(Boolean).join(", ");
  quien.append(textos);
  const salir = boton("acct-out in-salir", tx("inSalir"), () => {
    cerrarParaCambiar();
    d.salir();
  });
  // Verificar la cuenta (#849): con su llave apagada, el armado borra esto y Tu cuenta es la de siempre.
  const confirmado = import.meta.env.VITE_IDENTIDAD === "1" && persona ? lugarDeConfirmado({ address: persona, label: ETIQUETA_PROPIA }, red) : null;
  const volver = (desde: string): HTMLButtonElement =>
    boton("login-modo", tx("inVolver"), () => {
      ver("inicio");
      // La línea de los aparatos se va si se sacó el último: el foco sigue en Tu cuenta. Con poca altura, lo que tiene el foco se trae a la vista.
      const vuelve = document.getElementById(desde) ?? document.getElementById("in-preparar");
      if (vuelve) vuelve.focus();
      else dlg.card.focus({ preventScroll: true });
    });

  function ver(vista: "inicio" | "plata" | "aparatos"): void {
    dlg.cuerpo.dataset.vista = vista;
    // Con poca altura la que se recorre es la tarjeta entera (`ingreso.css`).
    dlg.cuerpo.scrollTop = 0;
    dlg.card.scrollTop = 0;
    if (titulo) titulo.textContent = vista === "inicio" ? tx("inCuentaTitulo") : vista === "plata" ? tx("inMisDolares") : tx("inTusAparatos");
    if (vista === "inicio") {
      dlg.cuerpo.replaceChildren(quien, eventos, ...(confirmado ? [confirmado] : []), puertas, aparato);
      dlg.pie.replaceChildren(salir);
      alLeer();
      return;
    }
    if (vista === "plata") {
      // Entrar abre Google y cambia de cuenta: con un sorteo sin terminar, espera. Se mira al mostrarlo y al tocar.
      if (enPlenoMomento()) {
        dlg.cuerpo.replaceChildren(nodo("p", "in-plata", tx("inPlataDespues")));
        dlg.pie.replaceChildren(volver("in-mi-plata"));
        dlg.card.focus({ preventScroll: true });
        return;
      }
      if (import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && compraConDolaresActiva()) return verLaPlataYVolver();
      const linea = nodo("p", "in-plata", tx("inPlataLinea"));
      if (d.correo) linea.append(" ", nodo("b", "", d.correo));
      const entrar = boton("dlg-main", tx("inPlataEntrar"), () => {
        if (enPlenoMomento()) return ver("plata");
        cerrarParaCambiar();
        abrirLaPlataAlEntrar();
        hacerDeLaTecla("abrir-proveedor");
      });
      dlg.cuerpo.replaceChildren(linea, nodo("p", "in-plata-vuelve", tx("inPlataVolver")), ...(empresa ? [] : [nodo("p", "in-plata-vuelve", tx("inPlataCampanas"))]));
      dlg.pie.replaceChildren(entrar, volver("in-mi-plata"));
    } else {
      const lugar = nodo("div", "in-lista");
      // Está desde antes de que haya algo que decir: así el lector lo oye.
      const noAbrio = nodo("p", "ll-panel-aviso");
      noAbrio.setAttribute("role", "status");
      lugar.append(noAbrio);
      dlg.cuerpo.replaceChildren(lugar);
      dlg.pie.replaceChildren(volver("in-aparatos"));
      void laLlaveDeTuCuenta().then((ll) => {
        if (!lugar.isConnected) return;
        if (!ll) {
          noAbrio.textContent = tx("inNoAbrio");
          lugar.append(boton("mini ghost ll-otra-vez", tx("inProbar"), () => ver("aparatos")));
          return;
        }
        ll.lp.pintarAparatos(lugar, ll.acciones, { dibujo: (tipo) => (tipo === "compu" ? premioSvg("laptop") : premioSvg("celular")), alCambiar: () => void preguntar(), enElMomento: enPlenoMomento, salir: () => salir.click() });
      });
    }
    // Quien no ve la pantalla oye el título nuevo.
    dlg.card.focus({ preventScroll: true });
  }

  /** Mis dólares con vuelta sola (#725): dice si se abre Google, y al cerrar sus dólares la persona está otra vez en su cuenta. */
  function verLaPlataYVolver(): void {
    // Lo que abre su cuenta, ya bajado antes del toque: el navegador deja abrir la ventana de Google solo en el mismo toque.
    void import("../stellar/wallet-pollar").catch(() => undefined);
    const google = seAbreGoogle();
    const linea = nodo("p", "in-plata", tx("inPlataLinea"));
    if (d.correo) linea.append(" ", nodo("b", "", d.correo));
    const irA = (f: () => void) => (): void => {
      if (enPlenoMomento()) return ver("plata");
      cerrarParaCambiar();
      f();
    };
    const campanas = empresa ? [] : [boton("login-modo in-plata-campanas", textoDeComprar("cdCampanas", idioma), irA(() => hacerDeLaTecla("abrir-proveedor")))];
    // Con una cuenta ya abierta acá no se elige nada, y puede no ser de Google: no hay nada más que decir.
    dlg.cuerpo.replaceChildren(...(google ? [linea] : []), nodo("p", "in-plata-vuelve", textoDeComprar("cdVolves", idioma)));
    dlg.pie.replaceChildren(boton("dlg-main", google ? tx("inPlataEntrar") : textoDeComprar("cdVerlos", idioma), irA(() => void irAMisDolares())), ...campanas, volver("in-mi-plata"));
    dlg.card.focus({ preventScroll: true });
  }

  document.addEventListener(AVISO_LEIDO, alLeer);
  // Sumar abre su hoja en el acto: baja con Tu cuenta abierta (#725).
  if (import.meta.env.VITE_COMPRA_CON_DOLARES === "1" && compraConDolaresActiva()) void import("../ui/comprar-flujo").catch(() => undefined);
  if (import.meta.env.VITE_PACKS_QR === "1" || import.meta.env.VITE_PACKS_QR === "piloto") void import("../packs/arranque").then((m) => Promise.all([
    m.botonDeTuCuenta().then((dice) => {
      delPack = dice;
      if (dice && dlg.card.isConnected) pintarEventos();
    }),
    // Lo que le quedó en su cuenta para pagar, debajo de sus eventos y solo si quedó algo.
    m.loQueQuedoEnTuCuenta((f) => fueraDelMomento(() => {
      dlg.cerrar();
      f();
    })).then((linea) => {
      deLoQueQuedo = linea;
      ponerLoQueQuedo();
    }),
  ])).catch(() => undefined);
  ver("inicio");
  void preguntar();
}
