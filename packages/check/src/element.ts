import { BUTTON_WORDS } from "./button-words";
import { languageOf, type Language } from "./language";
import type { Checked, More } from "./more";
import { STYLES } from "./styles";
import { everyRow, type Mark, type View } from "./view";

/**
 * `<tinkazo-check receipt="...">`: un botón que, al tocarlo, dice ahí mismo si un sorteo coincide con lo que guarda la red.
 *
 * Vive en la página de otro. Por eso va en un shadow DOM cerrado, escribe todo como texto, no pide nada hasta que alguien toca, y lo que
 * la página puede cambiar es cómo se ve y nunca qué dice.
 */

const DRAWINGS: Record<Mark | "glass", string> = {
  glass: "M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5l5 5",
  looking: "M6 12h.01M12 12h.01M18 12h.01",
  yes: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM7.5 12.5l3 3 6-6.5",
  no: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM8.5 8.5l7 7M15.5 8.5l-7 7",
  unknown: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM8 12h8",
};

/** Un dibujo, y con qué se lo nombra a quien no lo ve. Sin nombre, no se anuncia. */
function drawing(which: Mark | "glass", label?: string): SVGElement {
  const [svg, path] = ["svg", "path"].map((tag) => document.createElementNS("http://www.w3.org/2000/svg", tag)) as [SVGElement, SVGElement];
  svg.setAttribute("viewBox", "0 0 24 24");
  if (label) {
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", label);
  } else svg.setAttribute("aria-hidden", "true");
  path.setAttribute("d", DRAWINGS[which]);
  svg.append(path);
  return svg;
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, attributes: Record<string, string> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attributes)) e.setAttribute(k, v);
  e.append(...children);
  return e;
}

/** Escribe solo si cambió: lo que se escribe en el resultado se le lee en voz alta a quien usa un lector de pantalla. */
const write = (e: HTMLElement, text: string): void => {
  if (e.textContent !== text) e.textContent = text;
};

type Shown = (language: Language) => View;

const looking: Shown = (l) => ({ title: BUTTON_WORDS[l].wait, text: "", rows: everyRow("looking", BUTTON_WORDS[l].looking), again: false });
const failed: Shown = (l) => ({ ...BUTTON_WORDS[l].failed, rows: everyRow("unknown", BUTTON_WORDS[l].notLooked), again: true });

/** El enlace corto (`/c/` y ocho letras). No lleva la lista, y se puede saber antes de que alguien toque. */
const SHORT = /\/c\/\w{8}(?!\w)/;

/** La hoja, o nada si este navegador no las arma desde el código: Safari antes de 16.4. */
function sheetOf(css: string): CSSStyleSheet | undefined {
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    return sheet;
  } catch {
    return undefined;
  }
}

