// Conexión con Supabase. La página solo conoce estas dos funciones.
// La tabla y sus permisos están en supabase/reservas.sql
(function () {
  const { url, clave } = window.DISOSSA.supabase;

  async function pedir(ruta, opciones = {}) {
    const r = await fetch(`${url}/rest/v1/${ruta}`, {
      ...opciones,
      headers: { apikey: clave, 'Content-Type': 'application/json', ...opciones.headers },
      signal: AbortSignal.timeout(12000)
    });
    if (r.ok) return r;
    const detalle = await r.json().catch(() => ({}));
    const e = new Error(detalle.message || `Supabase respondió ${r.status}`);
    e.codigo = detalle.code;
    throw e;
  }

  window.DisossaDatos = {
    // Devuelve las horas ya tomadas de un día. fecha: 'AAAA-MM-DD'. Ejemplo: [11, 16]
    async horasOcupadas(fecha) {
      const r = await pedir(`reservas?select=hora&fecha=eq.${fecha}`, { cache: 'no-store' });
      return (await r.json()).map((x) => x.hora);
    },

    // Las solicitudes pasan por funciones de la base, que revisan el horario y el plazo de 3 horas.
    // Cada una devuelve la ficha: { token, fecha, hora, nombre, ..., estado, puede_cambiar }
    async solicitar(r) {
      return rpc('solicitar_hora', { p_fecha: r.fecha, p_hora: r.hora, p_nombre: r.nombre, p_telefono: r.telefono, p_correo: r.correo, p_direccion: r.direccion });
    },
    async ver(token) { return rpc('ver_solicitud', { p_token: token }); },
    async cambiar(token, fecha, hora) { return rpc('cambiar_solicitud', { p_token: token, p_fecha: fecha, p_hora: hora }); },
    async cancelar(token) { return rpc('cancelar_solicitud', { p_token: token }); },

    // Pide que salgan los correos ahora. Si falla, igual salen en los próximos minutos.
    avisar() {
      if (location.protocol !== 'https:') return;
      fetch('/api/avisos', { method: 'POST', keepalive: true }).catch(() => {});
    }
  };

  async function rpc(nombre, cuerpo) {
    try {
      const r = await pedir(`rpc/${nombre}`, { method: 'POST', body: JSON.stringify(cuerpo) });
      return await r.json();
    } catch (e) {
      // Motivos que la página sabe explicar: hora_tomada, muy_pronto, fuera_de_horario, ya_no_se_puede, no_encontrada
      e.motivo = e.codigo === '23505' ? 'hora_tomada' : e.codigo === 'P0001' ? e.message : '';
      throw e;
    }
  }
})();
