/* ============================================================
   VIAGO PRO — Centro de Operaciones
   IA por reglas (sin internet) + datos reales de ruta
   ============================================================ */

/* ===================== ESTADO GLOBAL ===================== */
let mapa, marcadorBusqueda = null, capaRuta = null;
let marcadoresReportes = [];
let reportes = [];
let alertas = [];
let fatiga = 20;
let numAlertas = 0;
let rutaProgreso = 0;
let conductorCansadoVeces = 0;

// Datos REALES de la ruta creada en la app
let rutaActiva = null; // { km, minutos, origen, destino }

/* ===================== CIUDADES PARA AUTOCOMPLETADO ===================== */
const CIUDADES = [
  { n: 'Bucaramanga', d: 'Santander' },
  { n: 'Floridablanca', d: 'Santander' },
  { n: 'Girón', d: 'Santander' },
  { n: 'Piedecuesta', d: 'Santander' },
  { n: 'Barrancabermeja', d: 'Santander' },
  { n: 'Cúcuta', d: 'Norte de Santander' },
  { n: 'Pamplona', d: 'Norte de Santander' },
  { n: 'Ocaña', d: 'Norte de Santander' },
  { n: 'Bogotá', d: 'Cundinamarca' },
  { n: 'Soacha', d: 'Cundinamarca' },
  { n: 'Medellín', d: 'Antioquia' },
  { n: 'Envigado', d: 'Antioquia' },
  { n: 'Cali', d: 'Valle del Cauca' },
  { n: 'Palmira', d: 'Valle del Cauca' },
  { n: 'Barranquilla', d: 'Atlántico' },
  { n: 'Cartagena', d: 'Bolívar' },
  { n: 'Santa Marta', d: 'Magdalena' },
  { n: 'Valledupar', d: 'Cesar' },
  { n: 'Montería', d: 'Córdoba' },
  { n: 'Sincelejo', d: 'Sucre' },
  { n: 'Tunja', d: 'Boyacá' },
  { n: 'Duitama', d: 'Boyacá' },
  { n: 'Sogamoso', d: 'Boyacá' },
  { n: 'Ibagué', d: 'Tolima' },
  { n: 'Neiva', d: 'Huila' },
  { n: 'Villavicencio', d: 'Meta' },
  { n: 'Pasto', d: 'Nariño' },
  { n: 'Manizales', d: 'Caldas' },
  { n: 'Pereira', d: 'Risaralda' },
  { n: 'Armenia', d: 'Quindío' },
  { n: 'Yopal', d: 'Casanare' },
  { n: 'Aguachica', d: 'Cesar' },
  { n: 'San Gil', d: 'Santander' },
  { n: 'Málaga', d: 'Santander' },
  { n: 'Vélez', d: 'Santander' }
];

function quitarTildes(s) {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/* ===================== AUTOCOMPLETADO DESPLEGABLE ===================== */
let sugeActiva = null;

function autocompletar(input, contenedorId) {
  const cont = document.getElementById(contenedorId);
  const texto = quitarTildes(input.value.trim());

  if (texto.length < 1) { cont.classList.remove('show'); cont.innerHTML = ''; return; }

  const matches = CIUDADES.filter(c => quitarTildes(c.n).includes(texto)).slice(0, 6);

  if (matches.length === 0) { cont.classList.remove('show'); cont.innerHTML = ''; return; }

  cont.innerHTML = matches.map(c =>
    `<div class="suge-item" onmousedown="elegirSuge('${input.id}','${contenedorId}','${c.n}, ${c.d}')">
       ${c.n} <small>${c.d}</small>
     </div>`
  ).join('');
  cont.classList.add('show');
}

function elegirSuge(inputId, contId, valor) {
  document.getElementById(inputId).value = valor;
  document.getElementById(contId).classList.remove('show');
}

// Cierra sugerencias al hacer clic fuera
document.addEventListener('click', (e) => {
  if (!e.target.closest('.field')) {
    document.querySelectorAll('.suge').forEach(s => s.classList.remove('show'));
  }
});

/* ===================== NAVEGACIÓN ENTRE VISTAS ===================== */
function cambiarVista(vista) {
  document.querySelectorAll('.vista').forEach(v => v.classList.remove('activa'));
  document.getElementById('vista-' + vista).classList.add('activa');
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  document.querySelector(`.nav-item[data-view="${vista}"]`).classList.add('active');
  if (vista === 'operacion' && mapa) setTimeout(() => mapa.invalidateSize(), 100);
}

/* ===================== MAPA ===================== */
function iniciarMapa() {
  mapa = L.map('mapaReal').setView([7.1193, -73.1227], 13);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© OpenStreetMap', maxZoom: 19
  }).addTo(mapa);

  // Permitir reportar tocando el mapa
  mapa.on('click', (e) => {
    const m = L.marker([e.latlng.lat, e.latlng.lng]).addTo(mapa)
      .bindPopup('📍 Punto marcado. Reportá desde la pestaña Reportes.').openPopup();
    marcadoresReportes.push(m);
  });
}

