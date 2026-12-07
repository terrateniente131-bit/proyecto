import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Check, CheckCircle2, Copy, MapPin, Maximize2, Minimize2, QrCode, X } from 'lucide-react';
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
import {
  formatearFechaAmigable,
  formatearRango12,
  obtenerDiaSemanaDesdeISO,
  obtenerFechaLocalISO,
} from '../utils/horarios.ts';
import {
  HorarioClienteSelector,
  type SlotSeleccionado,
} from './HorarioClienteSelector.tsx';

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

// Los métodos disponibles se calculan dinámicamente según lo que configuró el dueño en la cancha.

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
  const hoy = useMemo(() => obtenerFechaLocalISO(0), []);
  const fechaBase = fechaInicial || hoy;
  const [canchaDetalle, setCanchaDetalle] = useState<Cancha | null>(canchaInicial);
  const [horariosSemana, setHorariosSemana] = useState<Horario[]>([]);
  const [ocupadosSemana, setOcupadosSemana] = useState<
    Array<{ fecha: string; horarioId: EntityId }>
  >([]);
  const [seleccionados, setSeleccionados] = useState<SlotSeleccionado[]>([]);
  const [metodoPago, setMetodoPago] = useState<MetodoPago>('Yape');
  const [referencia, setReferencia] = useState('');
  const [cargandoHorarios, setCargandoHorarios] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [reservasConfirmadas, setReservasConfirmadas] = useState<Reserva[]>([]);
  const [imagenFallida, setImagenFallida] = useState(false);
  const [qrFallido, setQrFallido] = useState(false);
  const [ampliarQr, setAmpliarQr] = useState(false);
  const [copiadoCampo, setCopiadoCampo] = useState('');

  const metodosDisponibles = useMemo(() => {
    if (!canchaDetalle) return [];
    const lista: Array<{ id: MetodoPago; titulo: string; detalle: string }> = [];
    if (canchaDetalle.aceptaMetodo('Yape')) {
      lista.push({
        id: 'Yape',
        titulo: 'Yape',
        detalle: canchaDetalle.pagoYape || 'Pago con QR',
      });
    }
    if (canchaDetalle.aceptaMetodo('Plin')) {
      lista.push({
        id: 'Plin',
        titulo: 'Plin',
        detalle: canchaDetalle.pagoPlin || 'Pago con QR',
      });
    }
    if (canchaDetalle.aceptaMetodo('Tarjeta')) {
      lista.push({
        id: 'Tarjeta',
        titulo: 'Transferencia / Tarjeta',
        detalle: 'Cuenta / CCI',
      });
    }
    if (canchaDetalle.aceptaMetodo('Efectivo')) {
      lista.push({
        id: 'Efectivo',
        titulo: 'Efectivo',
        detalle: 'Pagas al llegar',
      });
    }
    return lista;
  }, [canchaDetalle]);

  useEffect(() => {
    if (metodosDisponibles.length === 0) return;
    if (!metodosDisponibles.some((m) => m.id === metodoPago)) {
      setMetodoPago(metodosDisponibles[0].id);
    }
  }, [metodosDisponibles, metodoPago]);

  useEffect(() => {
    if (!canchaInicial) return;
    setCanchaDetalle(canchaInicial);
    setHorariosSemana(canchaInicial.horarios);
    setOcupadosSemana([]);
    setSeleccionados([]);
    setReservasConfirmadas([]);
    setReferencia('');
    setError('');
    setImagenFallida(false);
    setQrFallido(false);
    setAmpliarQr(false);
    setCopiadoCampo('');
  }, [canchaInicial]);

  useEffect(() => {
    if (!canchaInicial) return;
    let cancelado = false;
    setCargandoHorarios(true);
    setError('');

    const consulta =
      typeof canchaInicial.id === 'number'
        ? obtenerDisponibilidadCancha(canchaInicial.id, fechaBase)
        : obtenerDisponibilidadCanchaCloud(String(canchaInicial.id), fechaBase);

    consulta
      .then((res) => {
        if (cancelado) return;
        setCanchaDetalle(res.cancha);
        const semana =
          res.horariosSemana.length > 0 ? res.horariosSemana : res.cancha.horarios;
        setHorariosSemana(semana);
        setOcupadosSemana(res.ocupadosSemana);

        const ocupadosSet = new Set(
          res.ocupadosSemana.map((o) => `${o.fecha}|${o.horarioId}`),
        );

        setSeleccionados((prev) => {
          // Mantener seleccionados que sigan libres
          const vigentes = prev.filter((item) => {
            const h = semana.find((x) => x.id === item.horario.id);
            return Boolean(h && h.disponible && !ocupadosSet.has(`${item.fecha}|${h.id}`));
          });
          if (vigentes.length > 0) return vigentes;

          // Si vino con un horario preseleccionado desde la tarjeta, marcarlo
          if (horarioPreseleccionadoId) {
            const pre = res.cancha.horarios.find(
              (h) =>
                h.id === horarioPreseleccionadoId &&
                h.estaDisponible() &&
                !ocupadosSet.has(`${fechaBase}|${h.id}`),
            );
            if (pre) {
              return [
                {
                  fecha: fechaBase,
                  diaNombre: obtenerDiaSemanaDesdeISO(fechaBase),
                  horario: pre,
                },
              ];
            }
          }
          return [];
        });
      })
      .catch((err) => {
        if (!cancelado) {
          setError(
            err instanceof Error ? err.message : 'No se pudo consultar la disponibilidad.',
          );
        }
      })
      .finally(() => {
        if (!cancelado) setCargandoHorarios(false);
      });

    return () => {
      cancelado = true;
    };
  }, [canchaInicial, fechaBase, horarioPreseleccionadoId, refreshSignal]);

  if (!canchaInicial || !canchaDetalle) return null;

  async function copiarDato(campo: string, valor: string) {
    if (!valor) return;
    try {
      await navigator.clipboard?.writeText(valor);
      setCopiadoCampo(campo);
      setTimeout(() => {
        setCopiadoCampo((actual) => (actual === campo ? '' : actual));
      }, 2200);
    } catch {
      // Silencio si el navegador bloquea el portapapeles
    }
  }

  function manejarToggleSeleccion(slot: SlotSeleccionado) {
    setError('');
    setSeleccionados((prev) => {
      const existe = prev.some(
        (item) => item.fecha === slot.fecha && item.horario.id === slot.horario.id,
      );
      if (existe) {
        return prev.filter(
          (item) => !(item.fecha === slot.fecha && item.horario.id === slot.horario.id),
        );
      }
      return [...prev, slot].sort(
        (a, b) =>
          a.fecha.localeCompare(b.fecha) ||
          a.horario.horaInicio.localeCompare(b.horario.horaInicio),
      );
    });
  }

  async function manejarConfirmar(e: FormEvent) {
    e.preventDefault();
    if (!canchaDetalle) return;
    if (!usuario) {
      onRequiereLogin();
      return;
    }
    if (seleccionados.length === 0) {
      setError('Toca al menos una hora libre del cuadro para reservar.');
      return;
    }

    setEnviando(true);
    setError('');
    const creadas: Reserva[] = [];

    try {
      for (const item of seleccionados) {
        let nueva: Reserva;
        if (authToken && typeof usuario.id === 'number') {
          if (typeof canchaDetalle.id !== 'number' || typeof item.horario.id !== 'number') {
            throw new Error(
              'Esta cancha aún se está sincronizando con tu sesión. Ciérrala y vuelve a abrirla.',
            );
          }
          nueva = await crearReserva(authToken, {
            canchaId: canchaDetalle.id,
            horarioId: item.horario.id,
            fecha: item.fecha,
            metodoPago,
            referencia,
          });
        } else {
          nueva = await crearReservaCloud(usuario, {
            cancha: canchaDetalle,
            horario: item.horario,
            fecha: item.fecha,
            metodoPago,
            referencia,
          });
        }
        creadas.push(nueva);
      }

      setReservasConfirmadas(creadas);
      const resumenMsg =
        creadas.length === 1
          ? `Reserva ${creadas[0].codigoReserva} registrada en ${canchaDetalle.nombre}.`
          : `${creadas.length} horas reservadas en ${canchaDetalle.nombre}.`;
      onReservaExitosa(resumenMsg);
    } catch (err) {
      if (creadas.length > 0) {
        setReservasConfirmadas(creadas);
        onReservaExitosa(
          `Se registraron ${creadas.length} hora(s), pero ocurrió un inconveniente con una hora adicional.`,
        );
      }
      setError(err instanceof Error ? err.message : 'No se pudo registrar la reserva.');
    } finally {
      setEnviando(false);
    }
  }

  const totalPagar = canchaDetalle.precioHora * seleccionados.length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/55 p-3 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-reserva-titulo"
    >
      <motion.div
        initial={{ opacity: 0, y: 12, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl"
      >
        {/* Cabecera visual */}
        <div className="relative h-40 w-full shrink-0 overflow-hidden bg-stone-900 sm:h-44">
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
            <h2 id="modal-reserva-titulo" className="mt-0.5 font-display text-2xl font-bold">
              {canchaDetalle.nombre}
            </h2>
          </div>
        </div>

        {/* Contenido desplazable */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6">
          {reservasConfirmadas.length > 0 ? (
            <div className="space-y-5">
              <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-700" />
                <div>
                  <h3 className="font-display text-lg font-bold text-emerald-950">
                    {reservasConfirmadas.length === 1
                      ? '¡Listo, cancha separada!'
                      : `¡Listo, ${reservasConfirmadas.length} horas separadas!`}
                  </h3>
                  <p className="mt-1 text-sm text-emerald-900">
                    Muestra tu código en la entrada del complejo antes de empezar el partido.
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                {reservasConfirmadas.map((res) => (
                  <div
                    key={res.id}
                    className="grid grid-cols-2 gap-3 rounded-xl border border-stone-200 bg-stone-50 p-4 text-sm sm:grid-cols-4"
                  >
                    <div>
                      <span className="text-xs text-stone-500">Código</span>
                      <p className="mt-0.5 font-mono font-bold text-stone-950 tabular-nums">
                        {res.codigoReserva}
                      </p>
                    </div>
                    <div>
                      <span className="text-xs text-stone-500">Día</span>
                      <p className="mt-0.5 font-medium text-stone-900">
                        {formatearFechaAmigable(res.fecha)}
                      </p>
                    </div>
                    <div>
                      <span className="text-xs text-stone-500">Hora</span>
                      <p className="mt-0.5 font-mono text-xs font-semibold text-stone-900 tabular-nums">
                        {formatearRango12(res.horaInicio, res.horaFin)}
                      </p>
                    </div>
                    <div>
                      <span className="text-xs text-stone-500">
                        Pago ({res.pago?.metodo})
                      </span>
                      <p className="mt-0.5 font-mono font-semibold text-emerald-800 tabular-nums">
                        S/ {res.montoTotal.toFixed(2)}
                      </p>
                    </div>
                  </div>
                ))}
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
            <form id="form-reserva-semanal" onSubmit={manejarConfirmar} className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 pb-3.5 text-sm">
                <div className="flex items-center gap-2 text-stone-600">
                  <MapPin className="h-4 w-4 shrink-0 text-stone-400" />
                  <span>{canchaDetalle.direccion}</span>
                </div>
                <div className="font-mono text-lg font-bold text-stone-950 tabular-nums">
                  S/ {canchaDetalle.precioHora.toFixed(2)}{' '}
                  <span className="font-sans text-xs font-normal text-stone-500">/ hora</span>
                </div>
              </div>

              <HorarioClienteSelector
                fechaReferencia={fechaBase}
                horariosSemana={horariosSemana}
                ocupadosSemana={ocupadosSemana}
                seleccionados={seleccionados}
                cargando={cargandoHorarios}
                onToggleSeleccion={manejarToggleSeleccion}
              />

              {seleccionados.length > 0 && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-3.5 py-2.5 text-xs text-emerald-950">
                  <span className="font-bold">Horas seleccionadas: </span>
                  {seleccionados
                    .map(
                      (s) =>
                        `${s.diaNombre} (${formatearRango12(s.horario.horaInicio, s.horario.horaFin)})`,
                    )
                    .join(' · ')}
                </div>
              )}

              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="block text-xs font-semibold text-stone-700">
                    ¿Cómo prefieres pagar?
                  </span>
                  {canchaDetalle.pagoTitular && (
                    <span className="text-xs text-stone-500">
                      Titular: <strong className="text-stone-800">{canchaDetalle.pagoTitular}</strong>
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {metodosDisponibles.map((m) => (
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
                      <div className="text-sm font-semibold">{m.titulo}</div>
                      <div className="truncate font-mono text-[11px] text-stone-500 tabular-nums">
                        {m.detalle}
                      </div>
                    </button>
                  ))}
                </div>

                {!canchaDetalle.tieneMetodosDigitales() && (
                  <p className="rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-600">
                    El dueño aún no ha configurado Yape, Plin ni QR para esta cancha; por ahora solo
                    acepta pago en efectivo al llegar.
                  </p>
                )}

                {metodoPago !== 'Efectivo' && (
                  <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-200/70 pb-2.5">
                      <span className="text-xs font-semibold text-emerald-950">
                        Datos del dueño para pagar con {metodoPago === 'Tarjeta' ? 'Transferencia' : metodoPago}
                      </span>
                      <span className="font-mono text-sm font-bold text-emerald-900 tabular-nums">
                        {seleccionados.length > 0
                          ? `Total: S/ ${totalPagar.toFixed(2)}`
                          : `S/ ${canchaDetalle.precioHora.toFixed(2)} / hora`}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-12 sm:items-start">
                      <div
                        className={`space-y-2.5 ${
                          canchaDetalle.pagoQrUrl && !qrFallido && (metodoPago === 'Yape' || metodoPago === 'Plin')
                            ? 'sm:col-span-7'
                            : 'sm:col-span-12'
                        }`}
                      >
                        {canchaDetalle.pagoTitular && (
                          <div className="text-xs text-stone-600">
                            A nombre de:{' '}
                            <span className="font-semibold text-stone-900">
                              {canchaDetalle.pagoTitular}
                            </span>
                          </div>
                        )}

                        {metodoPago === 'Yape' && canchaDetalle.pagoYape && (
                          <div className="flex items-center justify-between gap-2 rounded-lg border border-stone-200 bg-white px-3 py-2">
                            <div>
                              <span className="block text-[11px] font-medium text-stone-500">
                                Número Yape
                              </span>
                              <span className="font-mono text-base font-bold text-stone-950 tabular-nums">
                                {canchaDetalle.pagoYape}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => copiarDato('yape', canchaDetalle.pagoYape)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-stone-50 px-2.5 py-1.5 text-xs font-semibold text-stone-800 hover:bg-stone-100"
                            >
                              {copiadoCampo === 'yape' ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-emerald-700" />
                                  Copiado
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" />
                                  Copiar número
                                </>
                              )}
                            </button>
                          </div>
                        )}

                        {metodoPago === 'Plin' && canchaDetalle.pagoPlin && (
                          <div className="flex items-center justify-between gap-2 rounded-lg border border-stone-200 bg-white px-3 py-2">
                            <div>
                              <span className="block text-[11px] font-medium text-stone-500">
                                Número Plin
                              </span>
                              <span className="font-mono text-base font-bold text-stone-950 tabular-nums">
                                {canchaDetalle.pagoPlin}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => copiarDato('plin', canchaDetalle.pagoPlin)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-stone-50 px-2.5 py-1.5 text-xs font-semibold text-stone-800 hover:bg-stone-100"
                            >
                              {copiadoCampo === 'plin' ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-emerald-700" />
                                  Copiado
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" />
                                  Copiar número
                                </>
                              )}
                            </button>
                          </div>
                        )}

                        {metodoPago === 'Tarjeta' && canchaDetalle.pagoCuenta && (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200 bg-white px-3 py-2">
                            <div className="min-w-0">
                              <span className="block text-[11px] font-medium text-stone-500">
                                Cuenta bancaria / CCI
                              </span>
                              <span className="block break-all font-mono text-sm font-bold text-stone-950 tabular-nums">
                                {canchaDetalle.pagoCuenta}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => copiarDato('cuenta', canchaDetalle.pagoCuenta)}
                              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-stone-300 bg-stone-50 px-2.5 py-1.5 text-xs font-semibold text-stone-800 hover:bg-stone-100"
                            >
                              {copiadoCampo === 'cuenta' ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-emerald-700" />
                                  Copiado
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" />
                                  Copiar cuenta
                                </>
                              )}
                            </button>
                          </div>
                        )}

                        {canchaDetalle.pagoInstrucciones && (
                          <p className="rounded-lg border border-emerald-200/80 bg-white/80 px-3 py-2 text-xs leading-relaxed text-stone-700">
                            {canchaDetalle.pagoInstrucciones}
                          </p>
                        )}
                      </div>

                      {canchaDetalle.pagoQrUrl &&
                        !qrFallido &&
                        (metodoPago === 'Yape' || metodoPago === 'Plin') && (
                          <div className="flex flex-col items-center rounded-xl border border-stone-200 bg-white p-3 sm:col-span-5">
                            <span className="mb-2 inline-flex items-center gap-1 text-[11px] font-semibold text-stone-600">
                              <QrCode className="h-3.5 w-3.5 text-emerald-700" />
                              Escanea el QR del dueño
                            </span>
                            <img
                              src={canchaDetalle.pagoQrUrl}
                              alt={`QR de pago de ${canchaDetalle.nombre}`}
                              referrerPolicy="no-referrer"
                              onError={() => setQrFallido(true)}
                              className={`rounded-lg border border-stone-100 bg-white object-contain transition-all ${
                                ampliarQr ? 'h-64 w-64' : 'h-32 w-32'
                              }`}
                            />
                            <button
                              type="button"
                              onClick={() => setAmpliarQr((prev) => !prev)}
                              className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 hover:text-emerald-950"
                            >
                              {ampliarQr ? (
                                <>
                                  <Minimize2 className="h-3.5 w-3.5" />
                                  Reducir QR
                                </>
                              ) : (
                                <>
                                  <Maximize2 className="h-3.5 w-3.5" />
                                  Ampliar QR
                                </>
                              )}
                            </button>
                          </div>
                        )}
                    </div>

                    <div>
                      <label
                        htmlFor="reserva-ref"
                        className="block text-xs font-medium text-stone-700"
                      >
                        Luego de transferir, ingresa tu N° de operación (opcional pero recomendado)
                      </label>
                      <input
                        id="reserva-ref"
                        type="text"
                        value={referencia}
                        onChange={(e) => setReferencia(e.target.value)}
                        placeholder="Ej. 00459182"
                        className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 font-mono text-sm text-stone-900 focus:border-emerald-700 focus:outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>

              {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {error}
                </div>
              )}
            </form>
          )}
        </div>

        {/* Barra inferior fija estilo resumen del horario */}
        {reservasConfirmadas.length === 0 && (
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-stone-200 bg-white px-5 py-3.5 sm:px-6">
            <div className="font-mono text-sm font-semibold text-stone-900 tabular-nums sm:text-base">
              {seleccionados.length} hora(s) · Total:{' '}
              <span className="font-bold text-stone-950">S/ {totalPagar.toFixed(2)}</span>
            </div>

            {usuario ? (
              <button
                type="submit"
                form="form-reserva-semanal"
                disabled={enviando || seleccionados.length === 0}
                className="rounded-xl bg-emerald-700 px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-stone-300 disabled:text-stone-600"
              >
                {enviando ? 'Separando...' : 'Reservar'}
              </button>
            ) : (
              <button
                type="button"
                onClick={onRequiereLogin}
                className="rounded-xl bg-stone-900 px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-stone-800"
              >
                Entrar para Reservar
              </button>
            )}
          </div>
        )}
      </motion.div>
    </div>
  );
}
