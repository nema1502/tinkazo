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
 * Recibe todo lo de afuera como argumento. Qué se firma lo revisa `huella.ts`.
 */
import "../ui/hoja.css";
import "./packs.css";
import { CORREO, correoEnElNavegador } from "../correo-en-el-navegador";
import { AVISO_MOMENTO } from "../ingreso/tecla";
import { abrirDialogo } from "../ui/dialogo";
import { svgDeLlama } from "../ui/llama-lanuda";
import type { Firmado, PorFirmar } from "../cuenta-para-pagar/contrato";
import type { Aparato } from "../llave/dispositivo";
import { mandarTexto } from "../ui/mandar";
import { pintarQr } from "../ui/qr";
import { seAgranda } from "../ui/qr-tocar";
import type { QueSeVe } from "../precios/primera-forma";
import { type PackALaVenta, type Topes, precioEn, sonSueltos } from "./contrato";
import { archivoDelQr, guardarElQr } from "./guardar-qr";
import { esperaDeLaHuella, recordarLaCuenta } from "./huella";
import type { DelServicio, ServicioDePacks } from "./servicio";
import { type ClaveDePacks, type Idioma, bolivianosDichos, textoDePacks } from "./textos";
import { type Accion, type CompraViva, type Falla, type Pantalla, type Tarjeta, type Vista, botonDeLaForma, eventosDe, minutosDelQr, precioDicho, tarjetasDe, vistaDe } from "./vista";

/** Cada cuánto se pregunta cómo va, en cada estado. Con la página escondida no se pregunta: al volver, en el acto. */
export const CADA_MS: Readonly<Record<CompraViva["estado"], number | null>> = { preparando: 2_000, esperando: 5_000, visto: 4_000, vencida: 20_000, mirando: 30_000, listo: null, toque: 10_000, firmar: null, menos: null };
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
  /** Esa compra se cerró en otro lado: no hay nada más que seguir. */
  yaNoSigue?: (orden: string) => void;
  ahora?: () => number;
}

/** Lo que se ofrece: los packs, cómo se pagan, y qué cambia al tocar otra forma. */
export interface LoQueSeOfrece {
  /** Ninguno si se abre para ver una compra. */
  packs: readonly PackALaVenta[];
  ve: QueSeVe;
  segun: (tocada: string) => QueSeVe;
  /** Cuántos sorteos entran por día y por mes, si se sabe. */
  topes?: Topes | null;
}

export interface ComoAbre extends LoQueSeOfrece {
  formas: readonly { id: string; abierta: boolean }[];
  /** Quien llegó por Sumar eventos y trae un cupón sigue por su camino de siempre. `pedir`: por ahí también se piden eventos. */
  cupon: boolean;
  pedir?: boolean | undefined;
  /** La compra que ya estaba en marcha. */
  compra: CompraViva | null;
  /** Vuelve de preparar su aparato, con el pack que ya había elegido. */
  elegido?: string | undefined;
  /** Cuántos eventos le quedan de lo que compró. */
  quedan?: number | undefined;
  /** Tocó Usarlos: paga ese pack con lo que tiene en su cuenta, en millonésimas. No mira qué se ofrece: su plata se usa también con el QR cerrado. */
  usar?: { producto: string; tiene: number } | undefined;
  /** No se pudo saber si tiene una compra en marcha: se le dice, y no se le ofrece pagar otra. */
  sinVer?: boolean | undefined;
}

/**
 * Cómo se fue la persona. `momento`: empezó un sorteo y la ventana se corrió sola. `aparato`: tiene que preparar este aparato y volver. `app`: está
 * adentro de otra app, que no deja usar la huella. `mandar`: quiere mandarse lo que le quedó. `otra-vez`: no se pudo ver su compra, y
 * quiere probar de nuevo.
 */
