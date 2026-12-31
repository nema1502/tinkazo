import { beep, note } from "../sound";
import { APARTE } from "./tapa-la-sala";

/**
 * Quién ganó nunca sale de golpe (#955): si no hay juego que lo cuente, la sala cuenta 3, 2, 1 y recién ahí se descubre. Lo pide `draw.ts`
 * con un aviso y no con un `import()`: si el juego no llegó porque se cortó internet, esto tampoco bajaría.
 */
document.addEventListener("tinkazo:contar", (e) => {
  e.preventDefault();
  document.body.removeAttribute(APARTE);
  const caja = document.createElement("div");
  caja.className = "cortina tres";
  caja.setAttribute("role", "status");
  document.body.append(caja);
  const contar = (n: number): void => {
    if (!n) return caja.remove(), (e as CustomEvent<() => void>).detail();
    // Un número nuevo cada vez: así vuelve a entrar con su golpecito.
    caja.innerHTML = `<h2>${n}</h2>`;
    beep(note(n > 1 ? 12 : 15), 0.16, "triangle", 0.07);
    setTimeout(contar, 900, n - 1);
  };
  contar(3);
});
