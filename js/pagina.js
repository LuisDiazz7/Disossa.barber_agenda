(function () {
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Entradas al hacer scroll */
  const entra = new IntersectionObserver((xs) => xs.forEach((x) => {
    if (!x.isIntersecting) return;
    x.target.classList.add('visto');
    if (x.target.id === 'esfera') setTimeout(() => x.target.classList.add('lista'), 1000);
    entra.unobserve(x.target);
  }), { rootMargin: '0px 0px -8% 0px', threshold: 0.05 });
  document.querySelectorAll('[data-aparece], #esfera').forEach((e) => entra.observe(e));

  /* Los videos solo corren cuando se ven */
  const videos = document.querySelectorAll('video');
  if (quieto) videos.forEach((v) => { v.removeAttribute('autoplay'); v.pause(); });
  else {
    const ve = new IntersectionObserver((xs) => xs.forEach((x) => {
      if (x.isIntersecting) x.target.play().catch(() => {}); else x.target.pause();
    }), { threshold: 0.2 });
    videos.forEach((v) => ve.observe(v));
  }

  /* Galería: arrastrar con el mouse */
  const fila = document.querySelector('.fila');
  if (fila) {
    let x0 = null, s0 = 0, movio = false;
    fila.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button === 0) { x0 = e.clientX; s0 = fila.scrollLeft; movio = false; } });
    addEventListener('pointermove', (e) => {
      if (x0 === null) return;
      if (Math.abs(e.clientX - x0) > 5) { movio = true; fila.classList.add('arrastrando'); }
      if (movio) fila.scrollLeft = s0 - (e.clientX - x0);
    });
    addEventListener('pointerup', () => { x0 = null; fila.classList.remove('arrastrando'); });
    fila.addEventListener('click', (e) => { if (movio) { e.preventDefault(); movio = false; } }, true);
    fila.addEventListener('dragstart', (e) => e.preventDefault());
  }

  /* Cómo funciona */
  const paneles = [...document.querySelectorAll('.panel')];
  paneles.forEach((p) => p.querySelector('button').addEventListener('click', () => paneles.forEach((q) => {
    q.classList.toggle('abierto', q === p);
    q.querySelector('button').setAttribute('aria-expanded', String(q === p));
  })));

  /* Enlaces de contacto, solo si están en config.js */
  const { whatsapp, instagram } = window.DISOSSA;
  const agregar = (t, href) => {
    const a = document.createElement('a');
    a.textContent = t; a.href = href; a.target = '_blank'; a.rel = 'noopener';
    document.getElementById('pie-enlaces').append(a);
  };
  if (whatsapp) agregar('WhatsApp', `https://wa.me/${whatsapp.replace(/\D/g, '')}`);
  if (instagram) agregar('Instagram', `https://instagram.com/${encodeURIComponent(instagram.replace(/^@/, ''))}`);
})();
