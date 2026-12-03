import { useMemo } from 'react';
import { Horario, type EntityId } from '../models/index.ts';
import {
  DIAS_CORTOS,
  DIAS_SEMANA_ORDEN,
  formatearHoraCompacta12,
  formatearRango12,
  obtenerDiaSemanaDesdeISO,
  obtenerFechaLocalISO,
  obtenerProximaFechaParaDia,
} from '../utils/horarios.ts';

export interface SlotSeleccionado {
  fecha: string;
  diaNombre: string;
  horario: Horario;
}

interface HorarioClienteSelectorProps {
  fechaReferencia: string;
  horariosSemana: Horario[];
  ocupadosSemana: Array<{ fecha: string; horarioId: EntityId }>;
  seleccionados: SlotSeleccionado[];
  cargando: boolean;
  onToggleSeleccion: (slot: SlotSeleccionado) => void;
}

function obtenerFechaColumnaSemana(diaNombre: string, fechaReferencia: string): {
  fechaISO: string;
  etiquetaFecha: string;
} {
  // Si fechaReferencia ya cae en ese día de la semana, usar esa fecha exacta;
  // si no, usar la próxima ocurrencia dentro de los próximos 7 días desde hoy.
  const fechaISO =
    obtenerDiaSemanaDesdeISO(fechaReferencia) === diaNombre
      ? fechaReferencia
      : obtenerProximaFechaParaDia(diaNombre);

  const hoy = obtenerFechaLocalISO(0);
  const manana = obtenerFechaLocalISO(1);
  if (fechaISO === hoy) return { fechaISO, etiquetaFecha: 'Hoy' };
  if (fechaISO === manana) return { fechaISO, etiquetaFecha: 'Mañ.' };

  const [, mm, dd] = fechaISO.split('-');
  const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  return {
    fechaISO,
    etiquetaFecha: `${Number(dd)} ${meses[Number(mm) - 1] || ''}`,
  };
}

