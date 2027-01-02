/**
 * La ventana de comprar un pack de eventos (#486): elegir, confirmar que es ella, el QR grande, y después nada que tocar, o un toque más si la
 * huella va después de pagar. La página se entera sola de que llegó el pago y de que los eventos ya están.
 *
 * - Lo que se ve sale siempre de lo que dice el servicio (`vista.ts`). La ventana no decide si algo se pagó.
 * - Nunca un segundo cobro: pedir el QR otra vez devuelve la compra que sigue viva, y antes de pedir otro se mira si el que venció se pagó.
 * - Cerrarla no corta nada. Lo que sigue lo mira `arranque.ts` de fondo.
 * - Si arranca un sorteo con la ventana abierta, se cierra sola y espera: ese momento es de la sala.
 *
 * - La huella es lo primero que pasa al tocar Ver mi QR o Confirmar que soy yo: con cualquier espera en el medio, algunos navegadores no la abren.
 *   Por eso el precio se pide antes, y el botón duerme hasta que llega.
 *
 * - Mandando dólares digitales el camino es el mismo, con una dirección en lugar del QR (`deposito.ts`). Esa dirección sale recién con la huella puesta,
 *   y solo si es la que calcula esta página.
 *
 * Recibe todo lo de afuera como argumento. Qué se firma lo revisa `huella.ts`.
 */
import "../ui/hoja.css";
import "./packs.css";
import { CORREO, correoEnElNavegador } from "../correo-en-el-navegador";
import { AVISO_MOMENTO } from "../ingreso/tecla";
import { abrirDialogo } from "../ui/dialogo";
import { svgDeLlama } from "../ui/llama-lanuda";
import type { Firmado, PorFirmar } from "../cuenta-para-pagar/contrato";
import type { RedDeDeposito } from "../cuenta-para-pagar/redes";
import type { Aparato } from "../llave/dispositivo";
import { copiarTexto } from "../ui/copiar-texto";
import { mandarTexto } from "../ui/mandar";
import { pintarQr } from "../ui/qr";
import { seAgranda } from "../ui/qr-tocar";
import type { QueSeVe } from "../precios/primera-forma";
import { type PackALaVenta, precioEn } from "./contrato";
import { copiarDelDeposito, pintarElDeposito } from "./deposito";
import { archivoDelQr, guardarElQr } from "./guardar-qr";
import { esSuDireccion, esperaDeLaHuella } from "./huella";
import { cuantoMandar, llegoAlgo, lugarDe, nombreDeRed, pagadoPorStellar } from "./lugar";
import type { LaOrden, PorStellar } from "./por-stellar";
import type { DelServicio, ServicioDePacks } from "./servicio";
import { type ClaveDePacks, type Idioma, bolivianosDichos, dolaresDichos, textoDePacks } from "./textos";
import { type Accion, type CompraViva, type Falla, type Pantalla, type Tarjeta, type Vista, botonDeLaForma, eventosDe, minutosDelQr, precioDicho, tarjetasDe, vistaDe } from "./vista";
import { otrasFormas, sinDolares } from "./vista-deposito";

/** Cada cuánto se pregunta cómo va, en cada estado. Con la página escondida no se pregunta: al volver, en el acto. */
export const CADA_MS: Readonly<Record<CompraViva["estado"], number | null>> = { preparando: 2_000, esperando: 5_000, visto: 4_000, vencida: 20_000, mirando: 30_000, listo: null, toque: 10_000, deposito: 5_000, ajena: 15_000, firmar: null, menos: null };
/** Desde cuándo se dice que sumar los eventos está tardando. */
export const LENTO_MS = 90_000;
/** Con menos que esto, un QR que la persona no estaba viendo no se muestra: no llega a pagarlo. */
const QR_MINIMO_MS = 2 * 60_000;
/** Cada cuánto se renueva el precio mientras la persona lee. */
export const RENOVAR_MS = 90_000;
/** Cuántas veces puede no salir la huella en un aparato que no se sabe si la tiene, antes de mandarla al suyo. */
const SIN_HUELLA = 2;
/** Cuántas veces seguidas sin sesión antes de pedir que entre de nuevo. */
const SIN_SESION = 3;

export interface DepsDeLaVentana {
  idioma: () => Idioma;
  celular: boolean;
  servicio: Pick<ServicioDePacks, "preparar" | "firmar" | "estado">;
  /** La sesión de quien compra. Con `pedir`, si no hay una la pide, y solo corre desde un toque. */
  token: (pedir?: boolean) => Promise<string | null>;
  olvidar: (token: string) => Promise<void>;
  /** Quién compra, para revisar lo que firma, y su correo para avisarle si no vuelve. */
  persona: string;
  correo: string;
  /** Si este aparato puede pedir la huella. Con `otraVez`, vuelve a mirar. */
  aparato: (otraVez?: boolean) => Promise<Aparato>;
  /** Las huellas de esa persona que están acá. */
  huellas: () => Promise<{ rpId: string; mias: string[] }>;
  /** Para probar: con qué se pide la huella. */
  credenciales?: Pick<CredentialsContainer, "get">;
  /** Lo que se vende ahora, o null si no se pudo saber. */
  releer: () => Promise<LoQueSeOfrece | null>;
  /** Empezó a pagar de verdad con esa forma: la próxima vez la ve primero. */
  empezoAPagar: (forma: string) => void;
  /** Cada vez que se sabe algo de la compra, también la primera. */
  alSaber: (c: CompraViva) => void;
  /** Con qué se pide la orden para pagar por Stellar y se ve cómo va. */
  porStellar?: () => Promise<LaOrden>;
  /** Ya hay una orden para pagar ese pack por Stellar: si cierra, se la sigue mirando. */
  alPedirPorStellar?: (id: string, pack: PackALaVenta) => void;
  /** La compra que esperaba ya no hace falta: la pagó de otra forma. */
  dejar?: (orden: string) => void;
  /** Cuántos eventos gratis tiene cada cuenta por mes, o null si hoy no hay. */
  gratis?: number | null;
  ahora?: () => number;
}

/** Lo que se ofrece: los packs, cómo se pagan, y qué cambia al tocar otra forma. */
export interface LoQueSeOfrece {
  /** Ninguno si se abre para ver una compra. */
  packs: readonly PackALaVenta[];
  ve: QueSeVe;
  segun: (tocada: string) => QueSeVe;
  /**
   * Cómo se pagan los dólares digitales: mandándolos a una cuenta suya (`deposito`), por Stellar si entró con la cuenta de antes, o con los que
   * tiene en su cuenta de siempre.
   */
  dolares?: "deposito" | "stellar" | "mis-dolares" | null;
}

export interface ComoAbre extends LoQueSeOfrece {
  formas: readonly { id: string; abierta: boolean }[];
  /** Quien llegó por Sumar eventos y trae un cupón sigue por su camino de siempre. */
  cupon: boolean;
  /** La compra que ya estaba en marcha. */
  compra: CompraViva | null;
  /** Un depósito que empezó hace rato y al que no le llegó nada: no le cambia el camino, y se le ofrece seguirlo. */
  esperaba?: CompraViva | null;
  /** Vuelve de preparar su aparato, con el pack que ya había elegido. */
  elegido?: string | undefined;
  /** Viene a pagarlo con dólares digitales: con lo que ya tiene en su cuenta, o después de preparar el aparato. */
  conDolares?: boolean;
  /** Cuántos eventos le quedan de lo que compró. */
  quedan?: number | undefined;
}

