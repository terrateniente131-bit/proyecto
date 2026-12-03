import { useEffect, useState, type FormEvent } from 'react';
import { Calendar, CheckCircle2, Clock, MapPin, X } from 'lucide-react';
import { motion } from 'motion/react';
import {
  Cancha,
  Horario,
  Reserva,
  type EntityId,
  type MetodoPago,
  type UsuarioConcreto,
} from '../models/index.ts';
import { crearReserva, obtenerDisponibilidadCancha } from '../services/api.ts';
import {
  crearReservaCloud,
  obtenerDisponibilidadCanchaCloud,
} from '../services/firebaseApi.ts';

interface ReservaModalProps {
  canchaInicial: Cancha | null;
  fechaInicial?: string;
  horarioPreseleccionadoId?: EntityId | null;
  refreshSignal?: number;
  usuario: UsuarioConcreto | null;
  authToken?: string | null;
  onCerrar: () => void;
  onRequiereLogin: () => void;
  onReservaExitosa: (mensaje?: string) => void;
}

const METODOS_PAGO: Array<{ id: MetodoPago; detalle: string }> = [
  { id: 'Yape', detalle: 'Al instante' },
  { id: 'Plin', detalle: 'Al instante' },
  { id: 'Tarjeta', detalle: 'Débito / crédito' },
  { id: 'Efectivo', detalle: 'Pagas al llegar' },
];