export function HorarioClienteSelector({
  fechaReferencia,
  horariosSemana,
  ocupadosSemana,
  seleccionados,
  cargando,
  onToggleSeleccion,
}: HorarioClienteSelectorProps) {
  const filasHorarias = useMemo(() => {
    const mapa = new Map<string, { horaInicio: string; horaFin: string }>();
    for (const h of horariosSemana) {
      mapa.set(`${h.horaInicio}-${h.horaFin}`, {
        horaInicio: h.horaInicio,
        horaFin: h.horaFin,
      });
    }
    return Array.from(mapa.values()).sort(
      (a, b) =>
        a.horaInicio.localeCompare(b.horaInicio) || a.horaFin.localeCompare(b.horaFin),
    );
  }, [horariosSemana]);

  const mapaHorarios = useMemo(() => {
    const mapa = new Map<string, Horario>();
    for (const h of horariosSemana) {
      mapa.set(`${h.diaSemana}|${h.horaInicio}|${h.horaFin}`, h);
    }
    return mapa;
  }, [horariosSemana]);

  const ocupadosSet = useMemo(() => {
    const set = new Set<string>();
    for (const item of ocupadosSemana) {
      set.add(`${item.fecha}|${item.horarioId}`);
    }
    return set;
  }, [ocupadosSemana]);

  const seleccionadosSet = useMemo(() => {
    const set = new Set<string>();
    for (const s of seleccionados) {
      set.add(`${s.fecha}|${s.horario.id}`);
    }
    return set;
  }, [seleccionados]);

  const columnas = useMemo(
    () =>
      DIAS_SEMANA_ORDEN.map((dia) => ({
        dia,
        corto: DIAS_CORTOS[dia],
        ...obtenerFechaColumnaSemana(dia, fechaReferencia),
      })),
    [fechaReferencia],
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-stone-700">
          Toca las horas libres que quieres reservar.
        </p>
        {cargando && (
          <span className="text-xs text-stone-500">Actualizando disponibilidad...</span>
        )}
      </div>

      {/* Leyenda limpia idéntica al cuadro horario */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-medium text-stone-700">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-3.5 w-3.5 rounded-[4px] bg-emerald-200" />
          Libre
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-3.5 w-3.5 rounded-[4px] bg-amber-300" />
          Reservado
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-3.5 w-3.5 rounded-[4px] bg-stone-200" />
          Cerrado
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-3.5 w-3.5 rounded-[4px] bg-emerald-700" />
          Tu selección
        </span>
      </div>

      {filasHorarias.length === 0 ? (
        <div className="rounded-xl border border-stone-200 bg-stone-50 p-6 text-center text-sm text-stone-600">
          El dueño aún no ha configurado horarios para esta cancha.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white p-2.5 sm:p-3">
          <table className="w-full min-w-[560px] border-separate border-spacing-1.5 text-center">
            <thead>
              <tr>
                <th className="sticky left-0 z-10 w-[76px] rounded-lg bg-stone-900 px-2 py-2.5 text-xs font-bold text-white">
                  Hora
                </th>
                {columnas.map((col) => (
                  <th
                    key={col.dia}
                    className="rounded-lg bg-stone-900 px-1.5 py-2 text-xs font-bold text-white"
                  >
                    <div className="leading-tight">{col.corto}</div>
                    <div className="mt-0.5 font-mono text-[10px] font-normal text-stone-300 tabular-nums">
                      {col.etiquetaFecha}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {filasHorarias.map((fila) => (
                <tr key={`${fila.horaInicio}-${fila.horaFin}`}>
                  <td
                    title={formatearRango12(fila.horaInicio, fila.horaFin)}
                    className="sticky left-0 z-10 bg-white px-1.5 py-1 text-center font-mono text-xs font-bold text-stone-800 tabular-nums"
                  >
                    <div>{fila.horaInicio}</div>
                    <div className="font-sans text-[10px] font-normal text-stone-400">
                      {formatearHoraCompacta12(fila.horaInicio)}
                    </div>
                  </td>

                  {columnas.map((col) => {
                    const horario =
                      mapaHorarios.get(`${col.dia}|${fila.horaInicio}|${fila.horaFin}`) ??
                      mapaHorarios.get(`Todos los días|${fila.horaInicio}|${fila.horaFin}`);

                    if (!horario || !horario.disponible) {
                      return (
                        <td key={col.dia} className="p-0">
                          <button
                            type="button"
                            disabled
                            title={`${col.dia} ${formatearRango12(fila.horaInicio, fila.horaFin)} · Cerrado`}
                            className="w-full cursor-not-allowed rounded-lg bg-stone-200/80 px-1.5 py-2.5 text-xs font-medium text-stone-500"
                          >
                            Cerrado
                          </button>
                        </td>
                      );
                    }

                    const reservado =
                      ocupadosSet.has(`${col.fechaISO}|${horario.id}`) ||
                      (col.fechaISO === fechaReferencia && horario.ocupadoEnFecha);

                    if (reservado) {
                      return (
                        <td key={col.dia} className="p-0">
                          <button
                            type="button"
                            disabled
                            title={`${col.dia} ${col.etiquetaFecha} · ${formatearRango12(fila.horaInicio, fila.horaFin)} · Ya reservado`}
                            className="w-full cursor-not-allowed rounded-lg bg-amber-100 px-1.5 py-2.5 text-xs font-semibold text-amber-900"
                          >
                            Reservado
                          </button>
                        </td>
                      );
                    }

                    const seleccionado = seleccionadosSet.has(`${col.fechaISO}|${horario.id}`);

                    return (
                      <td key={col.dia} className="p-0">
                        <button
                          type="button"
                          onClick={() =>
                            onToggleSeleccion({
                              fecha: col.fechaISO,
                              diaNombre: col.dia,
                              horario,
                            })
                          }
                          title={`${col.dia} ${col.etiquetaFecha} · ${formatearRango12(fila.horaInicio, fila.horaFin)}`}
                          className={`w-full rounded-lg px-1.5 py-2.5 text-xs font-semibold transition-colors ${
                            seleccionado
                              ? 'bg-emerald-700 text-white shadow-xs'
                              : 'bg-emerald-100/90 text-emerald-950 hover:bg-emerald-200'
                          }`}
                        >
                          {seleccionado ? 'Elegido' : 'Libre'}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
