// Pantalla de carga: el logo con las puntas girando. Cada página ya la trae puesta en el HTML.
window.DisossaCarga = (function () {
  const MINIMO = 700; // para que se alcance a ver y no parpadee
  const caja = document.getElementById('carga');
  const texto = document.getElementById('carga-texto');
  let desde = 0; // 0 = desde que empezó a abrirse la página
  let turno = 0;

  function mostrar(t) {
    turno++;
    desde = performance.now();
    texto.textContent = t || 'Cargando';
    caja.classList.remove('sale');
    caja.classList.add('fija'); // mientras se espera una respuesta no se quita sola
    caja.hidden = false;
  }
  function ocultar() {
    const mio = ++turno;
    const falta = Math.max(0, MINIMO - (performance.now() - desde));
    return new Promise((listo) => setTimeout(() => {
      if (mio !== turno) { listo(); return; }
      caja.classList.add('sale');
      setTimeout(() => { if (mio === turno) caja.hidden = true; listo(); }, 260);
    }, falta));
  }

  // Al volver con el botón Atrás, nunca debe quedar puesta.
  addEventListener('pageshow', (e) => { if (e.persisted) caja.hidden = true; });

  // El panel la quita él mismo, cuando ya sabe si hay sesión.
  if (!document.body.classList.contains('panel-admin')) {
    const letra = document.fonts ? document.fonts.ready : Promise.resolve();
    Promise.race([letra, new Promise((r) => setTimeout(r, 1500))]).then(ocultar);
  }
  return { mostrar, ocultar };
})();