async function geocodificar(direccion) {
  const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(direccion)}&limit=1`;
  const res = await fetch(url, { headers: { 'Accept-Language': 'es' } });
  const data = await res.json();
  if (data.length === 0) return null;
  return { lat: parseFloat(data[0].lat), lon: parseFloat(data[0].lon) };
}

/* ===================== RUTAS (datos reales) ===================== */
async function crearRutaCompleta() {
  const partida = document.getElementById('puntoPartida').value.trim();
  const llegada = document.getElementById('puntoLlegada').value.trim();
  if (!partida || !llegada) { crearAlerta('Indicá origen y destino para trazar la ruta', ''); return; }

  const p1 = await geocodificar(partida);
  const p2 = await geocodificar(llegada);
  if (!p1 || !p2) { crearAlerta('No encontré una de las direcciones', 'alta'); return; }

  const url = `https://router.project-osrm.org/route/v1/driving/${p1.lon},${p1.lat};${p2.lon},${p2.lat}?overview=full&geometries=geojson`;
  const res = await fetch(url);
  const data = await res.json();
  if (!data.routes || !data.routes.length) { crearAlerta('No pude trazar la ruta', 'alta'); return; }

  if (capaRuta) mapa.removeLayer(capaRuta);
  const coords = data.routes[0].geometry.coordinates.map(c => [c[1], c[0]]);
  capaRuta = L.polyline(coords, { color: '#ff6a2b', weight: 5 }).addTo(mapa);
  mapa.fitBounds(capaRuta.getBounds());

  // GUARDA datos reales
  const km = data.routes[0].distance / 1000;
  const minutos = data.routes[0].duration / 60;
  rutaActiva = { km, minutos, origen: partida, destino: llegada };
  rutaProgreso = 0;

  // Muestra resumen
  document.getElementById('rutaResumen').style.display = 'grid';
  document.getElementById('rutaKm').textContent = km.toFixed(1) + ' km';
  document.getElementById('rutaTiempo').textContent = formatoTiempo(minutos);
  document.getElementById('rutaRestante').textContent = formatoTiempo(minutos);
  document.getElementById('kpiRutaFoot').textContent = partida.split(',')[0] + ' → ' + llegada.split(',')[0];

  crearAlerta(`🛣️ Ruta trazada: ${partida.split(',')[0]} → ${llegada.split(',')[0]} (${km.toFixed(0)} km)`, 'baja');
}

function limpiarRuta() {
  if (capaRuta) { mapa.removeLayer(capaRuta); capaRuta = null; }
  rutaActiva = null;
  rutaProgreso = 0;
  document.getElementById('puntoPartida').value = '';
  document.getElementById('puntoLlegada').value = '';
  document.getElementById('rutaResumen').style.display = 'none';
  document.getElementById('kpiRutaFoot').textContent = 'Sin ruta activa';
}

function formatoTiempo(minutos) {
  const h = Math.floor(minutos / 60);
  const m = Math.round(minutos % 60);
  if (h > 0) return `${h}h ${m}min`;
  return `${m} min`;
}

/* ===================== REPORTES ===================== */
function iconoPara(tipo) {
  return { 'Bache': '🕳️', 'Accidente': '🚨', 'Trancón': '🚗', 'Cierre': '⛔', 'Parada': '☕' }[tipo] || '⚠️';
}

async function reportarPorDireccion(tipo, texto) {
  const dir = document.getElementById('direccionIncidente').value.trim();
  let lugar = null;
  if (dir) lugar = await geocodificar(dir);
  if (lugar) {
    const m = L.marker([lugar.lat, lugar.lon]).addTo(mapa).bindPopup(`${iconoPara(tipo)} ${texto} — ${dir}`);
    marcadoresReportes.push(m);
    mapa.setView([lugar.lat, lugar.lon], 14);
  }
  registrarReporte(tipo, dir ? `${texto} · ${dir}` : texto);
}

