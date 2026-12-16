/** El correo de aviso de la llave: el texto en los dos idiomas, sin palabras técnicas, y un envío que nunca hace fallar a nadie. */
import { describe, expect, it } from "vitest";
import type { ContenidoDelCorreo, Mensajero } from "../correo-bienvenida";
import { type QueAviso, avisoPorCorreo, textoDeAviso } from "./aviso-correo";

const QUE: QueAviso[] = ["crear", "perdida"];

describe("el texto del aviso", () => {
  it("los dos idiomas, español primero, con el enlace oficial y sin nada que no se pueda escribir", () => {
    for (const que of QUE) {
      const t = textoDeAviso(que);
      const [es, en] = t.texto.split("------");
      expect(es, que).toMatch(/Hola\./);
      expect(en, que).toMatch(/Hi\./);
      expect(t.texto).toContain("https://tinkazo.app/?red=oficial");
      expect(t.asunto).toContain(" / ");
      // Lo que se lee del HTML: sin etiquetas ni estilos, y sin las entidades que escapan.
      const leido = t.html.replace(/<[^>]*>/g, " ").replace(/&[a-z]+;|&#\d+;/g, "");
      for (const parte of [t.asunto, t.texto, leido]) {
        // Sin punto y coma, sin punto medio y sin comillas angulares en lo que se lee.
        expect(parte).not.toMatch(/[;·«»]/);
        // Sin palabras técnicas ni nombres de proveedores.
        expect(parte.toLowerCase()).not.toMatch(/passkey|firma|blockchain|hash|llave de acceso|\bred\b(?!=)|pollar|google|stellar/);
      }
      // El inglés, en ASCII.
      expect(/^[\x20-\x7e\n]*$/.test(en as string), que).toBe(true);
    }
    expect(textoDeAviso("crear").texto).toContain("Se está preparando un aparato nuevo");
    expect(textoDeAviso("crear").texto).toContain("respondé este correo y te ayudamos a marcar ese aparato como perdido");
    expect(textoDeAviso("crear").texto).toContain("A new device is being set up");
    expect(textoDeAviso("perdida").texto).toContain("como perdido");
  });

  it("el de perdido sirve igual si lo marcó la persona o quien opera: no dice quién, ni promete que se cerró su sesión del sitio", () => {
    const { texto } = textoDeAviso("perdida");
    expect(texto).toContain("Un aparato quedó marcado como perdido. Ya no puede sellar los sorteos oficiales de tu cuenta.");
    expect(texto).toContain("Si no lo pediste vos, respondé este correo y te ayudamos.");
    expect(texto).toContain("If you didn't ask for this, reply to this email and we will help you.");
    expect(texto).not.toMatch(/Marcaste|You marked|sesi[oó]n|signed/i);
  });

  it("el HTML escapa lo que pone y no trae imágenes ni nada de afuera", () => {
    const { html } = textoDeAviso("perdida");
    expect(html).not.toMatch(/<img|<script|src=/i);
    expect(html).toContain('lang="es"');
    expect(html).toContain('lang="en"');
  });
});

describe("el envío del aviso", () => {
  const conMensajero = (mandar: Mensajero["mandar"]) => {
    const eventos: Array<Record<string, string | number>> = [];
    const aviso = avisoPorCorreo({ mandar }, (_e, d) => eventos.push(d));
    return { aviso, eventos };
  };

  it("manda a la dirección del token y anota solo el resultado, nunca la dirección", async () => {
    const enviados: Array<[string, ContenidoDelCorreo]> = [];
    const { aviso, eventos } = conMensajero(async (para, c) => {
      enviados.push([para, c]);
      return { ok: true };
    });
    aviso("ana@example.org", "crear");
    await new Promise((r) => setTimeout(r, 0));
    expect(enviados.map(([p]) => p)).toEqual(["ana@example.org"]);
    expect(eventos).toEqual([{ que: "crear", resultado: "ok" }]);
    expect(JSON.stringify(eventos)).not.toContain("ana");
  });

  it("una dirección sin forma no se manda; un mensajero que falla, lanza o se rechaza no hace fallar a nadie", async () => {
    const llamados: string[] = [];
    const sinForma = conMensajero(async (p) => {
      llamados.push(p);
      return { ok: true };
    });
    sinForma.aviso("no es un correo", "perdida");
    expect(llamados).toEqual([]);
    expect(sinForma.eventos).toEqual([{ que: "perdida", resultado: "sin-correo" }]);
    const falla = conMensajero(async () => ({ ok: false, codigo: "E_DAILY_LIMIT_EXCEEDED" }));
    falla.aviso("a@example.org", "crear");
    const lanza = conMensajero(() => {
      throw new Error("a@example.org");
    });
    expect(() => lanza.aviso("a@example.org", "crear")).not.toThrow();
    const rechaza = conMensajero(() => Promise.reject(new Error("a@example.org")));
    expect(() => rechaza.aviso("a@example.org", "crear")).not.toThrow();
    await new Promise((r) => setTimeout(r, 0));
    expect(falla.eventos).toEqual([{ que: "crear", resultado: "error", codigo: "E_DAILY_LIMIT_EXCEEDED" }]);
    expect(lanza.eventos).toEqual([{ que: "crear", resultado: "error" }]);
    expect(rechaza.eventos).toEqual([{ que: "crear", resultado: "error" }]);
  });
});
