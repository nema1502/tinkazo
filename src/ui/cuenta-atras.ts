import "./cuenta-atras.css";

/**
 * La cuenta 3, 2, 1 que va antes de decir quién ganó cuando no hay juego que lo cuente (#955). No depende de nada más, así que quien la pide la
 * trae consigo. Su sonido, y a quién le contesta, en `tres-dos-uno.ts`.
 */
export function contar(luego: () => void, suena: (n: number) => void = () => undefined): void {
  const caja = document.createElement("div");
  caja.className = "cortina tres";
  caja.setAttribute("role", "status");
  document.body.append(caja);
  const decir = (n: number): void => {
    if (!n) {
      caja.remove();
      // La página ya no está tapada: lo que sigue puede llevar el foco a ella (`lo-tapado.ts`).
      document.dispatchEvent(new Event("tinkazo:destapar"));
      return luego();
    }
    // Un número nuevo cada vez: así vuelve a entrar con su golpecito.
    caja.innerHTML = `<h2>${n}</h2>`;
    suena(n);
    setTimeout(decir, 900, n - 1);
  };
  decir(3);
}

/** La misma cuenta, con su sonido si la parte que lo pone bajó. Si no, cuenta igual: quién ganó no sale de golpe. */
export function contarConSonido(detail: () => void): void {
  if (document.dispatchEvent(new CustomEvent("tinkazo:contar", { detail, cancelable: true }))) contar(detail);
}
