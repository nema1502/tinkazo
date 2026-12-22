import "./nombre.css";
import { esc } from "../dom";
import { CAMBIO_EL_NOMBRE, type Mio, dejarNombre, direccion, nombreDe, ponerNombre, ultimo } from "./mio";
import { type Enlace, type Red, estaLibre } from "./red";
import { piezaDeDireccion, placaDe } from "./pieza";
import { type Motivo, motivoDe, otras, paraBuscar, proponer } from "./reglas";

/**
 * Ponerle un nombre a un enlace, ahí donde se manda (#535). Es un botón: a quien no le interesa no le pide nada. Al tocarlo aparece el
 * nombre del evento ya escrito, y arriba la dirección, que cambia letra por letra mientras se escribe. Eso se arma en este aparato: si
 * está libre se pregunta al salir del campo, una vez. Con el nombre puesto queda la dirección en grande, para quien la escribe a mano
 * mirando la pantalla, y Mandar y Copiar la usan.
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
  quitar: () => void;
}

const CORREO = "hola@tinkazo.app";
const DICE: Record<Motivo | "tope" | "red", string> = { corta: "nomCorta", letra: "nomLetra", marca: "nomMarca", no: "nomNo", tope: "nomTope", red: "nomRed" };

export function crearNombre(d: DepsDelNombre): ControlDeNombre {
  const { tx } = d;
  const el = document.createElement("section");
  el.className = "nom";
  let eligiendo = false;
  let ocupado = false;
  /** Lo que se sabe de cada dirección que se preguntó mientras se elige. */
  const sabidas = new Map<string, Promise<"libre" | "no" | "tope" | "red">>();

  const puesto = (): Mio | null => nombreDe(d.de, d.id());
  const url = (): string | null => {
    const m = puesto();
    return m ? direccion(m.dir) : null;
  };
  const q = <T extends HTMLElement>(sel: string): T => el.querySelector<T>(sel) as T;

  /** Si está libre. La que ya es de este navegador, la de ahora o la de la vez pasada, no se pregunta. */
  const preguntar = (dir: string): Promise<"libre" | "suyo" | "no" | "tope" | "red"> => {
    if ([ultimo(), puesto()?.dir ?? ""].some((x) => paraBuscar(x) === paraBuscar(dir))) return Promise.resolve("suyo");
    const clave = paraBuscar(dir);
    let p = sabidas.get(clave);
    if (!p) {
      p = estaLibre(dir, d.red);
      sabidas.set(clave, p);
      // Sin respuesta no se sabe nada: la próxima vez se pregunta de nuevo.
      void p.then((r) => r === "red" && sabidas.delete(clave));
    }
    return p;
  };

  function pintarBoton(): void {
    el.dataset.paso = "nada";
    el.innerHTML = `<button class="ghost" type="button" data-nom-poner data-ico="lapiz">${esc(tx("nomPoner"))}</button>`;
    q("[data-nom-poner]").addEventListener("click", elegir);
  }

  function pintarPuesto(m: Mio): void {
    el.dataset.paso = "puesto";
    el.innerHTML = `<div class="nom-fila"><button class="ghost" type="button" data-nom-cambiar data-ico="lapiz">${esc(tx("nomCambiar"))}</button></div>`;
    el.prepend(placaDe(m.dir, tx("nomEntra")));
    q("[data-nom-cambiar]").addEventListener("click", elegir);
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
    el.dataset.paso = "elige";
    sabidas.clear();
    const id = `nom-q-${d.de.replace(/[^a-z0-9]/gi, "")}`;
    el.innerHTML =
      `<p class="nom-placa borrador" aria-hidden="true"></p>` +
      `<label for="${id}">${esc(d.etiqueta ?? tx("nomEtiqueta"))}</label>` +
      `<input id="${id}" type="text" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="done" maxlength="80" placeholder="${esc(tx("nomEjemplo"))}" aria-describedby="${id}-e" />` +
      `<p class="nom-sabe">${esc(tx("nomSabe"))}</p><p class="nom-estado" id="${id}-e" role="status"></p><div class="nom-fila nom-otras"></div>` +
      `<div class="nom-fila"><button class="primary" type="button" data-nom-usar data-ico="listo">${esc(tx("nomUsar"))}</button>` +
      `<button class="ghost" type="button" data-nom-dejar data-ico="cerrar">${esc(tx("salaCerrar"))}</button>` +
      (puesto() ? `<button class="ghost" type="button" data-nom-sacar data-ico="borrar">${esc(tx("nomSacar"))}</button>` : "") +
      `</div>`;
    const campo = q<HTMLInputElement>("input");
    const usar = q<HTMLButtonElement>("[data-nom-usar]");
    campo.value = puesto()?.dir ?? (d.sugerido() || ultimo());
    const dir = (): string => proponer(campo.value);
    const verLaDireccion = (): void => {
      const n = dir();
      q(".nom-placa").replaceChildren(piezaDeDireccion(n || "…"));
      // La dirección se corta sola en treinta letras. Sin nada escrito no hay nada que usar.
      usar.disabled = ocupado || !n;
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
    if (campo.value) void revisar(dir());
  }

  function decir(clave: string, como: "" | "si" | "no" = ""): void {
    const estado = el.querySelector<HTMLElement>(".nom-estado");
    if (!estado) return;
    const texto = clave ? tx(clave) : "";
    if (estado.textContent !== texto) estado.textContent = texto;
    estado.dataset.como = como;
    if (como === "si") estado.dataset.ico = "listo";
    else delete estado.dataset.ico;
    q(".nom-otras").replaceChildren();
  }

  /** Dice si esa dirección vale y está libre. Si mientras tanto se escribió otra cosa, no dice nada. */
  async function revisar(dir: string): Promise<boolean> {
    if (!dir) return false;
    const sigue = (): boolean => el.isConnected && eligiendo && proponer(q<HTMLInputElement>("input").value) === dir;
    const motivo = motivoDe(dir);
    if (motivo) {
      decir(DICE[motivo], "no");
      if (motivo === "marca") escribirnos(dir);
      if (motivo === "no") void ofrecer(dir, sigue);
      return false;
    }
    decir("nomMirando");
    const r = await preguntar(dir);
    if (!sigue()) return false;
    if (r === "libre" || r === "suyo") {
      decir(r === "suyo" ? "nomSuyo" : "nomLibre", "si");
      return true;
    }
    decir(DICE[r], "no");
    if (r === "no") void ofrecer(dir, sigue);
    return false;
  }

  /** Otras dos parecidas que sí están libres, a un toque. */
  async function ofrecer(dir: string, sigue: () => boolean): Promise<void> {
    const libres = (await Promise.all(otras(dir).map(async (o) => ((await preguntar(o)) === "libre" ? o : "")))).filter(Boolean);
    if (!libres.length || !sigue()) return;
    q(".nom-estado").textContent = `${tx("nomNo")}. ${tx("nomProba")}`;
    q(".nom-otras").replaceChildren(
      ...libres.map((o) => {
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

  /** Una marca no se da sola: quien la tiene nos escribe, con el nombre ya puesto. */
  function escribirnos(dir: string): void {
    const a = document.createElement("a");
    a.className = "ghost";
    a.dataset.ico = "correo";
    a.href = `mailto:${CORREO}?subject=${encodeURIComponent(`tinkazo.app/${dir}`)}`;
    a.textContent = tx("nomEscribir");
    q(".nom-otras").append(a);
  }

  async function ponerlo(dir: string): Promise<void> {
    if (ocupado || !dir) return;
    ocupado = true;
    const usar = q<HTMLButtonElement>("[data-nom-usar]");
    usar.disabled = true;
    try {
      if (!(await revisar(dir))) return;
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
    } finally {
      ocupado = false;
      if (eligiendo && el.isConnected) usar.disabled = false;
    }
  }

  function pintar(): void {
    if (eligiendo) return;
    const m = puesto();
    if (m) pintarPuesto(m);
    else pintarBoton();
  }

  const alCambiar = (): void => {
    pintar();
    d.alCambiar?.();
  };
  document.addEventListener(CAMBIO_EL_NOMBRE, alCambiar);
  pintar();
  return { el, url, eligiendo: () => eligiendo, quitar: () => document.removeEventListener(CAMBIO_EL_NOMBRE, alCambiar) };
}

