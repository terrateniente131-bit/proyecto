import { useState } from 'react';
import { Calendar, Clock } from 'lucide-react';
import { Reserva, type EntityId, type UsuarioConcreto } from '../models/index.ts';

interface MisReservasViewProps {
  usuario: UsuarioConcreto | null;
  reservas: Reserva[];
  cargando: boolean;
  onAbrirAuth: () => void;
  onIrAExplorar: () => void;
  onCancelarReserva: (reserva: Reserva) => Promise<void>;
}

const ETIQUETA_ESTADO: Record<string, { texto: string; clase: string }> = {
  confirmada: { texto: 'Confirmada', clase: 'text-emerald-700 font-semibold' },
  pendiente: { texto: 'Pendiente de pago', clase: 'text-amber-700 font-semibold' },
  completada: { texto: 'Completada', clase: 'text-slate-700 font-semibold' },
  cancelada: { texto: 'Cancelada', clase: 'text-red-700 font-semibold' },
};

export function MisReservasView({
  usuario,
  reservas,
  cargando,
  onAbrirAuth,
  onIrAExplorar,
  onCancelarReserva,
}: MisReservasViewProps) {
  const [filtroEstado, setFiltroEstado] = useState<'todas' | 'confirmada' | 'pendiente' | 'cancelada'>('todas');
  const [confirmandoId, setConfirmandoId] = useState<EntityId | null>(null);
  const [procesandoId, setProcesandoId] = useState<EntityId | null>(null);

  if (!usuario) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <h1 className="font-display text-2xl font-bold text-slate-950">Mis Reservas</h1>
          <p className="mt-2 text-sm text-slate-600">
            Inicia sesión con tu cuenta para consultar tus reservas, códigos de acceso y estado de pago.
          </p>
          <button
            type="button"
            onClick={onAbrirAuth}
            className="mt-6 rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
          >
            Iniciar Sesión o Registrarse
          </button>
        </div>
      </div>
    );
  }

  const reservasFiltradas =
    filtroEstado === 'todas' ? reservas : reservas.filter((r) => r.estado === filtroEstado);

  async function confirmarCancelacion(reserva: Reserva) {
    setProcesandoId(reserva.id);
    try {
      await onCancelarReserva(reserva);
      setConfirmandoId(null);
    } finally {
      setProcesandoId(null);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="font-display text-3xl font-bold text-slate-950">Mis Reservas</h1>
          <p className="mt-1 text-sm text-slate-600">
            Historial de reservas de {usuario.nombre} · {usuario.ciudad}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
          {(
            [
              { id: 'todas', label: 'Todas' },
              { id: 'confirmada', label: 'Confirmadas' },
              { id: 'pendiente', label: 'Pendientes' },
              { id: 'cancelada', label: 'Canceladas' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFiltroEstado(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                filtroEstado === tab.id
                  ? 'bg-white text-slate-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {cargando ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-20 animate-pulse rounded-xl border border-slate-200 bg-white" />
          ))}
        </div>
      ) : reservasFiltradas.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
          <h2 className="font-display text-lg font-bold text-slate-900">
            No tienes reservas registradas en esta categoría
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Explora los campos disponibles en Ayacucho y elige el horario que prefieras.
          </p>
          <button
            type="button"
            onClick={onIrAExplorar}
            className="mt-5 rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
          >
            Explorar Canchas
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="px-4 py-3">Código</th>
                <th className="px-4 py-3">Cancha</th>
                <th className="px-4 py-3">Fecha y Horario</th>
                <th className="px-4 py-3">Pago</th>
                <th className="px-4 py-3 text-right">Monto</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reservasFiltradas.map((reserva) => {
                const infoEstado = ETIQUETA_ESTADO[reserva.estado] || {
                  texto: reserva.estado,
                  clase: 'text-slate-700',
                };
                return (
                  <tr key={reserva.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3.5 font-mono text-xs font-semibold text-slate-900 tabular-nums">
                      {reserva.codigoReserva}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-slate-900">{reserva.canchaNombre}</div>
                      <div className="text-xs text-slate-500">
                        {reserva.canchaCiudad} · {reserva.canchaDistrito}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-1.5 font-mono text-xs text-slate-800 tabular-nums">
                        <Calendar className="h-3.5 w-3.5 text-slate-400" />
                        {reserva.fecha}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 font-mono text-xs text-slate-500 tabular-nums">
                        <Clock className="h-3.5 w-3.5 text-slate-400" />
                        {reserva.horaInicio} - {reserva.horaFin}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-700">
                      <div className="font-medium">{reserva.pago?.metodo || 'N/A'}</div>
                      <div className="font-mono text-slate-500 capitalize">
                        {reserva.pago?.estado || 'pendiente'}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono font-semibold text-slate-950 tabular-nums">
                      S/ {reserva.montoTotal.toFixed(2)}
                    </td>
                    <td className={`px-4 py-3.5 text-xs ${infoEstado.clase}`}>
                      {infoEstado.texto}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      {reserva.puedeCancelarse() ? (
                        confirmandoId === reserva.id ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={procesandoId === reserva.id}
                              onClick={() => confirmarCancelacion(reserva)}
                              className="rounded-md bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700"
                            >
                              Sí, cancelar
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmandoId(null)}
                              className="rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmandoId(reserva.id)}
                            className="rounded-md border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700 hover:border-red-300 hover:text-red-700"
                          >
                            Cancelar
                          </button>
                        )
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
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
