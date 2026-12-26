import { filtroDeBusqueda } from "../buscar";
import "./importer.css";
import { esc } from "../dom";
import { T, getLang, t } from "../i18n";
import { caraHtml, conPersonas, vestirCaras } from "./cara-de-persona";
import { cerrarAlTocarElFondo } from "./fondo";
import {
  type Built,
  type Preset,
  type RowFilter,
  type Table,
  buildList,
  cleanName,
  detectSource,
  emailColumn,
  esEncabezado,
  filterChoices,
  filterRows,
  mailNotes,
  maskEmail,
  claveDeFila,
  nombreDeFila,
  presentColumn,
  presets,
  rowPasses,
  statusColumn,
} from "./csv";
import { cadaCelda, personaPorColumna } from "./lista-pegada";
import { textosDeListaPegada } from "./lista-pegada-textos";

/**
 * La ventana de importar una lista.
 *
 * Un export de Luma trae a todos los inscritos, y el sorteo casi siempre es
 * entre los que fueron. En nuestras pruebas, cerca de la mitad de los
 * anotados no vino: sin mirar, la mitad de las chances iban a gente que no estaba
 * en la sala. Esta ventana muestra el archivo entero, propone quiénes entran,
 * dice quién queda afuera y por qué, y deja marcar o desmarcar a mano (alguien
 * que vino y no le hicieron check-in).
 *
 * Todo pasa en el navegador: el archivo no se sube a ningún lado, y de él solo
 * salen nombres. Los correos se usan nada más para distinguir a dos personas
 * con el mismo nombre, enmascarados.
 *
 * También muestra lo que se entendió de un chat o de un texto cualquiera (`lista-pegada.ts`): los nombres marcados y, al final y
 * sin marcar, lo que no se da por bueno. Un toque suma a los que pueden ser personas, y lo demás se marca de a uno. En el celular los nombres y Usar quedan a la vista sin bajar:
 * lo que hay que decidir va arriba, y lo demás se pliega en Ajustes (importer.css).
 */

/** Lo que la ventana recuerda entre una apertura y la siguiente. */
export interface ImportState {
  table: Table;
  fileName: string;
  nameCol: number;
  picked: boolean[];
  /** El atajo elegido, o "other" con `filter`, o "hand" si se tocó a mano. */
  mode: Preset["id"] | "other";
  filter: RowFilter | null;
  hand: number;
  fixCase: boolean;
  /** Con dos columnas de nombres sin encabezado (`Table.partes`): ya dijo si van juntas. */
  juntasDicho?: boolean;
  /** Los nombres repetidos (por `claveDeFila`) que son personas distintas y se numeran. */
  distinct: string[];
}

export interface ImportResult {
  names: string[];
  picked: number;
  total: number;
  mode: ImportState["mode"];
  hand: number;
  source: "luma" | null;
  /** Se pegó, y no vino en un archivo. */
  pegado?: boolean;
  /** Cuántas filas del archivo no se pudieron leer. */
  skipped: number;
  /** De cuántos nombres se sacaron caracteres que no se ven. */
  invisibles: number;
}

/** Lo que `buildList` necesita saber de la ventana. Rearmar un comprobante (`rebuild.ts`) arma la lista igual. */
export const listOpts = (s: ImportState): { fixCase: boolean; numberDupes: ReadonlySet<string> } => ({
  fixCase: s.fixCase,
  numberDupes: new Set(s.distinct),
});

/**
 * El estado inicial de un archivo recién leído: entran los que fueron, si se sabe. Con `atajo`, los que deja ese atajo de
 * quiénes entran, como si se lo hubiera elegido: así Rearmar prueba cada uno.
 */
export function initialState(table: Table, fileName: string, atajo?: Preset): ImportState {
  const first = atajo ?? (presets(table)[0] as Preset);
  const entra = (r: string[], i: number): boolean => !table.aparte?.has(i) && (!first.filter || rowPasses(r, first.filter));
  return {
    table,
    fileName,
    nameCol: table.suggested,
    picked: table.rows.map(entra),
    mode: first.id,
    filter: first.filter,
    hand: 0,
    // Lo que se pegó como texto entra como se escribió, igual que en el cuadro. El arreglo se ofrece, apagado.
    fixCase: !table.suelta,
    distinct: [],
  };
}

