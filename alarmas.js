// Cálculo de fechas y armado de lo que se le manda a Atajos. Sin pantalla: se prueba en web/pruebas.html.
//
// Alarma: {id, hora, minuto, dia:"2026-12-25", repeticion:"nunca|semanal|mensual|anual|fechas",
//          diasSemana:[0..6] (0 = domingo; vacío = el del día elegido), etiqueta, activa,
//          cadaSemanas: 2 (semanal; si falta, 1), fechas:["2026-12-28", ...] (solo "fechas")}

// Hora a la que corre la automatización diaria. Lo que suena a las 00:01 o antes
// se crea en la corrida del día anterior: si no, ya sería tarde.
const CORRIDA = { hora: 0, minuto: 1 };
const DIAS_SEMANALES = 400;   // hasta dónde se adelantan las semanales
const ANIOS_RESTO = 5;        // ídem mensuales y anuales
// Las últimas de cada tanda lo avisan en su nombre: así nunca dejan de sonar sin que se note.
const AVISO = " (abrí Alarmas para renovar)";

const dos = n => String(n).padStart(2, "0");
const claveDia = f => `${f.getFullYear()}-${dos(f.getMonth() + 1)}-${dos(f.getDate())}`;
const partes = dia => dia.split("-").map(Number);
const etiquetaDe = a => a.etiqueta.trim() || "Alarma";

function fechaDe(dia, hora = 0, minuto = 0) {
  const [y, m, d] = partes(dia);
  return new Date(y, m - 1, d, hora, minuto);
}

function diasEfectivos(a) {
  return a.diasSemana.length ? a.diasSemana : [fechaDe(a.dia).getDay()];
}

const cadaCuantas = a => a.cadaSemanas || 1;
/** Las que siguen sonando siempre, a diferencia de las que tienen fechas contadas. */
const seRepite = a => a.repeticion !== "nunca" && a.repeticion !== "fechas";
/** Número de semana corrido, de lunes a domingo. */
const semanaDe = f => Math.floor((Date.UTC(f.getFullYear(), f.getMonth(), f.getDate()) / 864e5 + 3) / 7);

/** Las veces que suena con desde < fecha <= hasta. Un día 31 en un mes corto cae en el último día. */
function ocurrencias(a, desde, hasta, maximo = Infinity) {
  const res = [];
  const sumar = f => { if (f > desde && f <= hasta) res.push(f); };
  const [y, m, d] = partes(a.dia);
  if (a.repeticion === "nunca") {
    sumar(fechaDe(a.dia, a.hora, a.minuto));
  } else if (a.repeticion === "fechas") {
    for (const dia of [...(a.fechas || [])].sort()) if (res.length < maximo) sumar(fechaDe(dia, a.hora, a.minuto));
  } else if (a.repeticion === "semanal") {
    const dias = diasEfectivos(a), cada = cadaCuantas(a);
    // Las semanas se cuentan desde la primera vez que toca, no desde el día elegido:
    // "lunes cada 2 semanas" puesta un sábado empieza el lunes que viene.
    const primera = fechaDe(a.dia);
    while (!dias.includes(primera.getDay())) primera.setDate(primera.getDate() + 1);
    const base = semanaDe(primera);
    const inicio = new Date(Math.max(fechaDe(a.dia), new Date(desde).setHours(0, 0, 0, 0)));
    for (let i = 0; res.length < maximo; i++) {
      const f = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate() + i, a.hora, a.minuto);
      if (f > hasta) break;
      if (dias.includes(f.getDay()) && (semanaDe(f) - base) % cada === 0) sumar(f);
    }
  } else {
    const paso = a.repeticion === "mensual" ? 1 : 12;
    const pasados = (desde.getFullYear() - y) * 12 + desde.getMonth() + 1 - m;
    for (let k = Math.max(0, Math.floor(pasados / paso)); res.length < maximo; k++) {
      const mes = m - 1 + k * paso;
      const largo = new Date(y, mes + 1, 0).getDate();
      const f = new Date(y, mes, Math.min(d, largo), a.hora, a.minuto);
      if (f > hasta) break;
      sumar(f);
    }
  }
  return res;
}

function proxima(a, ahora) {
  return ocurrencias(a, ahora, new Date(ahora.getFullYear() + 100, 0, 1), 1)[0] || null;
}

/** Hoy si la hora no pasó; si no, mañana (igual que Reloj). */
function diaAutomatico(hora, minuto, ahora) {
  const f = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate(), hora, minuto);
  if (f <= ahora) f.setDate(f.getDate() + 1);
  return claveDia(f);
}

const item = (a, f) => ({ h: `${dos(f.getHours())}:${dos(f.getMinutes())}`, e: etiquetaDe(a) });

function corridaSiguiente(ahora) {
  const f = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate(), CORRIDA.hora, CORRIDA.minuto);
  if (f <= ahora) f.setDate(f.getDate() + 1);
  return f;
}

/** Lo que tiene que sonar antes de que la próxima corrida diaria pueda crearlo. */
function antesDeLaCorrida(alarmas, ahora) {
  const fin = corridaSiguiente(ahora);
  return alarmas.filter(a => a.activa).flatMap(a => ocurrencias(a, ahora, fin).map(f => item(a, f)));
}

function resta(xs, ys) {
  const quedan = ys.map(y => JSON.stringify(y));
  return xs.filter(x => {
    const i = quedan.indexOf(JSON.stringify(x));
    if (i >= 0) quedan.splice(i, 1);
    return i < 0;
  });
}

/**
 * Lo que recibe el atajo "Guardar alarmas":
 *   { "ahora": [...], "2026-12-25": [{h:"08:00", e:"Vuelo"}], ... }
 * "ahora" son las de hoy que todavía no están en Reloj: se comparan con las del
 * envío anterior (`enviadas`), que ya fueron creadas.
 */
function armarEnvio(alarmas, enviadas, ahora) {
  const nuevo = antesDeLaCorrida(alarmas, ahora), viejo = antesDeLaCorrida(enviadas, ahora);
  const envio = { ahora: resta(nuevo, viejo) };
  const desde = corridaSiguiente(ahora);
  for (const a of alarmas.filter(x => x.activa)) {
    const hasta = new Date(Math.max(ahora, fechaDe(a.dia)));   // la tanda se cuenta desde que empieza
    if (!seRepite(a)) hasta.setFullYear(9999);
    else if (a.repeticion === "semanal") hasta.setDate(hasta.getDate() + DIAS_SEMANALES);
    else hasta.setFullYear(hasta.getFullYear() + ANIOS_RESTO);
    const avisarDesde = new Date(hasta);
    avisarDesde.setDate(avisarDesde.getDate() - (a.repeticion === "semanal" ? Math.max(30, 7 * cadaCuantas(a) + 7) : 366));
    for (const f of ocurrencias(a, desde, hasta)) {
      const corrida = new Date(f);
      if (f.getHours() * 60 + f.getMinutes() <= CORRIDA.hora * 60 + CORRIDA.minuto) corrida.setDate(corrida.getDate() - 1);
      (envio[claveDia(corrida)] ||= []).push(item(a, f));
      if (seRepite(a) && f > avisarDesde) envio[claveDia(corrida)].at(-1).e += AVISO;
    }
  }
  return { envio, sobranEnReloj: resta(viejo, nuevo) };
}
