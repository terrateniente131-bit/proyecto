import { useMemo, useState } from 'react';
import { CalendarRange, Clock, Plus, Trash2 } from 'lucide-react';
import { Horario, type EntityId } from '../models/index.ts';
import {
  DIAS_CORTOS,
  DIAS_SEMANA_ORDEN,
  formatearHora12,
  formatearHoraCompacta12,
  formatearRango12,
  generarOpcionesHora,
} from '../utils/horarios.ts';

interface HorarioSemanalEditorProps {
  canchaId: EntityId;
  horarios: Horario[];
  onAgregarTurnoUnico: (payload: {
    canchaId: EntityId;
    diaSemana: string;
    horaInicio: string;
    horaFin: string;
  }) => Promise<void>;
  onAgregarJornadaLote: (payload: {
    canchaId: EntityId;
    dias: string[];
    horaApertura: string;
    horaCierre: string;
  }) => Promise<{ agregados: number; reactivados: number } | void>;
  onAlternarHorario: (horario: Horario) => Promise<void>;
  onEliminarHorario: (horarioId: EntityId) => Promise<void>;
}

const OPCIONES_HORAS = generarOpcionesHora(5, 23);

const HORAS_JORNADA_COMPLETA = Array.from({ length: 17 }, (_, idx) => {
  const h = idx + 6; // 06:00 a 22:00-23:00
  return {
    horaInicio: `${String(h).padStart(2, '0')}:00`,
    horaFin: `${String(h + 1).padStart(2, '0')}:00`,
  };
});