/** Más filas que esto y no se dibujan los emblemas. Las personas sí: cada una se dibuja recién cuando su fila está por verse. */
const MAX_FACES = 400;

/** Con estas filas o menos, en el celular no hace falta buscar: el lugar es de los nombres. */
const POCAS = 12;

/** Los estados de inscripción de Luma, con su traducción. */
const STATUS_KEY: Record<string, string> = {
  approved: "impStApproved",
  pending_approval: "impStPending",
  invited: "impStInvited",
  declined: "impStDeclined",
  waitlist: "impStWaitlist",
};

export function openImporter(s: ImportState, onApply: (r: ImportResult) => void): void {
  const L = T[getLang()];
  const tb = s.table;
  const source = detectSource(tb);
  const pcol = presentColumn(tb);
  const scol = statusColumn(tb);
  const ecol = emailColumn(tb);
  const ps = presets(tb);
  /** Lo que se entendió de un chat o de un texto: una sola columna, sin filtros, y lo que no se dio por bueno. */
  const x = textosDeListaPegada(), apartes = [...(tb.aparte?.keys() ?? [])];
  /** Los que un toque suma juntos: quien escribió, y quien sale con su teléfono. Un premio o un correo entran solo si se los marca. */
  const sumables = apartes.filter((i) => tb.aparte?.get(i) === "telefono" || tb.aparte?.get(i) === "autor");
  /** Quien estaba en una copia anterior de la lista del chat, y en la última no: con su propio toque. */
  const anteriores = apartes.filter((i) => tb.aparte?.get(i) === "anterior");
  /** Con quién alcanza: una planilla con una sola persona, o un chat, también se suma a los que ya están. Si su encabezado no lo parece, puede ser alguien: no se sigue sin él. */
  const minimo = tb.suelta || (tb.rows.length < 2 && (!tb.headerDetected || tb.columns.some(esEncabezado))) ? 1 : 2;
  /** Con un nombre en cada celda se pregunta cuántas personas son. Con dos columnas de nombres, si van juntas (`partes`). */
  const porColumna = !tb.partes?.length && personaPorColumna(tb);
  let search = "";
  let built: Built = buildList(tb, s.nameCol, s.picked, listOpts(s));
  // Las filas que no se pudieron leer, en la cabecera, con lo demás que se
  // sabe del archivo: si falta alguien, es lo primero que tiene que ver. Solo
  // los números de línea, para buscarlas en el archivo: la fila entera puede
  // traer correos, y la pantalla puede estar proyectada. No usa `.imp-out`:
  // esa clase es la de "quedan afuera", que se busca por clase más abajo.
  const lines = tb.skipped.slice(0, 6).join(", ") + (tb.skipped.length > 6 ? "…" : "");
  const skippedNote = tb.skipped.length
    ? `<p class="note imp-skip" role="note"><b>${esc(L.impSkipped(tb.skipped.length, lines))}</b> ${esc(t("impSkippedHint"))}</p>`
    : "";

  const back = document.createElement("div");
  back.className = "modal-back imp-back";
  const card = document.createElement("div");
  card.className = `modal-card importer${tb.suelta ? " imp-suelta" : ""}${ps.length < 2 ? " imp-todos" : ""}${tb.rows.length <= POCAS ? " imp-pocas" : ""}${porColumna ? " imp-personas" : ""}`;
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  card.setAttribute("aria-labelledby", "imp-title");

  card.innerHTML = `
    <div class="imp-head">
      <div class="imp-title">
        <span class="kicker">${esc(source === "luma" ? t("impLuma") : tb.suelta ? x[tb.suelta] : t("impFile"))}</span>
        <h3 id="imp-title">${esc(s.fileName || t("impPasted"))}</h3>
        ${tb.suelta ? "" : `<p class="note">${esc(L.impShape(tb.rows.length, tb.columns.length - (tb.unida !== undefined ? 1 : 0)))}</p>`}
        ${skippedNote}
      </div>
      <button class="imp-x" type="button" aria-label="${esc(t("impClose"))}">×</button>
    </div>
    <div class="imp-body">
      <aside class="imp-side">
        <div class="imp-pide"></div>
        <fieldset class="imp-who">
          <legend class="kicker">${esc(t("impWho"))}</legend>
          <div class="imp-opts"></div>
        </fieldset>
        <div class="imp-fix imp-rep"></div>
        <div class="imp-aparte" role="group" hidden><b></b><button type="button" class="mini"></button><button type="button" class="mini imp-anteriores"></button></div>
        <details class="imp-mas"><summary>${esc(x.ajustes)}</summary>
          <label class="imp-field"><span class="kicker">${esc(t("impNameCol"))}</span><select class="imp-col"></select></label>
          <details class="imp-more"><summary>${esc(t("impOther"))}</summary><select class="imp-filter"></select></details>
          <div class="imp-out" aria-live="polite"></div>
          <div class="imp-fix imp-letras"></div>
          <p class="note imp-priv">${esc(t("impPriv"))}</p>
        </details>
      </aside>
      <section class="imp-list">
        <div class="imp-tools">
          <input class="imp-search" type="search" placeholder="${esc(t("impSearch"))}" aria-label="${esc(t("impSearch"))}" />
          <button type="button" class="mini imp-on">${esc(t("impAllOn"))}</button>
          <button type="button" class="mini imp-off">${esc(t("impAllOff"))}</button>
          <span class="imp-count mono" aria-live="polite"></span>
        </div>
        <ul class="imp-rows"></ul>
      </section>
    </div>
    <div class="imp-foot">
      <span class="note imp-need" role="status"></span>
      <button type="button" class="ghost imp-cancel">${esc(t("cancel"))}</button>
      <button type="button" class="primary imp-use"></button>
    </div>`;

  const q = <E extends Element>(sel: string): E => card.querySelector(sel) as E;
  const colSel = q<HTMLSelectElement>(".imp-col");
  const opts = q<HTMLDivElement>(".imp-opts");
  const more = q<HTMLDetailsElement>(".imp-more");
  const filterSel = q<HTMLSelectElement>(".imp-filter");
  const out = q<HTMLDivElement>(".imp-out");
  const fix = q<HTMLDivElement>(".imp-letras");
  const rep = q<HTMLDivElement>(".imp-rep");
  const pide = q<HTMLDivElement>(".imp-pide");
  const mas = q<HTMLDetailsElement>(".imp-mas");
  const bloque = q<HTMLDivElement>(".imp-aparte");
  const sumarAparte = q<HTMLButtonElement>(".imp-aparte button");
  const sumarAnteriores = q<HTMLButtonElement>(".imp-anteriores");
  // Al lado de la lista entra todo. Apilada, en el celular, se abre con un toque.
  mas.open = typeof matchMedia !== "function" || !matchMedia("(max-width: 760px)").matches;
  // Con un filtro de Otro puesto, se ve cuál es.
  if (s.mode === "other") mas.open = true;
  const list = q<HTMLUListElement>(".imp-rows");
  const count = q<HTMLSpanElement>(".imp-count");
  const use = q<HTMLButtonElement>(".imp-use");
  const need = q<HTMLSpanElement>(".imp-need");

  // Sin encabezado las columnas no tienen nombre propio: se las llama por su número, en el idioma de la página.
  const nombreDeColumna = (i: number): string =>
    tb.headerDetected ? (tb.columns[i] ?? "")
      : i === tb.unida && tb.partes
        ? t("impJuntas").replace("{a}", String((tb.partes[0] ?? 0) + 1)).replace("{b}", String((tb.partes[1] ?? 0) + 1))
        : t("impColumna").replace("{n}", String(i + 1));
  colSel.innerHTML = tb.columns.map((_, i) => `<option value="${i}">${esc(nombreDeColumna(i))}</option>`).join("");
  colSel.value = String(s.nameCol);

  /* ------------------------------------------------ quiénes entran */
  const presetLabel = (p: Preset): [string, string] =>
    p.id === "came" ? [t("impCame"), t("impCameSub")]
      : p.id === "approved" ? [t("impApproved"), t("impApprovedSub")]
        // "Aprobado o no" solo tiene sentido si el archivo trae el estado de la inscripción.
        : [t("impAll"), t(scol >= 0 ? "impAllSub" : "impAllSubFile")];
  opts.innerHTML = ps
    .map((p) => {
      const [a, b] = presetLabel(p);
      return `<label class="imp-opt"><input type="radio" name="imp-who" value="${p.id}" />` +
        `<span><b>${esc(a)}</b><small>${esc(b)}</small></span><em class="mono">${p.count}</em></label>`;
    })
    .join("");

  let choices: RowFilter[] = [];
  const fillChoices = (): void => {
    choices = filterChoices(tb, s.nameCol);
    const lbl = (f: RowFilter): string => {
      const col = nombreDeColumna(f.column);
      const n = filterRows(tb, f).rows.length;
      return f.value === null ? L.csvHas(col, n) : L.csvIs(col, f.value, n);
    };
    filterSel.innerHTML = `<option value="-1">—</option>` +
      choices.map((f, i) => `<option value="${i}">${esc(lbl(f))}</option>`).join("");
    const at = s.mode === "other" && s.filter
      ? choices.findIndex((f) => f.column === s.filter?.column && f.value === s.filter?.value) : -1;
    filterSel.value = String(at);
    more.style.display = choices.length ? "" : "none";
  };

  const syncMode = (): void => {
    for (const r of opts.querySelectorAll<HTMLInputElement>("input")) r.checked = r.value === s.mode;
    if (s.mode === "other") more.open = true;
  };

  const applyFilter = (mode: ImportState["mode"], f: RowFilter | null): void => {
    s.mode = mode;
    s.filter = f;
    s.hand = 0;
    s.picked = tb.rows.map((r, i) => (f ? rowPasses(r, f) : !tb.aparte?.has(i)));
    render();
  };

  /* ------------------------------------------------ cada fila */
  const came = (i: number): boolean | null => (pcol >= 0 ? (tb.rows[i]?.[pcol] ?? "").trim() !== "" : null);
  const hhmm = (iso: string): string => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "" : d.toLocaleTimeString(getLang(), { hour: "2-digit", minute: "2-digit" });
  };
  const statusOf = (i: number): string => (scol >= 0 ? (tb.rows[i]?.[scol] ?? "").trim() : "");
  const dupeRows = (): Set<number> => new Set(built.dupes.flat());

  /** Lo que se busca en una fila: el nombre como vino y como queda. Lo que se ve al buscar es lo mismo que marcan los botones. */
  const textoDeLaFila = (r: readonly string[], i: number): string => {
    const raw = nombreDeFila(tb, r[s.nameCol] ?? "");
    return `${raw} ${built.final[i] || raw}`;
  };

  const renderRows = (): void => {
    const faces = conPersonas() || tb.rows.length <= MAX_FACES;
    const repetidas = dupeRows();
    const notes = mailNotes(tb, ecol, built.dupes);
    const needle = filtroDeBusqueda(search);
    const html: string[] = [];
    // Con un filtro, primero los que lo pasan y después el resto, cada grupo
    // con su título. El orden sale del filtro y no de las casillas: marcar a
    // mano no mueve la fila de lugar.
    const f = s.filter;
    const pass = tb.rows.map((r, i) => (f ? rowPasses(r, f) : !tb.aparte?.has(i)));
    const order = [...tb.rows.keys()].sort((a, b) => Number(pass[b]) - Number(pass[a]) || a - b);
    const nIn = pass.filter(Boolean).length;
    const [hIn, hOut] = s.mode === "came" ? [L.impGrpCame(nIn), L.impGrpNoCame(tb.rows.length - nIn)]
      : s.mode === "approved" ? [L.impGrpApproved(nIn), L.impGrpRest(tb.rows.length - nIn)]
        : [L.impGrpIn(nIn), L.impGrpOut(tb.rows.length - nIn)];
    let group = -1;
    order.forEach((i) => {
      const r = tb.rows[i] as string[];
      if ((f || apartes.length) && !needle && Number(!pass[i]) !== group) {
        group = Number(!pass[i]);
        // De un chat o de un texto, el título ya dice qué son los primeros.
        if (f || group === 1) html.push(`<li class="imp-group kicker">${esc(f ? (group === 0 ? hIn : hOut) : x.grupo)}</li>`);
      }
      const raw = nombreDeFila(tb, r[s.nameCol] ?? "");
      const shown = built.final[i] || raw;
      if (needle && !needle(textoDeLaFila(r, i))) return;
      const on = !!s.picked[i];
      const badges: string[] = [];
      const c = came(i);
      if (c === true) badges.push(`<span class="imp-badge came">${esc(L.impCameAt(hhmm(tb.rows[i]?.[pcol] ?? "")))}</span>`);
      if (c === false) badges.push(`<span class="imp-badge nope">${esc(t("impNoShow"))}</span>`);
      const st = statusOf(i);
      if (st && st !== "approved") badges.push(`<span class="imp-badge st">${esc(STATUS_KEY[st] ? t(STATUS_KEY[st] as string) : st)}</span>`);
      const motivo = tb.aparte?.get(i);
      if (on && repetidas.has(i)) badges.push(`<span class="imp-badge rep">${esc(t("impRepeated"))}</span>`);
      const was = on && built.final[i] && built.final[i] !== raw && !repetidas.has(i)
        ? `<small class="imp-was">${esc(L.impWas(raw))}</small>` : motivo ? `<small class="imp-was">${esc(x.motivo[motivo])}</small>` : "";
      // Con el mismo correo enmascarado, si el completo es el mismo u otro.
      // Adelante: en el celular el correo se corta con puntos suspensivos.
      const masked = repetidas.has(i) && ecol >= 0 ? maskEmail(r[ecol] ?? "") : "";
      const note = notes.get(i);
      const mail = masked
        ? `<small class="imp-was">${note ? `${esc(t(note === "same" ? "impMailSame" : "impMailOther"))}: ` : ""}` +
          `<span class="mono">${esc(masked)}</span></small>`
        : "";
      const face = faces && shown.length >= 2 ? caraHtml(shown, 36) : `<i class="imp-noface"></i>`;
      html.push(
        `<li class="${on ? "on" : "off"}${motivo ? " imp-duda" : ""}"><label><input type="checkbox" data-row="${i}"${on ? " checked" : ""} />` +
        `${face}<span class="imp-name"><span class="n">${esc(shown || "—")}</span>${was}${mail}</span>` +
        `<span class="imp-badges">${badges.join("")}</span></label></li>`,
      );
    });
    // Sin coincidencias, los títulos de grupo solos no dicen nada.
    if (!html.some((h) => !h.includes("imp-group"))) html.length = 0;
    list.innerHTML = html.length ? html.join("") : `<li class="imp-empty note">${esc(t("impEmpty"))}</li>`;
    vestirCaras(list, () => built.names);
  };

  /* ------------------------------------------------ quién queda afuera */
  const renderOut = (): void => {
    const groups = new Map<string, number>();
    tb.rows.forEach((_, i) => {
      if (s.picked[i]) return;
      const c = came(i);
      const st = statusOf(i);
      let k: string;
      if (c === true) k = "hand";
      else if (st && st !== "approved") k = `st:${st}`;
      else if (c === false) k = "noshow";
      else k = "other";
      groups.set(k, (groups.get(k) ?? 0) + 1);
    });
    const excluded = tb.rows.length - s.picked.filter(Boolean).length;
    if (!excluded) {
      out.innerHTML = `<p class="note">${esc(t("impNoneOut"))}</p>`;
      return;
    }
    const line = (k: string, n: number): string => {
      if (k === "hand") return L.impOutHand(n);
      if (k === "noshow") return L.impOutNoShow(n);
      if (k === "other") return L.impOutOther(n);
      const st = k.slice(3);
      if (st === "pending_approval") return L.impOutPending(n);
      if (st === "invited") return L.impOutInvited(n);
      if (st === "declined") return L.impOutDeclined(n);
      if (st === "waitlist") return L.impOutWaitlist(n);
      return L.impOutStatus(n, st);
    };
    const order = ["noshow", "st:pending_approval", "st:invited", "st:waitlist", "st:declined", "hand", "other"];
    const keys = [...groups.keys()].sort((a, b) => (order.indexOf(a) + 99 * +!order.includes(a)) - (order.indexOf(b) + 99 * +!order.includes(b)));
    out.innerHTML =
      `<p class="imp-out-h">${esc(L.impOut(excluded))}</p><ul>` +
      keys.map((k) => `<li>${esc(line(k, groups.get(k) ?? 0))}</li>`).join("") + `</ul>`;
  };

  /* ------------------------------------------------ dos columnas de nombres */
  const partes = tb.partes ?? [];
  /** La que se usaría sola, y la otra, por la que se pregunta. */
  const sola = partes.includes(s.nameCol) ? s.nameCol : (partes[0] ?? -1);
  const otra = partes.find((c) => c !== sola) ?? -1;
  const unida = tb.unida ?? -1;
  /**
   * Un apellido al lado de un nombre se lee igual que un nombre al lado de un estado o de un grupo. Elegir mal deja gente
   * afuera o publica un dato que no es el nombre: se pregunta, con un ejemplo, y hasta que responda no se usa la lista.
   */
  const faltaLaOtra = (): boolean => (otra >= 0 || porColumna) && !s.juntasDicho;
  const preguntaDeColumnas = (): string => {
    const opcion = (valor: "si" | "no" | "otra", marcada: boolean, label: string): string =>
      `<label class="imp-check"><input type="radio" class="imp-junta" name="imp-junta" value="${valor}"${marcada ? " checked" : ""} /><span>${esc(label)}</span></label>`;
    if (porColumna || tb.columnas) {
      // Con el número de personas y los primeros nombres se entiende sin saber qué es una columna.
      const todas = cadaCelda(tb.columnas ?? tb), nombres = todas.rows.flatMap((r, i) => (todas.aparte?.has(i) ? [] : [r[0] ?? ""]));
      const son = x.sonPersonas(nombres.length), ejemplo = nombres.slice(0, 4).join(", ") + (nombres.length > 4 ? "…" : "");
      return `<div class="imp-dupes" role="radiogroup" aria-label="${esc(son)}"><b>${esc(son)}</b><small>${esc(ejemplo)}</small>${opcion("otra", !!tb.columnas, t("pegSi"))}${opcion("no", porColumna && !!s.juntasDicho, x.noSon((tb.columnas ?? tb).rows.length))}</div>`;
    }
    if (otra < 0) return "";
    const fila = tb.rows.find((r) => partes.every((c) => (r[c] ?? "").trim())) ?? [];
    const pregunta = t("impJuntar").replace("{n}", String(otra + 1));
    const opt = (si: boolean, label: string): string => opcion(si ? "si" : "no", !!s.juntasDicho && (s.nameCol === unida) === si, label);
    return `<div class="imp-dupes" role="radiogroup" aria-label="${esc(pregunta)}"><b>${esc(pregunta)}</b>` +
      `<small>${esc(L.impFixCaseEx(cleanName(fila[sola] ?? ""), cleanName(fila[unida] ?? "")))}</small>${opt(true, t("pegSi"))}${opt(false, t("pegNo"))}${opcion("otra", false, x.otraPersona)}</div>`;
  };

  /* ------------------------------------------------ arreglos */
  const renderFix = (): void => {
    pide.innerHTML = preguntaDeColumnas();
    const parts: string[] = [];
    // Cuántos cambiaría el arreglo de mayúsculas, aunque esté apagado.
    const withCase = buildList(tb, s.nameCol, s.picked, { ...listOpts(s), fixCase: true });
    if (withCase.cased > 0) {
      const ex = tb.rows.findIndex((r, i) => s.picked[i] && withCase.final[i] && withCase.final[i] !== nombreDeFila(tb, r[s.nameCol] ?? ""));
      const before = ex >= 0 ? nombreDeFila(tb, tb.rows[ex]?.[s.nameCol] ?? "") : "";
      const after = ex >= 0 ? (withCase.final[ex] ?? "").replace(/ \(\d+\)$/, "") : "";
      parts.push(
        `<label class="imp-check"><input type="checkbox" class="imp-case"${s.fixCase ? " checked" : ""} />` +
        `<span><b>${esc(L.impFixCase(withCase.cased))}</b>${ex >= 0 ? `<small>${esc(L.impFixCaseEx(before, after))}</small>` : ""}</span></label>`,
      );
    }
    // Si dos iguales son la misma persona hay que decidirlo: queda a la vista, también en el celular, y no en Ajustes.
    let repetidos = "";
    // Con la pregunta de las columnas sin responder, dos apellidos iguales todavía no son un nombre repetido.
    if (built.dupes.length && !faltaLaOtra()) {
      // Cada nombre se decide aparte: dos "Diego Rojas" pueden ser dos personas
      // y, en el mismo archivo, "Ana Quispe" inscrita dos veces una sola. Con
      // una opción para toda la lista, separar a los Diegos duplicaba a Ana.
      // Dos opciones a la vista por nombre, como antes para toda la lista: en
      // un selector el texto no entraba y quedaba "entra una v…".
      const groups = built.dupes.map((g, n) => {
        const name = built.final[g[0] as number] ?? "";
        const key = esc(claveDeFila(tb, name));
        const num = s.distinct.includes(claveDeFila(tb, name));
        const opt = (value: "one" | "num", on: boolean, label: string): string =>
          `<label class="imp-check"><input type="radio" class="imp-dup" name="imp-dup-${n}" value="${value}" data-key="${key}"${on ? " checked" : ""} />` +
          `<span>${esc(label)}</span></label>`;
        return `<div role="radiogroup" aria-label="${esc(name)}"><span>${esc(name)} ×${g.length}</span>` +
          opt("one", !num, t("impDupesOne")) + opt("num", num, t("impDupesNum")) + `</div>`;
      });
      repetidos = `<div class="imp-dupes"><b>${esc(L.impDupes(built.dupes.length))}</b>${groups.join("")}</div>`;
    }
    fix.innerHTML = parts.join("");
    fix.style.display = parts.length ? "" : "none";
    rep.innerHTML = repetidos;
    rep.hidden = !repetidos;
    mas.hidden = !!tb.suelta && !parts.length;
    const faltan = sumables.filter((i) => !s.picked[i]), faltanAnteriores = anteriores.filter((i) => !s.picked[i]);
    bloque.hidden = !apartes.length;
    const cuantos = bloque.querySelector("b");
    if (cuantos) cuantos.textContent = x.aparte(apartes.filter((i) => !s.picked[i]).length);
    sumarAparte.hidden = !sumables.length;
    sumarAparte.textContent = !sumables.length ? "" : faltan.length ? x.sumar(faltan.length, faltan.every((i) => tb.aparte?.get(i) === "telefono")) : x.dejar;
    sumarAnteriores.hidden = !anteriores.length;
    sumarAnteriores.textContent = !anteriores.length ? "" : faltanAnteriores.length ? x.sumarAnteriores(faltanAnteriores.length) : x.dejar;
  };

  /** Un teléfono o un correo marcado entra entero a la lista, que es pública: se dice antes de usarla. */
  const loPrivado = (): string => {
    const cual = apartes.find((i) => s.picked[i] && ["telefono", "correo"].includes(tb.aparte?.get(i) ?? ""));
    return cual === undefined ? "" : x.aLaVista[tb.aparte?.get(cual) === "correo" ? "correo" : "telefono"];
  };

  const renderFoot = (): void => {
    // Mientras se pregunta cuántas personas son, lo único a la vista es la pregunta (importer.css).
    card.classList.toggle("imp-pregunta", porColumna && faltaLaOtra());
    const n = built.names.length;
    const marked = s.picked.filter(Boolean).length;
    count.textContent = L.impCount(marked, tb.rows.length) + (s.hand ? `, ${L.impHand(s.hand)}` : "");
    use.textContent = L.impUse(n);
    use.disabled = n < minimo || faltaLaOtra();
    need.textContent = faltaLaOtra() ? porColumna ? x.respondeColumnas : t("impFaltaJuntar").replace("{n}", String(otra + 1)) : n < minimo ? (minimo > 1 ? t("impNeed") : x.falta) : loPrivado();
  };

  function render(): void {
    built = buildList(tb, s.nameCol, s.picked, listOpts(s));
    syncMode();
    renderRows();
    renderOut();
    renderFix();
    renderFoot();
  }

  /* ------------------------------------------------ eventos */
  const usarColumna = (n: number): void => {
    s.nameCol = n;
    s.juntasDicho = true;
    colSel.value = String(n);
    const f = s.filter?.column;
    if (f !== undefined && (f === n || (n === unida && partes.includes(f)))) applyFilter("all", null);
    fillChoices();
    render();
  };
  colSel.addEventListener("change", () => usarColumna(Number(colSel.value)));
  opts.addEventListener("change", (e) => {
    const v = (e.target as HTMLInputElement).value as Preset["id"];
    const p = ps.find((x) => x.id === v);
    if (p) applyFilter(p.id, p.filter);
  });
  filterSel.addEventListener("change", () => {
    const f = choices[Number(filterSel.value)];
    if (f) applyFilter("other", f);
  });
  list.addEventListener("change", (e) => {
    const box = e.target as HTMLInputElement;
    const i = Number(box.dataset.row);
    if (!Number.isInteger(i)) return;
    s.picked[i] = box.checked;
    s.hand++;
    // Solo cambia esta fila y los números: redibujar la lista entera movería
    // el scroll de quien está marcando de a uno.
    built = buildList(tb, s.nameCol, s.picked, listOpts(s));
    box.closest("li")?.classList.toggle("on", box.checked);
    box.closest("li")?.classList.toggle("off", !box.checked);
    vestirCaras(list, () => built.names);
    renderOut();
    renderFix();
    renderFoot();
  });
  pide.addEventListener("change", (e) => {
    const dijo = (e.target as HTMLInputElement).value;
    // Cada celda es alguien: la misma ventana, con todos en una sola lista. Con No vuelve a las columnas.
    const otraTabla = dijo === "otra" ? (tb.columnas ? null : cadaCelda(tb)) : tb.columnas;
    if (otraTabla) {
      close();
      Object.assign(s, initialState(otraTabla, s.fileName), { juntasDicho: dijo === "no" && otraTabla.unida === undefined });
      return openImporter(s, onApply);
    }
    if (tb.columnas) return;
    usarColumna(dijo === "si" ? unida : porColumna ? s.nameCol : sola);
    pide.querySelector<HTMLInputElement>(".imp-junta:checked")?.focus();
  });
  for (const [boton, cuales] of [[sumarAparte, sumables], [sumarAnteriores, anteriores]] as const) boton.addEventListener("click", () => {
    const si = cuales.some((i) => !s.picked[i]);
    for (const i of cuales) s.picked[i] = si;
    s.hand++;
    render();
  });
  const alArreglar = (e: Event): void => {
    const el = e.target as HTMLInputElement;
    if (el.classList.contains("imp-case")) s.fixCase = el.checked;
    const key = el.classList.contains("imp-dup") ? (el.dataset.key ?? "") : null;
    if (key !== null) {
      s.distinct = s.distinct.filter((k) => k !== key);
      if (el.value === "num") s.distinct.push(key);
    }
    render();
    // El panel se redibuja entero: el foco vuelve a la opción que se tocó.
    if (key !== null) rep.querySelector<HTMLInputElement>(`input[name="${CSS.escape(el.name)}"][value="${el.value}"]`)?.focus();
  };
  fix.addEventListener("change", alArreglar);
  rep.addEventListener("change", alArreglar);
  const search_ = q<HTMLInputElement>(".imp-search");
  search_.addEventListener("input", () => {
    search = search_.value;
    renderRows();
  });
  const setVisible = (on: boolean): void => {
    const needle = filtroDeBusqueda(search);
    const visibles = tb.rows.map((r, i) => !needle || needle(textoDeLaFila(r, i)));
    tb.rows.forEach((_, i) => {
      if (!visibles[i]) return;
      if (s.picked[i] !== on) s.hand++;
      s.picked[i] = on;
    });
    render();
  };
  q<HTMLButtonElement>(".imp-on").addEventListener("click", () => setVisible(true));
  q<HTMLButtonElement>(".imp-off").addEventListener("click", () => setVisible(false));

  const before = document.activeElement as HTMLElement | null;
  const close = (): void => {
    document.removeEventListener("keydown", onKey, true);
    document.body.classList.remove("imp-open");
    back.remove();
    before?.focus?.();
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
    }
    // El foco no se escapa de la ventana con Tab.
    if (e.key === "Tab") {
      const f = [...card.querySelectorAll<HTMLElement>("button:not(:disabled), select, input, summary")].filter((x) => x.offsetParent !== null);
      const first = f[0];
      const last = f[f.length - 1];
      if (!first || !last) return;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };
  q<HTMLButtonElement>(".imp-x").addEventListener("click", close);
  q<HTMLButtonElement>(".imp-cancel").addEventListener("click", close);
  cerrarAlTocarElFondo(back, close);
  use.addEventListener("click", () => {
    if (built.names.length < minimo || faltaLaOtra()) return;
    onApply({
      names: built.names,
      picked: built.names.length,
      total: tb.rows.length,
      mode: s.mode,
      hand: s.hand,
      source,
      pegado: !s.fileName,
      skipped: tb.skipped.length,
      invisibles: built.invisibles,
    });
    close();
  });

  fillChoices();
  render();
  back.appendChild(card);
  document.addEventListener("keydown", onKey, true);
  document.body.classList.add("imp-open");
  document.body.appendChild(back);
  // Con una sola manera de elegir no hay nada que decidir ahí: el foco va a Usar, que ya se puede tocar.
  ((ps.length > 1 ? q<HTMLInputElement>(".imp-opts input:checked") : null) ?? (use.disabled ? pide.querySelector<HTMLInputElement>("input") : null) ?? use).focus();
}