function registrarReporte(tipo, texto) {
  reportes.unshift({ tipo, texto, hora: horaActual() });
  renderReportes();
  const n = 8 + Math.floor(Math.random() * 40);
  crearAlerta(`${iconoPara(tipo)} ${texto}`, (tipo === 'Accidente' || tipo === 'Cierre') ? 'alta' : '');
  return n;
}

function renderReportes() {
  const c = document.getElementById('listaReportes');
  if (!reportes.length) { c.innerHTML = '<div class="empty-state">Sin reportes todavía. Sé el primero en avisar a la red.</div>'; return; }
  c.innerHTML = reportes.map(r =>
    `<div class="reporte-item">${iconoPara(r.tipo)} <span class="tipo">${r.tipo}</span> · ${r.texto} <span class="hora">${r.hora}</span></div>`
  ).join('');
}

/* ===================== CENTRO DE CONTROL ===================== */
function crearAlerta(texto, nivel) {
  numAlertas++;
  alertas.unshift({ texto, nivel: nivel || '', hora: horaActual() });
  renderAlertas();
}

function renderAlertas() {
  const c = document.getElementById('registroAlertas');
  if (!alertas.length) { c.innerHTML = '<div class="empty-state">Sin alertas. El sistema está monitoreando.</div>'; return; }
  c.innerHTML = alertas.map(a =>
    `<div class="alerta ${a.nivel}">${a.texto}<div class="alerta-time">${a.hora}</div></div>`
  ).join('');
}

/* ===================== FATIGA ===================== */
function subirFatiga(c) { fatiga = Math.min(100, fatiga + (c || 25)); actualizarFatiga(); }
function bajarFatiga(c) { fatiga = Math.max(0, fatiga - (c || 30)); actualizarFatiga(); }
function actualizarFatiga() {
  const bar = document.getElementById('fatigaBar');
  bar.style.width = fatiga + '%';
  document.getElementById('kpiFatiga').textContent = Math.round(fatiga);
  if (fatiga < 40) bar.style.background = 'var(--green)';
  else if (fatiga < 70) bar.style.background = 'var(--yellow)';
  else bar.style.background = 'var(--red)';
}

