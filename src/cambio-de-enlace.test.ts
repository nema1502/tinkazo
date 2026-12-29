// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { T } from "./i18n";

vi.mock("./pagina", () => ({}));
vi.mock("./version-nueva", () => ({}));
vi.mock("./sin-vueltas", () => ({ recargarSolo: vi.fn() }));

for (const pagina of ["lista", "confirmar"] as const) {
  it(pagina + ": cambiar solo el fragmento vuelve a leer la página, incluso tras un error", async () => {
    const enlace = (a: string, b: string, prize = "") => {
      const datos = pagina === "lista"
        ? { v: 1, kind: "lista", names: [a, b], at: 1700000000, prize }
        : { v: 1, kind: "amigo", round: 32254977, from: a, to: b, prize };
      return "#r" + Buffer.from(JSON.stringify(datos)).toString("base64url");
    };
    const uno = enlace("Ana", "Sol", "Navidad");
    const dos = enlace("Juana", "Luis");
    const html = readFileSync(pagina + ".html", "utf8");
    history.replaceState(null, "", "/" + pagina + ".html" + uno);
    for (const [actual, siguiente] of [[uno, dos], [dos, "#rAA"], ["#rAA", uno], [uno, ""]] as const) {
      vi.resetModules();
      document.body.innerHTML = new DOMParser().parseFromString(html, "text/html").body.innerHTML;
      const idioma = await import("./idioma");
      idioma.usarTextos(T);
      idioma.setLang("es");
      const { recargarSolo } = await import("./sin-vueltas");
      vi.mocked(recargarSolo).mockClear();
      if (pagina === "lista") await import("./lista");
      else await import("./confirmar");
      const visible = (fin: string) => {
        const el = document.getElementById(pagina[0] + "-" + fin)!;
        return !el.hidden && el.style.display !== "none";
      };
      const roto = actual === "#rAA";
      await vi.waitFor(() => expect(visible(roto ? "error" : "ok")).toBe(true));
      expect(visible(roto ? "ok" : "error")).toBe(false);
      const contenido = document.getElementById(pagina[0] + "-ok")!.textContent!;
      if (actual === uno) expect(contenido).toContain("Sol");
      else expect(contenido).not.toMatch(/Sol|Ana|Navidad/);
      if (actual === dos) expect(contenido).toContain("Luis");
      if (!siguiente) {
        window.removeEventListener("hashchange", recargarSolo);
        break;
      }
      location.hash = siguiente;
      await vi.waitFor(() => expect(recargarSolo).toHaveBeenCalledTimes(1));
      window.removeEventListener("hashchange", recargarSolo);
    }
  });
}
