import "./nombre.css";
import { esc } from "../dom";
import { CAMBIO_EL_NOMBRE, type Perdido } from "./bandera";
import { type Mio, anotado, apagado, deQueEs, dejarNombre, direccion, fueSuyo, losDeAntes, nombreDe, ponerNombre, quedoAMedias } from "./mio";
import { nombreDeSuClave } from "./de-evento";
import { type Enlace, type Red, estaLibre } from "./red";
import { piezaDeDireccion, placaDe } from "./pieza";
import { type Motivo, motivoDe, otras, paraBuscar, proponer } from "./reglas";

/**
 * Ponerle un nombre a un enlace, ahí donde se manda (#535). Es un botón: a quien no le interesa no le pide nada. Al tocarlo aparece el
 * nombre del evento ya escrito, y arriba la dirección, que cambia letra por letra mientras se escribe. Eso se arma en este aparato: si
 * está libre se pregunta al salir del campo, una vez. Con el nombre puesto queda la dirección en grande, para quien la escribe a mano
 * mirando la pantalla, y Mandar y Copiar la usan.
 *
 * Un nombre que ya abre otra cosa de este navegador, por ejemplo una campaña, no se propone ni se pasa solo: ese enlace puede estar
 * mandado o impreso. Se dice qué abre hoy, y se pasa con un botón propio.
 *
 * El que ya se usó para esto mismo con otro enlace (la noche pasada) se ofrece primero, a un toque. Y si se cambia el que está puesto, se
 * dice antes que esa dirección deja de abrir.
 *
 * No sabe de qué es el enlace: lo usan la noche en vivo, un evento y una campaña.
 */
export interface DepsDelNombre {
  /** De qué es el nombre: "noche", o el evento o la campaña. */
  de: string;
  tx: (clave: string) => string;
  /** El enlace de ahora con su permiso. Una campaña lo crea recién acá. */
  enlace: () => Promise<Enlace | null>;
  /** El identificador del enlace de ahora, sin crear nada: dice si el nombre anotado es de este. */
  id: () => string | undefined;
  /** Cómo se llama el evento, si se sabe. */
  sugerido: () => string;
  /** La etiqueta del campo, si no es un evento. */
  etiqueta?: string;
  /** Qué pasa con quien la escriba, si no es que entra y nada más. */
  sabe?: string;
  /** El nombre lleva a otro enlace, y este es lo mismo con algo más: sirve igual, y va con él al mandarlo. Sin esto, se pregunta. */
  sirve?: (m: Mio) => boolean;
  /** Hasta qué hora abre, si vence: null si ya no abre. Y cómo hacer que vuelva a abrir: false si no se pudo. */
  hasta?: (m: Mio) => string | null;
  /** Lo que se lee y lo que dice el botón cuando `hasta` es null, si no es por la hora. Y lo que se lee cuando ya volvió a abrir. */
  atrasado?: { dice: string; boton: string; listo: string };
  renovar?: () => Promise<boolean>;
  /** Cambió la dirección que hay que mandar. */
  alCambiar?: () => void;
  red?: Red;
}

export interface ControlDeNombre {
  el: HTMLElement;
  /** La dirección con nombre de este enlace, o null. */
  url: () => string | null;
  /** Se está eligiendo: la pantalla que lo lleva deja solo eso. */
  eligiendo: () => boolean;
  /** Pudo pasar la hora hasta la que abría: si cambió, se vuelve a pintar. */
  mirarLaHora: () => void;
  quitar: () => void;
}

const CORREO = "hola@tinkazo.app";
const DICE: Record<Motivo | "tope" | "nuevos" | "vueltas" | "hoy" | "red", string> = {
  corta: "nomCorta", letra: "nomLetra", marca: "nomMarca", no: "nomNo", tope: "nomTope", nuevos: "nomSinNuevos", vueltas: "nomSinNuevos", hoy: "nomHoyNo", red: "nomRed",
};