export function ReservaModal({
  canchaInicial,
  fechaInicial,
  horarioPreseleccionadoId,
  refreshSignal = 0,
  usuario,
  authToken = null,
  onCerrar,
  onRequiereLogin,
  onReservaExitosa,
}: ReservaModalProps) {
  const hoy = new Date().toISOString().slice(0, 10);
  const [fecha, setFecha] = useState(fechaInicial || hoy);
  const [canchaDetalle, setCanchaDetalle] = useState<Cancha | null>(canchaInicial);
  const [horarioSeleccionado, setHorarioSeleccionado] = useState<Horario | null>(null);
  const [metodoPago, setMetodoPago] = useState<MetodoPago>('Yape');
  const [referencia, setReferencia] = useState('');
  const [cargandoHorarios, setCargandoHorarios] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [reservaConfirmada, setReservaConfirmada] = useState<Reserva | null>(null);
  const [imagenFallida, setImagenFallida] = useState(false);

  useEffect(() => {
    if (!canchaInicial) return;
    setFecha(fechaInicial || hoy);
    setCanchaDetalle(canchaInicial);
    setHorarioSeleccionado(null);
    setReservaConfirmada(null);
    setError('');
    setImagenFallida(false);
  }, [canchaInicial, fechaInicial, hoy]);

  useEffect(() => {
    if (!canchaInicial) return;
    let cancelado = false;
    setCargandoHorarios(true);
    setError('');
    const consulta =
      typeof canchaInicial.id === 'number'
        ? obtenerDisponibilidadCancha(canchaInicial.id, fecha)
        : obtenerDisponibilidadCanchaCloud(String(canchaInicial.id), fecha);

    consulta
      .then((res) => {
        if (!cancelado) {
          setCanchaDetalle(res.cancha);
          setHorarioSeleccionado((actual) => {
            if (actual) {
              const actualizado = res.cancha.horarios.find(
                (h) => h.id === actual.id && h.estaDisponible(),
              );
              if (actualizado) return actualizado;
            }
            if (horarioPreseleccionadoId && fecha === (fechaInicial || hoy)) {
              const pre = res.cancha.horarios.find(
                (h) => h.id === horarioPreseleccionadoId && h.estaDisponible(),
              );
              return pre || null;
            }
            return null;
          });
        }
      })
      .catch((err) => {
        if (!cancelado) {
          setError(err instanceof Error ? err.message : 'No se pudo consultar la disponibilidad.');
        }
      })
      .finally(() => {
        if (!cancelado) setCargandoHorarios(false);
      });

    return () => {
      cancelado = true;
    };
  }, [canchaInicial, fecha, fechaInicial, horarioPreseleccionadoId, hoy, refreshSignal]);

  if (!canchaInicial || !canchaDetalle) return null;

  async function manejarConfirmar(e: FormEvent) {
    e.preventDefault();
    if (!canchaDetalle) return;
    if (!usuario) {
      onRequiereLogin();
      return;
    }
    if (!horarioSeleccionado) {
      setError('Elige un horario disponible para separar la cancha.');
      return;
    }

    setEnviando(true);
    setError('');
    try {
      let nueva: Reserva;
      if (authToken && typeof usuario.id === 'number') {
        if (typeof canchaDetalle.id !== 'number' || typeof horarioSeleccionado.id !== 'number') {
          throw new Error(
            'Esta cancha aún se está sincronizando con tu sesión. Ciérrala y vuelve a abrirla.',
          );
        }
        nueva = await crearReserva(authToken, {
          canchaId: canchaDetalle.id,
          horarioId: horarioSeleccionado.id,
          fecha,
          metodoPago,
          referencia,
        });
      } else {
        nueva = await crearReservaCloud(usuario, {
          cancha: canchaDetalle,
          horario: horarioSeleccionado,
          fecha,
          metodoPago,
          referencia,
        });
      }
      setReservaConfirmada(nueva);
      onReservaExitosa(`Reserva ${nueva.codigoReserva} registrada en ${canchaDetalle.nombre}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo registrar la reserva.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-reserva-titulo"
    >
      <motion.div
        initial={{ opacity: 0, y: 12, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-stone-200 bg-white shadow-2xl"
      >
        <div className="relative h-48 w-full overflow-hidden bg-stone-900">
          {!imagenFallida && canchaDetalle.imagenUrl ? (
            <img
              src={canchaDetalle.imagenUrl}
              alt={canchaDetalle.nombre}
              referrerPolicy="no-referrer"
              onError={() => setImagenFallida(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-emerald-900 to-stone-900 text-emerald-100">
              <span className="font-display text-lg font-semibold">{canchaDetalle.nombre}</span>
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent" />
          <button
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar ventana"
            className="absolute right-4 top-4 rounded-lg bg-white/95 p-2 text-stone-800 transition-colors hover:bg-white"
          >
            <X className="h-5 w-5" />
          </button>
          <div className="absolute bottom-4 left-6 right-6 text-white">
            <p className="text-xs font-medium text-emerald-200">
              {canchaDetalle.ciudad} · {canchaDetalle.distrito} · {canchaDetalle.tipoFutbol}
            </p>
            <h2 id="modal-reserva-titulo" className="mt-1 font-display text-2xl font-bold">
              {canchaDetalle.nombre}
            </h2>
          </div>
        </div>

        <div className="p-6">
          {reservaConfirmada ? (
            <div className="space-y-5">
              <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-700" />
                <div>
                  <h3 className="font-display text-lg font-bold text-emerald-950">
                    ¡Listo, cancha separada!
                  </h3>
                  <p className="mt-1 text-sm text-emerald-900">
                    Muestra este código en la entrada del complejo antes de empezar el partido.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 rounded-xl border border-stone-200 bg-stone-50 p-4 text-sm">
                <div>
                  <span className="text-xs text-stone-500">Código de Reserva</span>
                  <p className="mt-0.5 font-mono text-base font-bold text-stone-950 tabular-nums">
                    {reservaConfirmada.codigoReserva}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-stone-500">Estado</span>
                  <p className="mt-0.5 font-semibold text-emerald-700 capitalize">
                    {reservaConfirmada.estado}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-stone-500">Fecha y Hora</span>
                  <p className="mt-0.5 font-mono font-medium text-stone-900 tabular-nums">
                    {reservaConfirmada.fecha} · {reservaConfirmada.horaInicio} -{' '}
                    {reservaConfirmada.horaFin}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-stone-500">Pago ({reservaConfirmada.pago?.metodo})</span>
                  <p className="mt-0.5 font-mono font-semibold text-stone-900 tabular-nums">
                    S/ {reservaConfirmada.montoTotal.toFixed(2)} ·{' '}
                    <span className="font-sans capitalize">{reservaConfirmada.pago?.estado}</span>
                  </p>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={onCerrar}
                  className="rounded-lg bg-stone-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-stone-800"
                >
                  Volver a las canchas
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={manejarConfirmar} className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 pb-4 text-sm">
                <div className="flex items-center gap-2 text-stone-600">
                  <MapPin className="h-4 w-4 text-stone-400" />
                  <span>{canchaDetalle.direccion}</span>
                </div>
                <div className="font-mono text-lg font-bold text-stone-950 tabular-nums">
                  S/ {canchaDetalle.precioHora.toFixed(2)}{' '}
                  <span className="font-sans text-xs font-normal text-stone-500">/ hora</span>
                </div>
              </div>

              <p className="text-sm leading-relaxed text-stone-600">{canchaDetalle.descripcion}</p>

              <div>
                <label
                  htmlFor="reserva-fecha"
                  className="flex items-center gap-2 text-xs font-semibold text-stone-700"
                >
                  <Calendar className="h-4 w-4 text-emerald-700" />
                  ¿Qué día juegan?
                </label>
                <input
                  id="reserva-fecha"
                  type="date"
                  min={hoy}
                  value={fecha}
                  onChange={(e) => setFecha(e.target.value)}
                  className="mt-2 w-full max-w-xs rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm text-stone-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-xs font-semibold text-stone-700">
                    <Clock className="h-4 w-4 text-emerald-700" />
                    Escoge tu hora
                  </span>
                  {cargandoHorarios && (
                    <span className="text-xs text-stone-500">Revisando horarios...</span>
                  )}
                </div>

                {canchaDetalle.horarios.length === 0 ? (
                  <p className="mt-2 text-sm text-stone-500">
                    El dueño aún no ha cargado horarios para esta cancha.
                  </p>
                ) : (
                  <div className="mt-2 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {canchaDetalle.horarios.map((horario) => {
                      const disponible = horario.estaDisponible();
                      const seleccionado = horarioSeleccionado?.id === horario.id;
                      return (
                        <button
                          key={horario.id}
                          type="button"
                          disabled={!disponible}
                          onClick={() => setHorarioSeleccionado(horario)}
                          className={`flex flex-col items-start rounded-lg border px-3 py-2.5 text-left transition-colors ${
                            !disponible
                              ? 'cursor-not-allowed border-stone-200 bg-stone-100 text-stone-400'
                              : seleccionado
                                ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
                                : 'border-stone-200 bg-white text-stone-800 hover:border-emerald-600'
                          }`}
                        >
                          <span className="font-mono text-sm font-semibold tabular-nums">
                            {horario.getRangoTexto()}
                          </span>
                          <span className="mt-0.5 text-xs">
                            {!horario.disponible
                              ? 'Cerrado'
                              : horario.ocupadoEnFecha
                                ? 'Ya reservado'
                                : seleccionado
                                  ? 'Elegido'
                                  : 'Libre'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <span className="block text-xs font-semibold text-stone-700">
                  ¿Cómo prefieres pagar?
                </span>
                <div className="mt-2 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {METODOS_PAGO.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMetodoPago(m.id)}
                      className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                        metodoPago === m.id
                          ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
                          : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300'
                      }`}
                    >
                      <div className="text-sm font-semibold">{m.id}</div>
                      <div className="text-[11px] text-stone-500">{m.detalle}</div>
                    </button>
                  ))}
                </div>

                {metodoPago !== 'Efectivo' && (
                  <div className="mt-3">
                    <label
                      htmlFor="reserva-ref"
                      className="block text-xs font-medium text-stone-600"
                    >
                      Código de operación (si ya realizaste el envío, opcional)
                    </label>
                    <input
                      id="reserva-ref"
                      type="text"
                      value={referencia}
                      onChange={(e) => setReferencia(e.target.value)}
                      placeholder="Ej. 00459182"
                      className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm text-stone-900 focus:border-emerald-700 focus:outline-none"
                    />
                  </div>
                )}
              </div>

              {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {error}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-stone-200 pt-4">
                <div>
                  <span className="block text-xs text-stone-500">Total por 1 hora</span>
                  <span className="font-mono text-xl font-bold text-stone-950 tabular-nums">
                    S/ {canchaDetalle.precioHora.toFixed(2)}
                  </span>
                </div>

                {usuario ? (
                  <button
                    type="submit"
                    disabled={enviando || !horarioSeleccionado}
                    className="rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-50"
                  >
                    {enviando ? 'Separando...' : 'Separar Cancha'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onRequiereLogin}
                    className="rounded-lg bg-stone-900 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-stone-800"
                  >
                    Entrar para Reservar
                  </button>
                )}
              </div>
            </form>
          )}
        </div>
      </motion.div>
    </div>
  );
}
