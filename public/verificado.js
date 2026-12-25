// La vuelta de la verificación de identidad (verificado.html). Vercel la sirve tal cual, sin pasar por Vite: un guion
// suelto, sin nada del sitio ni del proveedor. Va en su archivo y no en la página porque la política de contenido del
// sitio (vercel.json) no deja correr guiones en línea.
// Elige el idioma (el de la dirección, o el del navegador) y el tema pedido.
(function () {
  var q = new URLSearchParams(location.search);
  var pedido = q.get("lang");
  var nav = (navigator.languages && navigator.languages[0]) || navigator.language || "es";
  var en = pedido ? pedido === "en" : !/^es\b/i.test(nav);
  var tema = q.get("theme");
  if (tema === "dark" || tema === "light") document.documentElement.dataset.theme = tema;
  if (en) {
    document.documentElement.lang = "en";
    document.title = "You finished this part | Tinkazo";
    document.getElementById("titulo").textContent = "You finished this part";
    document.getElementById("texto").innerHTML = "Go back to the Tinkazo page and tap <strong>I'm done</strong>.";
    document.getElementById("volver").textContent = "Back to Tinkazo";
    document.getElementById("terminos").textContent = "Terms and privacy";
    document.getElementById("escribinos").textContent = "Write to us: hola@tinkazo.app";
  }
  // Volver a Tinkazo: esta página se abrió para la verificación, así que se intenta cerrarla y la de Tinkazo queda a
  // la vista. Si el navegador no la deja cerrar, va a la portada, donde la compra sigue donde quedó.
  document.getElementById("volver").addEventListener("click", function (e) {
    e.preventDefault();
    try { window.close(); } catch (_) { /* sin permiso para cerrarla */ }
    setTimeout(function () { if (!window.closed) location.assign("/"); }, 400);
  });
  document.body.dataset.listo = "1";
})();