export function crearNombre(d: DepsDelNombre): ControlDeNombre {
  const { tx } = d;
  const el = document.createElement("section");
  el.className = "nom";
  let eligiendo = false;
  let ocupado = false;
  /** La dirección que está a la vista abre otra cosa: se usa acá solo con su botón. */
  let ajena = false;
  /** La dirección que tenía y ya no es suya. Se dice una vez. */
  let perdida = "";
  /** Lo que se sabe de cada dirección que se preguntó mientras se elige. */
  const sabidas = new Map<string, Promise<"libre" | "no" | "tope" | "red">>();

  const puesto = (): Mio | null => {
    const m = anotado(d.de);
    return nombreDe(d.de, d.id()) ?? (m && d.sirve?.(m) ? m : null);
  };
  /** Lo que dice la placa de la hora. Lo que está pintado se compara con lo de ahora. */
  const laHora = (m: Mio | null): string | null => (m && d.hasta ? d.hasta(m) : "");
  let pintada: string | null = "";
  const url = (): string | null => {
    const m = puesto();
    return m ? direccion(m.dir) : null;
  };
  const q = <T extends HTMLElement>(sel: string): T => el.querySelector<T>(sel) as T;

  /** Qué es lo otro que abre un nombre: la noche en vivo, una campaña o un evento, que se llama por su nombre. */
  const queAbre = (de: string): string => (de === d.de ? tx("nomQueOtros") : de === "noche" ? tx("nomQueNoche") : de.startsWith("campana:") ? tx("nomQueCampana") : nombreDeSuClave(de) || tx("nomQueOtros"));

  /** Si está libre. La que ya es de este navegador no se pregunta: es de esto mismo, o hoy abre otra cosa (`otra`). */
  const preguntar = (dir: string): Promise<"libre" | "suyo" | "otra" | "no" | "tope" | "red"> => {
    const suya = deQueEs(dir);
    // La de otros sorteos con el mismo nombre de evento abre otra cosa, aunque se llamen igual.
    if (suya !== null) return Promise.resolve(suya === d.de && (!d.sirve || puesto()) ? "suyo" : "otra");
    if (fueSuyo(dir)) return Promise.resolve("suyo");
    const clave = paraBuscar(dir);
    let p = sabidas.get(clave);
    if (!p) {
      // La que se pidió para este enlace y se quedó sin respuesta puede estar guardada: se puede pedir otra vez.
      p = estaLibre(dir, d.red, d.id()).then((r) => (r === "no" && quedoAMedias(dir, d.id()) ? "libre" : r));
      sabidas.set(clave, p);
      // Sin respuesta no se sabe nada: la próxima vez se pregunta de nuevo.
      void p.then((r) => r === "red" && sabidas.delete(clave));
    }
    return p;
  };

  function pintarBoton(): void {
    el.dataset.paso = "nada";
    const deAntes = anotado(d.de)?.dir;
    // La que tenía y ya no abre se dice: puede estar dicha o impresa.
    const cerrada = perdida || apagado(d.de);
    el.innerHTML =
      `<div class="nom-fila">` +
      (deAntes ? `<button class="ghost" type="button" data-nom-otra-vez data-ico="listo">${esc(tx("nomOtraVez").replace("{dir}", () => deAntes))}</button>` : "") +
      `<button class="ghost" type="button" data-nom-poner data-ico="lapiz">${esc(tx(deAntes ? "nomPonerOtro" : "nomPoner"))}</button></div>` +
      (cerrada ? `<p class="nom-estado" role="status">${esc(tx(perdida ? "nomPerdida" : "nomApagada").replace("{dir}", () => `${location.host}/${cerrada}`))}</p>` : "");
    q("[data-nom-poner]").addEventListener("click", elegir);
    // El de la vez pasada, a un toque. Si no se puede, la pantalla de elegir ya está abierta y dice por qué.
    el.querySelector("[data-nom-otra-vez]")?.addEventListener("click", () => {
      elegir();
      q<HTMLInputElement>("input").value = deAntes ?? "";
      q("input").dispatchEvent(new Event("input"));
      void ponerlo(deAntes ?? "");
    });
  }

  function pintarPuesto(m: Mio): void {
    el.dataset.paso = "puesto";
    pintada = laHora(m);
    const vencio = pintada === null;
    const dice = vencio ? tx(d.atrasado?.dice ?? "nomVencio") : pintada ? tx("nomHasta").replace("{hora}", () => pintada ?? "") : "";
    el.innerHTML =
      (dice ? `<p class="nom-estado" role="status">${esc(dice)}</p>` : "") +
      `<div class="nom-fila">${vencio ? `<button class="ghost" type="button" data-nom-renovar data-ico="listo">${esc(tx(d.atrasado?.boton ?? "nomRenovar"))}</button>` : ""}` +
      `<button class="ghost" type="button" data-nom-cambiar data-ico="lapiz">${esc(tx("nomCambiar"))}</button></div>`;
    const placa = placaDe(m.dir, vencio ? "" : tx("nomEntra"));
    placa.classList.toggle("borrador", vencio);
    el.prepend(placa);
    q("[data-nom-cambiar]").addEventListener("click", elegir);
    const renovar = el.querySelector<HTMLButtonElement>("[data-nom-renovar]");
    renovar?.addEventListener("click", () => {
      renovar.disabled = true;
      void d.renovar?.().then((ok) => {
        // Se pudo volver a pintar mientras tanto: se mira el que está ahora.
        const b = el.querySelector<HTMLButtonElement>("[data-nom-renovar]");
        if (ok) return quedoAlDia();
        if (!b) return;
        b.disabled = false;
        decir("nomRed", "no");
      });
    });
  }

  /**
   * Volvió a abrir: el botón que se tocó ya no está. Se dice que salió, y el foco va al que quedó, que lo lee en voz alta. Si mientras tanto
   * la persona siguió por otro lado, el foco no se le mueve.
   */
  function quedoAlDia(): void {
    const cambiar = el.querySelector<HTMLButtonElement>("[data-nom-cambiar]");
    if (!cambiar || !el.isConnected) return;
    let estado = el.querySelector<HTMLElement>(".nom-estado");
    if (!estado && d.atrasado) {
      estado = document.createElement("p");
      estado.className = "nom-estado";
      estado.setAttribute("role", "status");
      estado.dataset.como = "si";
      estado.dataset.ico = "listo";
      estado.textContent = tx(d.atrasado.listo);
      el.querySelector(".nom-fila")?.before(estado);
    }
    if (estado) {
      estado.id = `nom-e-${d.de.replace(/[^a-z0-9]/gi, "")}`;
      cambiar.setAttribute("aria-describedby", estado.id);
    }
    if (!document.activeElement || document.activeElement === document.body) cambiar.focus({ preventScroll: true });
  }

  /** Sacar el nombre, al lado de cambiarlo: con dos toques, y lo que pasa se dice antes del segundo. */
  function conectarSacar(sacar: HTMLButtonElement): void {
    let seguro = false;
    sacar.addEventListener("click", () => {
      if (!seguro) {
        seguro = true;
        sacar.textContent = tx("nomSacarSi");
        decir("nomSacarB");
        return;
      }
      sacar.disabled = true;
      void dejarNombre(d.de, d.red).then((ok) => {
        if (!el.isConnected) return;
        if (ok) return salirDeElegir();
        sacar.disabled = false;
        decir("nomRed", "no");
      });
    });
  }

  function salirDeElegir(): void {
    eligiendo = false;
    pintar();
    q("button").focus({ preventScroll: true });
  }

  function elegir(): void {
    eligiendo = true;
    perdida = "";
    ajena = false;
    el.dataset.paso = "elige";
    sabidas.clear();
    const id = `nom-q-${d.de.replace(/[^a-z0-9]/gi, "")}`;
    const llevaba = puesto()?.dir;
    el.innerHTML =
      `<p class="nom-placa borrador" aria-hidden="true"></p>` +
      `<label for="${id}">${esc(d.etiqueta ?? tx("nomEtiqueta"))}</label>` +
      `<input id="${id}" type="text" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="done" maxlength="80" placeholder="${esc(tx("nomEjemplo"))}" aria-describedby="${id}-e" />` +
      `<p class="nom-sabe">${esc(d.sabe ?? tx("nomSabe"))}</p>` +
      // Ya está dicha o mandada: que deja de abrir se lee antes de tocar cualquier cosa, también una de las que se ofrecen.
      (llevaba ? `<p class="nom-sabe" data-nom-cambia>${esc(tx("nomCambia").replace("{dir}", () => `${location.host}/${llevaba}`))}</p>` : "") +
      `<p class="nom-estado" id="${id}-e" role="status" data-espera="${esc(tx("nomMirando"))}"></p><div class="nom-fila nom-otras"></div>` +
      `<div class="nom-fila"><button class="primary" type="button" data-nom-usar data-ico="listo">${esc(tx("nomUsar"))}</button>` +
      `<button class="ghost" type="button" data-nom-dejar data-ico="cerrar">${esc(tx("salaCerrar"))}</button>` +
      (llevaba ? `<button class="ghost" type="button" data-nom-sacar data-ico="borrar">${esc(tx("nomSacar"))}</button>` : "") +
      `</div>`;
    const campo = q<HTMLInputElement>("input");
    const usar = q<HTMLButtonElement>("[data-nom-usar]");
    // El que tiene, o el de la vez pasada de esto mismo. Si nunca tuvo uno, el nombre del evento.
    campo.value = llevaba ?? anotado(d.de)?.dir ?? d.sugerido();
    const dir = (): string => proponer(campo.value);
    const verLaDireccion = (): void => {
      const n = dir();
      q(".nom-placa").replaceChildren(piezaDeDireccion(n || "…"));
      // La dirección se corta sola en treinta letras. Sin nada escrito no hay nada que usar.
      usar.disabled = ocupado || ajena || !n;
    };
    campo.addEventListener("input", () => {
      decir("");
      verLaDireccion();
    });
    campo.addEventListener("change", () => void revisar(dir()));
    campo.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      void ponerlo(dir());
    });
    usar.addEventListener("click", () => void ponerlo(dir()));
    q("[data-nom-dejar]").addEventListener("click", salirDeElegir);
    const sacar = el.querySelector<HTMLButtonElement>("[data-nom-sacar]");
    if (sacar) conectarSacar(sacar);
    verLaDireccion();
    campo.focus();
    campo.select();
    // En la ventana de compartir, en una laptop, el botón quedaba abajo del borde: con el campo a la vista tiene que verse también.
    usar.scrollIntoView?.({ block: "nearest" });
    if (campo.value) void revisar(dir());
  }

  function decir(clave: string, como: "" | "si" | "no" = "", que = ""): void {
    const estado = el.querySelector<HTMLElement>(".nom-estado");
    if (!estado) return;
    ajena = clave === "nomOtra";
    const texto = clave ? tx(clave).replace("{que}", () => que) : "";
    if (estado.textContent !== texto) estado.textContent = texto;
    estado.dataset.como = como;
    if (como === "si") estado.dataset.ico = "listo";
    else delete estado.dataset.ico;
    el.querySelector(".nom-otras")?.replaceChildren();
  }

  /**
   * Dice si esa dirección vale y está libre. Si mientras tanto se escribió otra cosa, no dice nada. Sin más preguntas en esa conexión, que
   * pudo gastar cualquiera del mismo wifi, no se sabe, y no frena: al usarla contesta el servicio.
   */
  async function revisar(dir: string): Promise<boolean> {
    if (!dir) return false;
    const sigue = (): boolean => el.isConnected && eligiendo && proponer(q<HTMLInputElement>("input").value) === dir;
    const motivo = motivoDe(dir);
    if (motivo && motivo !== "marca") {
      decir(DICE[motivo], "no");
      if (motivo === "no") void ofrecer(dir, sigue);
      return false;
    }
    decir("nomMirando");
    const r = await preguntar(dir);
    if (!sigue()) return false;
    // Una marca pasa solo si se le dio a este enlace, o si ya es suya.
    if (motivo === "marca" && r === "no") {
      decir(DICE[motivo], "no");
      escribirnos(dir);
      return false;
    }
    if (r === "otra") {
      pasarla(dir);
      return false;
    }
    if (r === "libre" || r === "suyo") {
      decir(r === "suyo" ? "nomSuyo" : "nomLibre", "si");
      return true;
    }
    if (r === "tope" && !motivo) {
      decir("");
      return true;
    }
    decir(DICE[r], "no");
    if (r === "no") void ofrecer(dir, sigue);
    return false;
  }

  /** Es de otra cosa de este navegador: qué deja de abrir, y el botón que la pasa. */
  function pasarla(dir: string): void {
    decir("nomOtra", "no", queAbre(deQueEs(dir) ?? ""));
    q<HTMLButtonElement>("[data-nom-usar]").disabled = true;
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.nomPasar = "";
    b.dataset.ico = "listo";
    b.className = "primary";
    b.textContent = tx("nomPasar");
    b.addEventListener("click", () => void ponerlo(dir, true));
    q(".nom-otras").append(b);
  }

  /** Otras dos parecidas que sí están libres, a un toque. */
  async function ofrecer(dir: string, sigue: () => boolean): Promise<void> {
    const libres = (await Promise.all(otras(dir).map(async (o) => ((await preguntar(o)) === "libre" ? o : "")))).filter(Boolean);
    if (!libres.length || !sigue()) return;
    q(".nom-estado").textContent = `${tx("nomNo")}. ${tx("nomProba")}`;
    aUnToque(libres);
  }

  /** Direcciones que se pueden usar, cada una en su botón. */
  function aUnToque(dirs: string[]): void {
    q(".nom-otras").replaceChildren(
      ...dirs.map((o) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "nom-otra";
        b.textContent = o;
        b.addEventListener("click", () => {
          q<HTMLInputElement>("input").value = o;
          void ponerlo(o);
        });
        return b;
      }),
    );
  }

  /**
   * Una marca no se da sola: quien la tiene nos escribe, con el nombre ya puesto y para qué enlace es. Eso solo no abre nada: falta la clave.
   * Una campaña crea el suyo recién acá.
   */
  function escribirnos(dir: string): void {
    const a = document.createElement("a");
    a.className = "ghost";
    a.dataset.ico = "correo";
    const para = (id = ""): void => void (a.href = `mailto:${CORREO}?subject=${encodeURIComponent(`tinkazo.app/${dir}${id ? ` (${id})` : ""}`)}`);
    para(d.id());
    if (!d.id()) void d.enlace().then((e) => para(e?.id));
    a.textContent = tx("nomEscribir");
    q(".nom-otras").append(a);
  }

  /** `pasar`: ya se le dijo qué otra cosa deja de abrir, y tocó el botón que la pasa. */
  async function ponerlo(dir: string, pasar = false): Promise<void> {
    if (ocupado || !dir) return;
    ocupado = true;
    const usar = q<HTMLButtonElement>("[data-nom-usar]");
    usar.disabled = true;
    try {
      if (!pasar && !(await revisar(dir))) return;
      const e = await d.enlace();
      const r = e ? await ponerNombre(d.de, dir, e, d.red) : "red";
      if (!el.isConnected) return;
      if (r === "listo") {
        eligiendo = false;
        pintar();
        q("[data-nom-cambiar]").focus({ preventScroll: true });
        return;
      }
      // Justo se lo quedó otra persona, o el servicio no contestó.
      sabidas.delete(paraBuscar(dir));
      decir(DICE[r], "no");
      // Sin más nombres nuevos por varios días, volver a uno que ya usó sigue andando.
      const antes = r === "nuevos" ? losDeAntes(2) : [];
      if (antes.length) {
        decir("nomVolveAUno", "no");
        aUnToque(antes);
      }
      if (r === "no" && motivoDe(dir) === "marca") escribirnos(dir);
    } finally {
      ocupado = false;
      if (eligiendo && el.isConnected) usar.disabled = ajena;
    }
  }

  /** Lo que está a la vista, para no rehacerlo si no cambió: se perdería el foco del botón que alguien está por tocar. */
  let alaVista = "";
  const loDeAhora = (): string => JSON.stringify([puesto()?.dir, laHora(puesto()), anotado(d.de)?.dir, perdida]);
  function pintar(): void {
    if (eligiendo) return;
    alaVista = loDeAhora();
    const m = puesto();
    if (m) pintarPuesto(m);
    else pintarBoton();
  }

  const alCambiar = (ev: Event): void => {
    const seFue = (ev as CustomEvent<Perdido | undefined>).detail;
    if (seFue?.de === d.de) perdida = seFue.dir;
    if (loDeAhora() !== alaVista) pintar();
    d.alCambiar?.();
  };
  document.addEventListener(CAMBIO_EL_NOMBRE, alCambiar);
  pintar();
  const mirarLaHora = (): void => {
    const m = puesto();
    if (m && !eligiendo && laHora(m) !== pintada) pintar();
  };
  return { el, url, eligiendo: () => eligiendo, mirarLaHora, quitar: () => document.removeEventListener(CAMBIO_EL_NOMBRE, alCambiar) };
}

