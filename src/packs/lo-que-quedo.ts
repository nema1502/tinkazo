/**
 * Lo que a alguien le quedó en su cuenta para pagar (#486): la línea de Tu cuenta, y mandarlo a otra billetera suya. Mandarlos es pegar la
 * dirección y confirmar que es ella. La dirección se pega y no se escribe: una letra mal y lo que se manda se pierde.
 *
 * La huella es lo primero que pasa al tocar Mandar: lo que hay que firmar se pide apenas la dirección está bien.
 */
import "../ui/hoja.css";
import "./packs.css";
import type { Firmado, PorFirmar } from "../cuenta-para-pagar/contrato";
import { direccionBienEscrita } from "../cuenta-para-pagar/direccion";
import { getLang } from "../i18n";
import { AVISO_MOMENTO } from "../ingreso/tecla";
import { abrirDialogo } from "../ui/dialogo";
import type { LoQueQuedo } from "./contrato";
import { type EsperaDeLaHuella, esperaDeLaHuella, recordarLaCuenta } from "./huella";
import { anotarElEnvio, olvidarElEnvio } from "./marca";
import type { QuienCompra } from "./quien";
import type { ServicioDePacks } from "./servicio";
import { type ClaveDePacks, type Idioma, dolaresDichos, textoDePacks } from "./textos";
import { eventosDe, plataDicha } from "./vista";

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

/** Cada cuánto se mira si lo que se mandó ya salió, y hasta cuándo con la ventana abierta. */
export const MIRAR_ENVIO_MS = 4_000;
const MIRADAS = 60;
/** Lo que se dice cuando el servicio no quiso. Lo demás es que no hubo respuesta. */
const NO_QUISO: Readonly<Record<string, ClaveDePacks>> = { destino: "malEscrita", nada: "noHayQueMandar", "en-curso": "yaVan", intentos: "mandarManana", huella: "noSalioLaHuella", "otro-aparato": "noSalioLaHuella", sesion: "entraOtraVez" };

/**
 * La línea de Tu cuenta. Si esa plata es de una compra que espera su toque, lo que va es terminarla. Si no, Usarlos, solo si alcanza para algún
 * pack. Lo último que mandó y no salió, se dice. Sin nada adentro, va lo que se está mandando: a dónde, o que ya llegó.
 */
export function lineaDeLoQueQuedo(l: LoQueQuedo, idioma: Idioma, al: { usarlos: () => void; mandarlos: () => void }): HTMLElement {
  const linea = nodo("section", "packs-quedaron");
  if (!l.hay) {
    linea.append(nodo("p", "", l.salida ? textoDePacks(l.salida.estado === "listo" ? "mandados" : "estanYendo", idioma, { cuenta: corta(l.salida.destino) }) : ""));
    return linea;
  }
  const fila = nodo("div", "packs-fila");
  if (l.espera) fila.append(boton("mini solid", textoDePacks("terminarCompra", idioma), "usarlos", al.usarlos));
  else if (l.alcanza.length) fila.append(boton("mini solid", textoDePacks("usarlos", idioma), "usarlos", al.usarlos));
  fila.append(boton("mini ghost", textoDePacks("mandarlos", idioma), "mandarlos", al.mandarlos));
  linea.append(nodo("p", "", textoDePacks(l.salida?.estado === "caida" ? "noSalieron" : l.espera ? "llegoYFalta" : "quedaron", idioma, { usd: dolaresDichos(l.usd, idioma) })), fila);
  return linea;
}

/** Una dirección, corta: el principio y el final alcanzan para reconocerla. */
const corta = (c: string): string => `${c.slice(0, 6)}...${c.slice(-4)}`;

type Firma = NonNullable<Awaited<ReturnType<EsperaDeLaHuella["pedir"]>>>;

