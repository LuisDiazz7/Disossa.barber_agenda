// Dibuja el comprobante como imagen, para guardarlo o compartirlo.
window.DisossaComprobante = async function (codigo, filas) {
  const AN = 1080, M = 72, FUENTE = getComputedStyle(document.body).fontFamily;
  const logo = new Image();
  logo.src = 'assets/logo.png';
  await Promise.all([
    logo.decode(),
    document.fonts.load('700 48px "General Sans"'),
    document.fonts.load('500 40px "General Sans"')
  ].map((p) => p.catch(() => {})));
  const c = document.createElement('canvas'), x = c.getContext('2d');
  const letra = (peso, px) => { x.font = `${peso} ${px}px ${FUENTE}`; };

  // Parte los textos largos (dirección, correo) para que nunca se salgan.
  const partir = (t, ancho) => {
    const lineas = [''];
    const ultima = () => lineas.length - 1;
    t.split(' ').forEach((p) => {
      const junta = lineas[ultima()] ? `${lineas[ultima()]} ${p}` : p;
      if (x.measureText(junta).width <= ancho) { lineas[ultima()] = junta; return; }
      if (lineas[ultima()]) lineas.push('');
      [...p].forEach((l) => {
        if (x.measureText(lineas[ultima()] + l).width > ancho) lineas.push('');
        lineas[ultima()] += l;
      });
    });
    return lineas;
  };
  letra(700, 42);
  const listas = filas.map(([k, v]) => [k, partir(v, AN - M * 2 - 250)]);
  c.width = AN;
  c.height = 380 + listas.reduce((s, [, l]) => s + l.length * 54 + 34, 0);

  x.fillStyle = '#e3e3dc'; x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = '#ad2a1c'; x.fillRect(0, 0, AN, 250);
  if (logo.naturalWidth) x.drawImage(logo, M, 45, 160, 160);
  x.fillStyle = '#fff';
  letra(700, 68); x.fillText('Comprobante', M + 200, 122);
  letra(500, 40); x.fillText(`Disossa, reserva ${codigo}`, M + 200, 182);
  let y = 340;
  listas.forEach(([k, lineas]) => {
    x.fillStyle = '#4d4643'; letra(500, 38); x.fillText(k, M, y);
    x.fillStyle = '#0f0c0b'; letra(700, 42);
    lineas.forEach((l) => { x.fillText(l, M + 250, y); y += 54; });
    y += 34;
  });
  return new Promise((r) => c.toBlob(r, 'image/png'));
};
