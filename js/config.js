// Todo lo que puedes cambiar sin tocar el resto de la página.
globalThis.DISOSSA = {
  precio: 8000,
  duracionMinutos: 50,

  // Número con código de país y sin signos, por ejemplo '56912345678'.
  // Si está vacío, no se muestra el botón de WhatsApp.
  whatsapp: '56971842691',

  // Usuario sin @. Si está vacío, no se muestra el enlace.
  instagram: '',

  // Clave pública: está hecha para ir en la página. Nunca pongas aquí la clave secreta.
  supabase: {
    url: 'https://wbfbbnedowocnnypigss.supabase.co',
    clave: 'sb_publishable_CGuf6jRiRxXg8Ex-wqETaA_cf-Vs1mx'
  },

  zonaHoraria: 'America/Santiago',

  // Horas de inicio para cada día: el corte de las 23 termina a las 23:50. 0 = domingo, 1 = lunes ... 6 = sábado.
  // Deja la lista vacía para los días en que no trabajas. Si lo cambias, cambia también revisar_hora en supabase/solicitudes.sql.
  horario: {
    0: [],
    1: [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23],
    2: [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23],
    3: [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23],
    4: [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23],
    5: [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23],
    6: [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23]
  },

  // Se puede pedir, cambiar o cancelar una hora hasta 3 horas antes (la base exige lo mismo).
  horasDeAnticipacion: 3,

  // Dirección de la página, para los enlaces de los correos.
  sitio: 'https://disossabarberr.vercel.app'
};