export type FinDeLaVentana = "armar" | "cerrada" | "dolares" | "cupon" | "momento" | "aparato" | "app" | "mandar" | "otra-vez";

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
const IGUAL: ReadonlySet<string> = new Set<Falla>(["sesion", "intentos", "sin-red", "semana", "mandado", "mandando", "terminada"]);
const fallaDe = (motivo: string): Falla => (IGUAL.has(motivo) ? (motivo as Falla) : motivo === "aparato-perdido" ? "perdido" : motivo === "interno" || motivo === "cupo-ip" || motivo === "red" ? "sin-red" : motivo === "proveedor" || motivo === "cambio" ? "sin-qr" : "cerrado");
/** El enlace con que sigue en otro aparato: Sumar eventos, que si hace falta pide entrar y abre la compra que quedó. En el piloto lleva su marca: sin ella, allá no se ve. */
const enlaceParaSeguir = (): string => `${location.origin}/?sumar=1${import.meta.env.VITE_PACKS_QR === "piloto" ? "&piloto=packs" : ""}#sortear`;

/** Abre la ventana. Termina cuando se cierra, con cómo se fue, el pack que eligió y lo último que se supo de la compra. Nunca lanza. */
export function abrirVentanaDePacks(o: ComoAbre, d: DepsDeLaVentana): Promise<{ fin: FinDeLaVentana; compra: CompraViva | null; pack: PackALaVenta | null; producto: string }> {
  const ahora = d.ahora ?? Date.now;
  return new Promise((resolver) => {
    const tx = (clave: ClaveDePacks, vars: Record<string, string> = {}): string => textoDePacks(clave, d.idioma(), vars, sueltos());
    let abierta = true;
    let fin: FinDeLaVentana = "cerrada";
    let pantalla: Pantalla = { p: "elegir" };
    let compra: CompraViva | null = null;
    /** El pack que tocó. Con uno solo a la venta no hay nada que elegir. */
    let elegido: PackALaVenta | null = o.usar ? (o.packs.find((p) => p.id === o.usar?.producto) ?? null) : o.packs.length === 1 ? (o.packs[0] ?? null) : null;
    /** Está pagando con lo que ya tiene en su cuenta. */
    let usando = o.usar !== undefined;
    let { packs: aLaVenta, ve } = o;
    let oferta: LoQueSeOfrece = o;
    /** En qué forma se ven los precios. Cambia solo cuando la persona toca otra: nunca sola. */
    let forma: string | null = ve.primera;
    /** Su forma se cerró con la ventana abierta: los packs siguen como estaban, y al tocar uno se le dice. */
    let seCerro = false;
    /** El precio que tocó, como lo dice el servicio. Nada se firma ni se muestra para pagar con otro. */
    let tocado: string | null = null;
    /** La compra que ya estaba en marcha al abrir: conserva su precio. */
    const deAntes = o.compra?.orden ?? null;
    let relee: ReturnType<typeof setTimeout> | undefined;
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
    let producto = o.usar?.producto ?? elegido?.id ?? o.elegido ?? o.compra?.producto ?? "";
    let pedido: PorFirmar | null = null;
    /** Lo firmado que no se llegó a saber si el servicio recibió: se manda otra vez lo mismo, sin otra huella. */
    let firmado: Firmado | null = null;
    let firmando = false;
    const espera = esperaDeLaHuella();
    /** Lo que se elige, o lo que se está pagando, son sorteos sueltos: así se dice. */
    function sueltos(): boolean {
      if (pantalla.p === "compra") return pantalla.compra.sueltos === true;
      if (pantalla.p === "elegir") return aLaVenta.length > 0 && aLaVenta.every(sonSueltos);
      const suyo = aLaVenta.find((p) => p.id === producto);
      return suyo ? sonSueltos(suyo) : (pedido?.sueltos ?? compra?.sueltos ?? false);
    }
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
        resolver({ fin, compra, pack: elegido, producto });
      },
    });
    dlg.card.classList.add("packs-hoja");
    dlg.card.dataset.hoja = "packs";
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
    const cuadro = nodo("div", "packs-qr");
    const tiempo = nodo("p", "packs-tiempo");
    const packs = nodo("div", "packs-lista");
    const mas = nodo("div", "packs-mas");
    dlg.cuerpo.append(llama, packs, dice, cuadro, tiempo, mas);
    const nombre = dlg.card.querySelector(".dlg-h");
    const aviso = nodo("p", "packs-aviso");
    aviso.setAttribute("role", "status");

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
      const v = vistaDe(pantalla, { idioma: d.idioma(), celular: d.celular, packs: aLaVenta, forma, ve, ahora: ahora(), lento, quedan: o.quedan ?? 0, topes: oferta.topes ?? null, sueltos: sueltos() });
      pintarElTiempo();
      if (v.clave === puesta) return;
      puesta = v.clave;
      dlg.card.dataset.fase = v.clave.replace(/^(qr|packs|confirmar|elegir|menos|tiene)-.*/, "$1");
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
      pintarLoDemas(pantalla);
      pintarElPie(v);
    }

    /** El título de la ventana: de cuántos eventos es lo que está pagando. */
    function deCuantos(): string {
      const n = pantalla.p === "elegir" || !producto ? 0 : eventosDe(producto);
      return n === 0 ? tx("ventana") : n === 1 ? tx("ventanaDeUno") : tx("ventanaDe", { n: String(n) });
    }

    /** Cada rato, sin que nadie pregunte nada: los minutos, y el QR que justo venció. */
    const minuto = (): void => (sinElVencido(pantalla) === pantalla ? pintarElTiempo() : pintar(pantalla));

    /** Lo que va a pagar en bolivianos: lo que dice el servicio, o el precio de la tarjeta mientras contesta. */
    function loQuePaga(): string | null {
      const bs = pedido?.bs || (aLaVenta.find((p) => p.id === producto)?.bs ?? compra?.bs);
      return bs ? bolivianosDichos(bs, d.idioma()) : null;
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
        usando = false;
        elegido = t.pack;
        producto = t.pack.id;
        void hacer(forma === "qr-bo" ? "pagar-qr" : "pagar-dolares");
      });
      b.dataset.pack = t.pack.id;
      b.setAttribute("aria-label", [t.titulo, ...(t.recomendado ? [tx("recomendado")] : []), ...(t.tope ? [t.tope] : []), t.precio, t.cadaUno, ...(t.ahorro ? [t.ahorro] : [])].join(". "));
      const que = nodo("span", "packs-que"), cuanto = nodo("span", "packs-cuanto");
      que.append(nodo("b", "", t.titulo), ...(t.tope ? [nodo("span", "", t.tope)] : []), ...(t.ahorro ? [nodo("i", "", t.ahorro)] : []));
      cuanto.append(nodo("b", "", t.precio), nodo("span", "", t.cadaUno));
      b.append(...(t.recomendado ? [nodo("em", "", tx("recomendado"))] : []), que, cuanto);
      return b;
    }

    /** Lo que va más chico, debajo: nunca una segunda acción principal. */
    function pintarLoDemas(x: Pantalla): void {
      // Un pago que no salió nunca le saca el cupón a quien lo trae. Tampoco uno en marcha, si se encontró con él al tocar Sumar eventos: quien recién
      // compra ya lo tuvo al lado de los packs, y mientras paga no hace falta otro botón.
      const cupon = o.cupon ? [boton("mini ghost", tx(o.pedir && x.p === "elegir" ? "cuponOPedir" : "cupon"), "cupon", () => irse("cupon"))] : [];
      const cuponDeVuelta = deAntes === null ? [] : cupon;
      /** El botón de la otra forma: siempre que haya una, sin importar cuál se vea primero. */
      const otra = ve.otra === null ? [] : [boton("mini ghost", botonDeLaForma(ve.otra, ve.mas, d.idioma()), "otra-forma", () => (ve.mas ? pintar({ p: "elegir", otras: true }) : verCon(ve.otra as string)))];
      if (x.p === "elegir" && aLaVenta.length && forma !== null) {
        const terminos = nodo("a", "mini ghost", tx("terminos"));
        terminos.href = "/terminos.html#packs";
        terminos.target = "_blank";
        terminos.rel = "noopener";
        // Todas, con la que nombraba el botón primero.
        const todas = x.otras ? [ve.otra, ...o.formas.filter((f) => f.abierta && f.id !== ve.otra && f.id !== forma).map((f) => f.id)].filter((id): id is string => id !== null).map((id) => boton("mini ghost", botonDeLaForma(id, false, d.idioma()), `forma-${id}`, () => verCon(id))) : otra;
        return mas.replaceChildren(...todas, ...cupon, nodo("p", "packs-chico", tx("devolver")), terminos);
      }
      if (x.p === "confirmar") return mas.replaceChildren(...otra);
      if (x.p === "compra" && x.compra.estado === "esperando" && x.compra.qr !== null) return mas.replaceChildren(...(x.compra.falta ? [] : [nodo("p", "packs-chico", tx("sola"))]), ...cuponDeVuelta);
      const chico = (texto: ClaveDePacks, accion: string, alTocar: () => void): HTMLButtonElement => boton("mini ghost", tx(texto), accion, alTocar);
      if (x.p === "tiene") return mas.replaceChildren(...(x.puedeQr && !usando ? [chico("pagarQr", "con-qr", () => ((usando = false), void preparar({ con: "qr" })))] : []));
      if (x.p === "otro-aparato") return mas.replaceChildren(chico("yaNoLoTengo", "sin-aparato", () => pintar({ p: "sin-aparato", ...(pedido?.estado === "toque" ? { pago: { orden: pedido.orden, bs: pedido.bs } } : {}) })));
      if (x.p === "otra-cuenta") return mas.replaceChildren(chico("escribir", "escribir-cuenta", () => void hacer("escribir-cuenta")));
      if (x.p === "sin-aparato" && x.pago) return mas.replaceChildren(...((o.quedan ?? 0) > 0 ? [chico("armar", "armar", () => irse("armar"))] : []));
      if (x.p === "falla" && x.que === "fecha" && x.pagada !== undefined) return mas.replaceChildren(chico("escribir", "escribir", () => void hacer("escribir")));
      if (x.p === "sin-aparato") return mas.replaceChildren(...((o.quedan ?? 0) > 0 ? [nodo("p", "packs-chico", tx("paraVolver")), chico("escribir", "escribir-cambio", () => void hacer("escribir-cambio"))] : []));
      if (x.p === "sin-clave") return mas.replaceChildren(x.noPuede ? chico("yaLaPuse", "ya-la-puse", () => void hacer("ya-la-puse")) : chico("seguirEnOtro", "mandar-enlace", () => void hacer("mandar-enlace")));
      if (x.p === "compra" && (x.compra.estado === "toque" || x.compra.estado === "menos")) return mas.replaceChildren(chico("mandarLaPlata", "mandar", () => irse("mandar")), ...cuponDeVuelta);
      const cerrado = x.p === "falla" && (x.que === "cerrado" || x.que === "intentos" || x.que === "sin-qr");
      // Una que mira una persona no ocupa el lugar: mientras tanto puede comprar otro.
      const otroPack = x.p === "compra" && forma !== null && ((x.compra.estado === "vencida" && aLaVenta.length > 1) || (x.compra.estado === "mirando" && aLaVenta.length > 0)) ? [boton("mini ghost", tx("otroPack"), "otro-pack", () => pintar({ p: "elegir" }))] : [];
      const devuelta = x.p === "compra" && x.compra.estado === "vencida" && x.compra.devuelta ? [chico("escribir", "escribir", () => void hacer("escribir"))] : [];
      mas.replaceChildren(...(cerrado ? conDolares() : otroPack), ...devuelta, ...(x.p === "falla" ? cupon : x.p === "compra" && x.compra.estado !== "listo" ? cuponDeVuelta : []));
    }

    /** Con el QR cerrado, los dólares si se atienden: con el pack que tocó, derecho a pagarlo. */
    const conDolares = (): HTMLButtonElement[] =>
      o.formas.some((f) => f.id === "dolares" && f.abierta) && elegido ? [boton("mini ghost", tx("pagarDolares", { usd: precioDicho(elegido.usdc, "dolares", d.idioma()) }), "pagar-dolares", () => irse("dolares"))] : [];

    /** La persona tocó otra forma: cambian los precios, y nada más. Tocar no es pagar. */
    function verCon(id: string): void {
      pregunta++;
      pedido = null;
      clearTimeout(renueva);
      forma = id;
      ve = oferta.segun(id);
      seCerro = false;
      pintar({ p: "elegir" });
    }

    /** Lo que se lee de nuevo cambia los números y nunca la moneda. Si su forma se cerró, todo queda como estaba hasta que toque un pack. */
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
      // Llegó menos y se abrió sin los packs: si ahora hay algo a la venta, puede elegir otro.
      if (pantalla.p === "compra" && pantalla.compra.estado === "menos" && forma === null && ve.primera !== null) {
        forma = ve.primera;
        return pintar(pantalla);
      }
      if (pantalla.p !== "elegir") return;
      // Con los mismos números no se vuelve a pintar: el foco queda donde estaba.
      puesta = puesta && packs.textContent === tarjetasDe(aLaVenta, forma ?? "", d.idioma()).map((t) => tarjeta(t).textContent).join("") && aLaVenta.length > 1 ? puesta : "";
      if (!puesta) pintar(pantalla);
    }
    /** Llegó menos que lo del pack, y no se sabe qué otro puede elegir: la oferta no contestó, o está cerrada. */
    const sinPacksParaElegir = (): boolean => pantalla.p === "compra" && pantalla.compra.estado === "menos" && forma === null;
    function releerEn(ms: number): void {
      clearTimeout(relee);
      relee = setTimeout(() => {
        if (!abierta) return;
        if ((pantalla.p === "elegir" || sinPacksParaElegir()) && document.visibilityState !== "hidden") void releerLaOferta().finally(() => releerEn(RENOVAR_MS));
        else releerEn(RENOVAR_MS);
      }, ms);
    }
    /** El precio que tocó ya no es el de ahora: se leen otra vez y elige de nuevo, con una línea que lo dice. */
    async function precioNuevo(): Promise<void> {
      clearTimeout(renueva);
      pregunta++;
      pedido = null;
      // Se abrió para ver una compra, sin nada elegido: lo que se está pagando es con el QR.
      forma ??= "qr-bo";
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
      dormir(b, accion.dormido === true);
      dlg.pie.replaceChildren(aviso, fila, ...nota);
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
      if (que === "pagar-dolares") return irse("dolares");
      if (que === "pagar-qr") {
        if (seCerro) return pintar({ p: "falla", que: "cerrado" });
        tocado = (elegido && precioEn(elegido, "qr-bo")) ?? null;
      }
      if (que === "mandar") return irse("mandar");
      if (que === "probar" && pantalla.p === "falla" && pantalla.que === "sin-ver") return irse("otra-vez");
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
      if (que === "escribir" || que === "escribir-cambio" || que === "escribir-cuenta") return escribir(que);
      // Fue ella: vale la de ahora, y vuelve al mismo botón. La huella sale de ese otro toque.
      if (que === "seguir-cuenta" && pedido) {
        recordarLaCuenta({ persona: d.persona }, pedido.cuenta);
        return pedido.estado === "firmar" && pedido.vale <= ahora() ? preparar() : pintar(laDelPedido(pedido));
      }
      if (que === "ya-la-puse") {
        aparato = await d.aparato(true).catch(() => null);
        if (!abierta) return;
        return aparato?.puedeSellar ? preparar() : pintar({ p: "sin-clave", noPuede: true });
      }
      if (ocupada) return;
      ocupada = true;
      try {
        // Lo que ya firmó y no se supo si llegó: se manda otra vez, sin otra huella. Si hace falta entrar, sale de este mismo toque.
        if (firmado && que === "probar") {
          const f = firmado;
          return (await d.token(true)) && abierta ? await mandarLoFirmado(f) : undefined;
        }
        // Con una compra en marcha, o vencida, primero se mira: pudo pagarse recién.
        if (compra && compra.estado !== "listo" && compra.estado !== "menos" && compra.estado !== "firmar") {
          const tk = await d.token(true);
          if (!abierta) return;
          if (!tk) return;
          const r = await preguntar(tk);
          if (!abierta) return;
          if (!r.ok) return void pintar({ p: "falla", que: fallaDe(r.motivo) });
          // Con la compra vencida puede pedir otro QR del mismo pack, o elegir otro. Con la que mira una persona, elegir otro.
          const sigue = r.datos.estado === "vencida" ? que === "otro-qr" || que === "pagar-qr" : r.datos.estado === "mirando" && que === "pagar-qr";
          if (!sigue) return;
        }
        if (que === "otro-qr" && compra) {
          producto = compra.producto;
          tocado = compra.bs;
        } else if (elegido) producto = elegido.id;
        await preparar(usando ? { con: "saldo" } : {});
      } finally {
        ocupada = false;
        seguir();
      }
    }

    function escribir(que: "escribir" | "escribir-cambio" | "escribir-cuenta"): void {
      const sinCompra = que !== "escribir";
      if (!compra && !sinCompra) return;
      const pago = pantalla.p === "sin-aparato" ? pantalla.pago : undefined;
      const vars = pago ? { orden: pago.orden, bs: bolivianosDichos(pago.bs, d.idioma()), n: "" } : { orden: compra?.orden ?? "", bs: compra ? bolivianosDichos(compra.bs, d.idioma()) : "", n: String(eventosDe(producto)) };
      const [asunto, carta] = que === "escribir-cambio" ? [pago ? tx("cartaT", vars) : tx("cartaCambioT"), pago ? tx("cartaCambioPagoL", vars) : tx("cartaCambioL")] : que === "escribir-cuenta" ? [tx("cartaCuentaT"), tx("cartaCuentaL")] : [tx("cartaT", vars), tx(compra?.estado === "mirando" && compra.sinPago ? "cartaSinQrL" : "cartaL", vars)];
      const a = nodo("a");
      if (d.celular) a.href = `mailto:${CORREO}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(carta)}`;
      else {
        // En una compu casi nunca hay un programa de correo puesto: va el de Google en otra pestaña, y esta ventana queda.
        a.href = correoEnElNavegador({ su: asunto, body: carta });
        a.target = "_blank";
        a.rel = "noopener noreferrer";
      }
      a.click();
      aviso.textContent = sinCompra && !pago ? tx("escribinosA") : tx("noSeAbrio", vars);
    }

    /**
     * Pide el precio de hoy y lo que hay que firmar. `callada`: la persona está leyendo y no se le cambia nada. `cambio`: el precio se movió mientras
     * confirmaba. Si no hace falta la huella, lo que vuelve ya es su QR.
     */
    async function preparar(m: { con?: "qr" | "saldo"; callada?: boolean; cambio?: boolean } = {}): Promise<void> {
      clearTimeout(renueva);
      const esta = ++pregunta;
      await Promise.all([miraElAparato, sabeDeAca]);
      if (!abierta || esta !== pregunta) return;
      // Antes de pedir nada: en un aparato que no puede pedir la huella no se llega a un botón que no anda.
      if (aparato && !aparato.puedeSellar) {
        if (aparato.enApp) return irse("app");
        return pintar(aparato.tipo === "celular" ? { p: "sin-clave", noPuede: false } : { p: "otro-aparato", cual: "celular", codigo: false });
      }
      if (!m.callada) {
        pedido = null;
        firmado = null;
        pintar(m.con === "saldo" ? { p: "tiene", tiene: o.usar?.tiene ?? 0, paga: null, puedeQr: false } : { p: "confirmar", producto, listo: false, huella: true, cambio: m.cambio });
      }
      const tk = await d.token(!m.callada);
      if (!abierta || esta !== pregunta || firmando) return;
      // Cerró Confirmá que sos vos: vuelve a donde estaba.
      if (!tk) return m.callada ? undefined : pintar(aLaVenta.length ? { p: "elegir" } : { p: "falla", que: "sesion" });
      const r = await d.servicio.preparar(tk, producto, { ...(m.con ? { con: m.con } : {}), ...(d.correo ? { correo: d.correo } : {}), aca: aca.mias, ...(tocado !== null ? { visto: { forma: "qr-bo", monto: tocado } } : {}) });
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
      if (r.motivo === "otro-aparato") return pintar({ p: "otro-aparato", cual: r.aparato ?? "celular", codigo: false });
      if (r.motivo === "precio") return precioNuevo();
      // Iba a pagar con lo que tenía y ya no alcanza: se le ofrece lo que haya.
      if (r.motivo === "saldo" && m.con === "saldo") return (usando = false), preparar();
      // Con el precio de hace un rato en la mano no se corta nada: se vuelve a pedir.
      if (m.callada && pedido && pedido.vale > ahora()) return renovarEn(RENOVAR_MS / 6);
      if (r.motivo === "fila") {
        pintar({ p: "pidiendo", fila: true });
        renueva = setTimeout(() => void preparar({ ...m, callada: false }).catch(() => undefined), Math.min(20_000, Math.max(2_000, (r.reintentarEn ?? 0) - ahora())));
        return;
      }
      pintar({ p: "falla", que: fallaDe(r.motivo), hasta: r.desde ?? r.reintentarEn, manda: r.manda });
    }

    function renovarEn(ms: number): void {
      clearTimeout(renueva);
      renueva = setTimeout(renovar, ms);
    }
    /** El precio se renueva solo mientras el botón está a la vista. Con la página escondida, recién al volver. */
    function renovar(): void {
      if (!abierta || firmando || !pedido || pedido.estado !== "firmar" || (pantalla.p !== "confirmar" && pantalla.p !== "tiene")) return;
      if (document.visibilityState === "hidden") return;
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
            if (!p.conSaldo) d.empezoAPagar("qr-bo");
            return mandarLoFirmado(r.firmado);
          }
          firmando = false;
          // Ya pagó: su pago está seguro, y se le dice qué hacer. Nunca que no se cobró nada.
          const pagada = p.estado === "toque" ? { pagada: p.orden } : {};
          if (r.porque === "fecha") return pintar({ p: "falla", que: "fecha", ...pagada });
          if (r.porque === "raro") return pintar({ p: "falla", que: p.estado === "toque" ? "no-confirma" : "sin-qr", ...pagada });
          if (r.porque === "otra-cuenta") return pintar({ p: "otra-cuenta" });
          const suya = p.duenos.some((x) => aca.mias.includes(x.credencial));
          if (r.porque === "no-salio" && (suya || ++sinHuella < SIN_HUELLA)) {
            dormir(b, false);
            b?.focus({ preventScroll: true });
            aviso.textContent = tx("noSalioLaHuella");
            return renovarEn(Math.max(1_000, p.vale - ahora() - RENOVAR_MS / 3));
          }
          enOtroAparato(p);
        })
        .catch(() => void (firmando = false));
    }

    /** La huella que abre su cuenta está en otro. */
    const enOtroAparato = (p: PorFirmar): void => pintar({ p: "otro-aparato", cual: p.duenos.some((x) => x.aparato === "celular") ? "celular" : "compu", codigo: false });

    /** La compra que miraba se cerró en otro lado: se deja de seguir, y se le dice. */
    function termino(orden: string): void {
      pedido = null;
      compra = null;
      d.yaNoSigue?.(orden);
      pintar({ p: "falla", que: "terminada" });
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
        // Recién ahora: el servicio comprobó que esa cuenta es la suya.
        if (pedido) recordarLaCuenta({ persona: d.persona }, pedido.cuenta);
        // Y esa huella anda acá, aunque no estuviera anotada: para otro QR no hace falta pedirla de nuevo.
        if (!aca.mias.includes(f.credencial)) aca = { ...aca, mias: [...aca.mias, f.credencial] };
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
      // Rato después el precio era otro, o la plata que iba a usar ya la usó en otra pestaña: se lee todo de nuevo.
      if (motivo === "precio") return precioNuevo();
      if (motivo === "saldo") return preparar();
      if (motivo === "otro-aparato" && pedido) return enOtroAparato(pedido);
      if (motivo === "orden") {
        // La cerró en otro aparato, o la resolvió una persona: se mira en qué quedó.
        const hoy = tk ? await d.servicio.estado(tk, f.orden) : { ok: false as const, motivo: "sesion" };
        if (!abierta) return;
        if (hoy.ok && hoy.datos.estado !== "ninguna" && hoy.datos.estado !== "toque" && hoy.datos.estado !== "firmar") return supo(hoy.datos);
        return hoy.ok || hoy.motivo === "orden" ? termino(f.orden) : pintar({ p: "falla", que: fallaDe(hoy.motivo) });
      }
      if (motivo === "huella" && pedido) {
        puesta = "";
        pintar(laDelPedido(pedido));
        aviso.textContent = tx("noSalioLaHuella");
        return;
      }
      pintar({ p: "falla", que: fallaDe(motivo), ...(r.ok ? {} : { hasta: r.desde ?? r.reintentarEn, manda: r.manda }) });
    }

    /** La pantalla donde se pone la huella que pide el servicio. */
    const laDelPedido = (p: PorFirmar, cambio = false): Pantalla => (p.estado === "toque" ? { p: "compra", compra: p } : p.conSaldo ? { p: "tiene", tiene: Math.max(p.tiene, p.monto), paga: p.monto, puedeQr: p.puedeQr } : { p: "confirmar", producto: p.producto, listo: true, huella: true, cambio });

    /** Llegó lo que dice el servicio: se anota y se muestra. */
    function supo(c: CompraViva, cambio = false): void {
      // El número que tocó es el que se cobra. Con otro no se firma ni se muestra ningún QR.
      if (tocado !== null && c.bs !== tocado && c.orden !== deAntes && (c.estado === "firmar" || c.estado === "preparando" || c.estado === "esperando")) return void precioNuevo();
      if (c.estado === "firmar" || c.estado === "toque") {
        // Mientras pone la huella no se le cambia lo que está firmando.
        if (firmando) return;
        pedido = c;
        producto = c.producto;
        if (c.estado === "firmar") {
          renovarEn(Math.min(RENOVAR_MS, Math.max(5_000, c.vale - ahora() - 20_000)));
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
      // Mientras elige otro pack, el QR que ya venció y la que mira una persona no le cambian la pantalla.
      if (pantalla.p === "elegir" && puesta !== "" && (c.estado === "vencida" || c.estado === "mirando")) return;
      pintar({ p: "compra", compra: tarde && c.estado === "esperando" ? { ...c, qr: null } : c });
    }

    async function preguntar(tk: string): Promise<DelServicio<CompraViva>> {
      const r = await d.servicio.estado(tk, compra?.orden ?? null);
      if (!r.ok) {
        if (r.motivo === "sesion") await d.olvidar(tk);
        return r;
      }
      if (r.datos.estado === "ninguna") {
        if (!compra) return { ok: false, motivo: "sin-red" };
        termino(compra.orden);
        return { ok: false, motivo: "terminada" };
      }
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
      // La mandó a otra cuenta desde otra pestaña: no terminó, y si no sale vuelve a esperar su toque.
      else if (!r.ok && r.motivo === "mandando" && abierta) pintar({ p: "falla", que: "mandando" });
      else if (r.ok === false && pantalla.p === "compra" && abierta) pintar(pantalla);
    }

    function seguir(ya = false): void {
      clearTimeout(reloj);
      // Mientras pide que entre de nuevo no se pregunta: lo que sigue es su toque.
      if (!abierta || !compra || firmado || (pantalla.p !== "compra" && pantalla.p !== "elegir" && !(pantalla.p === "falla" && pantalla.que === "sin-red"))) return;
      const cada = CADA_MS[compra.estado];
      if (cada === null) return;
      reloj = setTimeout(() => void vuelta().finally(() => seguir()), ya ? 0 : cada);
    }
    const alVolver = (): void => {
      if (document.visibilityState !== "visible") return;
      minuto();
      renovar();
      if ((pantalla.p === "elegir" && aLaVenta.length) || sinPacksParaElegir()) void releerLaOferta();
      seguir(true);
    };
    document.addEventListener("visibilitychange", alVolver);
    const minutero = setInterval(minuto, 5_000);

    if (o.sinVer) pintar({ p: "falla", que: "sin-ver" });
    else if (o.compra) supo(o.compra);
    else if (o.usar) {
      pintar({ p: "tiene", tiene: o.usar.tiene, paga: null, puedeQr: false });
      void preparar({ con: "saldo" });
    }
    else if (o.elegido && forma === "qr-bo") {
      elegido = aLaVenta.find((p) => p.id === o.elegido) ?? elegido;
      void hacer("pagar-qr");
    } else pintar({ p: "elegir" });
    releerEn(sinPacksParaElegir() ? 2_000 : RENOVAR_MS);
    seguir();
  });
}