/**
 * Cómo se fue la persona. `momento`: empezó un sorteo y la ventana se corrió sola. `aparato`: tiene que preparar este aparato y volver. `app`: está
 * adentro de otra app, que no deja usar la huella. `mandar`: quiere mandarse lo que le quedó.
 */
export type FinDeLaVentana = "armar" | "cerrada" | "dolares" | "cupon" | "momento" | "aparato" | "app" | "mandar";

const nodo = <K extends keyof HTMLElementTagNameMap>(etiqueta: K, clase = "", texto = ""): HTMLElementTagNameMap[K] => {
  const x = document.createElement(etiqueta);
  if (clase) x.className = clase;
  x.textContent = texto;
  return x;
};
const boton = (clase: string, texto: string, accion: string, alTocar: () => void): HTMLButtonElement => {
  const b = nodo("button", clase, texto);
  b.type = "button";
  b.dataset.accion = accion;
  b.addEventListener("click", alTocar);
  return b;
};

/** Qué se dice cuando el servicio no quiso. */
const IGUAL: ReadonlySet<string> = new Set<Falla>(["sesion", "intentos", "sin-red", "semana", "mandado", "de-paso"]);
const fallaDe = (motivo: string): Falla => (IGUAL.has(motivo) ? (motivo as Falla) : motivo === "interno" || motivo === "cupo-ip" || motivo === "red" ? "sin-red" : motivo === "proveedor" || motivo === "cambio" || motivo === "raro" ? "sin-qr" : "cerrado");
/** El enlace con que sigue en otro aparato: Sumar eventos, que si hace falta pide entrar y abre la compra que quedó. */
const enlaceParaSeguir = (): string => `${location.origin}/?sumar=1#sortear`;

