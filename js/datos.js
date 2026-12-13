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

    // reserva: { fecha, hora, nombre, telefono, direccion }
    async crearReserva(reserva) {
      try {
        await pedir('reservas', {
          method: 'POST',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify(reserva)
        });
      } catch (e) {
        e.horaTomada = e.codigo === '23505'; // la base no acepta dos reservas a la misma hora
        throw e;
      }
      return { guardada: true };
    }
  };
})();
