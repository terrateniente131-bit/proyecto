import type { Horario } from '../models/index.ts';

export const DIAS_SEMANA_ORDEN = [
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
  'Domingo',
] as const;

export const DIAS_CORTOS: Record<string, string> = {
  Lunes: 'Lun',
  Martes: 'Mar',
  Miércoles: 'Mié',
  Jueves: 'Jue',
  Viernes: 'Vie',
  Sábado: 'Sáb',
  Domingo: 'Dom',
  'Todos los días': 'Todos',
};

export type FranjaDia = 'Mañana' | 'Tarde' | 'Noche';

export function obtenerFechaLocalISO(diasASumar = 0): string {
  const fecha = new Date();
  fecha.setDate(fecha.getDate() + diasASumar);
  const year = fecha.getFullYear();
  const month = String(fecha.getMonth() + 1).padStart(2, '0');
  const day = String(fecha.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function obtenerDiaSemanaDesdeISO(fechaISO: string): string {
  const dias = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  const parsed = new Date(`${fechaISO}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return 'Lunes';
  return dias[parsed.getDay()] || 'Lunes';
}

export function obtenerProximosDias(cantidad = 7): Array<{
  fechaISO: string;
  diaNombre: string;
  diaCorto: string;
  etiquetaCorta: string;
  numeroDia: string;
}> {
  const mesesCortos = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const lista: Array<{
    fechaISO: string;
    diaNombre: string;
    diaCorto: string;
    etiquetaCorta: string;
    numeroDia: string;
  }> = [];

  for (let i = 0; i < cantidad; i += 1) {
    const fecha = new Date();
    fecha.setDate(fecha.getDate() + i);
    const fechaISO = obtenerFechaLocalISO(i);
    const diaNombre = obtenerDiaSemanaDesdeISO(fechaISO);
    const diaCorto = DIAS_CORTOS[diaNombre] || diaNombre.slice(0, 3);
    const numeroDia = `${fecha.getDate()} ${mesesCortos[fecha.getMonth()]}`;
    const etiquetaCorta = i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : diaCorto;
    lista.push({
      fechaISO,
      diaNombre,
      diaCorto,
      etiquetaCorta,
      numeroDia,
    });
  }
  return lista;
}

export function obtenerProximaFechaParaDia(diaObjetivo: string): string {
  if (diaObjetivo === 'Todos los días') {
    return obtenerFechaLocalISO(0);
  }
  for (let i = 0; i < 7; i += 1) {
    const iso = obtenerFechaLocalISO(i);
    if (obtenerDiaSemanaDesdeISO(iso) === diaObjetivo) {
      return iso;
    }
  }
  return obtenerFechaLocalISO(0);
}

export function formatearFechaAmigable(fechaISO: string): string {
  const hoy = obtenerFechaLocalISO(0);
  const manana = obtenerFechaLocalISO(1);
  const dia = obtenerDiaSemanaDesdeISO(fechaISO);
  const [, mm, dd] = fechaISO.split('-');
  const meses = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const mesNombre = meses[Number(mm) - 1] || '';
  const fechaTexto = `${Number(dd)} de ${mesNombre}`;
  if (fechaISO === hoy) return `Hoy · ${dia} ${fechaTexto}`;
  if (fechaISO === manana) return `Mañana · ${dia} ${fechaTexto}`;
  return `${dia} ${fechaTexto}`;
}

export function formatearHora12(hora24: string): string {
  const [hhStr, mmStr] = hora24.split(':');
  const hh = Number(hhStr);
  const mm = Number(mmStr || '0');
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return hora24;
  const sufijo = hh >= 12 ? 'p. m.' : 'a. m.';
  const hora12 = hh % 12 === 0 ? 12 : hh % 12;
  const mins = String(mm).padStart(2, '0');
  return `${hora12}:${mins} ${sufijo}`;
}

export function formatearHoraCompacta12(hora24: string): string {
  const [hhStr, mmStr] = hora24.split(':');
  const hh = Number(hhStr);
  const mm = Number(mmStr || '0');
  if (!Number.isFinite(hh)) return hora24;
  const sufijo = hh >= 12 ? 'pm' : 'am';
  const hora12 = hh % 12 === 0 ? 12 : hh % 12;
  if (mm === 0) return `${hora12} ${sufijo}`;
  return `${hora12}:${String(mm).padStart(2, '0')} ${sufijo}`;
}

export function formatearRango12(horaInicio: string, horaFin: string): string {
  return `${formatearHora12(horaInicio)} – ${formatearHora12(horaFin)}`;
}

export function obtenerFranjaDia(hora24: string): FranjaDia {
  const hh = Number(hora24.split(':')[0]);
  if (hh < 12) return 'Mañana';
  if (hh < 18) return 'Tarde';
  return 'Noche';
}

export function agruparPorFranja(horarios: Horario[]): Array<{ franja: FranjaDia; items: Horario[] }> {
  const grupos: Record<FranjaDia, Horario[]> = {
    Mañana: [],
    Tarde: [],
    Noche: [],
  };
  const ordenados = [...horarios].sort((a, b) => a.horaInicio.localeCompare(b.horaInicio));
  for (const h of ordenados) {
    grupos[obtenerFranjaDia(h.horaInicio)].push(h);
  }
  return (['Mañana', 'Tarde', 'Noche'] as FranjaDia[])
    .filter((f) => grupos[f].length > 0)
    .map((franja) => ({ franja, items: grupos[franja] }));
}

export function generarOpcionesHora(desde = 5, hasta = 23): Array<{ valor: string; etiqueta: string }> {
  const opciones: Array<{ valor: string; etiqueta: string }> = [];
  for (let h = desde; h <= hasta; h += 1) {
    const valor = `${String(h).padStart(2, '0')}:00`;
    opciones.push({ valor, etiqueta: formatearHora12(valor) });
  }
  return opciones;
}

export function generarBloquesPorHora(
  horaApertura: string,
  horaCierre: string,
): Array<{ horaInicio: string; horaFin: string }> {
  const hIni = Number(horaApertura.split(':')[0]);
  const hFin = Number(horaCierre.split(':')[0]);
  if (!Number.isFinite(hIni) || !Number.isFinite(hFin) || hIni >= hFin) {
    return [];
  }
  const bloques: Array<{ horaInicio: string; horaFin: string }> = [];
  for (let h = hIni; h < hFin; h += 1) {
    bloques.push({
      horaInicio: `${String(h).padStart(2, '0')}:00`,
      horaFin: `${String(h + 1).padStart(2, '0')}:00`,
    });
  }
  return bloques;
}

export function obtenerResumenJornada(horarios: Horario[]): string | null {
  const activos = horarios.filter((h) => h.disponible);
  if (activos.length === 0) return null;
  const ordenados = [...activos].sort((a, b) => a.horaInicio.localeCompare(b.horaInicio));
  const inicio = ordenados[0].horaInicio;
  const fin = ordenados[ordenados.length - 1].horaFin;
  return `${formatearHora12(inicio)} – ${formatearHora12(fin)}`;
}