/** Abre la ventana. Termina cuando se cierra, con cómo se fue, el pack que eligió y lo último que se supo de la compra. Nunca lanza. */
export function abrirVentanaDePacks(o: ComoAbre, d: DepsDeLaVentana): Promise<{ fin: FinDeLaVentana; compra: CompraViva | null; pack: PackALaVenta | null; producto: string; conDolares: boolean }> {
  const ahora = d.ahora ?? Date.now;
  return new Promise((resolver) => {
    const tx = (clave: ClaveDePacks, vars: Record<string, string> = {}): string => textoDePacks(clave, d.idioma(), vars);
    let abierta = true;
    let fin: FinDeLaVentana = "cerrada";
    let pantalla: Pantalla = { p: "elegir" };
    let compra: CompraViva | null = null;
    /** El pack que tocó. Con uno solo a la venta no hay nada que elegir. */
    let elegido: PackALaVenta | null = o.packs.length === 1 ? (o.packs[0] ?? null) : null;
    let { packs: aLaVenta, ve } = o;
    /** En qué forma se ven los precios. Cambia solo cuando la persona toca otra: nunca sola. */
    let forma: string | null = ve.primera;
    /** Su forma se cerró con la ventana abierta: los packs siguen como estaban, y al tocar uno se le dice. */
    let seCerro = false;
    /** El precio que tocó, como lo dice el servicio. Nada se firma ni se muestra para pagar con otro. */
    let tocado: string | null = null;
    /** La compra que ya estaba en marcha al abrir: conserva su precio. */
    const deAntes = o.compra?.orden ?? o.esperaba?.orden ?? null;
    let relee: ReturnType<typeof setTimeout> | undefined;
    /** Está pagando con dólares digitales que manda desde su app. */
    let enDeposito = o.conDolares === true || o.compra?.precio?.forma === "dolares";
    /** El QR de la dirección a la vista: en la compu siempre, y en el celular si lo pide. */
    let conQr = !d.celular;
    /** Quiere volver a ver la dirección aunque haya llegado otra cosa. */
    let verLaDireccion = false;
    /** Va a pedirle a alguien que lo pague: después de la huella vuelve ahí. */
    let pideAyuda = false;
    /** De dónde vino a las otras formas, y las formas de un país que ya dejó: ahí no se la manda de vuelta. */
    let deDonde: Pantalla | null = null;
    const dejadas = new Set<string>();
    let stellar: PorStellar | null = null;
    let puesta = "";
    let ocupada = false;
    let sinSesion = 0;
    let vistoDesde: number | null = null;
    /** El QR que la persona ya tiene a la vista, o que se acaba de pedir: ese se muestra hasta que vence. */
    let suQr: string | null = null;
    /** El reloj de este aparato sirve para contar: el QR a la vista tuvo sus minutos. */
    let conHora = false;
    let reloj: ReturnType<typeof setTimeout> | undefined;
    /** El pack que está por pagar, aunque ya no esté a la venta, y lo que hay que firmar para eso. */
    let producto = elegido?.id ?? o.elegido ?? o.compra?.producto ?? "";
    let pedido: PorFirmar | null = null;
    /** Lo firmado que no se llegó a saber si el servicio recibió: se manda otra vez lo mismo, sin otra huella. */
    let firmado: Firmado | null = null;
    let firmando = false;
    const espera = esperaDeLaHuella();
    let sinHuella = 0;
    /** El número del último precio pedido: lo que conteste uno anterior ya no vale. */
    let pregunta = 0;
    let renueva: ReturnType<typeof setTimeout> | undefined;
    let aca: { rpId: string; mias: string[] } = { rpId: location.hostname, mias: [] };
    const sabeDeAca = d.huellas().then((h) => void (aca = h), () => undefined);
    let aparato: Aparato | null = null;
    const miraElAparato = d.aparato().then((a) => void (aparato = a), () => undefined);

    const dlg = abrirDialogo({
      titulo: tx("ventana"),
      forma: "hoja",
      onCerrar: () => {
        abierta = false;
        espera.cortar();
        clearTimeout(reloj);
        clearTimeout(renueva);
        clearTimeout(relee);
        clearInterval(minutero);
        document.removeEventListener("visibilitychange", alVolver);
        document.removeEventListener(AVISO_MOMENTO, alMomento);
        stellar?.cerrar();
        resolver({ fin, compra, pack: elegido, producto, conDolares: enDeposito });
      },
    });
    dlg.card.classList.add("packs-hoja");
    dlg.card.dataset.hoja = "packs";
    /** Con los dólares no hay un proveedor que falle: si no se puede, está cerrado. */
    const queFallo = (motivo: string): Falla => (enDeposito && (motivo === "proveedor" || motivo === "cambio") ? "cerrado" : fallaDe(motivo));
    const irse = (f: FinDeLaVentana): void => {
      fin = f;
      dlg.cerrar();
    };
    const alMomento = (): void => irse("momento");
    document.addEventListener(AVISO_MOMENTO, alMomento);

    const llama = nodo("div", "packs-llama");
    llama.setAttribute("aria-hidden", "true");
    // Una sola zona que se lee sola: lo que pasa y qué hacer, juntos. Los minutos van aparte, para que no se lean a cada rato.
    const dice = nodo("div", "packs-dice");
    dice.id = "packs-dice";
    dice.setAttribute("role", "status");
    dlg.card.setAttribute("aria-describedby", dice.id);
    const lugar = nodo("div", "packs-lugar");
    lugar.hidden = true;
    const porStellar = nodo("div", "packs-stellar");
    const cuadro = nodo("div", "packs-qr");
    const tiempo = nodo("p", "packs-tiempo");
    const packs = nodo("div", "packs-lista");
    const mas = nodo("div", "packs-mas");
    dlg.cuerpo.append(llama, packs, dice, lugar, porStellar, cuadro, tiempo, mas);
    const nombre = dlg.card.querySelector(".dlg-h");
    const aviso = nodo("p", "packs-aviso");
    aviso.setAttribute("role", "status");
    // Está desde el principio y vacío: un lector de pantalla anuncia lo que cambia adentro, no lo que aparece ya escrito.
    const tarda = nodo("p", "packs-aviso packs-tarda");
    tarda.setAttribute("role", "status");

    /** Pasó la hora del QR y el servicio no lo dijo: nadie paga un QR vencido. Con el reloj corrido no se sabe, y se espera al servicio. */
    function sinElVencido(x: Pantalla): Pantalla {
      return conHora && x.p === "compra" && x.compra.estado === "esperando" && x.compra.qr !== null && x.compra.vence <= ahora() ? { p: "compra", compra: { ...x.compra, qr: null } } : x;
    }

    function pintarElTiempo(): void {
      const c = pantalla.p === "compra" ? pantalla.compra : null;
      const quedan = c?.estado === "esperando" && c.qr !== null ? minutosDelQr(c.vence, ahora()) : null;
      if (quedan !== null) conHora = true;
      tiempo.textContent = quedan === null ? "" : quedan === 1 ? tx("quedaUno") : tx("quedan", { n: String(quedan) });
      tiempo.hidden = quedan === null;
    }

    function pintar(nueva: Pantalla): void {
      pantalla = sinElVencido(nueva);
      if (!abierta) return;
      const lento = vistoDesde !== null && ahora() - vistoDesde > LENTO_MS;
      const v = vistaDe(pantalla, { idioma: d.idioma(), celular: d.celular, packs: aLaVenta, forma, ve, ahora: ahora(), lento, quedan: o.quedan ?? 0, deposito: enDeposito, conQr, producto });
      pintarElTiempo();
      if (v.clave === puesta) return decirQueTarda(v);
      puesta = v.clave;
      dlg.card.dataset.fase = v.clave.replace(/^(qr|packs|confirmar|elegir|deposito|ajena|toque|ayuda)-.*/, "$1");
      const varios = pantalla.p === "elegir" && aLaVenta.length > 1 && forma !== null;
      if (nombre) nombre.textContent = varios ? tx("elegi") : deCuantos();
      llama.hidden = v.pose === null;
      if (v.pose) llama.innerHTML = svgDeLlama(v.pose, "grande");
      dice.classList.toggle("packs-espera", v.espera);
      const cuanto = pantalla.p === "elegir" && elegido && !varios ? precioDicho(precioEn(elegido, forma ?? "") ?? elegido.usdc, forma ?? "dolares", d.idioma()) : pantalla.p === "confirmar" ? loQuePaga() : null;
      const lo = [...(v.titulo ? [nodo("strong", "", v.titulo)] : []), ...(cuanto ? [nodo("b", "packs-precio", cuanto)] : []), ...v.lineas.map((l) => nodo("p", "", l))];
      // Con lo mismo escrito no se toca: un lector de pantalla no lo lee dos veces cuando solo despertó el botón.
      if (lo.map((x) => x.outerHTML).join("") !== dice.innerHTML) dice.replaceChildren(...lo);
      packs.hidden = !varios;
      packs.replaceChildren(...(varios ? tarjetasDe(aLaVenta, forma ?? "", d.idioma()).map(tarjeta) : []));
      aviso.textContent = v.aviso ?? "";
      pintarElQr(v);
      pintarElLugar();
      pintarLoDemas(pantalla, v);
      pintarElPie(v);
      decirQueTarda(v);
    }

    /** Junto a los botones, donde se ve siempre. No mueve el foco ni vuelve a pintar nada: la persona puede estar por copiar. */
    function decirQueTarda(v: Vista): void {
      const que = v.tardanza ?? "";
      if (tarda.textContent !== que) tarda.textContent = que;
      const sola = mas.querySelector<HTMLElement>(".dep-sola");
      if (sola) sola.hidden = que !== "";
    }

    /** El título de la ventana: de cuántos eventos es lo que está pagando. */
    function deCuantos(): string {
      const n = pantalla.p === "elegir" || !producto ? 0 : eventosDe(producto);
      return n === 0 ? tx("ventana") : n === 1 ? tx("ventanaDeUno") : tx("ventanaDe", { n: String(n) });
    }

    /** Cada rato, sin que nadie pregunte nada: los minutos, y el QR que justo venció. */
    const minuto = (): void => (sinElVencido(pantalla) === pantalla && !(pantalla.p === "compra" && pantalla.compra.estado === "deposito") ? pintarElTiempo() : pintar(pantalla));

    /** Lo que va a pagar: lo que dice el servicio, o el precio de la tarjeta mientras contesta. */
    function loQuePaga(): string | null {
      if (enDeposito) {
        const usd = (pedido?.precio.forma === "dolares" ? pedido.precio.monto : null) ?? aLaVenta.find((p) => p.id === producto)?.usdc;
        return usd ? dolaresDichos(usd, d.idioma()) : null;
      }
      const bs = pedido?.bs || (aLaVenta.find((p) => p.id === producto)?.bs ?? compra?.bs);
      return bs ? bolivianosDichos(bs, d.idioma()) : null;
    }

    /** A dónde mandar, si es eso lo que se está viendo. */
    const elLugar = () => (pantalla.p === "compra" ? lugarDe(pantalla.compra) : null);
    function pintarElLugar(): void {
      const x = pantalla.p === "compra" && pantalla.compra.estado === "deposito" ? pantalla.compra : null;
      lugar.hidden = x === null;
      lugar.replaceChildren(...(x ? [pintarElDeposito(x, { tx, idioma: d.idioma(), conQr, alTocarRed: (red, b) => void cambiarDeRed(red, b) })] : []));
      if (pantalla.p !== "por-stellar") {
        stellar?.cerrar();
        stellar = null;
        porStellar.replaceChildren();
      }
    }

    function pintarElQr(v: Vista): void {
      const codigo = pantalla.p === "otro-aparato" && pantalla.codigo;
      cuadro.hidden = v.qr === null && !codigo;
      const img = nodo("img");
      if (codigo) {
        img.alt = tx("codigoDibujo");
        cuadro.replaceChildren(img);
        return void pintarQr(img, enlaceParaSeguir(), 260);
      }
      if (v.qr === null) return cuadro.replaceChildren();
      img.src = v.qr;
      img.alt = tx("qrDibujo", { bs: compra ? bolivianosDichos(compra.bs, d.idioma()) : "" });
      cuadro.replaceChildren(img);
      // El de seguir en el celular ya va grande. El de pagar se agranda con un toque, como los demás códigos del sitio.
      seAgranda(img, "banco", v.qr);
    }

    /** Un pack entero es un botón. Se lee de corrido: cuántos eventos, cuánto cuesta y cuánto sale cada uno. */
    function tarjeta(t: Tarjeta): HTMLButtonElement {
      const b = boton(`packs-pack${t.recomendado ? " packs-recomendado" : ""}`, "", "pack", () => {
        elegido = t.pack;
        producto = t.pack.id;
        void hacer(forma === "qr-bo" ? "pagar-qr" : "pagar-dolares");
      });
      b.dataset.pack = t.pack.id;
      b.setAttribute("aria-label", [t.titulo, ...(t.recomendado ? [tx("recomendado")] : []), t.tope, t.precio, t.cadaUno, ...(t.ahorro ? [t.ahorro] : [])].join(". "));
      const que = nodo("span", "packs-que"), cuanto = nodo("span", "packs-cuanto");
      que.append(nodo("b", "", t.titulo), nodo("span", "", t.tope), ...(t.ahorro ? [nodo("i", "", t.ahorro)] : []));
      cuanto.append(nodo("b", "", t.precio), nodo("span", "", t.cadaUno));
      b.append(...(t.recomendado ? [nodo("em", "", tx("recomendado"))] : []), que, cuanto);
      return b;
    }

    /** Lo que va más chico, debajo: nunca una segunda acción principal. */
    function pintarLoDemas(x: Pantalla, v: Vista): void {
      const esperaba = o.esperaba ?? null;
      const seguirlo = esperaba?.precio ? [boton("mini ghost", tx("seguirDeposito", { usd: dolaresDichos(esperaba.precio.monto, d.idioma()) }), "seguir-deposito", () => {
        loVisto = "";
        supo(esperaba);
        seguir();
      })] : [];
      const cupon = o.cupon ? [boton("mini ghost", tx("cupon"), "cupon", () => irse("cupon"))] : [];
      /** El botón de la otra forma: siempre que haya una, sin importar cuál se vea primero. */
      const otra = ve.otra === null ? [] : [boton("mini ghost", botonDeLaForma(ve.otra, ve.mas, d.idioma()), "otra-forma", () => (ve.mas ? pintar({ p: "elegir", otras: true }) : verCon(ve.otra as string)))];
      if (x.p === "elegir" && aLaVenta.length && forma !== null) {
        const terminos = nodo("a", "mini ghost", tx("terminos"));
        terminos.href = "/terminos.html#packs";
        terminos.target = "_blank";
        terminos.rel = "noopener";
        // Todas, con la que nombraba el botón primero.
        const todas = x.otras ? [ve.otra, ...o.formas.filter((f) => f.abierta && f.id !== ve.otra && f.id !== forma).map((f) => f.id)].filter((id): id is string => id !== null).map((id) => boton("mini ghost", botonDeLaForma(id, false, d.idioma()), `forma-${id}`, () => verCon(id))) : otra;
        const tarjetas = aLaVenta.length > 1 ? tarjetasDe(aLaVenta, forma, d.idioma()) : [];
        const contra = tarjetas[0] && tarjetas.some((t) => t.ahorro !== null) ? `${tx("ahorroDe", { n: String(tarjetas[0].pack.eventos) })} ` : "";
        return mas.replaceChildren(...seguirlo, ...todas, ...cupon, nodo("p", "packs-chico", contra + tx("devolver")), terminos);
      }
      if (x.p === "confirmar") return mas.replaceChildren(...(enDeposito ? [boton("mini ghost", tx("otrasFormas"), "otras-formas", () => irALasOtras())] : []), ...otra);
      const aVolver = (): HTMLButtonElement => boton("mini ghost", tx("volver"), "volver", () => void hacer("volver"));
      /** Las formas de un país que hoy atienden. */
      const deUnPais = (sin: ReadonlySet<string> = new Set()): { id: string; texto: string }[] => o.formas.filter((f) => f.abierta && f.id !== "dolares" && f.id !== forma && !sin.has(f.id)).map((f) => ({ id: f.id, texto: botonDeLaForma(f.id, false, d.idioma()) }));
      if (x.p === "otras-formas") return mas.replaceChildren(...otrasFormas(tx, deUnPais(), aLaVenta.length > 1, o.cupon).map((f) => boton("mini ghost", f.texto, f.forma ? `forma-${f.forma}` : f.que, () => (f.forma ? verCon(f.forma) : void hacer(f.que)))), aVolver());
      if (x.p === "sin-dolares") {
        const suPais = deUnPais(dejadas);
        return mas.replaceChildren(...sinDolares(tx, suPais.length > 0, d.gratis ?? null).map((l) => nodo("p", "packs-chico", l)), ...suPais.map((f) => boton("mini ghost", f.texto, `forma-${f.id}`, () => verCon(f.id))), aVolver());
      }
      if (x.p === "por-stellar") return mas.replaceChildren(...(deDonde ? [aVolver()] : []));
      if (x.p === "compra" && x.compra.estado === "deposito") {
        const c = x.compra;
        const pie = nodo("p", "packs-chico dep-sola", v.pie ?? "");
        const n = c.alcanza ? eventosDe(c.alcanza) : 0;
        const usarlos = llegoAlgo(c) && c.alcanza !== null ? [boton("mini ghost", n === 1 ? tx("usarlosEnUno") : tx("usarlosEn", { n: String(n) }), "usarlos-en", () => usarEnOtro(c.alcanza as string))] : [];
        const mostrar = conQr ? [] : [boton("mini ghost", tx("mostrarQr"), "mostrar-qr", () => {
          conQr = true;
          pintar(pantalla);
          lugar.querySelector(".dep-qr")?.scrollIntoView({ block: "center" });
        })];
        return mas.replaceChildren(pie, ...usarlos, ...mostrar, boton("mini ghost", tx("noPuedoAsi"), "no-puedo", () => irALasOtras()));
      }
      if (x.p === "compra" && x.compra.estado === "ajena") return mas.replaceChildren(boton("mini ghost", tx("verDireccion"), "ver-direccion", () => {
        verLaDireccion = true;
        if (compra) pintar({ p: "compra", compra: comoSeVe(compra) });
      }));
      if (x.p === "compra" && x.compra.estado === "esperando" && x.compra.qr !== null) return mas.replaceChildren(...(x.compra.falta ? [] : [nodo("p", "packs-chico", tx("sola"))]));
      const chico = (texto: ClaveDePacks, accion: string, alTocar: () => void): HTMLButtonElement => boton("mini ghost", tx(texto), accion, alTocar);
      if (x.p === "tiene") return mas.replaceChildren(...(x.puedeQr ? [chico("pagarQr", "con-qr", () => void preparar({ con: "qr" }))] : []));
      /** Quien no puede confirmar en este aparato paga igual desde acá, sin confirmar nada. */
      const desdeAca = enDeposito && producto && d.porStellar ? [chico("stellarAca", "por-stellar", () => void hacer("por-stellar"))] : [];
      if (x.p === "otro-aparato") return mas.replaceChildren(...desdeAca, chico("yaNoLoTengo", "sin-aparato", () => pintar({ p: "sin-aparato" })));
      if (x.p === "sin-aparato") return mas.replaceChildren(...((o.quedan ?? 0) > 0 ? [nodo("p", "packs-chico", tx("paraVolver")), chico("escribir", "escribir-cambio", () => void hacer("escribir-cambio"))] : []));
      if (x.p === "sin-clave") return mas.replaceChildren(...desdeAca, x.noPuede ? chico("yaLaPuse", "ya-la-puse", () => void hacer("ya-la-puse")) : chico("seguirEnOtro", "mandar-enlace", () => void hacer("mandar-enlace")));
      if (x.p === "compra" && (x.compra.estado === "toque" || (x.compra.estado === "menos" && aLaVenta.length > 0))) return mas.replaceChildren(chico("mandarLaPlata", "mandar", () => irse("mandar")));
      const cerrado = x.p === "falla" && (x.que === "cerrado" || x.que === "intentos" || x.que === "sin-qr");
      mas.replaceChildren(...(cerrado ? [...conDolares(), ...cupon] : x.p === "compra" && x.compra.estado === "mirando" ? cupon : x.p === "compra" && x.compra.estado === "vencida" && aLaVenta.length > 1 ? [boton("mini ghost", tx("otroPack"), "otro-pack", () => pintar({ p: "elegir" }))] : []));
    }

    /** Con el QR cerrado, los dólares si se atienden: con el pack que tocó, derecho a pagarlo. */
    const conDolares = (): HTMLButtonElement[] =>
      !enDeposito && o.formas.some((f) => f.id === "dolares" && f.abierta) && elegido ? [boton("mini ghost", tx("pagarDolares", { usd: precioDicho(elegido.usdc, "dolares", d.idioma()) }), "pagar-dolares", () => void hacer("pagar-dolares"))] : [];

    /** Las otras formas, desde donde está. También se mira en el momento si mandó algo por otro lado. */
    function irALasOtras(): void {
      deDonde = pantalla;
      pintar({ p: "otras-formas" });
      buscar = true;
      seguir(true);
    }
    let buscar = false;
    /** Con lo que ya llegó, el pack para el que alcanza. */
    function usarEnOtro(id: string): void {
      producto = id;
      elegido = aLaVenta.find((p) => p.id === id) ?? null;
      tocado = elegido?.usdc ?? null;
      void preparar({ con: "deposito" });
    }
    /** Llegó otra cosa, y quiere ver igual a dónde mandar. */
    const comoSeVe = (c: CompraViva): CompraViva => (c.estado === "ajena" && verLaDireccion ? { ...c.deposito, estado: "deposito", orden: c.orden, producto: c.producto, bs: c.bs, ...(c.precio ? { precio: c.precio } : {}) } : c);

    /** Lo que tocó en otra red: la huella ahí mismo, porque lo autorizado sirve para una sola. Si no la pone, sigue marcada la de antes. */
    function cambiarDeRed(red: RedDeDeposito, b: HTMLButtonElement): Promise<void> {
      const x = elLugar();
      if (!x || (firmando && !espera.tardo())) return Promise.resolve();
      const copian = [...dlg.pie.querySelectorAll<HTMLButtonElement>("button")];
      const despertar = (): void => {
        firmando = false;
        for (const y of copian) dormir(y, false);
        b.removeAttribute("aria-busy");
      };
      const puesta = espera.pedir({ ...x.firma, red }, { persona: d.persona, ...aca, usdc: x.usdc, red, ahora: ahora(), ...(d.credenciales ? { credenciales: d.credenciales } : {}) }, () => (aviso.textContent = tx("noAparecio")));
      firmando = true;
      for (const y of copian) dormir(y, true);
      b.setAttribute("aria-busy", "true");
      aviso.textContent = "";
      return puesta
        .then(async (r) => {
          if (!abierta || r === null) return;
          if (!r.ok) {
            despertar();
            aviso.textContent = r.porque === "otro-aparato" ? tx(x.firma.duenos.some((y) => y.aparato === "celular") ? "otroCelular" : "otraCompu") : tx("noSalioLaHuella");
            return;
          }
          const tk = await d.token();
          const s = tk ? await d.servicio.firmar(tk, r.firmado) : { ok: false as const, motivo: "sesion" };
          if (!abierta) return;
          despertar();
          if (s.ok && s.datos.estado !== "ninguna" && !(s.datos.estado === "deposito" && s.datos.red !== red)) {
            supo(s.datos);
            dlg.card.querySelector<HTMLElement>('.dep-redes [aria-checked="true"]')?.focus({ preventScroll: true });
            return seguir();
          }
          aviso.textContent = tx(!s.ok && s.motivo === "huella" ? "noSalioLaHuella" : "sinRedT");
        })
        .catch(despertar);
    }

    /** El panel de pagar por Stellar, adentro de la misma ventana. Cuando llega, los eventos son suyos. */
    async function pagarPorStellar(): Promise<void> {
      const pack = aLaVenta.find((p) => p.id === producto) ?? null;
      if (!pack || !d.porStellar) return pintar({ p: "falla", que: "cerrado" });
      pintar({ p: "por-stellar" });
      const noSePudo = (): void => pintar({ p: "falla", que: "sin-red" });
      const [m, orden] = await Promise.all([import("./por-stellar"), d.porStellar()]).catch(() => [null, null] as const);
      if (!abierta || pantalla.p !== "por-stellar") return;
      if (!m || !orden) return noSePudo();
      stellar?.cerrar();
      stellar = m.ponerPorStellar(porStellar, pack.id, d.correo, orden, {
        pagar: () => {
          if (!abierta) return;
          // El depósito que esperaba no hace falta: el servicio lo suelta solo, y en este navegador no se vuelve a abrir.
          if (compra && lugarDe(compra)) d.dejar?.(compra.orden);
          compra = pagadoPorStellar(pack, ahora());
          d.alSaber(compra);
          pintar({ p: "compra", compra });
        },
        fallar: () => abierta && pantalla.p === "por-stellar" && noSePudo(),
        pedir: (id) => d.alPedirPorStellar?.(id, pack),
      });
    }

    /** La persona tocó otra forma: cambian los precios, y nada más. Tocar no es pagar. */
    function verCon(id: string): void {
      pregunta++;
      pedido = null;
      clearTimeout(renueva);
      if (forma !== null && forma !== id) dejadas.add(forma);
      enDeposito = false;
      pideAyuda = false;
      forma = id;
      ve = oferta.segun(id);
      seCerro = false;
      pintar({ p: "elegir" });
    }

    /** Lo que se lee de nuevo cambia los números y nunca la moneda. Si su forma se cerró, todo queda como estaba hasta que toque un pack. */
    let oferta: LoQueSeOfrece = o;
    async function releerLaOferta(): Promise<void> {
      const nueva = await d.releer().catch(() => null);
      if (!abierta || !nueva) return;
      const aqui = forma === null ? nueva.ve : nueva.segun(forma);
      seCerro = forma !== null && aqui.primera !== forma;
      if (seCerro) return;
      oferta = nueva;
      aLaVenta = nueva.packs;
      ve = aqui;
      elegido = aLaVenta.find((p) => p.id === elegido?.id) ?? (aLaVenta.length === 1 ? (aLaVenta[0] ?? null) : null);
      if (pantalla.p !== "elegir") return;
      // Con los mismos números no se vuelve a pintar: el foco queda donde estaba.
      puesta = puesta && packs.textContent === tarjetasDe(aLaVenta, forma ?? "", d.idioma()).map((t) => tarjeta(t).textContent).join("") && aLaVenta.length > 1 ? puesta : "";
      if (!puesta) pintar(pantalla);
    }
    function releerEn(ms: number): void {
      clearTimeout(relee);
      relee = setTimeout(() => {
        if (!abierta) return;
        if (pantalla.p === "elegir" && document.visibilityState !== "hidden") void releerLaOferta().finally(() => releerEn(RENOVAR_MS));
        else releerEn(RENOVAR_MS);
      }, ms);
    }
    /** El precio que tocó ya no es el de ahora: se leen otra vez y elige de nuevo, con una línea que lo dice. */
    async function precioNuevo(): Promise<void> {
      clearTimeout(renueva);
      pregunta++;
      pedido = null;
      await releerLaOferta();
      if (!abierta) return;
      if (seCerro || !aLaVenta.length || forma === null) return pintar({ p: "falla", que: "cerrado" });
      pintar({ p: "elegir", cambio: true });
    }

    function pintarElPie(v: Vista): void {
      const { accion } = v;
      const nota = v.nota ? [nodo("p", v.importa ? "packs-chico packs-falta" : "packs-chico", v.nota)] : [];
      dlg.pie.hidden = accion === null;
      if (!accion) {
        dlg.pie.replaceChildren();
        mas.append(...nota);
        return dlg.card.focus({ preventScroll: true });
      }
      const b = boton("tecla", accion.texto, accion.que, () => void hacer(accion.que));
      const fila = nodo("div", "packs-fila");
      fila.append(b);
      const { alLado } = v;
      if (alLado) fila.append(boton("mini ghost", alLado.texto, alLado.que, () => void hacer(alLado.que)));
      dormir(b, accion.dormido === true);
      dlg.pie.replaceChildren(tarda, aviso, fila, ...nota);
      if (b.disabled) dlg.card.focus({ preventScroll: true });
      else b.focus({ preventScroll: true });
    }

    const dormir = (b: HTMLButtonElement | null | undefined, si: boolean): void => {
      if (!b) return;
      b.disabled = si;
      b.toggleAttribute("aria-busy", si);
    };

    async function hacer(que: Accion): Promise<void> {
      // Lo primero, y en el mismo turno del toque: la huella.
      if (que === "ver-qr" || que === "confirmar" || que === "usarlos") return ponerLaHuella();
      if (que === "armar") return irse("armar");
      if (que === "cerrar") return irse("cerrada");
      if (que === "cupon") return irse("cupon");
      if (que === "copiar-direccion" || que === "copiar-monto") {
        const x = elLugar();
        if (x) aviso.textContent = await copiarDelDeposito(que === "copiar-monto" ? "monto" : "direccion", x, tx, dlg.card);
        return;
      }
      if (que === "pedirselo") {
        const x = lugarDe(compra);
        if (!x) return;
        const mensaje = tx("ayudaMensaje", { usd: dolaresDichos(cuantoMandar(x), d.idioma()), red: nombreDeRed(x.red), cuenta: x.cuenta });
        const como = await mandarTexto(mensaje);
        // Sin poder mandarlo ni copiarlo queda el mensaje entero: la dirección sola no dice por qué red ni cuánto.
        if (como === "copy" || (como === null && (await copiarTexto(mensaje, dlg.card)))) aviso.textContent = tx("ayudaCopiada");
        else if (como === null) aviso.textContent = mensaje;
        return;
      }
      if (que === "confirmar-antes") {
        pideAyuda = true;
        if (pedido?.precio.forma === "dolares") return ponerLaHuella();
        return preparar();
      }
      if (que === "sin-dolares") return pintar({ p: "sin-dolares", lista: lugarDe(compra) !== null });
      if (que === "por-stellar") {
        deDonde ??= pantalla;
        return pagarPorStellar();
      }
      if (que === "volver") {
        // De una de las otras formas vuelve a la lista, y de la lista a donde estaba.
        if (o.dolares !== "stellar" && (pantalla.p === "sin-dolares" || pantalla.p === "por-stellar") && deDonde && deDonde.p !== "otro-aparato" && deDonde.p !== "sin-clave") return pintar({ p: "otras-formas" });
        const a = o.dolares === "stellar" ? null : deDonde;
        deDonde = null;
        pideAyuda = false;
        const suyo = lugarDe(compra);
        if (suyo && compra && (a === null || a.p === "compra")) return pintar({ p: "compra", compra: comoSeVe(compra) });
        return pintar(a?.p === "confirmar" && pedido ? laDelPedido(pedido) : (a ?? { p: "elegir" }));
      }
      if (que === "pagar-dolares" && !seCerro && elegido && o.dolares === "stellar") {
        producto = elegido.id;
        deDonde = { p: "elegir" };
        return pagarPorStellar();
      }
      if (que === "pagar-dolares" && o.dolares !== "deposito") return irse("dolares");
      if (que === "pagar-qr" || que === "pagar-dolares") {
        enDeposito = que === "pagar-dolares";
        if (seCerro) return pintar({ p: "falla", que: "cerrado" });
        tocado = (elegido && precioEn(elegido, enDeposito ? "dolares" : "qr-bo")) ?? null;
      }
      if (que === "mandar") return irse("mandar");
      if (que === "otro-pack") return pintar({ p: "elegir" });
      if (que === "seguir-celular") return pintar({ p: "otro-aparato", cual: "celular", codigo: true });
      if (que === "mandar-enlace") {
        const como = await mandarTexto(enlaceParaSeguir());
        if (como === "copy") aviso.textContent = tx("enlaceCopiado");
        if (como === null) aviso.textContent = enlaceParaSeguir();
        return;
      }
      if (que === "guardar") {
        const archivo = pantalla.p === "compra" && pantalla.compra.estado === "esperando" && pantalla.compra.qr ? archivoDelQr(pantalla.compra.qr) : null;
        const salio = archivo ? await guardarElQr(archivo) : false;
        if (salio !== null) aviso.textContent = tx(salio ? "guardado" : "noSeGuardo");
        return;
      }
      if (que === "escribir" || que === "escribir-cambio") return escribir(que === "escribir-cambio");
      if (que === "ya-la-puse") {
        aparato = await d.aparato(true).catch(() => null);
        if (!abierta) return;
        return aparato?.puedeSellar ? preparar() : pintar({ p: "sin-clave", noPuede: true });
      }
      if (ocupada) return;
      ocupada = true;
      try {
        // Lo que ya firmó y no se supo si llegó: se manda otra vez, sin otra huella.
        if (firmado && que === "probar") return await mandarLoFirmado(firmado);
        // Con una compra en marcha, o vencida, primero se mira: pudo pagarse recién.
        // Eligió otro pack con el depósito esperando: el servicio deja el de antes, y lo que llegó vale para el nuevo.
        if (compra && compra.estado !== "listo" && compra.estado !== "menos" && compra.estado !== "firmar" && !(lugarDe(compra) && (que === "pagar-dolares" || que === "pagar-qr"))) {
          const tk = await d.token(true);
          if (!abierta) return;
          if (!tk) return;
          const r = await preguntar(tk);
          if (!abierta) return;
          if (!r.ok) return void pintar({ p: "falla", que: queFallo(r.motivo) });
          // Con la compra vencida puede pedir otro QR del mismo pack, o elegir otro.
          if ((que !== "otro-qr" && que !== "pagar-qr") || r.datos.estado !== "vencida") return;
        }
        if (que === "otro-qr" && compra) {
          producto = compra.producto;
          tocado = compra.bs;
        } else if (elegido) producto = elegido.id;
        await preparar();
      } finally {
        ocupada = false;
        seguir();
      }
    }

    function escribir(porElAparato: boolean): void {
      if (!compra && !porElAparato) return;
      const vars = { orden: compra?.orden ?? "", bs: compra ? bolivianosDichos(compra.bs, d.idioma()) : "", n: String(eventosDe(producto)) };
      const usd = compra?.precio ? dolaresDichos(compra.precio.monto, d.idioma()) : "";
      const deQue = compra?.estado === "ajena" ? tx("cartaAjena", { ...vars, moneda: compra.que, red: compra.enRed }) : compra?.precio ? tx("cartaDeposito", { ...vars, usd }) : tx("cartaL", vars);
      const [asunto, carta] = porElAparato ? [tx("cartaCambioT"), tx("cartaCambioL")] : [tx("cartaT", vars), deQue];
      const a = nodo("a");
      if (d.celular) a.href = `mailto:${CORREO}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(carta)}`;
      else {
        // En una compu casi nunca hay un programa de correo puesto: va el de Google en otra pestaña, y esta ventana queda.
        a.href = correoEnElNavegador({ su: asunto, body: carta });
        a.target = "_blank";
        a.rel = "noopener noreferrer";
      }
      a.click();
      aviso.textContent = porElAparato ? tx("escribinosA") : tx("noSeAbrio", vars);
    }

    /**
     * Pide el precio de hoy y lo que hay que firmar. `callada`: la persona está leyendo y no se le cambia nada. `cambio`: el precio se movió mientras
     * confirmaba. Si no hace falta la huella, lo que vuelve ya es su QR.
     */
    async function preparar(m: { con?: "qr" | "saldo" | "deposito"; red?: RedDeDeposito; callada?: boolean; cambio?: boolean } = {}): Promise<void> {
      clearTimeout(renueva);
      const esta = ++pregunta;
      await Promise.all([miraElAparato, sabeDeAca]);
      if (!abierta || esta !== pregunta) return;
      // Antes de pedir nada: en un aparato que no puede pedir la huella no se llega a un botón que no anda.
      if (aparato && !aparato.puedeSellar) {
        if (aparato.enApp) return irse("app");
        return pintar(aparato.tipo === "celular" ? { p: "sin-clave", noPuede: false } : { p: "otro-aparato", cual: "celular", codigo: false });
      }
      const con = m.con ?? (enDeposito ? "deposito" : undefined);
      if (!m.callada) {
        pedido = null;
        firmado = null;
        pintar({ p: "confirmar", producto, listo: false, huella: true, cambio: m.cambio });
      }
      const tk = await d.token(!m.callada);
      if (!abierta || esta !== pregunta || firmando) return;
      // Cerró Confirmá que sos vos: vuelve a donde estaba.
      if (!tk) return m.callada ? undefined : pintar(aLaVenta.length ? { p: "elegir" } : { p: "falla", que: "sesion" });
      const r = await d.servicio.preparar(tk, producto, { ...(con ? { con } : {}), ...(m.red ? { red: m.red } : {}), ...(d.correo ? { correo: d.correo } : {}), ...(tocado !== null ? { visto: { forma: enDeposito ? "dolares" : "qr-bo", monto: tocado } } : {}) });
      if (!abierta || esta !== pregunta || firmando) return;
      if (r.ok) {
        if (r.datos.estado === "ninguna") return pintar({ p: "falla", que: "sin-red" });
        supo(r.datos, m.cambio);
        // Ya había confirmado antes: el QR salió pedido con este toque.
        if (r.datos.estado === "preparando" || r.datos.estado === "esperando") d.empezoAPagar("qr-bo");
        return seguir();
      }
      if (r.motivo === "sesion") await d.olvidar(tk);
      if (r.motivo === "sin-huella") return irse("aparato");
      if (r.motivo === "precio") return precioNuevo();
      // Con el precio de hace un rato en la mano no se corta nada: se vuelve a pedir.
      if (m.callada && pedido && pedido.vale > ahora()) return renovarEn(RENOVAR_MS / 6);
      if (r.motivo === "fila") {
        pintar({ p: "pidiendo", fila: true });
        renueva = setTimeout(() => void preparar({ ...m, callada: false }).catch(() => undefined), Math.min(20_000, Math.max(2_000, (r.reintentarEn ?? 0) - ahora())));
        return;
      }
      pintar({ p: "falla", que: queFallo(r.motivo), hasta: r.desde ?? r.reintentarEn });
    }

    function renovarEn(ms: number): void {
      clearTimeout(renueva);
      renueva = setTimeout(renovar, ms);
    }
    /** El precio se renueva solo mientras el botón está a la vista. Con la página escondida, recién al volver. */
    function renovar(): void {
      if (!abierta || firmando || !pedido || pedido.estado !== "firmar" || (pantalla.p !== "confirmar" && pantalla.p !== "tiene" && pantalla.p !== "sin-dolares" && pantalla.p !== "otras-formas")) return;
      if (document.visibilityState === "hidden") return;
      if (pedido.precio.forma === "dolares") return void preparar({ callada: true, con: "deposito", red: pedido.red });
      void preparar({ callada: true, con: pedido.conSaldo ? "saldo" : "qr" });
    }

    function ponerLaHuella(): Promise<void> {
      if (!pedido || (firmando && !espera.tardo())) return Promise.resolve();
      const p = pedido;
      const usdc = aLaVenta.find((x) => x.id === p.producto)?.usdc ?? null;
      const b = dlg.pie.querySelector<HTMLButtonElement>(".tecla");
      const puesta = espera.pedir(p, { persona: d.persona, ...aca, usdc, ahora: ahora(), ...(d.credenciales ? { credenciales: d.credenciales } : {}) }, () => {
        // Hay celulares que no abren nada ni avisan: acá sigue, con otro toque.
        dormir(b, false);
        b?.focus({ preventScroll: true });
        aviso.textContent = tx("noAparecio");
      });
      firmando = true;
      clearTimeout(renueva);
      dormir(b, true);
      aviso.textContent = "";
      return puesta
        .then(async (r) => {
          // `null`: la pidió otra vez, y sigue ese pedido.
          if (!abierta || r === null) return;
          if (r.ok) {
            dormir(b, true);
            aviso.textContent = "";
            if (!p.conSaldo) d.empezoAPagar(p.precio.forma);
            return mandarLoFirmado(r.firmado);
          }
          firmando = false;
          if (r.porque === "raro") return pintar({ p: "falla", que: "sin-qr" });
          const suya = p.duenos.some((x) => aca.mias.includes(x.credencial));
          if (r.porque === "no-salio" && (suya || ++sinHuella < SIN_HUELLA)) {
            dormir(b, false);
            b?.focus({ preventScroll: true });
            aviso.textContent = tx("noSalioLaHuella");
            return renovarEn(Math.max(1_000, p.vale - ahora() - RENOVAR_MS / 3));
          }
          pintar({ p: "otro-aparato", cual: p.duenos.some((x) => x.aparato === "celular") ? "celular" : "compu", codigo: false });
        })
        .catch(() => void (firmando = false));
    }

    async function mandarLoFirmado(f: Firmado): Promise<void> {
      firmado = f;
      if (pedido?.estado === "firmar" && !pedido.conSaldo) pintar({ p: "pidiendo" });
      const tk = await d.token();
      const r = tk ? await d.servicio.firmar(tk, f) : { ok: false as const, motivo: "sesion" };
      if (!abierta) return;
      firmando = false;
      if (r.ok && r.datos.estado !== "ninguna") {
        firmado = null;
        // La dirección es para la red que autorizó, y para ninguna otra.
        if (r.datos.estado === "deposito" && r.datos.red !== f.red) return pintar({ p: "falla", que: "sin-qr" });
        // Una compra que recién nace es la que la persona va a ver. La que ya estaba puede tener su QR por vencer.
        if (r.datos.estado !== "esperando" || r.datos.qr !== null) suQr = r.datos.orden;
        supo(r.datos);
        return seguir();
      }
      const motivo = r.ok ? "sin-red" : r.motivo;
      if (motivo === "sesion" && tk) await d.olvidar(tk);
      // No se sabe si llegó: Probar de nuevo manda lo mismo.
      if (motivo === "sin-red" || motivo === "red" || motivo === "sesion" || motivo === "interno" || motivo === "cupo-ip") return pintar({ p: "falla", que: fallaDe(motivo) });
      firmado = null;
      if (motivo === "otra-vez") return preparar({ cambio: true });
      if (motivo === "huella" && pedido) {
        puesta = "";
        pintar(laDelPedido(pedido));
        aviso.textContent = tx("noSalioLaHuella");
        return;
      }
      pintar({ p: "falla", que: queFallo(motivo), ...(r.ok ? {} : { hasta: r.desde ?? r.reintentarEn }) });
    }

    /** La pantalla donde se pone la huella que pide el servicio. */
    const laDelPedido = (p: PorFirmar, cambio = false): Pantalla => (p.estado === "toque" ? { p: "compra", compra: p } : p.conSaldo ? { p: "tiene", tiene: p.tiene || p.monto, puedeQr: p.puedeQr } : { p: "confirmar", producto: p.producto, listo: true, huella: true, cambio });

    /** Llegó lo que dice el servicio: se anota y se muestra. */
    function supo(c: CompraViva, cambio = false): void {
      // El número que tocó es el que se cobra. Con otro no se firma ni se muestra ningún QR.
      const pide = c.precio?.forma === "dolares" ? c.precio.monto : c.bs;
      if (tocado !== null && Number(pide) !== Number(tocado) && c.orden !== deAntes && (c.estado === "firmar" || c.estado === "preparando" || c.estado === "esperando" || c.estado === "deposito")) return void precioNuevo();
      const suyo = lugarDe(c);
      // Una dirección que esta página no calculó no se muestra.
      if (suyo && !esSuDireccion(suyo, { persona: d.persona })) return pintar({ p: "falla", que: "sin-qr" });
      enDeposito = c.precio?.forma === "dolares";
      if (c.estado === "firmar" || c.estado === "toque") {
        // Mientras pone la huella no se le cambia lo que está firmando.
        if (firmando) return;
        pedido = c;
        producto = c.producto;
        if (c.estado === "firmar") {
          renovarEn(Math.min(RENOVAR_MS, Math.max(5_000, c.vale - ahora() - 20_000)));
          // Está leyendo las otras formas: el precio nuevo no la saca de ahí.
          if (pantalla.p === "otras-formas" || pantalla.p === "sin-dolares") return;
          return pintar(laDelPedido(c, cambio || c.otraVez));
        }
      }
      vistoDesde = c.estado === "visto" ? (vistoDesde ?? ahora()) : null;
      const quedan = c.estado === "esperando" ? c.vence - ahora() : 0;
      // Un QR por vencer que la persona no estaba viendo no se le da. Si tiene tiempo, desde acá es el suyo.
      const tarde = c.estado === "esperando" && c.qr !== null && suQr !== c.orden && quedan > 0 && quedan < QR_MINIMO_MS;
      if (c.estado === "esperando" && c.qr !== null && !tarde) suQr = c.orden;
      compra = c;
      d.alSaber(c);
      // Mientras elige otro pack, el QR que ya venció no le cambia la pantalla.
      if (pantalla.p === "elegir" && puesta !== "" && c.estado === "vencida") return;
      // Mientras mira otra cosa, el depósito que sigue igual no le salta encima. Lo que llegó, sí.
      const lo = suyo ? `${c.estado}|${suyo.llego}` : c.estado;
      const igual = lo === loVisto;
      loVisto = lo;
      if (suyo && pideAyuda && c.estado === "deposito" && !llegoAlgo(suyo) && pantalla.p !== "elegir") {
        // Una sola vez, apenas confirma: desde ahí va a donde quiera.
        pideAyuda = false;
        return pintar({ p: "sin-dolares", lista: true });
      }
      if (suyo && igual && puesta !== "" && (pantalla.p === "elegir" || pantalla.p === "otras-formas" || pantalla.p === "sin-dolares" || pantalla.p === "por-stellar")) return;
      pintar({ p: "compra", compra: tarde && c.estado === "esperando" ? { ...c, qr: null } : comoSeVe(c) });
    }

    let loVisto = "";

    async function preguntar(tk: string): Promise<DelServicio<CompraViva>> {
      const mirarTodo = buscar;
      buscar = false;
      const r = await (mirarTodo ? d.servicio.estado(tk, compra?.orden ?? null, true) : d.servicio.estado(tk, compra?.orden ?? null));
      if (!r.ok) {
        if (r.motivo === "sesion") await d.olvidar(tk);
        return r;
      }
      if (r.datos.estado === "ninguna") return { ok: false, motivo: "sin-red" };
      supo(r.datos);
      return { ok: true, datos: r.datos };
    }

    async function vuelta(): Promise<void> {
      if (!abierta || ocupada || firmando || !compra || document.visibilityState === "hidden") return;
      const tk = await d.token();
      if (!abierta || ocupada || firmando) return;
      const r = tk ? await preguntar(tk) : { ok: false as const, motivo: "sesion" };
      // Sin red se sigue con lo que hay a la vista: el QR sirve igual.
      sinSesion = !r.ok && r.motivo === "sesion" ? sinSesion + 1 : 0;
      if (sinSesion >= SIN_SESION && abierta && !ocupada) pintar({ p: "falla", que: "sesion" });
      else if (r.ok === false && pantalla.p === "compra" && abierta) pintar(pantalla);
    }

    function seguir(ya = false): void {
      clearTimeout(reloj);
      // Mientras pide que entre de nuevo no se pregunta: lo que sigue es su toque.
      if (!abierta || !compra || firmado || (pantalla.p !== "compra" && pantalla.p !== "elegir" && pantalla.p !== "otras-formas" && pantalla.p !== "sin-dolares" && pantalla.p !== "por-stellar" && !(pantalla.p === "falla" && pantalla.que === "sin-red"))) return;
      const cada = CADA_MS[compra.estado];
      if (cada === null) return;
      reloj = setTimeout(() => void vuelta().finally(() => seguir()), ya ? 0 : cada);
    }
    const alVolver = (): void => {
      if (document.visibilityState !== "visible") return;
      minuto();
      renovar();
      if (pantalla.p === "elegir" && aLaVenta.length) void releerLaOferta();
      buscar = lugarDe(compra) !== null;
      seguir(true);
    };
    document.addEventListener("visibilitychange", alVolver);
    const minutero = setInterval(minuto, 5_000);

    if (o.compra) supo(o.compra);
    else if (o.elegido && (o.conDolares || forma === "qr-bo")) {
      elegido = aLaVenta.find((p) => p.id === o.elegido) ?? elegido;
      if (o.conDolares) forma = "dolares";
      void hacer(o.conDolares ? "pagar-dolares" : "pagar-qr");
    } else pintar({ p: "elegir" });
    releerEn(RENOVAR_MS);
    seguir();
  });
}