/** La ventana de mandarlos. Con un sorteo que arranca se cierra sola. `espera`: el pack que pagó con esa plata y todavía no confirmó. `sueltos`: son sorteos. */
export function abrirMandar(q: QuienCompra, s: Pick<ServicioDePacks, "sacar" | "sacarFirmar" | "cuenta">, alMandar: () => void, espera_: string | null = null, credenciales?: Pick<CredentialsContainer, "get">, sueltos = false): void {
  const idioma: Idioma = getLang() === "en" ? "en" : "es";
  const tx = (clave: ClaveDePacks, vars: Record<string, string> = {}): string => textoDePacks(clave, idioma, vars, sueltos);
  let aca: { rpId: string; mias: string[] } = { rpId: location.hostname, mias: [] };
  void q.huellas().then((h) => void (aca = h), () => undefined);
  let pedido: PorFirmar | null = null;
  let destino = "";
  let ocupada = false;
  const espera = esperaDeLaHuella();
  let pregunta = 0;
  let abierta = true;
  /** Se venció su sesión: lo que sigue apenas entre de nuevo. */
  let alEntrar: (() => Promise<void>) | null = null;

  const dlg = abrirDialogo({ titulo: tx("mandarT"), forma: "hoja", onCerrar: () => ((abierta = false), espera.cortar(), document.removeEventListener(AVISO_MOMENTO, cerrar)) });
  const cerrar = (): void => dlg.cerrar();
  document.addEventListener(AVISO_MOMENTO, cerrar);
  dlg.card.classList.add("packs-hoja");
  dlg.card.dataset.hoja = "mandar";
  const dice = nodo("p", "packs-mandar-dice", tx("mandarL"));
  const campo = nodo("input", "packs-direccion");
  campo.type = "text";
  campo.autocomplete = "off";
  campo.spellcheck = false;
  campo.setAttribute("autocapitalize", "off");
  campo.setAttribute("aria-label", tx("direccion"));
  campo.placeholder = "0x";
  /** De qué compra es esa plata y qué pierde si la manda: se lee antes de pegar nada. */
  const ojo = nodo("p", "packs-chico packs-falta");
  ojo.setAttribute("role", "status");
  const deQue = (producto: string): void => {
    const n = producto ? eventosDe(producto) : 0;
    const dice = n === 0 ? "" : n === 1 ? tx("deEstaCompraUno") : tx("deEstaCompra", { n: String(n) });
    if (ojo.textContent !== dice) ojo.textContent = dice;
    ojo.hidden = !dice;
  };
  deQue(espera_ ?? "");
  const aviso = nodo("p", "packs-aviso");
  aviso.setAttribute("role", "status");
  const b = boton("tecla", tx("pegar"), "pegar", () => void (alEntrar ? entrar(alEntrar) : !pedido ? pegar() : b.dataset.accion === "seguir-cuenta" ? seguirConEsa(pedido) : mandar()));
  const fila = nodo("div", "packs-fila");
  fila.append(b);
  // Primero, así se lee también con la letra al doble, sin correr la hoja.
  dlg.cuerpo.append(ojo, dice, campo);
  dlg.pie.append(aviso, fila);
  b.focus({ preventScroll: true });
  campo.addEventListener("input", () => void revisar(campo.value));

  const dormir = (si: boolean): void => {
    b.disabled = si;
    b.toggleAttribute("aria-busy", si);
  };
  const poner = (p: PorFirmar | null): void => {
    pedido = p;
    b.dataset.accion = p ? "mandar" : "pegar";
    b.textContent = p ? tx("mandarUsd", { usd: plataDicha(p.monto, idioma) }) : tx("pegar");
    if (p) deQue(p.producto);
  };
  /** Su cuenta es otra que la última que usó acá, y dijo que fue ella quien cambió de aparato. */
  const seguirConEsa = (p: PorFirmar): void => {
    recordarLaCuenta(q, p.cuenta);
    aviso.textContent = "";
    poner(p);
  };

  /** Le pide que entre otra vez, con el mismo botón. Lo que ya escribió o confirmó queda. */
  async function queEntre(vieja: string | null, sigue: () => Promise<void>): Promise<void> {
    if (vieja) await q.olvidar(vieja);
    alEntrar = sigue;
    b.dataset.accion = "entrar";
    b.textContent = tx("entrar");
    b.focus({ preventScroll: true });
  }
  async function entrar(sigue: () => Promise<void>): Promise<void> {
    // En el mismo turno del toque: la ventana de entrar no se abre de otra forma.
    const t = await q.token(true);
    if (!t || !abierta || alEntrar !== sigue) return;
    alEntrar = null;
    aviso.textContent = "";
    poner(pedido);
    await sigue();
  }

  async function pegar(): Promise<void> {
    let texto = "";
    try {
      texto = (await navigator.clipboard.readText()).trim();
    } catch {
      // El navegador no dejó leer lo copiado: se pega a mano en el campo.
      return campo.focus();
    }
    campo.value = texto.slice(0, 100);
    await revisar(campo.value);
  }

  async function revisar(texto: string): Promise<void> {
    const esta = ++pregunta;
    destino = texto.trim();
    alEntrar = null;
    poner(null);
    aviso.textContent = "";
    if (!destino) return;
    // A medio escribir no es un error todavía.
    const aMedias = destino.length < 42 && /^0x[0-9a-f]*$/i.test(destino);
    if (!direccionBienEscrita(destino)) return void (aviso.textContent = aMedias ? "" : tx("malEscrita"));
    dormir(true);
    const t = await q.token();
    const r = t ? await s.sacar(t, destino) : { ok: false as const, motivo: "sesion" };
    if (esta !== pregunta) return;
    dormir(false);
    if (r.ok) {
      poner(r.datos);
      return b.focus({ preventScroll: true });
    }
    aviso.textContent = tx(NO_QUISO[r.motivo] ?? "sinRedT");
    if (r.motivo === "sesion") await queEntre(t, () => revisar(destino));
  }

  function mandar(): Promise<void> {
    if (!pedido || (ocupada && !espera.tardo())) return Promise.resolve();
    ocupada = true;
    const puesta = espera.pedir(pedido, { persona: q.persona, ...aca, usdc: null, destino, ahora: Date.now(), ...(credenciales ? { credenciales } : {}) }, () => {
      dormir(false);
      b.focus({ preventScroll: true });
      aviso.textContent = tx("noAparecio");
    });
    dormir(true);
    campo.disabled = true;
    aviso.textContent = "";
    const soltar = (): void => {
      ocupada = false;
      dormir(false);
      campo.disabled = false;
    };
    return puesta
      .then(async (f) => {
        // La pidió otra vez: sigue ese pedido.
        if (f === null) return;
        try {
          await seguirMandando(f);
        } finally {
          soltar();
        }
      })
      .catch(soltar);
  }

  async function seguirMandando(f: Firma): Promise<void> {
    if (!f.ok && f.porque === "otra-cuenta") {
      b.dataset.accion = "seguir-cuenta";
      b.textContent = tx("seguir");
      return void (aviso.textContent = `${tx("otraCuentaT")}. ${tx("otraCuentaL")}`);
    }
    if (!f.ok) return void (aviso.textContent = tx(f.porque === "fecha" ? "fechaL" : "noSalioLaHuella"));
    await mandarLoFirmado(f.firmado);
  }

  async function mandarLoFirmado(firmado: Firmado): Promise<void> {
    const cuenta = pedido?.cuenta;
    dormir(true);
    aviso.textContent = "";
    const t = await q.token();
    const r = t ? await s.sacarFirmar(t, firmado) : { ok: false as const, motivo: "sesion" };
    if (!r.ok && r.motivo === "otra-vez") {
      // Le llegó o se le fue algo mientras confirmaba: ve el monto de ahora antes de tocar otra vez.
      await revisar(destino);
      if (pedido) aviso.textContent = tx("cambioElMonto");
      return;
    }
    if (!r.ok) {
      dormir(false);
      aviso.textContent = tx(NO_QUISO[r.motivo] ?? "sinRedT");
      // Ya confirmó: al entrar se manda lo mismo, sin otra huella.
      if (r.motivo === "sesion") await queEntre(t, () => mandarLoFirmado(firmado));
      return;
    }
    if (cuenta) recordarLaCuenta(q, cuenta);
    alMandar();
    if (r.datos.salida) anotarElEnvio(r.datos.salida.id);
    dice.setAttribute("role", "status");
    campo.remove();
    ojo.remove();
    void contarElEnvio(r.datos);
    fila.replaceChildren(boton("tecla", tx("entendido"), "cerrar", cerrar));
    fila.querySelector("button")?.focus({ preventScroll: true });
  }

  /** Lo firmó y todavía no salió: se dice que va, y cómo terminó. Sin saberlo, queda dicho que va. */
  async function contarElEnvio(l: LoQueQuedo): Promise<void> {
    const cuenta = corta(destino);
    dice.textContent = tx("estanYendo", { cuenta });
    for (let i = 0, hoy: LoQueQuedo | null = l; i < MIRADAS && abierta; i++) {
      const estado = hoy?.salida?.estado;
      if (estado === "listo") olvidarElEnvio();
      if (estado === "listo" || estado === "caida") return void (dice.textContent = tx(estado === "listo" ? "mandados" : "noSeFueron", { cuenta }));
      await new Promise((r) => setTimeout(r, MIRAR_ENVIO_MS));
      const t = abierta ? await q.token() : null;
      const r = t ? await s.cuenta(t) : null;
      hoy = r?.ok ? r.datos : null;
    }
  }
}
