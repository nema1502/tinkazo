import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { teclaQueCierraElAviso } from "./aviso-teclas";

/**
 * Los avisos de la cuenta que no son de error (Cuenta de prueba lista, o sin saldo) se cierran con el próximo toque o la
 * próxima tecla. Moverse con Tab, o apretar solo Shift, Ctrl, Alt o la tecla del sistema, no es responder: quien navega con
 * el teclado tiene que poder llegar a leer el aviso que dice que no va a poder sellar.
 */
const tecla = (key: string): Pick<KeyboardEvent, "key"> => ({ key });

describe("qué tecla cierra un aviso de la cuenta", () => {
  it("moverse o apretar una tecla sola de las que acompañan no lo cierra", () => {
    for (const key of ["Tab", "Shift", "Control", "Alt", "Meta", "AltGraph", "CapsLock"]) expect(teclaQueCierraElAviso(tecla(key)), key).toBe(false);
  });

  it("Escape, Enter o una letra lo cierran, como antes", () => {
    for (const key of ["Escape", "Enter", "a", " "]) expect(teclaQueCierraElAviso(tecla(key)), key).toBe(true);
  });

  it("el aviso de la cuenta la usa", () => {
    const w = readFileSync("src/ui/wallet-ui.ts", "utf8");
    expect(w).toContain("if (e instanceof KeyboardEvent && !teclaQueCierraElAviso(e)) return;");
  });
});
