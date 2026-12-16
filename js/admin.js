(function () {
  const cfg = window.DISOSSA;
  const bd = window.supabase.createClient(cfg.supabase.url, cfg.supabase.clave);
  const $ = (id) => document.getElementById(id);
  const DURACION = cfg.duracionMinutos;
  const CAMPOS = 'id,fecha,hora,nombre,telefono,correo,direccion,estado,responder_antes';
  const LIBERADAS = ['cancelada', 'rechazada', 'vencida'];
  const ACTIVAS = ['pendiente', 'confirmada'];

  /* ---------- fechas: textos 'AAAA-MM-DD', en la hora del barbero ---------- */
  function ahora() {
    const p = {};
    new Intl.DateTimeFormat('en-CA', {
      timeZone: cfg.zonaHoraria, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }).formatToParts(new Date()).forEach((x) => { p[x.type] = x.value; });
    return { fecha: `${p.year}-${p.month}-${p.day}`, hora: Number(p.hour) + Number(p.minute) / 60 };
  }
  const hoy = () => ahora().fecha;
  const aFecha = (iso) => new Date(`${iso}T12:00:00Z`);
  const aIso = (d) => d.toISOString().slice(0, 10);
  const sumar = (iso, n) => { const d = aFecha(iso); d.setUTCDate(d.getUTCDate() + n); return aIso(d); };
  const lunes = (iso) => sumar(iso, -((aFecha(iso).getUTCDay() + 6) % 7));
  const inicioMes = (iso) => `${iso.slice(0, 7)}-01`;
  const otroMes = (iso, n) => { const d = aFecha(inicioMes(iso)); d.setUTCMonth(d.getUTCMonth() + n); return aIso(d); };
  const texto = (iso, op) => new Intl.DateTimeFormat('es-CL', { timeZone: 'UTC', ...op }).format(aFecha(iso)).replace(',', '');
  const mayus = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const otroAnio = (iso) => iso.slice(0, 4) === hoy().slice(0, 4) ? {} : { year: 'numeric' };
  const diaLargo = (iso) => mayus(texto(iso, { weekday: 'long', day: 'numeric', month: 'long', ...otroAnio(iso) }));
  const hhmm = (h) => `${String(h).padStart(2, '0')}:00`;
  const tramo = (h) => {
    const fin = h * 60 + DURACION;
    return `${hhmm(h)} a ${String(Math.floor(fin / 60)).padStart(2, '0')}:${String(fin % 60).padStart(2, '0')}`;
  };

  const chico = matchMedia('(max-width: 900px)');
  const v = {
    vista: chico.matches ? 'dia' : 'semana', // 'dia' o 'semana'
    lista: null,                             // 'hechos', 'agendados', 'cancelados' o nada
    dia: hoy(), mes: inicioMes(hoy()),
    filas: [], resumen: [], consulta: 0, ubicado: false
  };

  const yaPaso = (r) => {
    const n = ahora();
    return r.fecha < n.fecha || (r.fecha === n.fecha && r.hora + DURACION / 60 <= n.hora);
  };
  function nombreEstado(r) {
    if (ACTIVAS.includes(r.estado) && yaPaso(r)) return 'Falta marcar';
    return { pendiente: 'Por confirmar', confirmada: 'Confirmado', realizada: 'Hecho', cancelada: 'Cancelado', rechazada: 'Rechazado', vencida: 'Sin respuesta' }[r.estado];
  }

  function mostrar(id) {
    ['entrada', 'reservas'].forEach((x) => { $(x).hidden = x !== id; });
    window.DisossaCarga.ocultar();
  }
  function aviso(id, t) { $(id).textContent = t; $(id).hidden = !t; }
  function crear(tag, contenido, clase) {
    const e = document.createElement(tag);
    if (contenido) e.textContent = contenido; // textContent: lo que escribe un cliente nunca se ejecuta
    if (clase) e.className = clase;
    return e;
  }

  /* ---------- entrar y salir ---------- */
  async function sesionVencida() {
    await bd.auth.signOut({ scope: 'local' });
    document.querySelectorAll('dialog[open]').forEach((d) => d.close());
    mostrar('entrada');
    aviso('error-entrada', 'Tu sesión venció. Entra de nuevo.');
  }
  async function abrir() {
    const { data: { session } } = await bd.auth.getSession();
    if (!session) { mostrar('entrada'); return; }
    const { data, error, status } = await bd.from('administradores').select('user_id').maybeSingle();
    if (status === 401) { await sesionVencida(); return; }
    if (!error && !data) {
      await bd.auth.signOut({ scope: 'local' });
      mostrar('entrada');
      aviso('error-entrada', 'Esta cuenta existe, pero no tiene permiso para ver las reservas.');
      return;
    }
    mostrar('reservas');
    // Desde el correo llega ?r=AAMMDD-HH: abre esa solicitud para aceptarla o rechazarla.
    const pedida = /^(\d{2})(\d{2})(\d{2})-(\d{2})$/.exec(new URLSearchParams(location.search).get('r') || '');
    if (pedida) {
      history.replaceState(null, '', location.pathname);
      const fecha = `20${pedida[1]}-${pedida[2]}-${pedida[3]}`, hora = Number(pedida[4]);
      v.dia = fecha; v.mes = inicioMes(fecha); v.ubicado = false;
      pintar();
      await cargar();
      const r = v.filas.find((x) => x.fecha === fecha && x.hora === hora);
      if (r) abrirFicha(r); else aviso('error-lista', 'Esa solicitud ya no está activa: el cliente la cambió o la canceló.');
      return;
    }
    pintar();
    cargar();
  }

  $('form-entrada').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const b = ev.target.querySelector('button');
    if (!$('correo').value.trim() || !$('clave').value) { aviso('error-entrada', 'Escribe tu correo y tu contraseña.'); return; }
    b.disabled = true; aviso('error-entrada', '');
    window.DisossaCarga.mostrar('Entrando');
    try {
      const { error } = await bd.auth.signInWithPassword({ email: $('correo').value.trim(), password: $('clave').value });
      if (error) {
        aviso('error-entrada', error.code === 'invalid_credentials' ? 'El correo o la contraseña no coinciden.'
          : error.code === 'email_not_confirmed' ? 'Falta confirmar el correo de esta cuenta en Supabase.'
          : 'No pudimos entrar. Revisa tu conexión e inténtalo de nuevo.');
      } else {
        $('clave').value = '';
        await abrir();
      }
    } finally { b.disabled = false; window.DisossaCarga.ocultar(); }
  });

  $('salir').addEventListener('click', async () => {
    await bd.auth.signOut({ scope: 'local' });
    v.consulta++; v.filas = []; v.resumen = []; v.lista = null; v.ubicado = false;
    ['lista', 'malla', 'ficha-cuerpo'].forEach((x) => $(x).replaceChildren());
    mostrar('entrada');
  });

  /* ---------- datos ---------- */
  const diasVisibles = () => v.vista === 'dia' ? [v.dia] : Array.from({ length: 7 }, (_, i) => sumar(lunes(v.dia), i));

  async function cargar() {
    const turno = ++v.consulta;
    const mesDesde = lunes(v.mes);
    const dias = diasVisibles();
    const desde = [mesDesde, dias[0]].sort()[0];
    const hasta = [sumar(mesDesde, 41), dias[dias.length - 1]].sort()[1];
    const [a, b] = await Promise.all([
      bd.from('reservas').select(CAMPOS).gte('fecha', desde).lte('fecha', hasta).not('estado', 'in', `(${LIBERADAS})`).order('fecha').order('hora'),
      bd.from('reservas').select(CAMPOS).gte('fecha', inicioMes(hoy())).order('fecha').order('hora')
    ]);
    if (turno !== v.consulta) return; // ya pidieron otra cosa
    if (a.status === 401 || b.status === 401) { await sesionVencida(); return; }
    if (a.error || b.error) { aviso('error-lista', 'No pudimos cargar la agenda. Revisa tu conexión.'); return; }
    aviso('error-lista', '');
    v.filas = a.data; v.resumen = b.data;
    pintar();
  }

  function listas() {
    const sig = otroMes(hoy(), 1);
    return {
      hechos: v.resumen.filter((r) => r.estado === 'realizada' && r.fecha < sig).reverse(),
      agendados: v.resumen.filter((r) => ACTIVAS.includes(r.estado)),
      cancelados: v.resumen.filter((r) => LIBERADAS.includes(r.estado) && r.fecha < sig).reverse()
    };
  }

  /* ---------- pintar ---------- */
  function pintar() {
    pintarMes();
    const l = listas();
    Object.keys(l).forEach((k) => { $(`n-${k}`).textContent = l[k].length; });
    document.querySelectorAll('[data-lista]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lista === v.lista)));
    document.querySelectorAll('[data-vista]').forEach((b) => b.setAttribute('aria-pressed', String(!v.lista && b.dataset.vista === v.vista)));
    ['malla', 'colores', 'mover'].forEach((x) => { $(x).hidden = !!v.lista; });
    $('lista').hidden = !v.lista;
    if (v.lista) pintarLista(l[v.lista]); else pintarMalla();
  }

  function pintarMes() {
    $('mes-titulo').textContent = mayus(texto(v.mes, { month: 'long', year: 'numeric' }));
    const desde = lunes(v.mes), h = hoy();
    const con = new Set(v.filas.map((r) => r.fecha));
    const vis = v.lista ? [] : diasVisibles();
    $('mes-dias').replaceChildren(...Array.from({ length: 42 }, (_, i) => {
      const f = sumar(desde, i);
      const b = crear('button', String(aFecha(f).getUTCDate()));
      b.type = 'button';
      b.classList.toggle('otro', f.slice(0, 7) !== v.mes.slice(0, 7));
      b.classList.toggle('visible', vis.includes(f));
      b.classList.toggle('es-hoy', f === h);
      b.classList.toggle('elegido', f === v.dia && !v.lista);
      b.classList.toggle('con', con.has(f));
      b.setAttribute('aria-label', diaLargo(f) + (con.has(f) ? ', con cortes' : ''));
      b.addEventListener('click', () => { ir(f); bajarEnCelular(); });
      return b;
    }));
  }

  function pintarMalla() {
    const dias = diasVisibles(), n = ahora(), h = n.fecha;
    const filas = v.filas.filter((r) => dias.includes(r.fecha));
    const horas = Object.values(cfg.horario).flat().concat(filas.map((r) => r.hora));
    const min = Math.min(...horas), max = Math.max(...horas);
    $('titulo').textContent = v.vista === 'dia' ? diaLargo(v.dia)
      : dias[0].slice(0, 7) === dias[6].slice(0, 7)
        ? `${aFecha(dias[0]).getUTCDate()} al ${texto(dias[6], { day: 'numeric', month: 'long' })}`
        : `${texto(dias[0], { day: 'numeric', month: 'short' })} al ${texto(dias[6], { day: 'numeric', month: 'short' })}`;

    const malla = $('malla');
    malla.classList.toggle('semana', v.vista === 'semana');
    malla.style.setProperty('--cols', dias.length);

    const cabeza = crear('div', '', 'malla-fila malla-dias');
    cabeza.append(crear('span'));
    const cuerpo = crear('div', '', 'malla-fila');
    const columna = crear('div', '', 'malla-horas');
    for (let x = min; x <= max; x++) columna.append(crear('span', hhmm(x)));
    cuerpo.append(columna);

    dias.forEach((f) => {
      const c = crear('div', '', f === h ? 'es-hoy' : '');
      c.append(
        crear('small', mayus(texto(f, { weekday: v.vista === 'dia' ? 'long' : 'short' }).replace('.', ''))),
        crear('b', String(aFecha(f).getUTCDate()))
      );
      cabeza.append(c);

      const d = crear('div', '', 'malla-dia');
      d.classList.toggle('cerrado', !(cfg.horario[aFecha(f).getUTCDay()] || []).length);
      const delDia = filas.filter((r) => r.fecha === f);
      for (let x = min; x <= max; x++) {
        const b = crear('button', '', 'hueco');
        b.type = 'button';
        b.disabled = delDia.some((r) => r.hora === x);
        b.setAttribute('aria-label', `Registrar corte, ${diaLargo(f)} a las ${hhmm(x)}`);
        b.addEventListener('click', () => abrirNuevo(f, x));
        d.append(b);
      }
      delDia.forEach((r) => {
        const b = crear('button', '', 'corte');
        b.type = 'button';
        b.dataset.estado = r.estado;
        b.style.top = `calc(var(--alto) * ${r.hora - min})`;
        b.style.height = `calc(var(--alto) * ${DURACION / 60})`;
        b.append(crear('b', r.nombre), crear('span', tramo(r.hora)));
        if (nombreEstado(r) === 'Falta marcar') b.append(crear('span', 'Falta marcar'));
        else if (r.direccion) b.append(crear('span', r.direccion));
        b.addEventListener('click', () => abrirFicha(r));
        d.append(b);
      });
      if (f === h && n.hora >= min && n.hora < max + 1) {
        const a = crear('div', '', 'ahora');
        a.style.top = `calc(var(--alto) * ${n.hora - min})`;
        d.append(a);
      }
      cuerpo.append(d);
    });
    malla.replaceChildren(cabeza, cuerpo);

    // Al abrir, deja a la vista la hora actual y el día elegido.
    if (!v.ubicado) {
      v.ubicado = true;
      malla.scrollTop = dias.includes(h) ? Math.max(0, (n.hora - min - 1) * columna.firstChild.offsetHeight) : 0;
      malla.scrollLeft = chico.matches ? dias.indexOf(v.dia) * 124 : 0;
    }
  }

  const TITULOS = { hechos: 'Cortes hechos este mes', agendados: 'Cortes agendados', cancelados: 'Cancelados este mes' };
  const VACIOS = { hechos: 'Todavía no registras cortes este mes.', agendados: 'No tienes cortes agendados.', cancelados: 'Ningún corte cancelado este mes.' };
  function pintarLista(filas) {
    $('titulo').textContent = TITULOS[v.lista];
    if (!filas.length) { $('lista').replaceChildren(crear('p', VACIOS[v.lista], 'vacio')); return; }
    const todo = [];
    let dia = null;
    filas.forEach((r) => {
      if (r.fecha !== dia) { dia = r.fecha; todo.push(crear('h3', diaLargo(dia), 'dia')); }
      const a = crear('article', '', 'reserva-item');
      a.dataset.estado = r.estado;
      const h = crear('div', '', 'reserva-hora');
      h.append(crear('b', hhmm(r.hora)), crear('span', nombreEstado(r)));
      const d = crear('div', '', 'reserva-datos');
      d.append(crear('h4', r.nombre), ...plazo(r), ...datos(r), acciones(r));
      a.append(h, d);
      todo.push(a);
    });
    $('lista').replaceChildren(...todo);
  }

  const datos = (r) => [r.direccion, r.telefono && r.telefono.replace(/(\d)(\d{4})(\d{4})/, '$1 $2 $3'), r.correo]
    .filter(Boolean).map((t) => crear('p', t));

  // Hasta cuándo puedes aceptar una solicitud antes de que se le avise al cliente que no puedes.
  const plazo = (r) => r.estado === 'pendiente' && r.responder_antes && !yaPaso(r)
    ? [crear('p', `Responde antes del ${new Intl.DateTimeFormat('es-CL', { timeZone: cfg.zonaHoraria, weekday: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(r.responder_antes)).replace(',', '')}`, 'plazo')]
    : [];

  /* ---------- ficha y acciones ---------- */
  function abrirFicha(r) {
    $('ficha-cuerpo').replaceChildren(
      crear('h2', r.nombre, 'titular'),
      crear('p', `${diaLargo(r.fecha)}, ${tramo(r.hora)}`, 'cuando'),
      crear('p', nombreEstado(r)), ...plazo(r), ...datos(r), acciones(r)
    );
    $('ficha').showModal();
  }

  function acciones(r) {
    const caja = crear('div', '', 'reserva-acciones');
    const boton = (t, estado, clase) => {
      const b = crear('button', t, clase);
      b.type = 'button';
      b.addEventListener('click', () => cambiar(r, estado, caja));
      caja.append(b);
    };
    const enlace = (t, href) => {
      const e = crear('a', t);
      e.href = href; e.target = '_blank'; e.rel = 'noopener noreferrer';
      caja.append(e);
    };
    const activa = ACTIVAS.includes(r.estado);
    const paso = yaPaso(r);
    if (r.estado === 'pendiente' && !paso) { boton('Aceptar', 'confirmada', 'principal'); boton('Rechazar', 'rechazada'); }
    if (activa && r.fecha <= hoy()) boton('Ya lo corté', 'realizada', r.estado === 'confirmada' || paso ? 'principal' : '');
    if (activa && r.telefono) {
      const msj = `Hola ${r.nombre}, soy Disossa. Te escribo por tu corte del ${diaLargo(r.fecha).toLowerCase()} a las ${hhmm(r.hora)}.`;
      enlace('WhatsApp', `https://wa.me/56${r.telefono}?text=${encodeURIComponent(msj)}`);
    }
    if (activa && r.direccion) enlace('Mapa', `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(r.direccion)}`);
    if (r.estado === 'realizada') boton('Aún no lo hago', 'confirmada');
    if (r.estado === 'confirmada' || r.estado === 'realizada' || (r.estado === 'pendiente' && paso)) boton(r.estado === 'realizada' ? 'Anular' : 'Cancelar', 'cancelada');
    return caja;
  }

  async function cambiar(r, estado, caja) {
    const correo = r.correo ? ' Le llegará un correo avisándole.' : '';
    if (estado === 'rechazada' && !confirm(`¿Rechazar la solicitud de ${r.nombre}? La hora quedará libre.${r.correo ? ' Le llegará un correo diciendo que no puedes a esa hora.' : ''}`)) return;
    if (estado === 'cancelada' && !confirm(r.estado === 'realizada'
      ? `¿Anular el corte de ${r.nombre}? Ya no contará entre los hechos.`
      : `¿Cancelar la hora de ${r.nombre}? La hora quedará libre para otra persona.${correo}`)) return;
    const botones = caja.querySelectorAll('button');
    botones.forEach((b) => { b.disabled = true; });
    const { data, error } = await bd.from('reservas').update({ estado }).eq('id', r.id).select('id');
    if ($('ficha').open) $('ficha').close();
    if (error || !data.length) {
      botones.forEach((b) => { b.disabled = false; });
      aviso('error-lista', 'No pudimos guardar el cambio. Inténtalo de nuevo.');
      return;
    }
    // Los correos al cliente salen ahora; si falla, salen solos en unos minutos.
    if (location.protocol === 'https:') fetch('/api/avisos', { method: 'POST', keepalive: true }).catch(() => {});
    cargar();
  }

  /* ---------- registrar ---------- */
  for (let h = 8; h <= 23; h++) {
    const o = crear('option', tramo(h));
    o.value = h;
    $('n-hora').append(o);
  }

  function abrirNuevo(fecha, hora) {
    $('form-nuevo').reset();
    const n = ahora();
    const f = fecha || n.fecha;
    const h = hora ?? Math.min(23, Math.max(8, Math.floor(n.hora)));
    $('n-fecha').value = f;
    $('n-hora').value = h;
    $(!fecha || f < n.fecha || (f === n.fecha && h <= n.hora) ? 'tipo-hecho' : 'tipo-agendar').checked = true;
    aviso('error-nuevo', '');
    $('nuevo').showModal();
    $('n-nombre').focus();
  }

  $('form-nuevo').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const r = {
      fecha: $('n-fecha').value,
      hora: Number($('n-hora').value),
      nombre: $('n-nombre').value.trim(),
      telefono: $('n-telefono').value.replace(/\D/g, '').replace(/^56(?=9\d{8}$)/, '') || null,
      direccion: $('n-direccion').value.trim() || null,
      estado: document.querySelector('[name=tipo]:checked').value
    };
    const malo = !r.fecha ? ['n-fecha', 'Elige el día.']
      : r.estado === 'realizada' && r.fecha > hoy() ? ['n-fecha', 'Ese día aún no llega. Elige “Agendar” o cambia el día.']
      : r.nombre.length < 2 ? ['n-nombre', 'Escribe el nombre del cliente.']
      : r.telefono && !/^9\d{8}$/.test(r.telefono) ? ['n-telefono', 'El teléfono debe tener 9 dígitos y partir con 9. También puedes dejarlo vacío.']
      : r.direccion && r.direccion.length < 6 ? ['n-direccion', 'La dirección es muy corta. También puedes dejarla vacía.']
      : null;
    if (malo) { aviso('error-nuevo', malo[1]); $(malo[0]).focus(); return; }
    const b = ev.target.querySelector('[type=submit]');
    b.disabled = true; aviso('error-nuevo', '');
    const { error } = await bd.from('reservas').insert(r);
    b.disabled = false;
    if (error) {
      aviso('error-nuevo', error.code === '23505' ? 'Ya hay un corte a esa hora. Elige otra.' : 'No pudimos guardar el corte. Inténtalo de nuevo.');
      return;
    }
    $('nuevo').close();
    ir(r.fecha);
  });

  document.querySelectorAll('[data-cerrar]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));

  /* ---------- moverse ---------- */
  function ir(fecha) {
    v.dia = fecha; v.mes = inicioMes(fecha); v.lista = null;
    pintar(); // responde de inmediato con lo que ya hay y luego actualiza
    cargar();
  }
  function bajarEnCelular() {
    if (chico.matches) document.querySelector('.centro').scrollIntoView({ behavior: 'smooth' });
  }
  const paso = (n) => ir(sumar(v.dia, v.vista === 'dia' ? n : n * 7));
  $('antes').addEventListener('click', () => paso(-1));
  $('despues').addEventListener('click', () => paso(1));
  $('hoy').addEventListener('click', () => { v.ubicado = false; ir(hoy()); });
  $('mes-antes').addEventListener('click', () => { v.mes = otroMes(v.mes, -1); pintarMes(); cargar(); });
  $('mes-despues').addEventListener('click', () => { v.mes = otroMes(v.mes, 1); pintarMes(); cargar(); });
  $('registrar').addEventListener('click', () => abrirNuevo());
  document.querySelectorAll('[data-vista]').forEach((b) => b.addEventListener('click', () => {
    v.vista = b.dataset.vista; v.ubicado = false; ir(v.dia);
  }));
  document.querySelectorAll('[data-lista]').forEach((b) => b.addEventListener('click', () => {
    v.lista = b.dataset.lista; pintar(); cargar(); bajarEnCelular();
  }));

  // Reservas nuevas: al volver a la pestaña y una vez por minuto.
  const refrescar = () => {
    if (!document.hidden && !$('reservas').hidden && !document.querySelector('dialog[open]')) cargar();
  };
  document.addEventListener('visibilitychange', refrescar);
  setInterval(refrescar, 60000);

  abrir().catch(() => { mostrar('entrada'); aviso('error-entrada', 'No pudimos conectar. Recarga la página.'); });
})();
