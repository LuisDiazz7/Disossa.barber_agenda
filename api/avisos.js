// Manda los correos pendientes: a Disossa cuando llega o cambia una solicitud, y al cliente
// cuando su hora se recibe, se confirma, se rechaza, vence o se cancela.
// Se puede llamar las veces que sea: cada correo sale una sola vez (lo marca la base).
//
// Variables en Vercel (Settings > Environment Variables):
//   GMAIL_USUARIO          el Gmail que manda y recibe los avisos
//   GMAIL_CLAVE_APP        la contraseña de aplicación de ese Gmail (16 letras)
//   SUPABASE_CLAVE_SECRETA la clave secreta de Supabase (sb_secret_...)
const nodemailer = require('nodemailer');
require('../js/config.js');
require('../js/cita.js');

const cfg = globalThis.DISOSSA;
const SITIO = cfg.sitio;

/* ---------- textos ---------- */
const aFecha = (iso) => new Date(`${iso}T12:00:00Z`);
const diaLargo = (iso) => new Intl.DateTimeFormat('es-CL', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(aFecha(iso)).replace(',', '');
const hhmm = (h) => `${String(h).padStart(2, '0')}:00`;
const cuando = (r) => `${diaLargo(r.fecha)} a las ${hhmm(r.hora)}`;
const momento = (ts) => new Intl.DateTimeFormat('es-CL', { timeZone: cfg.zonaHoraria, weekday: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ts)).replace(',', '');
const codigo = (r) => `${r.fecha.slice(2).replace(/-/g, '')}-${String(r.hora).padStart(2, '0')}`;
const escapar = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const enlaceCliente = (r) => `${SITIO}/agendar?c=${r.token}`;

function detalle(r) {
  return [
    ['Día', diaLargo(r.fecha)], ['Hora', hhmm(r.hora)], ['Nombre', r.nombre],
    ['Teléfono', r.telefono ? r.telefono.replace(/(\d)(\d{4})(\d{4})/, '$1 $2 $3') : ''],
    ['Correo', r.correo], ['Dirección', r.direccion], ['Precio', `$${cfg.precio.toLocaleString('es-CL')}`]
  ].filter(([, v]) => v);
}

// Un correo sencillo: título, párrafos, la ficha y hasta dos botones.
function armar({ titulo, parrafos, r, botones = [] }) {
  const filas = detalle(r);
  const html = `<!doctype html><html lang="es"><body style="margin:0;background:#0f0c0b;padding:24px 12px;font-family:Arial,Helvetica,sans-serif;color:#e3e3dc">
<div style="max-width:520px;margin:0 auto;background:#1d1817;padding:28px 24px">
<p style="margin:0 0 18px;font-size:15px;font-weight:bold;color:#e3e3dc">DISOSSA · Barbero a domicilio</p>
<h1 style="margin:0 0 16px;font-size:26px;line-height:1.15;color:#ffffff">${escapar(titulo)}</h1>
${parrafos.map((p) => `<p style="margin:0 0 14px;font-size:16px;line-height:1.5">${escapar(p)}</p>`).join('')}
<table role="presentation" style="width:100%;border-collapse:collapse;background:#e3e3dc;color:#0f0c0b;margin:8px 0 20px">
${filas.map(([k, v]) => `<tr><td style="padding:8px 12px;font-size:14px;color:#4a4340;width:34%">${escapar(k)}</td><td style="padding:8px 12px;font-size:15px;font-weight:bold">${escapar(v)}</td></tr>`).join('')}
</table>
${botones.map((b, i) => `<a href="${escapar(b.href)}" style="display:block;text-align:center;padding:15px 12px;margin-bottom:10px;font-size:16px;font-weight:bold;text-decoration:none;${i === 0 ? 'background:#ad2a1c;color:#ffffff' : 'background:#2c2523;color:#e3e3dc'}">${escapar(b.texto)}</a>`).join('')}
</div></body></html>`;
  const text = [titulo, '', ...parrafos, '', ...filas.map(([k, v]) => `${k}: ${v}`), '', ...botones.map((b) => `${b.texto}: ${b.href}`)].join('\n');
  return { subject: titulo, html, text };
}

/* ---------- qué correo corresponde a cada cosa que pasó ---------- */
function correos(evento, r) {
  const panel = `${SITIO}/admin?r=${encodeURIComponent(codigo(r))}`;
  const plazo = r.responder_antes ? `Si no respondes antes del ${momento(r.responder_antes)}, se le avisará que no puedes.` : '';
  const verMiHora = { texto: 'Ver, cambiar o cancelar mi hora', href: enlaceCliente(r) };
  const otraHora = { texto: 'Elegir otra hora', href: `${SITIO}/agendar` };
  const lista = [];
  const aDisossa = (c) => lista.push({ para: 'disossa', ...c });
  const alCliente = (c) => r.correo && lista.push({ para: 'cliente', ...c });

  if (evento === 'solicitada' || evento === 'modificada') {
    const cambio = evento === 'modificada';
    aDisossa(armar({
      titulo: `${cambio ? 'Cambio de hora' : 'Nueva solicitud'}: ${r.nombre}, ${cuando(r)}`,
      parrafos: [`${r.nombre} ${cambio ? 'cambió su hora para el' : 'quiere un corte a domicilio el'} ${cuando(r)}.`, 'Entra a tu panel para aceptarla o rechazarla.', plazo].filter(Boolean),
      r, botones: [{ texto: 'Aceptar o rechazar', href: panel }]
    }));
    alCliente(armar({
      titulo: cambio ? 'Recibí el cambio de tu hora' : 'Recibí tu solicitud',
      parrafos: [`Pediste un corte para el ${cuando(r)}.`, 'Todavía no está confirmada: te llegará otro correo cuando la acepte. Si no puedo a esa hora, también te aviso.', 'Puedes cambiarla o cancelarla hasta 3 horas antes.'],
      r, botones: [verMiHora]
    }));
  } else if (evento === 'confirmada') {
    const cita = globalThis.DisossaCita(r.fecha, r.hora);
    alCliente({
      ...armar({
        titulo: `Tu hora está confirmada: ${cuando(r)}`,
        parrafos: [`Nos vemos el ${cuando(r)}. Ten lista una silla y un enchufe cerca.`, 'Abre el archivo adjunto para guardar la cita en tu calendario.', 'Puedes cambiarla o cancelarla hasta 3 horas antes.'],
        r, botones: [{ texto: 'Guardar en Google Calendar', href: cita.google }, verMiHora]
      }),
      icalEvent: { filename: 'corte-disossa.ics', method: 'PUBLISH', content: cita.ics }
    });
  } else if (evento === 'rechazada' || evento === 'vencida') {
    alCliente(armar({
      titulo: 'No puedo a esa hora',
      parrafos: [`Lo siento, no puedo atenderte el ${cuando(r)}.`, 'Elige otra hora y te respondo lo antes posible.'],
      r, botones: [otraHora]
    }));
    if (evento === 'vencida') aDisossa(armar({ titulo: `Venció sin respuesta: ${r.nombre}, ${cuando(r)}`, parrafos: ['Se le avisó al cliente que no puedes a esa hora.'], r }));
  } else if (evento === 'cancelada_cliente') {
    aDisossa(armar({ titulo: `Cancelada: ${r.nombre}, ${cuando(r)}`, parrafos: [`${r.nombre} canceló su hora. Quedó libre para otra persona.`], r }));
    alCliente(armar({ titulo: 'Cancelaste tu hora', parrafos: [`Tu corte del ${cuando(r)} quedó cancelado.`], r, botones: [otraHora] }));
  } else if (evento === 'cancelada') {
    alCliente(armar({ titulo: 'Tu hora fue cancelada', parrafos: [`Lo siento, tuve que cancelar tu corte del ${cuando(r)}.`, 'Elige otra hora cuando quieras.'], r, botones: [otraHora] }));
  }
  return lista;
}

/* ---------- Supabase ---------- */
async function rpc(nombre, cuerpo = {}) {
  const clave = process.env.SUPABASE_CLAVE_SECRETA;
  const headers = { apikey: clave, 'Content-Type': 'application/json' };
  if (clave.startsWith('eyJ')) headers.Authorization = `Bearer ${clave}`; // clave antigua (service_role)
  const r = await fetch(`${cfg.supabase.url}/rest/v1/rpc/${nombre}`, { method: 'POST', headers, body: JSON.stringify(cuerpo) });
  if (!r.ok) throw new Error(`Supabase ${nombre}: ${r.status} ${await r.text()}`);
  return r.status === 204 ? null : r.json();
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const falta = ['GMAIL_USUARIO', 'GMAIL_CLAVE_APP', 'SUPABASE_CLAVE_SECRETA'].filter((k) => !process.env[k]);
  if (falta.length) { res.status(503).json({ falta }); return; }

  const gmail = process.env.GMAIL_USUARIO.trim();
  const correo = nodemailer.createTransport({
    service: 'gmail', auth: { user: gmail, pass: process.env.GMAIL_CLAVE_APP.replace(/\s/g, '') }
  });
  const desde = { name: 'Disossa', address: gmail };

  let enviados = 0;
  const fallas = [];
  const filas = await rpc('tomar_avisos');
  for (const { id, evento, n, ficha: r } of filas) {
    try {
      // Lo que ya pasó no se avisa (por ejemplo, si los correos estuvieron apagados un tiempo).
      const yaPaso = Date.parse(`${r.fecha}T00:00:00Z`) < Date.now() - 36 * 3600e3;
      for (const c of yaPaso ? [] : correos(evento, r)) {
        const { para, ...mensaje } = c;
        await correo.sendMail({
          from: desde,
          to: para === 'disossa' ? gmail : r.correo,
          replyTo: para === 'disossa' ? r.correo || undefined : gmail,
          ...mensaje
        });
        enviados++;
      }
    } catch (e) {
      fallas.push(id);
      console.error('No salió el aviso', id, evento, e.message);
      await rpc('devolver_aviso', { p_id: id, p_n: n }).catch(() => {});
    }
  }
  res.status(fallas.length ? 502 : 200).json({ enviados, fallas });
};

module.exports.correos = correos; // para probar los textos sin mandar nada
