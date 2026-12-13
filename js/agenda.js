(function () {
  const cfg = window.DISOSSA;
  const datos = window.DisossaDatos;
  const $ = (id) => document.getElementById(id);
  const form = $('reserva');
  const estado = { fecha: null, mes: null, hora: null, ocupadas: [], consulta: 0 };

  /* ---------- fechas, siempre en la hora local del barbero ---------- */
  function ahora() {
    const p = {};
    new Intl.DateTimeFormat('en-CA', {
      timeZone: cfg.zonaHoraria, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }).formatToParts(new Date()).forEach((x) => { p[x.type] = x.value; });
    return { fecha: `${p.year}-${p.month}-${p.day}`, hora: Number(p.hour) + Number(p.minute) / 60 };
  }
  // Mediodía UTC: el día nunca se corre por el cambio de hora.
  const aFecha = (iso) => new Date(`${iso}T12:00:00Z`);
  const sumar = (iso, n) => { const d = aFecha(iso); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const texto = (iso, op) => new Intl.DateTimeFormat('es-CL', { timeZone: 'UTC', ...op }).format(aFecha(iso));
  const otroAnio = (iso) => iso.slice(0, 4) === ahora().fecha.slice(0, 4) ? {} : { year: 'numeric' };
  const diaLargo = (iso) => texto(iso, { weekday: 'long', day: 'numeric', month: 'long', ...otroAnio(iso) }).replace(',', '');
  const hhmm = (h) => `${String(h).padStart(2, '0')}:00`;
  const mayus = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  function horasLibres(fecha, ocupadas) {
    const n = ahora();
    return (cfg.horario[aFecha(fecha).getUTCDay()] || []).filter((h) =>
      !ocupadas.includes(h) && (fecha !== n.fecha || h >= n.hora + cfg.horasDeAnticipacion));
  }

  /* ---------- esfera: cada punta del pelo es una hora del reloj ---------- */
  const todas = [...new Set(Object.values(cfg.horario).flat())].sort((a, b) => a - b);
  const svg = $('puntas');
  const NS = 'http://www.w3.org/2000/svg';
  const puntas = [];
  (function dibujar() {
    for (let i = 0; i < 12; i++) {
      const a = (i * 30 - 90) * Math.PI / 180;
      const pt = (r, g) => `${(Math.cos(a + g) * r).toFixed(1)} ${(Math.sin(a + g) * r).toFixed(1)}`;
      const largo = i % 3 === 0 ? 168 : 158;
      const p = document.createElementNS(NS, 'path');
      // Punta con la base ancha y la espalda curva, como en el dibujo del logo.
      p.setAttribute('d', `M${pt(98, -0.3)} L${pt(118, -0.24)} Q${pt(132, -0.06)} ${pt(largo, 0.03)} Q${pt(134, 0.1)} ${pt(118, 0.24)} L${pt(98, 0.3)} Z`);
      p.setAttribute('class', 'punta');
      p.style.setProperty('--n', i);
      puntas.push(p);
      // La misma punta es las 10 o las 22, según el día.
      p.addEventListener('click', () => {
        const h = horasLibres(estado.fecha, estado.ocupadas).find((x) => x % 12 === i);
        if (h !== undefined) elegirHora(h);
      });
      svg.append(p);
    }
    const c = document.createElementNS(NS, 'circle');
    c.setAttribute('r', 121); c.setAttribute('class', 'craneo');
    svg.append(c);
  })();

  /* ---------- controles ---------- */
  function opcion(grupo, valor, html, aria, apagada) {
    const d = document.createElement('div');
    d.className = 'opcion';
    const i = document.createElement('input');
    Object.assign(i, { type: 'radio', name: grupo, id: `${grupo}-${valor}`, value: valor, disabled: apagada });
    i.setAttribute('aria-label', aria);
    const l = document.createElement('label');
    l.htmlFor = i.id; l.innerHTML = html;
    d.append(i, l);
    return d;
  }

  const mesDe = (iso) => iso.slice(0, 7);
  const ultimoDia = () => `${Number(ahora().fecha.slice(0, 4)) + 1}-12-31`; // todo el próximo año; Supabase usa el mismo límite
  const otroMes = (mes, n) => { const d = aFecha(`${mes}-01`); d.setUTCMonth(d.getUTCMonth() + n); return mesDe(d.toISOString()); };

  function pintarMes() {
    const hoy = ahora().fecha, fin = ultimoDia();
    $('mes-titulo').textContent = mayus(texto(`${estado.mes}-01`, { month: 'long', year: 'numeric' }));
    $('mes-antes').disabled = estado.mes <= mesDe(hoy);
    $('mes-despues').disabled = estado.mes >= mesDe(fin);
    const dias = [];
    for (let f = `${estado.mes}-01`; mesDe(f) === estado.mes; f = sumar(f, 1)) {
      const abierto = f >= hoy && f <= fin && horasLibres(f, []).length > 0;
      const o = opcion('dia', f, `<b>${aFecha(f).getUTCDate()}</b>`, diaLargo(f) + (f === hoy ? ', hoy' : ''), !abierto);
      if (f === estado.fecha) o.firstChild.checked = true;
      dias.push(o);
    }
    dias[0].style.gridColumnStart = (aFecha(`${estado.mes}-01`).getUTCDay() + 6) % 7 + 1; // la semana parte el lunes
    $('dias').replaceChildren(...dias);
  }

  function iniciarDias() {
    const hoy = ahora().fecha;
    let primero = null;
    for (let n = 0; n < 60 && !primero; n++) {
      const f = sumar(hoy, n);
      if (horasLibres(f, []).length) primero = f;
    }
    estado.fecha = primero;
    estado.mes = mesDe(primero || hoy);
    pintarMes();
    if (primero) elegirDia(primero);
  }

  async function elegirDia(fecha) {
    const turno = ++estado.consulta;
    estado.fecha = fecha;
    // Nada se puede elegir hasta saber qué horas están libres.
    const antes = estado.hora;
    estado.hora = null;
    estado.ocupadas = todas;
    pintarHoras();
    error('hora', 'Buscando horas libres…');
    let ocupadas = [];
    let fallo = false;
    try { ocupadas = await datos.horasOcupadas(fecha); } catch (e) { fallo = true; }
    if (turno !== estado.consulta) return; // ya tocaron otro día
    estado.ocupadas = fallo ? todas : ocupadas;
    estado.hora = horasLibres(fecha, estado.ocupadas).includes(antes) ? antes : null;
    pintarHoras();
    if (fallo) error('hora', 'No pudimos cargar las horas. Revisa tu conexión y toca el día otra vez.');
  }

  function pintarHoras() {
    const libres = horasLibres(estado.fecha, estado.ocupadas);
    $('horas-dia').textContent = mayus(diaLargo(estado.fecha));
    const caja = $('horas');
    caja.replaceChildren(...(cfg.horario[aFecha(estado.fecha).getUTCDay()] || []).map((h) => {
      const o = opcion('hora', h, hhmm(h), hhmm(h), !libres.includes(h));
      if (h === estado.hora) o.firstChild.checked = true;
      return o;
    }));
    error('hora', libres.length ? '' : 'No quedan horas este día. Prueba con otro.');
    pintarEsfera(libres);
  }

  function pintarEsfera(libres = horasLibres(estado.fecha, estado.ocupadas)) {
    puntas.forEach((p, i) => {
      p.classList.toggle('libre', libres.some((h) => h % 12 === i));
      p.classList.toggle('elegida', estado.hora !== null && estado.hora % 12 === i);
    });
    const hay = estado.hora !== null;
    $('esfera-hora').textContent = hay ? hhmm(estado.hora) : 'Elige';
    $('esfera-dia').textContent = hay ? texto(estado.fecha, { weekday: 'long', day: 'numeric' }).replace(',', '') : 'una hora';
    $('resumen').textContent = hay ? `${mayus(diaLargo(estado.fecha))}, ${hhmm(estado.hora)}` : 'Corte a domicilio';
  }

  function elegirHora(h) {
    estado.hora = h;
    const i = $(`hora-${h}`);
    if (i) i.checked = true;
    error('hora', '');
    pintarEsfera();
  }

  $('mes-antes').addEventListener('click', () => { estado.mes = otroMes(estado.mes, -1); pintarMes(); });
  $('mes-despues').addEventListener('click', () => { estado.mes = otroMes(estado.mes, 1); pintarMes(); });
  // 'click' y no 'change': así tocar el mismo día otra vez vuelve a consultar.
  $('dias').addEventListener('click', (e) => { if (e.target.value) elegirDia(e.target.value); });
  $('horas').addEventListener('change', (e) => elegirHora(Number(e.target.value)));

  /* ---------- validación ---------- */
  function error(campo, mensaje) {
    const e = $(`error-${campo}`);
    e.textContent = mensaje; e.hidden = !mensaje;
    const i = $(campo);
    if (i) {
      i.setAttribute('aria-invalid', String(!!mensaje));
      if (mensaje) i.setAttribute('aria-describedby', e.id); else i.removeAttribute('aria-describedby');
    }
  }
  const limpiarTelefono = (t) => t.replace(/\D/g, '').replace(/^56(?=9\d{8}$)/, '');
  const reglas = {
    nombre: (v) => v.trim().length >= 2 ? '' : 'Escribe tu nombre.',
    telefono: (v) => /^9\d{8}$/.test(limpiarTelefono(v)) ? '' : 'Escribe los 9 dígitos de tu celular, partiendo con 9.',
    correo: (v) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.trim()) ? '' : 'Escribe un correo válido, como nombre@gmail.com.',
    direccion: (v) => v.trim().length >= 6 ? '' : 'Escribe la calle, el número y la comuna.'
  };
  Object.keys(reglas).forEach((c) => {
    $(c).addEventListener('blur', () => { if ($(c).value) error(c, reglas[c]($(c).value)); });
    $(c).addEventListener('input', () => { if (!$(`error-${c}`).hidden) error(c, reglas[c]($(c).value)); });
  });

  /* ---------- envío ---------- */
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    let foco = null;
    // La hora pudo vencer mientras la persona escribía sus datos.
    if (estado.hora !== null && !horasLibres(estado.fecha, estado.ocupadas).includes(estado.hora)) { estado.hora = null; pintarHoras(); }
    if (estado.hora === null) { error('hora', 'Elige una hora para seguir.'); foco = $('horas').querySelector('input:not(:disabled)') || $('dias').querySelector('input:checked') || $('mes-antes'); }
    Object.keys(reglas).forEach((c) => {
      const m = reglas[c]($(c).value);
      error(c, m);
      if (m && !foco) foco = $(c);
    });
    if (foco) { foco.focus(); return; }

    const boton = form.querySelector('[type=submit]');
    boton.disabled = true; boton.textContent = 'Agendando…';
    error('envio', '');
    window.DisossaCarga.mostrar('Agendando');
    const r = {
      fecha: estado.fecha, hora: estado.hora,
      nombre: $('nombre').value.trim(),
      telefono: limpiarTelefono($('telefono').value),
      correo: $('correo').value.trim().toLowerCase(),
      direccion: $('direccion').value.trim()
    };
    try {
      mostrarListo(r, await datos.crearReserva(r));
    } catch (e) {
      error('envio', e.horaTomada
        ? 'Alguien acaba de tomar esa hora. Elige otra, tus datos siguen aquí.'
        : 'No pudimos agendar. Tus datos siguen aquí: inténtalo de nuevo.');
      elegirDia(estado.fecha); // por si otra persona tomó la hora
    } finally {
      boton.disabled = false; boton.textContent = 'Agendar';
      window.DisossaCarga.ocultar();
    }
  });

  /* ---------- calendario del cliente ---------- */
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = /Android/.test(navigator.userAgent);
  const dentroDeApp = /Instagram|FBAN|FBAV|TikTok|musical_ly/i.test(navigator.userAgent);

  // iPhone: se abre su propio calendario con la cita.
  // Samsung, otros Android y computador: Google Calendar se abre aparte, con la cita lista para guardar.
  function prepararCalendario(r, guardada) {
    const a = $('listo-calendario'), o = $('listo-otro'), n = $('listo-nota');
    a.hidden = o.hidden = n.hidden = !guardada;
    if (!guardada) return;
    const cita = window.DisossaCita(r.fecha, r.hora);
    // Publicada usa un enlace real, que el celular sabe abrir. En el computador local no existe /api.
    const archivo = location.protocol === 'https:' ? `/api/cita?fecha=${r.fecha}&hora=${r.hora}`
      : URL.createObjectURL(new Blob([cita.ics], { type: 'text/calendar;charset=utf-8' }));
    const poner = (e, href, aparte) => {
      e.href = href;
      e.target = aparte ? '_blank' : '_self';
      e.rel = aparte ? 'noopener noreferrer' : '';
    };
    const iphone = apple && !dentroDeApp;
    poner(a, iphone ? archivo : cita.google, !iphone);
    poner(o, iphone ? cita.google : archivo, iphone);
    o.textContent = iphone ? 'Usar Google Calendar' : android ? 'Usar el calendario de Samsung' : 'Usar otro calendario';
    n.textContent = `${iphone ? 'Se abre la cita en tu iPhone: toca Agregar.' : 'Se abre la cita en Google Calendar: toca Guardar.'} Tu comprobante sigue aquí cuando vuelvas.`;
  }

  /* ---------- comprobante ---------- */
  // Queda guardado en esta pestaña: si la persona sale al calendario y vuelve, no pierde nada.
  const MEMORIA = 'disossa-comprobante';
  function recordar(r) {
    try { sessionStorage.setItem(MEMORIA, JSON.stringify(r)); } catch (e) { /* sin memoria, la página funciona igual */ }
  }
  function recordado() {
    try {
      const r = JSON.parse(sessionStorage.getItem(MEMORIA));
      return r && r.fecha >= ahora().fecha ? r : null;
    } catch (e) { return null; }
  }
  // Solo puede haber una reserva por día y hora: con eso basta para identificarla.
  const codigo = (r) => `${r.fecha.slice(2).replace(/-/g, '')}-${String(r.hora).padStart(2, '0')}`;

  let imagen = null;
  $('guardar-comprobante').addEventListener('click', async () => {
    const i = await imagen;
    if (!i) { $('guardar-comprobante').textContent = 'Saca una captura de pantalla'; return; }
    const f = new File([i.png], `comprobante-disossa-${i.codigo}.png`, { type: 'image/png' });
    if ((apple || android) && navigator.canShare && navigator.canShare({ files: [f] })) {
      try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(f); a.download = f.name;
    a.click();
  });

  function mostrarListo(r, respuesta) {
    const wsp = cfg.whatsapp.replace(/\D/g, '');
    const cuando = `${diaLargo(r.fecha)} a las ${hhmm(r.hora)}`;
    if (respuesta.guardada) {
      $('listo-titulo').textContent = 'Tu hora está lista';
      $('listo-texto').textContent = `Nos vemos el ${cuando}.`;
    } else if (wsp) {
      $('listo-titulo').textContent = 'Falta un paso';
      $('listo-texto').textContent = 'Envía el mensaje por WhatsApp y te confirmo la hora por ahí.';
    } else {
      $('listo-titulo').textContent = 'Página en prueba';
      $('listo-texto').textContent = 'Así se verá tu reserva. Por ahora no se guarda ni se envía a nadie.';
    }
    // Con la reserva guardada, volver al formulario crea otra: no cambia la anterior.
    $('cambiar').textContent = respuesta.guardada ? 'Agendar otra hora' : 'Cambiar la hora';
    prepararCalendario(r, respuesta.guardada);
    const b = $('listo-whatsapp');
    b.hidden = !wsp;
    if (wsp) b.href = `https://wa.me/${wsp}?text=${encodeURIComponent(`Hola Disossa, soy ${r.nombre}. ${respuesta.guardada ? `Agendé un corte a domicilio para el ${cuando}. Reserva ${codigo(r)}.` : `Quiero un corte a domicilio el ${cuando}.`} Dirección: ${r.direccion}`)}`;

    const filas = [
      ['Día', mayus(diaLargo(r.fecha))], ['Hora', hhmm(r.hora)], ['Duración', `${cfg.duracionMinutos} minutos`], ['Nombre', r.nombre],
      ['Teléfono', r.telefono.replace(/(\d)(\d{4})(\d{4})/, '$1 $2 $3')], ['Correo', r.correo], ['Dirección', r.direccion],
      ['Precio', `$${cfg.precio.toLocaleString('es-CL')}`]
    ];
    $('comprobante-titulo').textContent = respuesta.guardada ? 'Comprobante' : 'Tu solicitud';
    $('comprobante-codigo').textContent = respuesta.guardada ? `Reserva ${codigo(r)}` : 'Todavía sin confirmar';
    $('listo-detalle').replaceChildren(...filas.map(([k, v]) => {
      const d = document.createElement('div'), t = document.createElement('dt'), x = document.createElement('dd');
      t.textContent = k; x.textContent = v; d.append(t, x); return d;
    }));
    $('guardar-comprobante').hidden = !respuesta.guardada;
    if (respuesta.guardada) {
      recordar(r);
      $('guardar-comprobante').textContent = 'Guardar comprobante';
      // Se dibuja antes del toque: el iPhone solo deja compartir si la imagen ya está lista.
      imagen = window.DisossaComprobante(codigo(r), filas).then((png) => png && { png, codigo: codigo(r) }).catch(() => null);
    }
    form.hidden = true; $('listo').hidden = false; $('listo').focus({ preventScroll: true });
    $('listo').scrollIntoView({ block: 'start' });
  }

  $('cambiar').addEventListener('click', () => {
    recordar(null);
    $('listo').hidden = true; form.hidden = false;
    estado.mes = mesDe(estado.fecha); pintarMes();
    elegirDia(estado.fecha);
    $('dias').querySelector('input:checked').focus();
  });

  const previo = recordado();
  if (previo) {
    Object.assign(estado, { fecha: previo.fecha, hora: previo.hora, mes: mesDe(previo.fecha) });
    pintarEsfera([]);
    mostrarListo(previo, { guardada: true });
  } else iniciarDias();
})();