/* ===================== EMERGENCIA ===================== */
function activarEmergencia() {
  document.getElementById('emergencia').classList.add('show');
  document.getElementById('flotaAlerta').textContent = '1';
  crearAlerta('🆘 EMERGENCIA — ubicación enviada, familia notificada', 'alta');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function cancelarEmergencia() {
  document.getElementById('emergencia').classList.remove('show');
  bajarFatiga(40);
  conductorCansadoVeces = 0;
  crearAlerta('✅ Conductor confirmó que está bien', 'baja');
  agregarMensaje('Qué bueno que estás bien. Quedo más tranquilo. Si necesitás parar a descansar, avisame.', 'bot');
}

/* ===================== CHAT IA (reglas + datos reales) ===================== */
function agregarMensaje(texto, quien) {
  const chat = document.getElementById('chat');
  const div = document.createElement('div');
  div.className = 'msg ' + (quien === 'usuario' ? 'user' : 'bot');
  const av = quien === 'usuario' ? 'AR' : '✦';
  div.innerHTML = `<div class="msg-av">${av}</div><div class="msg-bubble">${texto}</div>`;
  chat.appendChild(div);
  chat.scrollTop = chat.scrollHeight;
}

function enviarMensaje() {
  const input = document.getElementById('mensajeInput');
  const texto = input.value.trim();
  if (!texto) return;
  agregarMensaje(texto, 'usuario');
  input.value = '';

  const chat = document.getElementById('chat');
  const typing = document.createElement('div');
  typing.className = 'msg bot typing';
  typing.innerHTML = '<div class="msg-av">✦</div><div class="msg-bubble">escribiendo...</div>';
  chat.appendChild(typing);
  chat.scrollTop = chat.scrollHeight;

  setTimeout(() => {
    typing.remove();
    agregarMensaje(cerebroIA(texto), 'bot');
  }, 550 + Math.random() * 450);
}

function mensajeRapido(t) {
  document.getElementById('mensajeInput').value = t;
  enviarMensaje();
}

function alAzar(a) { return a[Math.floor(Math.random() * a.length)]; }

/* ---- EL CEREBRO ---- */
function cerebroIA(msg) {
  const t = quitarTildes(msg);

  // ===== CUÁNTO FALTA / DISTANCIA — usa datos REALES de la ruta =====
  if (/(cuanto falta|cuanto queda|falta para llegar|cuando llego|cuanto tiempo|distancia|cuantos km|cuantos kilometr|cuanto hay)/.test(t)) {
    if (!rutaActiva) {
      return 'Todavía no has creado una ruta. Andá a "Planear ruta", poné tu origen y destino, y trazo el recorrido. Ahí te digo exactamente cuánto falta.';
    }
    const restanteMin = rutaActiva.minutos * (1 - rutaProgreso / 100);
    const restanteKm = rutaActiva.km * (1 - rutaProgreso / 100);
    return `Vas de ${rutaActiva.origen.split(',')[0]} a ${rutaActiva.destino.split(',')[0]}. Llevás ${Math.round(rutaProgreso)}% del camino. Te faltan aproximadamente <b>${restanteKm.toFixed(0)} km</b>, unos <b>${formatoTiempo(restanteMin)}</b> a velocidad normal. Vas bien, seguí concentrado.`;
  }

  // ===== ESTADO DE RUTA =====
  if (/(como va mi ruta|estado de ruta|mi ruta|como voy|voy bien|el viaje|el recorrido)/.test(t)) {
    if (!rutaActiva) return 'No tenés una ruta activa. Creá una en "Planear ruta" y te hago seguimiento en tiempo real.';
    return `Ruta ${rutaActiva.origen.split(',')[0]} → ${rutaActiva.destino.split(',')[0]}: ${rutaActiva.km.toFixed(0)} km en total, llevás ${Math.round(rutaProgreso)}% recorrido. Todo en orden, mantené velocidad estable.`;
  }

  // ===== FATIGA =====
  if (/(cansad|sueno|fatiga|agotad|rendid|no puedo mas|me duermo|trasnochad|cansancio)/.test(t)) {
    conductorCansadoVeces++;
    subirFatiga(28);
    crearAlerta('😴 Conductor reportó cansancio — se sugirió descanso', 'alta');
    if (conductorCansadoVeces >= 2 || fatiga >= 75) {
      activarEmergencia();
      return 'Me preocupás. Ya van varias veces que mencionás cansancio y tu atención está muy baja. Activé el protocolo de seguridad y avisé al centro de control. Buscá dónde detenerte <b>ahora mismo</b>. ¿Estás bien?';
    }
    return alAzar([
      'Detecté cansancio. Lo más seguro es parar. ¿Querés que busque la parada más cercana? No vale la pena arriesgar.',
      'El sueño al volante causa muchos accidentes. Pará 15 minutos en la próxima estación, estirá las piernas, tomá un tinto. Ya registré la alerta.',
      'Te noto cansado. Bajá el ritmo y buscá dónde descansar. Tu seguridad va primero que la entrega.'
    ]);
  }

  // ===== EMERGENCIA =====
  if (/(emergencia|auxilio|ayuda urgente|accidente grave|choque|me estrelle|socorro|me accidente)/.test(t)) {
    activarEmergencia();
    return 'Activé el protocolo de emergencia. Tu ubicación fue enviada y tu contacto familiar notificado. Mantené la calma, salí de la vía si podés y prendé las luces. ¿Estás herido?';
  }

  // ===== REPORTES =====
  if (/(bache|hueco)/.test(t)) { registrarReporte('Bache', 'Bache reportado por el copiloto'); return 'Listo, registré el bache y lo compartí con la red. Bajá la velocidad si no lo pasaste todavía.'; }
  if (/(accidente|volcado|atropell)/.test(t)) { registrarReporte('Accidente', 'Accidente reportado'); return 'Reporté el accidente al centro de control y a los conductores detrás. Si hay heridos, llamá al 123. ¿Activo el protocolo de emergencia?'; }
  if (/(trancon|trafico|taco|cola|embotellamiento|congestion|trancado)/.test(t)) { registrarReporte('Trancón', 'Trancón reportado'); return alAzar(['Anoté el trancón y avisé a la red. ¿Te busco ruta alterna?', 'Reporté la congestión. Mantené la calma y la distancia.']); }
  if (/(cerrad|cierre|bloque|derrumbe)/.test(t)) { registrarReporte('Cierre', 'Vía cerrada reportada'); return 'Registré la vía cerrada. Te recomiendo ruta alterna, ¿te ayudo a trazarla?'; }

  // ===== PARADAS =====
  if (/(parada|descans|parar|estacion|bano|comer|tinto|cafe|gasolina|combustible|donde puedo parar)/.test(t)) {
    return alAzar([
      'La estación más cercana está a unos 12 km sobre la vía principal — tiene baños, comida y zona de descanso. ¿Te la marco en el mapa?',
      'Buena idea. Hay una parada segura adelante, bien iluminada. Descansá un rato, no hay afán.'
    ]);
  }

  // ===== VELOCIDAD =====
  if (/(velocidad|rapido|despacio|lento|kilometr|voy muy)/.test(t)) {
    const v = document.getElementById('kpiVel').textContent;
    return `Tu velocidad actual es ${v} km/h, dentro del límite de la vía (90). Vas bien, mantené esa marcha.`;
  }

  // ===== SALUDOS / CHARLA =====
  if (/(hola|buenas|que tal|como estas|hey|saludos|buenos dias|buenas tardes|buenas noches)/.test(t)) {
    return alAzar(['¡Hola Alexander! Acá acompañándote. ¿Cómo va el viaje?', 'Buenas. Todo tranquilo monitoreando tu ruta. ¿En qué te ayudo?']);
  }
  if (/(gracias|genial|perfecto|excelente|buenisimo|de una|listo)/.test(t)) {
    return alAzar(['Para eso estoy. Cualquier cosa, avisá.', 'Con gusto. Concentrate en la vía, yo me encargo del resto.']);
  }
  if (/(adios|chao|hasta luego|nos vemos|ya llegue|llegue)/.test(t)) {
    return '¡Buen viaje! Me alegra haberte acompañado. Descansá cuando llegues.';
  }
  if (/(hablar|conversar|aburrid|solo|distra|musica|cuentame)/.test(t)) {
    return alAzar(['Dale, conversemos para mantenerte despierto. ¿Hace cuánto manejás carga?', 'Buena idea charlar en viajes largos. Contame, ¿cuál es tu ruta favorita?']);
  }

  // ===== POR DEFECTO =====
  return alAzar([
    'Te escucho. Puedo decirte cuánto falta para tu destino, reportar incidentes, buscar paradas o avisarte si vas cansado. ¿Qué necesitás?',
    'Estoy acá para la vía. Preguntame por tu ruta, reportá un bache o accidente, o decime si necesitás descansar.',
    'No estoy seguro de haberte entendido, pero seguí. Probá: "¿cuánto falta?", "reportar bache", o "estoy cansado".'
  ]);
}

/* ===================== UTILIDADES ===================== */
function horaActual() {
  return new Date().toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' });
}

/* ===================== SIMULACIÓN TIEMPO REAL ===================== */
function iniciarSimulacion() {
  // Reloj topbar
  setInterval(() => {
    document.getElementById('reloj').textContent = new Date().toLocaleTimeString('es-CO', { hour12: false });
  }, 1000);

  // Tiempo al volante
  let seg = 2 * 3600 + 14 * 60;
  setInterval(() => {
    seg += 2;
    const h = String(Math.floor(seg / 3600)).padStart(2, '0');
    const m = String(Math.floor((seg % 3600) / 60)).padStart(2, '0');
    document.getElementById('kpiTiempo').textContent = `${h}:${m}`;
  }, 1000);

  // Progreso de ruta (solo si hay ruta activa) + velocidad
  setInterval(() => {
    if (rutaActiva && rutaProgreso < 100) {
      rutaProgreso = Math.min(100, rutaProgreso + 0.4);
      document.getElementById('kpiRuta').textContent = Math.round(rutaProgreso);
      // Actualiza "restante" en vivo
      const restMin = rutaActiva.minutos * (1 - rutaProgreso / 100);
      const el = document.getElementById('rutaRestante');
      if (el) el.textContent = formatoTiempo(restMin);
    }
    const vel = 80 + Math.floor(Math.random() * 20);
    document.getElementById('kpiVel').textContent = vel;
  }, 1500);

  // Fatiga sube lento
  setInterval(() => {
    if (fatiga < 70) { fatiga = Math.min(100, fatiga + 0.5); actualizarFatiga(); }
  }, 4000);
}

/* ===================== ARRANQUE ===================== */
window.addEventListener('DOMContentLoaded', () => {
  iniciarMapa();
  actualizarFatiga();
  iniciarSimulacion();
  renderAlertas();
  renderReportes();
});
