// Entrega la cita como un archivo de calendario real: así la abren el iPhone y Samsung.
// Solo recibe día y hora, nunca datos del cliente.
require('../js/config.js');
require('../js/cita.js');

module.exports = (req, res) => {
  const { fecha, hora } = req.query;
  const valida = /^\d{4}-\d{2}-\d{2}$/.test(fecha) && !Number.isNaN(Date.parse(fecha))
    && /^\d{1,2}$/.test(hora) && Number(hora) < 24;
  if (!valida) { res.status(400).send('Falta el día o la hora.'); return; }
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Content-Disposition', 'inline; filename="corte-disossa.ics"');
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).send(globalThis.DisossaCita(fecha, Number(hora)).ics);
};