export function HorarioSemanalEditor({
  canchaId,
  horarios,
  onAgregarTurnoUnico,
  onAgregarJornadaLote,
  onAlternarHorario,
  onEliminarHorario,
}: HorarioSemanalEditorProps) {
  const [modoEditor, setModoEditor] = useState<'ninguno' | 'jornada' | 'puntual'>('ninguno');
  const [mostrarGrillaCompleta, setMostrarGrillaCompleta] = useState(false);

  // Generador rápido por rango horario (ej. Lunes de 7:00 a. m. a 8:00 p. m.)
  const [diasLote, setDiasLote] = useState<string[]>(['Lunes']);
  const [horaApertura, setHoraApertura] = useState('07:00');
  const [horaCierre, setHoraCierre] = useState('20:00');
  const [guardandoLote, setGuardandoLote] = useState(false);

  // Turno puntual
  const [diaPuntual, setDiaPuntual] = useState('Lunes');
  const [horaInicioPuntual, setHoraInicioPuntual] = useState('17:00');
  const [horaFinPuntual, setHoraFinPuntual] = useState('18:00');
  const [guardandoPuntual, setGuardandoPuntual] = useState(false);

  const [mensajeLocal, setMensajeLocal] = useState('');
  const [errorLocal, setErrorLocal] = useState('');
  const [ocupadoId, setOcupadoId] = useState<string | null>(null);

  const horariosTodosLosDias = useMemo(
    () =>
      horarios
        .filter((h) => h.diaSemana === 'Todos los días')
        .sort((a, b) => a.horaInicio.localeCompare(b.horaInicio)),
    [horarios],
  );

  const filasHorarias = useMemo(() => {
    const mapa = new Map<string, { horaInicio: string; horaFin: string }>();
    if (mostrarGrillaCompleta) {
      for (const b of HORAS_JORNADA_COMPLETA) {
        mapa.set(`${b.horaInicio}-${b.horaFin}`, b);
      }
    }
    for (const h of horarios) {
      mapa.set(`${h.horaInicio}-${h.horaFin}`, {
        horaInicio: h.horaInicio,
        horaFin: h.horaFin,
      });
    }
    return Array.from(mapa.values()).sort(
      (a, b) =>
        a.horaInicio.localeCompare(b.horaInicio) || a.horaFin.localeCompare(b.horaFin),
    );
  }, [horarios, mostrarGrillaCompleta]);

  const horariosPorCelda = useMemo(() => {
    const mapa = new Map<string, Horario>();
    for (const h of horarios) {
      mapa.set(`${h.diaSemana}|${h.horaInicio}|${h.horaFin}`, h);
    }
    return mapa;
  }, [horarios]);

  const cantidadBloquesPreview = useMemo(() => {
    const ini = Number(horaApertura.split(':')[0]);
    const fin = Number(horaCierre.split(':')[0]);
    if (!Number.isFinite(ini) || !Number.isFinite(fin) || ini >= fin) return 0;
    return fin - ini;
  }, [horaApertura, horaCierre]);

  function toggleDiaLote(dia: string) {
    setErrorLocal('');
    setDiasLote((prev) => {
      if (dia === 'Todos los días') {
        return prev.includes('Todos los días') ? [] : ['Todos los días'];
      }
      const sinTodos = prev.filter((d) => d !== 'Todos los días');
      return sinTodos.includes(dia) ? sinTodos.filter((d) => d !== dia) : [...sinTodos, dia];
    });
  }

  async function manejarAplicarJornada() {
    setErrorLocal('');
    setMensajeLocal('');
    if (diasLote.length === 0) {
      setErrorLocal('Elige al menos un día para abrir la cancha.');
      return;
    }
    if (horaApertura >= horaCierre) {
      setErrorLocal('La hora de cierre debe ser posterior a la hora de apertura.');
      return;
    }
    setGuardandoLote(true);
    try {
      const res = await onAgregarJornadaLote({
        canchaId,
        dias: diasLote,
        horaApertura,
        horaCierre,
      });
      if (res) {
        const partes: string[] = [];
        if (res.agregados > 0) partes.push(`${res.agregados} turnos nuevos`);
        if (res.reactivados > 0) partes.push(`${res.reactivados} turnos reactivados`);
        setMensajeLocal(
          partes.length > 0
            ? `Horario actualizado: ${partes.join(' y ')} (${formatearHora12(horaApertura)} – ${formatearHora12(horaCierre)}).`
            : 'Todos los turnos de ese rango ya estaban habilitados.',
        );
      } else {
        setMensajeLocal('Horario semanal actualizado.');
      }
      setModoEditor('ninguno');
    } catch (err) {
      setErrorLocal(err instanceof Error ? err.message : 'No se pudo generar el horario.');
    } finally {
      setGuardandoLote(false);
    }
  }

  async function manejarGuardarTurnoPuntual() {
    setErrorLocal('');
    setMensajeLocal('');
    if (!horaInicioPuntual || !horaFinPuntual || horaInicioPuntual >= horaFinPuntual) {
      setErrorLocal('La hora de fin debe ser mayor a la hora de inicio.');
      return;
    }
    setGuardandoPuntual(true);
    try {
      await onAgregarTurnoUnico({
        canchaId,
        diaSemana: diaPuntual,
        horaInicio: horaInicioPuntual,
        horaFin: horaFinPuntual,
      });
      setMensajeLocal(
        `Turno agregado en ${diaPuntual}: ${formatearRango12(horaInicioPuntual, horaFinPuntual)}.`,
      );
      setModoEditor('ninguno');
    } catch (err) {
      setErrorLocal(err instanceof Error ? err.message : 'No se pudo agregar el turno.');
    } finally {
      setGuardandoPuntual(false);
    }
  }

  async function manejarAbrirCeldaDirecta(dia: string, horaInicio: string, horaFin: string) {
    const key = `add:${dia}|${horaInicio}|${horaFin}`;
    setErrorLocal('');
    setOcupadoId(key);
    try {
      await onAgregarTurnoUnico({
        canchaId,
        diaSemana: dia,
        horaInicio,
        horaFin,
      });
    } catch (err) {
      setErrorLocal(err instanceof Error ? err.message : 'No se pudo abrir esa hora.');
    } finally {
      setOcupadoId(null);
    }
  }

  async function manejarClickAlternar(horario: Horario) {
    const key = `tog:${horario.id}`;
    setErrorLocal('');
    setOcupadoId(key);
    try {
      await onAlternarHorario(horario);
    } catch (err) {
      setErrorLocal(err instanceof Error ? err.message : 'No se pudo actualizar el turno.');
    } finally {
      setOcupadoId(null);
    }
  }

  async function manejarClickEliminar(horarioId: EntityId) {
    const key = `del:${horarioId}`;
    setErrorLocal('');
    setOcupadoId(key);
    try {
      await onEliminarHorario(horarioId);
    } catch (err) {
      setErrorLocal(err instanceof Error ? err.message : 'No se pudo quitar el turno.');
    } finally {
      setOcupadoId(null);
    }
  }

  const totalActivos = horarios.filter((h) => h.disponible).length;

  return (
    <div className="border-t border-stone-200 pt-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
            <h4 className="font-display text-base font-bold text-stone-950">
              Horario Semanal del Grass
            </h4>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{totalActivos} bloques abiertos</span>
          </div>
          <p className="mt-0.5 text-xs text-stone-600">
            Toca cualquier bloque para cambiarlo entre Libre y Cerrado, o abre tu jornada por rango de horas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setMostrarGrillaCompleta((v) => !v)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              mostrarGrillaCompleta
                ? 'border-stone-900 bg-stone-900 text-white'
                : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
            }`}
          >
            {mostrarGrillaCompleta ? 'Ver solo horas creadas' : 'Ver grilla 6 am – 11 pm'}
          </button>

          <button
            type="button"
            onClick={() => setModoEditor((m) => (m === 'jornada' ? 'ninguno' : 'jornada'))}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              modoEditor === 'jornada'
                ? 'border-emerald-800 bg-emerald-800 text-white'
                : 'border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800'
            }`}
          >
            <CalendarRange className="h-3.5 w-3.5" />
            Abrir jornada por horas
          </button>

          <button
            type="button"
            onClick={() => setModoEditor((m) => (m === 'puntual' ? 'ninguno' : 'puntual'))}
            className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              modoEditor === 'puntual'
                ? 'border-stone-800 bg-stone-100 text-stone-950'
                : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
            }`}
          >
            <Plus className="h-3.5 w-3.5" />
            Turno puntual
          </button>
        </div>
      </div>

      {/* Leyenda visual */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-medium text-stone-700">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-3.5 w-3.5 rounded-[4px] bg-emerald-200" />
          Libre (toca para cerrar)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-3.5 w-3.5 rounded-[4px] bg-stone-200" />
          Cerrado (toca para abrir)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-3.5 w-3.5 rounded-[4px] border border-dashed border-stone-300 bg-white" />
          Sin crear (+ Abrir)
        </span>
      </div>

      {modoEditor === 'jornada' && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h5 className="text-sm font-bold text-stone-950">
                Configurar apertura y cierre automático por hora
              </h5>
              <p className="text-xs text-stone-600">
                Por ejemplo: Lunes abierto desde las 7:00 a. m. hasta las 8:00 p. m. creará cada bloque de 1 hora.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setModoEditor('ninguno')}
              className="text-xs font-semibold text-stone-500 hover:text-stone-800"
            >
              Cerrar
            </button>
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-stone-800">1. Elige los días</span>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setDiasLote(['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'])}
                  className="rounded-md border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-stone-700 hover:bg-stone-50"
                >
                  Lunes a Viernes
                </button>
                <button
                  type="button"
                  onClick={() => setDiasLote(['Sábado', 'Domingo'])}
                  className="rounded-md border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-stone-700 hover:bg-stone-50"
                >
                  Sábado y Domingo
                </button>
                <button
                  type="button"
                  onClick={() => setDiasLote([...DIAS_SEMANA_ORDEN])}
                  className="rounded-md border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-stone-700 hover:bg-stone-50"
                >
                  Toda la semana
                </button>
              </div>
            </div>

            <div className="mt-2 flex flex-wrap gap-1.5">
              {DIAS_SEMANA_ORDEN.map((dia) => {
                const activo = diasLote.includes(dia);
                return (
                  <button
                    key={dia}
                    type="button"
                    onClick={() => toggleDiaLote(dia)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      activo
                        ? 'border-emerald-700 bg-emerald-700 text-white'
                        : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
                    }`}
                  >
                    {dia}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => toggleDiaLote('Todos los días')}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  diasLote.includes('Todos los días')
                    ? 'border-stone-900 bg-stone-900 text-white'
                    : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
                }`}
              >
                Todos los días
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:items-end">
            <div>
              <label
                htmlFor={`apertura-${canchaId}`}
                className="block text-xs font-semibold text-stone-800"
              >
                2. Hora de apertura
              </label>
              <select
                id={`apertura-${canchaId}`}
                value={horaApertura}
                onChange={(e) => setHoraApertura(e.target.value)}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 font-mono text-xs font-semibold text-stone-900 focus:border-emerald-700 focus:outline-none"
              >
                {OPCIONES_HORAS.slice(0, -1).map((opt) => (
                  <option key={opt.valor} value={opt.valor}>
                    {opt.etiqueta}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor={`cierre-${canchaId}`}
                className="block text-xs font-semibold text-stone-800"
              >
                3. Hora de cierre
              </label>
              <select
                id={`cierre-${canchaId}`}
                value={horaCierre}
                onChange={(e) => setHoraCierre(e.target.value)}
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 font-mono text-xs font-semibold text-stone-900 focus:border-emerald-700 focus:outline-none"
              >
                {OPCIONES_HORAS.slice(1).map((opt) => (
                  <option key={opt.valor} value={opt.valor}>
                    {opt.etiqueta}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              disabled={guardandoLote || cantidadBloquesPreview <= 0 || diasLote.length === 0}
              onClick={manejarAplicarJornada}
              className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {guardandoLote
                ? 'Guardando turnos...'
                : `Crear ${cantidadBloquesPreview} bloques por hora`}
            </button>
          </div>
        </div>
      )}

      {modoEditor === 'puntual' && (
        <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-stone-900">
              Agregar un turno puntual personalizado
            </span>
            <button
              type="button"
              onClick={() => setModoEditor('ninguno')}
              className="text-xs font-semibold text-stone-500 hover:text-stone-800"
            >
              Cerrar
            </button>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-stone-600">Día</label>
              <select
                value={diaPuntual}
                onChange={(e) => setDiaPuntual(e.target.value)}
                className="mt-1 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-900"
              >
                {DIAS_SEMANA_ORDEN.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
                <option value="Todos los días">Todos los días</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-stone-600">Inicio</label>
              <input
                type="time"
                value={horaInicioPuntual}
                onChange={(e) => setHoraInicioPuntual(e.target.value)}
                className="mt-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-stone-600">Fin</label>
              <input
                type="time"
                value={horaFinPuntual}
                onChange={(e) => setHoraFinPuntual(e.target.value)}
                className="mt-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 font-mono text-xs"
              />
            </div>
            <button
              type="button"
              disabled={guardandoPuntual}
              onClick={manejarGuardarTurnoPuntual}
              className="rounded-lg bg-stone-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-stone-800 disabled:opacity-50"
            >
              {guardandoPuntual ? 'Agregando...' : 'Guardar turno'}
            </button>
          </div>
        </div>
      )}

      {errorLocal && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-700"
        >
          {errorLocal}
        </div>
      )}

      {mensajeLocal && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-900"
        >
          {mensajeLocal}
        </div>
      )}

      {horariosTodosLosDias.length > 0 && (
        <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3.5 space-y-2">
          <div className="text-xs">
            <span className="font-bold text-stone-900">Horario base (Todos los días)</span>
            <span className="ml-2 text-stone-500">
              Aplica a los 7 días salvo que edites una celda puntual en la matriz.
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {horariosTodosLosDias.map((h) => (
              <div
                key={h.id}
                className={`inline-flex items-center overflow-hidden rounded-lg border text-xs ${
                  h.disponible
                    ? 'border-emerald-200 bg-emerald-100/80 text-emerald-950'
                    : 'border-stone-200 bg-stone-200/80 text-stone-500'
                }`}
              >
                <button
                  type="button"
                  disabled={ocupadoId === `tog:${h.id}`}
                  onClick={() => manejarClickAlternar(h)}
                  className="flex items-center gap-2 px-2.5 py-1.5"
                >
                  <span className={`font-mono font-semibold tabular-nums ${!h.disponible ? 'line-through' : ''}`}>
                    {h.horaInicio}
                  </span>
                  <span className="font-semibold">{h.disponible ? 'Libre' : 'Cerrado'}</span>
                </button>
                <button
                  type="button"
                  disabled={ocupadoId === `del:${h.id}`}
                  title="Quitar del horario base"
                  onClick={() => manejarClickEliminar(h.id)}
                  className="border-l border-black/10 px-2 py-1.5 text-stone-500 hover:bg-red-100 hover:text-red-700"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {filasHorarias.length === 0 ? (
        <div className="rounded-xl border border-dashed border-stone-300 bg-stone-50 p-6 text-center space-y-3">
          <Clock className="mx-auto h-6 w-6 text-stone-400" />
          <div>
            <p className="text-sm font-semibold text-stone-800">
              Aún no hay turnos configurados en esta cancha
            </p>
            <p className="mt-0.5 text-xs text-stone-500">
              Usa «Abrir jornada por horas» para crear tus bloques de 7:00 a. m. a 8:00 p. m. en un clic.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => setModoEditor('jornada')}
              className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              Configurar de 7:00 a. m. a 8:00 p. m.
            </button>
            <button
              type="button"
              onClick={() => setMostrarGrillaCompleta(true)}
              className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100"
            >
              Abrir grilla 6 am – 11 pm
            </button>
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white p-2.5 sm:p-3">
          <table className="w-full min-w-[600px] border-separate border-spacing-1.5 text-center">
            <thead>
              <tr>
                <th className="sticky left-0 z-10 w-[76px] rounded-lg bg-stone-900 px-2 py-2.5 text-xs font-bold text-white">
                  Hora
                </th>
                {DIAS_SEMANA_ORDEN.map((dia) => (
                  <th
                    key={dia}
                    className="rounded-lg bg-stone-900 px-2 py-2.5 text-xs font-bold text-white"
                  >
                    {DIAS_CORTOS[dia]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filasHorarias.map((fila) => {
                const baseDiaria = horariosPorCelda.get(
                  `Todos los días|${fila.horaInicio}|${fila.horaFin}`,
                );
                return (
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

                    {DIAS_SEMANA_ORDEN.map((dia) => {
                      const especifico = horariosPorCelda.get(
                        `${dia}|${fila.horaInicio}|${fila.horaFin}`,
                      );
                      const horarioEfectivo = especifico ?? baseDiaria;

                      if (especifico) {
                        return (
                          <td key={dia} className="p-0">
                            <div
                              className={`flex items-center overflow-hidden rounded-lg transition-colors ${
                                especifico.disponible
                                  ? 'bg-emerald-100/90 text-emerald-950'
                                  : 'bg-stone-200/80 text-stone-500'
                              }`}
                            >
                              <button
                                type="button"
                                disabled={ocupadoId === `tog:${especifico.id}`}
                                onClick={() => manejarClickAlternar(especifico)}
                                title={`${dia} ${formatearRango12(fila.horaInicio, fila.horaFin)} · Toca para cambiar`}
                                className="flex-1 py-2.5 pl-2 pr-1 text-xs font-semibold hover:opacity-80"
                              >
                                {especifico.disponible ? 'Libre' : 'Cerrado'}
                              </button>
                              <button
                                type="button"
                                disabled={ocupadoId === `del:${especifico.id}`}
                                onClick={() => manejarClickEliminar(especifico.id)}
                                title="Eliminar turno"
                                className="px-1.5 py-2.5 text-xs text-stone-400 hover:bg-red-100 hover:text-red-700"
                              >
                                ×
                              </button>
                            </div>
                          </td>
                        );
                      }

                      if (horarioEfectivo) {
                        return (
                          <td key={dia} className="p-0">
                            <button
                              type="button"
                              disabled={ocupadoId === `add:${dia}|${fila.horaInicio}|${fila.horaFin}`}
                              onClick={() =>
                                manejarAbrirCeldaDirecta(dia, fila.horaInicio, fila.horaFin)
                              }
                              title="Cubierto por horario base. Toca para editar este día por separado."
                              className={`w-full rounded-lg py-2.5 px-1.5 text-xs font-semibold transition-colors ${
                                horarioEfectivo.disponible
                                  ? 'bg-emerald-100/70 text-emerald-900 hover:bg-emerald-200'
                                  : 'bg-stone-200/70 text-stone-500 hover:bg-stone-200'
                              }`}
                            >
                              {horarioEfectivo.disponible ? 'Libre' : 'Cerrado'}
                            </button>
                          </td>
                        );
                      }

                      return (
                        <td key={dia} className="p-0">
                          <button
                            type="button"
                            disabled={ocupadoId === `add:${dia}|${fila.horaInicio}|${fila.horaFin}`}
                            onClick={() =>
                              manejarAbrirCeldaDirecta(dia, fila.horaInicio, fila.horaFin)
                            }
                            title={`Abrir ${dia} ${formatearRango12(fila.horaInicio, fila.horaFin)}`}
                            className="w-full rounded-lg border border-dashed border-stone-200 bg-white px-1.5 py-2 text-xs font-medium text-stone-400 transition-colors hover:border-emerald-400 hover:bg-emerald-50/60 hover:text-emerald-800"
                          >
                            + Abrir
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
