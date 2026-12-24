import { onLangChange, texto } from "./idioma";

/**
 * El campo de Comprobar: se pega el enlace del sorteo (o el mensaje entero) y se abre su comprobante. Lo que lee lo pegado
 * (`enlace-pegado.ts`) baja al tocar el campo: la página de lectura no lo carga para quien solo vino a leer.
 */
const DICE = { vacio: "sPegaVacio", numero: "sPegaNumero", ajeno: "sPegaAjeno", cortado: "sPegaCortado", otra: "sPegaOtra", red: "sPegaRed" } as const;

const traer = (): Promise<typeof import("./enlace-pegado") | null> => import("./enlace-pegado").catch(() => null);

/** Un enlace largo cortado al medio tiene buena forma y no se puede leer: se dice acá, donde está el campo para pegarlo de nuevo. */
async function seLeeEntero(ir: string): Promise<boolean> {
  if (!/^\/(?:verificar|evento)\.html/.test(ir)) return true;
  const proof = await import("./protocol/proof").catch(() => null);
  // Sin ese código, o en un navegador que no sabe descomprimir, lo dice la página del comprobante.
  if (!proof || typeof DecompressionStream === "undefined") return true;
  return proof.decodeFragment(ir.slice(ir.indexOf("#"))).then(() => true, () => false);
}

/** Engancha el formulario. `ir` abre la página: va por parámetro para probarlo sin salir. */
export function engancharPegar(form: HTMLFormElement, ir: (a: string) => void = (a) => location.assign(a)): void {
  const campo = form.querySelector("input"), aviso = form.querySelector<HTMLElement>("[data-pega-aviso]");
  if (!campo || !aviso) return;
  let dicho: keyof typeof DICE | null = null;
  const pintar = (): void => {
    aviso.textContent = dicho ? texto(DICE[dicho]) : "";
    aviso.hidden = !dicho;
    if (dicho) campo.setAttribute("aria-invalid", "true");
    else campo.removeAttribute("aria-invalid");
  };
  const decir = (que: keyof typeof DICE | null): void => {
    dicho = que;
    pintar();
    if (que) campo.focus();
  };
  campo.addEventListener("focus", () => void traer(), { once: true });
  campo.addEventListener("input", () => {
    if (dicho) decir(null);
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const pegado = campo.value;
    void (async () => {
      const m = await traer();
      if (!m) return decir("red");
      const r = m.adondeLleva(pegado);
      if ("mal" in r) return decir(r.mal);
      if (!(await seLeeEntero(r.ir))) return decir("cortado");
      decir(null);
      // El idioma y el tema de esta página siguen en la que se abre.
      const u = new URL(r.ir, location.origin), q = new URLSearchParams(location.search);
      for (const [k, valen] of [["lang", ["es", "en"]], ["theme", ["light", "dark"]]] as const) for (const v of valen) if (q.get(k) === v) u.searchParams.set(k, v);
      ir(u.pathname + u.search + u.hash);
    })();
  });
  onLangChange(pintar);
}