/** `bring` trae la comprobación. Recibe cuántas veces falló. A los `patience` milisegundos sin llegar, se dice que no se pudo mirar. */
export function checkButton(bring: (failures: number) => Promise<More>, patience = 20_000): CustomElementConstructor {
  const sheet = sheetOf(STYLES);

  // De todos los botones de la página: el navegador se acuerda de una dirección que falló, no de qué botón la pidió.
  let failures = 0;
  let coming: Promise<More> | undefined;
  const more = async (): Promise<More> => {
    // Se pide de nuevo solo si de verdad falló. Si nada más tarda, la vez siguiente se espera esa misma bajada, que ya va por la mitad.
    coming ??= bring(failures).catch((e: unknown) => {
      failures++;
      coming = undefined;
      throw e;
    });
    let late: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([coming, new Promise<never>((_, failed) => (late = setTimeout(() => failed(new Error("it did not load in time")), patience)))]);
    } finally {
      clearTimeout(late);
    }
  };

  return class extends HTMLElement {
    static observedAttributes = ["receipt", "lang", "no-footer"];

    #shown: Shown | undefined;
    /** Sube cada vez que se empieza de nuevo: lo que llega de una comprobación anterior se descarta. */
    #turn = 0;
    #label = make("span");
    #button = make("button", { type: "button", "aria-expanded": "false", "aria-controls": "panel" }, drawing("glass"), this.#label);
    #what = make("p");
    #rows = make("ul", { role: "list" });
    #title = make("b");
    #text = make("p");
    #again = make("button", { type: "button", class: "again" });
    #site = make("a", { class: "open", target: "_blank", rel: "noopener" });
    #close = make("button", { type: "button", class: "close" });
    #footer = make("footer");
    #panel = make(
      "div",
      { id: "panel", role: "group", tabindex: "-1", hidden: "" },
      this.#what,
      this.#rows,
      make("div", { class: "verdict", role: "status" }, this.#title, this.#text),
      make("div", { class: "actions" }, this.#again, this.#site, this.#close),
      this.#footer,
    );
    #box = make("div", { class: "box" }, this.#button, this.#panel);
    #root = this.attachShadow({ mode: "closed" });
    /** La página puede cambiar de idioma sin volver a cargarse. */
    #language = new MutationObserver(() => this.#draw());

    constructor() {
      super();
      if (sheet) this.#root.adoptedStyleSheets = [sheet];
      // Con una política estricta queda sin estilos, y el botón anda igual.
      else this.#root.append(make("style", {}, STYLES));
      this.#root.append(this.#box);
      this.#button.addEventListener("click", () => (this.#panel.hidden ? this.#open() : this.#shut()));
      this.#close.addEventListener("click", () => {
        this.#button.focus();
        this.#shut();
      });
      this.#again.addEventListener("click", () => {
        this.#panel.focus();
        void this.#look();
      });
      this.#box.addEventListener("keydown", (e) => {
        if (e.key !== "Escape" || this.#panel.hidden) return;
        // Si el botón está adentro de una ventana de la página, el Escape cierra esto y no la ventana.
        e.preventDefault();
        e.stopPropagation();
        this.#shut();
      });
    }

    connectedCallback(): void {
      this.#language.observe(document.documentElement, { subtree: true, attributeFilter: ["lang"] });
      this.#draw();
    }

    disconnectedCallback(): void {
      this.#language.disconnect();
    }

    attributeChangedCallback(name: string, before: string | null, now: string | null): void {
      if (name === "receipt" && before !== now) {
        this.#turn++;
        this.#shut();
        this.#shown = undefined;
        if (now && SHORT.test(now)) console.warn("tinkazo-check: this is the short link of a receipt, and it does not carry the list. Use the whole link. See the README.");
      }
      this.#draw();
    }

    #open(): void {
      this.#panel.hidden = false;
      this.#button.setAttribute("aria-expanded", "true");
      // Un resultado firme se muestra como quedó. Lo que se podía volver a mirar, se vuelve a mirar: es lo que la persona pide al tocar.
      if (this.#shown && !this.#shown(languageOf(this)).again) this.#draw();
      else void this.#look();
    }

    #shut(): void {
      // El foco no se queda en algo que ya no se ve.
      if (this.#panel.contains(this.#root.activeElement)) this.#button.focus();
      this.#panel.hidden = true;
      this.#button.setAttribute("aria-expanded", "false");
    }

    async #look(): Promise<void> {
      const turn = ++this.#turn;
      this.#shown = looking;
      this.#draw();
      let checked: Checked | undefined;
      let shown = failed;
      try {
        const { look, tell } = await more();
        const found = await look(this.getAttribute("receipt") ?? "");
        shown = (language) => tell(found, language);
        if ("checked" in found) checked = found.checked;
      } catch {
        // Queda en que no se pudo mirar: no dice nada del sorteo.
      }
      if (turn !== this.#turn) return;
      this.#shown = shown;
      this.#draw();
      // Una copia: lo que la página le haga al aviso no cambia lo que se muestra.
      if (checked) this.dispatchEvent(new CustomEvent("tinkazo:checked", { bubbles: true, composed: true, detail: structuredClone(checked) }));
    }

    #draw(): void {
      const language = languageOf(this);
      const t = BUTTON_WORDS[language];
      this.#box.lang = language;
      write(this.#label, t.open);
      this.#panel.setAttribute("aria-label", t.open);
      write(this.#again, t.again);
      write(this.#close, t.close);
      write(this.#footer, t.footer);
      this.#footer.hidden = this.hasAttribute("no-footer");
      if (!this.#shown) return;
      const { what, title, text, rows, again, open } = this.#shown(language);
      this.#what.hidden = !what;
      this.#what.replaceChildren(`${t.draw} `, make("bdi", {}, what ?? ""));
      this.#rows.hidden = !rows.length;
      this.#rows.replaceChildren(
        ...rows.map(({ mark, text, names = [], alternates = [] }, i) => {
          const list = (people: readonly string[]) => make("ol", { class: "names" }, ...people.map((n) => make("li", {}, make("bdi", {}, n))));
          return make(
            "li",
            { "data-mark": mark },
            drawing(mark, mark === "yes" || mark === "no" ? t.marks[mark] : undefined),
            make("div", {}, make("b", {}, t.parts[i] ?? ""), make("span", {}, text), ...(names.length ? [list(names)] : []), ...(alternates.length ? [make("span", {}, t.alternates), list(alternates)] : [])),
          );
        }),
      );
      write(this.#title, title);
      write(this.#text, text);
      this.#again.hidden = !again;
      this.#site.hidden = !open;
      if (open) {
        write(this.#site, open.text);
        this.#site.href = open.href;
      }
    }
  };
}
