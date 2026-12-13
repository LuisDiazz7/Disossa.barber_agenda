// Arma la cita para el calendario. Lo usan la página y api/cita.js.
globalThis.DisossaCita = function (fecha, hora) {
  const cfg = globalThis.DISOSSA;
  // Hora de Chile a UTC, para que la cita quede bien aunque el celular esté en otra zona.
  const buscada = Date.parse(`${fecha}T${String(hora).padStart(2, '0')}:00:00Z`);
  const p = {};
  new Intl.DateTimeFormat('en-CA', {
    timeZone: cfg.zonaHoraria, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(new Date(buscada)).forEach((x) => { p[x.type] = x.value; });
  const inicio = 2 * buscada - Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`);
  const sello = (ms) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, '');
  const desde = sello(inicio), hasta = sello(inicio + cfg.duracionMinutos * 60000);
  const titulo = 'Corte de pelo con Disossa';
  const detalle = 'Corte a domicilio. Ten lista una silla y un enchufe cerca.';
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Disossa//Agenda//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT', `UID:${fecha}-${hora}@disossa`, `DTSTAMP:${sello(Date.now())}`,
    `DTSTART:${desde}`, `DTEND:${hasta}`, `SUMMARY:${titulo}`,
    `DESCRIPTION:${detalle}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${titulo}`, 'TRIGGER:-PT1H', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR', ''
  ].join('\r\n');
  return {
    ics,
    google: `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(titulo)}&dates=${desde}/${hasta}&details=${encodeURIComponent(detalle)}`
  };
};
