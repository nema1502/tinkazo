import type { MotivoDeSalida, PersonaQuitada, RespuestaDeVolver, SalaDeCampana } from "../sala/campana-org";

/**
 * Las personas que quien organiza quitó de su campaña, en una lista plegada, con Dejar que vuelva a entrar. Solo con la lista
 * abierta. Dejarla volver no la anota: se anota ella otra vez desde su celular.
 *
 * Con un servicio que todavía no sabe decir a quiénes se quitó, la lista no aparece.
 */

export interface DepsDeLasQuitadas {
  tx: (clave: string) => string;
  fmt: (clave: string, valores: Record<string, string | number>) => string;
  idioma: () => string;
  /** `null` si la sala no contestó o no tiene esta función. */
  leer: (s: SalaDeCampana) => Promise<PersonaQuitada[] | null>;
  volver: (s: SalaDeCampana, cuenta: string) => Promise<RespuestaDeVolver>;
  /** El nombre para mostrar, o `null` si vino vacío, no se pudo leer o hay que revisarlo antes. */
  nombre: (s: SalaDeCampana, q: PersonaQuitada) => Promise<string | null>;
  motivo: (m: MotivoDeSalida, cuenta: string) => string;
  alCambiar: () => void;
  /** La sala ya no está o no acepta este panel: lo resuelve el panel, como con cualquier otro pedido. */
  alPerderLaSala: (s: SalaDeCampana, falla: "no-existe" | "token") => void;
}

export interface ListaDeQuitadas {
  /** La línea de lo que pasó y la lista plegada, para poner en el panel. */
  partes: HTMLElement[];
  /** Le pregunta a la sala a quiénes se quitó. */
  mirar: (s: SalaDeCampana) => Promise<void>;
  /** `ver`: si la lista todavía recibe gente. */
  pintar: (ver: boolean) => void;
  vaciar: () => void;
}

interface Fila {
  cuenta: string;
  motivo: MotivoDeSalida;
  n: number | null;
  nombre: string | null;
}

export function crearListaDeQuitadas(deps: DepsDeLasQuitadas): ListaDeQuitadas {
  const { tx, fmt } = deps;
  const dichoEl = document.createElement("p");
  dichoEl.id = "cpo-vuelta";
  dichoEl.className = "cpo-nota";
  dichoEl.setAttribute("role", "status");
  dichoEl.tabIndex = -1;
  const caja = document.createElement("details");
  caja.id = "cpo-quitadas";
  caja.className = "cpo-quitadas";
  caja.hidden = true;
  const resumen = document.createElement("summary");
  const ul = document.createElement("ul");
  ul.className = "cpo-ul";
  caja.append(resumen, ul);

  let filas: Fila[] = [];
  let sala: SalaDeCampana | null = null;
  /** Cada lectura y cada cambio invalidan lo que venía en camino: una lectura vieja no devuelve a quien ya se dejó volver. */
  let vuelta = 0;
  let dejando: string | null = null;
  let dicho: { clave: string; nombre: string } | null = null;
  let firma = "";

  const llamada = (f: Fila): string => f.nombre ?? (f.n === null ? tx("cpoSinNombre") : fmt("cpoPersona", { n: f.n }));
  /** Con dos que se llaman igual, el número dice cuál es cuál. */
  const quien = (f: Fila): string =>
    f.nombre !== null && f.n !== null && filas.some((x) => x !== f && x.nombre === f.nombre) ? `${f.nombre} (${fmt("cpoPersona", { n: f.n })})` : llamada(f);

  async function mirar(s: SalaDeCampana): Promise<void> {
    sala = s;
    const v = ++vuelta;
    const leidas = await deps.leer(s);
    if (v !== vuelta || leidas === null) return;
    const armadas = await Promise.all(
      leidas.map(async (q): Promise<Fila> => ({ cuenta: q.cuenta, motivo: q.motivo, n: q.n ?? null, nombre: await deps.nombre(s, q) })),
    );
    if (v !== vuelta) return;
    filas = armadas;
    deps.alCambiar();
  }

  async function dejar(f: Fila): Promise<void> {
    const s = sala;
    if (!s || dejando !== null) return;
    const nombre = quien(f);
    dejando = f.cuenta;
    dicho = null;
    deps.alCambiar();
    const r = await deps.volver(s, f.cuenta);
    dejando = null;
    if (s !== sala) return;
    if (r === "no-existe" || r === "token") return deps.alPerderLaSala(s, r);
    if (r === true) {
      vuelta++;
      filas = filas.filter((x) => x.cuenta !== f.cuenta);
    }
    dicho = { clave: r === true ? "cpoVolvio" : r === "cerrada" ? "cpoVolverCerrada" : r === "llena" ? "cpoVolverLlena" : "cpoSinConexion", nombre };
    deps.alCambiar();
    // El botón que se tocó se apagó o se fue con su fila: el foco queda en lo que sigue, sin sacárselo a otra cosa.
    if (document.activeElement !== document.body && document.activeElement !== null) return;
    const suyo = [...ul.querySelectorAll("button")].find((b) => b.dataset.cuenta === f.cuenta);
    (suyo ?? (caja.hidden ? dichoEl : resumen)).focus({ preventScroll: true });
  }

  function pintar(ver: boolean): void {
    if (!ver) dicho = null;
    const texto = dicho === null ? "" : fmt(dicho.clave, { nombre: dicho.nombre });
    if (dichoEl.textContent !== texto) dichoEl.textContent = texto;
    caja.hidden = !ver || filas.length === 0;
    const nueva = caja.hidden ? "" : JSON.stringify([deps.idioma(), dejando, filas]);
    if (nueva === firma) return;
    firma = nueva;
    // Escondida no deja nombres en la página, ni el foco en un botón que ya no se ve.
    if (caja.hidden) return ul.replaceChildren();
    resumen.textContent = fmt("cpoQuitadas", { n: filas.length });
    ul.replaceChildren(
      ...filas.map((f) => {
        const li = document.createElement("li");
        li.className = "cpo-fila";
        const nombre = document.createElement("span");
        nombre.className = "cpo-nombre";
        nombre.textContent = quien(f);
        const motivo = document.createElement("span");
        motivo.textContent = deps.motivo(f.motivo, f.cuenta);
        const b = document.createElement("button");
        b.type = "button";
        b.className = "mini";
        b.textContent = tx("cpoDejarVolver");
        b.dataset.cuenta = f.cuenta;
        b.setAttribute("aria-label", `${tx("cpoDejarVolver")}: ${quien(f)}`);
        b.disabled = dejando !== null;
        b.addEventListener("click", () => void dejar(f));
        li.append(nombre, motivo, b);
        return li;
      }),
    );
  }

  function vaciar(): void {
    vuelta++;
    sala = null;
    filas = [];
    dejando = null;
    dicho = null;
    caja.open = false;
  }

  return { partes: [dichoEl, caja], mirar, pintar, vaciar };
}
