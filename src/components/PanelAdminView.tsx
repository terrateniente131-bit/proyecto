import { useMemo, useState, type FormEvent } from 'react';
import {
  BadgeCheck,
  BarChart3,
  Building2,
  CalendarCheck2,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  ShieldAlert,
  User,
  Users,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import {
  Administrador,
  Cancha,
  Reserva,
  type EntityId,
  type EstadoCancha,
  type UsuarioConcreto,
} from '../models/index.ts';
import {
  cambiarEstadoCanchaAdmin,
  cambiarEstadoUsuarioAdmin,
  cambiarPasswordUsuarioAdmin,
  cambiarVerificacionUsuarioAdmin,
  eliminarCancha,
} from '../services/api.ts';
import {
  IDS_CANCHAS_EJEMPLO,
  cambiarEstadoCanchaAdminCloud,
  cambiarEstadoUsuarioAdminCloud,
  cambiarVerificacionDuenoAdminCloud,
  eliminarCanchaCloud,
  limpiarCanchasEjemploCloud,
} from '../services/firebaseApi.ts';

interface PanelAdminViewProps {
  usuario: UsuarioConcreto | null;
  usuarios: UsuarioConcreto[];
  canchas: Cancha[];
  reservas: Reserva[];
  cargando: boolean;
  adminToken?: string | null;
  firebaseAdminConectado?: boolean;
  seccionExterna?: SeccionAdmin;
  onCambiarSeccionExterna?: (seccion: SeccionAdmin) => void;
  onConectarFirebaseAdmin?: () => Promise<void>;
  onAbrirAuthAdmin: () => void;
  onRecargar: () => Promise<void>;
}

type SeccionAdmin = 'resumen' | 'canchas' | 'usuarios' | 'reservas';

export function PanelAdminView({
  usuario,
  usuarios,
  canchas,
  reservas,
  cargando,
  adminToken = null,
  firebaseAdminConectado = false,
  seccionExterna,
  onCambiarSeccionExterna,
  onConectarFirebaseAdmin,
  onAbrirAuthAdmin,
  onRecargar,
}: PanelAdminViewProps) {
  const [seccionInterna, setSeccionInterna] = useState<SeccionAdmin>(seccionExterna ?? 'resumen');
  const seccion = seccionExterna ?? seccionInterna;
  const setSeccion = (s: SeccionAdmin) => {
    setSeccionInterna(s);
    onCambiarSeccionExterna?.(s);
  };
  const [confirmEliminarId, setConfirmEliminarId] = useState<EntityId | null>(null);
  const [sembrando, setSembrando] = useState(false);
  const [mensajeAccion, setMensajeAccion] = useState('');

  // Filtros amigables por sección
  const [busquedaUsuario, setBusquedaUsuario] = useState('');
  const [filtroRol, setFiltroRol] = useState<'todos' | 'por-verificar' | 'cliente' | 'dueno' | 'admin'>('todos');
  const [busquedaCancha, setBusquedaCancha] = useState('');
  const [busquedaReserva, setBusquedaReserva] = useState('');
  const [filtroEstadoReserva, setFiltroEstadoReserva] = useState<
    'todas' | 'confirmada' | 'pendiente' | 'cancelada'
  >('todas');

  // Ficha detallada al hacer clic en un usuario
  const [usuarioDetalleId, setUsuarioDetalleId] = useState<EntityId | null>(null);
  const [nuevaPasswordUsuario, setNuevaPasswordUsuario] = useState('');
  const [mostrarNuevaPassword, setMostrarNuevaPassword] = useState(false);
  const [passwordAsignadaReciente, setPasswordAsignadaReciente] = useState('');
  const [copiadoPassword, setCopiadoPassword] = useState(false);
  const [cambiandoPassword, setCambiandoPassword] = useState(false);
  const [mensajePassword, setMensajePassword] = useState('');

  const estadisticas = useMemo(() => {
    const clientes = usuarios.filter((u) => u.rol === 'cliente').length;
    const duenos = usuarios.filter((u) => u.rol === 'dueno').length;
    const duenosVerificados = usuarios.filter((u) => u.rol === 'dueno' && u.estaVerificado()).length;
    const duenosSinVerificar = usuarios.filter((u) => u.rol === 'dueno' && !u.estaVerificado()).length;
    const admins = usuarios.filter((u) => u.rol === 'admin').length;
    const suspendidos = usuarios.filter((u) => !u.estaActivo()).length;

    const confirmadas = reservas.filter(
      (r) => r.estado === 'confirmada' || r.estado === 'completada',
    ).length;
    const pendientes = reservas.filter((r) => r.estado === 'pendiente').length;
    const canceladas = reservas.filter((r) => r.estado === 'cancelada').length;

    const metodosMap = new Map<string, { cantidad: number; monto: number }>();
    for (const r of reservas) {
      if (r.estado === 'cancelada') continue;
      const metodo = r.pago?.metodo || 'Otro';
      const actual = metodosMap.get(metodo) || { cantidad: 0, monto: 0 };
      metodosMap.set(metodo, {
        cantidad: actual.cantidad + 1,
        monto: actual.monto + r.montoTotal,
      });
    }
    const porMetodo = Array.from(metodosMap.entries())
      .map(([metodo, data]) => ({ metodo, ...data }))
      .sort((a, b) => b.monto - a.monto);

    const distritosMap = new Map<string, number>();
    for (const c of canchas) {
      distritosMap.set(c.distrito, (distritosMap.get(c.distrito) || 0) + 1);
    }
    const porDistrito = Array.from(distritosMap.entries())
      .map(([distrito, total]) => ({ distrito, total }))
      .sort((a, b) => b.total - a.total);

    return {
      clientes,
      duenos,
      duenosVerificados,
      duenosSinVerificar,
      admins,
      suspendidos,
      confirmadas,
      pendientes,
      canceladas,
      porMetodo,
      porDistrito,
    };
  }, [usuarios, canchas, reservas]);

  if (!usuario || usuario.rol !== 'admin') {
    return (
      <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6">
        <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center">
          <h1 className="font-display text-2xl font-bold text-stone-950">
            Dashboard de Administración
          </h1>
          <p className="mt-2 text-sm text-stone-600">
            Ingresa como Administrador para ver el resumen general de Pukllay Sport, supervisar
            canchas, gestionar usuarios y revisar los pagos.
          </p>
          <button
            type="button"
            onClick={onAbrirAuthAdmin}
            className="mt-6 rounded-lg bg-stone-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-stone-800"
          >
            Acceder como Administrador
          </button>
        </div>
      </div>
    );
  }

  const admin = usuario as Administrador;
  const resumen = admin.obtenerResumenPlataforma(usuarios, canchas, reservas);

  const usuarioDetalle =
    usuarioDetalleId !== null
      ? usuarios.find((u) => u.id === usuarioDetalleId) || null
      : null;

  const usuariosFiltrados = usuarios.filter((u) => {
    if (filtroRol === 'por-verificar') {
      if (u.rol !== 'dueno' || u.estaVerificado()) return false;
    } else if (filtroRol !== 'todos' && u.rol !== filtroRol) {
      return false;
    }
    if (busquedaUsuario.trim()) {
      const q = busquedaUsuario.trim().toLowerCase();
      return (
        u.nombre.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.telefono.toLowerCase().includes(q) ||
        u.ciudad.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const canchasFiltradas = canchas.filter((c) => {
    if (!busquedaCancha.trim()) return true;
    const q = busquedaCancha.trim().toLowerCase();
    return (
      c.nombre.toLowerCase().includes(q) ||
      c.distrito.toLowerCase().includes(q) ||
      c.duenoNombre.toLowerCase().includes(q)
    );
  });

  const reservasFiltradas = reservas.filter((r) => {
    if (filtroEstadoReserva !== 'todas' && r.estado !== filtroEstadoReserva) return false;
    if (busquedaReserva.trim()) {
      const q = busquedaReserva.trim().toLowerCase();
      return (
        r.codigoReserva.toLowerCase().includes(q) ||
        r.clienteNombre.toLowerCase().includes(q) ||
        r.canchaNombre.toLowerCase().includes(q)
      );
    }
    return true;
  });

  function abrirDetalleUsuario(u: UsuarioConcreto) {
    setUsuarioDetalleId(u.id);
    setNuevaPasswordUsuario('');
    setMostrarNuevaPassword(false);
    setPasswordAsignadaReciente('');
    setCopiadoPassword(false);
    setMensajePassword('');
  }

  function generarClaveTemporal() {
    const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
    const bytes = new Uint8Array(10);
    crypto.getRandomValues(bytes);
    const clave = Array.from(bytes, (b) => alfabeto[b % alfabeto.length]).join('');
    setNuevaPasswordUsuario(clave);
    setMostrarNuevaPassword(true);
    setMensajePassword('');
  }

  async function copiarPasswordAsignada() {
    if (!passwordAsignadaReciente) return;
    try {
      await navigator.clipboard.writeText(passwordAsignadaReciente);
      setCopiadoPassword(true);
      setTimeout(() => setCopiadoPassword(false), 2000);
    } catch {
      // Fallback silencioso si clipboard no está disponible
    }
  }

  async function alternarUsuario(u: UsuarioConcreto) {
    setMensajeAccion('');
    const siguiente = u.estaActivo() ? 'suspendido' : 'activo';
    if (typeof u.id === 'number' && adminToken) {
      await cambiarEstadoUsuarioAdmin(adminToken, u.id, siguiente);
      await onRecargar();
      return;
    }
    if (firebaseAdminConectado && typeof u.id === 'string') {
      await cambiarEstadoUsuarioAdminCloud(u.id, siguiente);
      await onRecargar();
      return;
    }
    setMensajeAccion('Conecta la nube Firestore con Google para gestionar usuarios en la nube.');
  }

  async function alternarVerificacionDueno(u: UsuarioConcreto) {
    setMensajeAccion('');
    const siguiente = !u.estaVerificado();
    if (typeof u.id === 'number' && adminToken) {
      await cambiarVerificacionUsuarioAdmin(adminToken, u.id, siguiente);
      setMensajeAccion(
        siguiente
          ? `Insignia de verificación otorgada a ${u.nombre}. Ya puede publicar canchas.`
          : `Insignia revocada para ${u.nombre}. Sus canchas activas fueron pausadas por seguridad.`,
      );
      await onRecargar();
      return;
    }
    if (firebaseAdminConectado && typeof u.id === 'string') {
      await cambiarVerificacionDuenoAdminCloud(u.id, siguiente);
      setMensajeAccion(
        siguiente
          ? `Insignia de verificación otorgada a ${u.nombre}. Ya puede publicar canchas.`
          : `Insignia revocada para ${u.nombre}. Sus canchas activas fueron pausadas por seguridad.`,
      );
      await onRecargar();
      return;
    }
    setMensajeAccion('Conecta la nube Firestore con Google para verificar dueños en la nube.');
  }

  async function manejarRestablecerPasswordUsuario(e: FormEvent, u: UsuarioConcreto) {
    e.preventDefault();
    if (!adminToken || typeof u.id !== 'number') return;
    setMensajePassword('');
    setCopiadoPassword(false);
    setCambiandoPassword(true);
    const claveAsignada = nuevaPasswordUsuario;
    try {
      await cambiarPasswordUsuarioAdmin(adminToken, u.id, claveAsignada);
      setNuevaPasswordUsuario('');
      setPasswordAsignadaReciente(claveAsignada);
      setMensajePassword('Nueva contraseña cifrada y guardada correctamente.');
      await onRecargar();
    } catch (err) {
      setMensajePassword(
        err instanceof Error ? err.message : 'No se pudo actualizar la contraseña.',
      );
    } finally {
      setCambiandoPassword(false);
    }
  }

  async function actualizarEstadoCancha(canchaId: EntityId, estado: EstadoCancha) {
    setMensajeAccion('');
    if (typeof canchaId === 'number' && adminToken) {
      await cambiarEstadoCanchaAdmin(adminToken, canchaId, estado);
      await onRecargar();
      return;
    }
    if (firebaseAdminConectado && typeof canchaId === 'string') {
      await cambiarEstadoCanchaAdminCloud(canchaId, estado);
      await onRecargar();
      return;
    }
    setMensajeAccion('Conecta la nube Firestore con Google para modificar canchas publicadas en la nube.');
  }

  async function manejarEliminarCancha(canchaId: EntityId) {
    setMensajeAccion('');
    if (typeof canchaId === 'number' && adminToken) {
      await eliminarCancha(adminToken, canchaId);
      setConfirmEliminarId(null);
      await onRecargar();
      return;
    }
    if (firebaseAdminConectado && typeof canchaId === 'string') {
      await eliminarCanchaCloud(canchaId);
      setConfirmEliminarId(null);
      await onRecargar();
      return;
    }
    setConfirmEliminarId(null);
    setMensajeAccion('Conecta la nube Firestore con Google para eliminar canchas en la nube.');
  }

  async function manejarLimpiarEjemplosFirestore() {
    setMensajeAccion('');
    if (!firebaseAdminConectado) {
      setMensajeAccion('Conecta la nube Firestore con Google para limpiar registros en la nube.');
      return;
    }
    setSembrando(true);
    try {
      const eliminadas = await limpiarCanchasEjemploCloud();
      setMensajeAccion(
        eliminadas > 0
          ? `Se eliminaron ${eliminadas} canchas de ejemplo de Firestore.`
          : 'No se encontraron canchas de ejemplo en Firestore.',
      );
      await onRecargar();
    } finally {
      setSembrando(false);
    }
  }

  const navSecciones: Array<{ id: SeccionAdmin; label: string; icon: typeof BarChart3 }> = [
    { id: 'resumen', label: 'Resumen General', icon: BarChart3 },
    { id: 'canchas', label: `Canchas (${canchas.length})`, icon: Building2 },
    { id: 'usuarios', label: `Usuarios (${usuarios.length})`, icon: Users },
    { id: 'reservas', label: `Reservas y Pagos (${reservas.length})`, icon: CalendarCheck2 },
  ];

  const maxMontoMetodo = Math.max(...estadisticas.porMetodo.map((m) => m.monto), 1);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Barra lateral ejecutiva de la Consola de Administración */}
        <aside className="lg:col-span-3">
          <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4 text-slate-100">
            <div className="border-b border-slate-800 pb-4">
              <p className="text-xs font-medium text-emerald-400">Consola Ejecutiva</p>
              <h1 className="mt-0.5 font-display text-xl font-bold text-white">
                {admin.nombre}
              </h1>
              <p className="mt-0.5 font-mono text-xs text-slate-400">{admin.id}</p>
            </div>

            <nav aria-label="Secciones del administrador" className="mt-4 space-y-1">
              {navSecciones.map((item) => {
                const Icono = item.icon;
                const activo = seccion === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSeccion(item.id)}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                      activo
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                    }`}
                  >
                    <Icono className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="mt-6 border-t border-slate-800 pt-4 text-xs text-slate-400 space-y-1.5">
              <div className="flex justify-between">
                <span>Cuentas activas</span>
                <span className="font-mono font-semibold text-white tabular-nums">
                  {usuarios.length - estadisticas.suspendidos}/{usuarios.length}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Dueños verificados</span>
                <span className="font-mono font-semibold text-emerald-400 tabular-nums">
                  {estadisticas.duenosVerificados}/{estadisticas.duenos}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Canchas publicadas</span>
                <span className="font-mono font-semibold text-white tabular-nums">
                  {resumen.totalCanchasActivas}/{canchas.length}
                </span>
              </div>
            </div>
          </div>
        </aside>

        {/* Área principal del Dashboard */}
        <div className="space-y-6 lg:col-span-9">
          {!firebaseAdminConectado && onConectarFirebaseAdmin && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950">
              <div>
                <span className="font-semibold">Cuenta única verificada ({admin.id}).</span>{' '}
                Visualizando registros locales y catálogo público; conecta Google autorizado para
                administrar usuarios y reservas de Firestore en tiempo real.
              </div>
              <button
                type="button"
                onClick={onConectarFirebaseAdmin}
                className="rounded-lg bg-stone-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-stone-800 whitespace-nowrap"
              >
                Conectar nube Firestore
              </button>
            </div>
          )}

          {mensajeAccion && (
            <div className="rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-xs font-medium text-stone-700">
              {mensajeAccion}
            </div>
          )}

          {estadisticas.duenosSinVerificar > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-950">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 shrink-0 text-emerald-800" />
                <span>
                  Hay <strong className="font-mono">{estadisticas.duenosSinVerificar}</strong>{' '}
                  {estadisticas.duenosSinVerificar === 1
                    ? 'dueño pendiente de insignia de verificación'
                    : 'dueños pendientes de insignia de verificación'}{' '}
                  para poder publicar su grass.
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSeccion('usuarios');
                  setFiltroRol('por-verificar');
                }}
                className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
              >
                Revisar y dar insignia
              </button>
            </div>
          )}

          {/* Tarjetas principales de indicadores */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-xl border border-stone-200 bg-white p-5">
              <span className="text-xs font-medium text-stone-500">Usuarios registrados</span>
              <p className="mt-1 font-mono text-2xl font-bold text-stone-950 tabular-nums">
                {resumen.totalUsuarios}
              </p>
              <p className="mt-1 text-xs text-stone-500 tabular-nums">
                {estadisticas.clientes} clientes · {estadisticas.duenos} dueños
              </p>
            </div>

            <div className="rounded-xl border border-stone-200 bg-white p-5">
              <span className="text-xs font-medium text-stone-500">Canchas activas</span>
              <p className="mt-1 font-mono text-2xl font-bold text-stone-950 tabular-nums">
                {resumen.totalCanchasActivas}
              </p>
              <p className="mt-1 text-xs text-stone-500 tabular-nums">
                De {canchas.length} complejos totales
              </p>
            </div>

            <div className="rounded-xl border border-stone-200 bg-white p-5">
              <span className="text-xs font-medium text-stone-500">Reservas registradas</span>
              <p className="mt-1 font-mono text-2xl font-bold text-stone-950 tabular-nums">
                {reservas.length}
              </p>
              <p className="mt-1 text-xs text-stone-500 tabular-nums">
                {estadisticas.confirmadas} confirmadas · {estadisticas.pendientes} pendientes
              </p>
            </div>

            <div className="rounded-xl border border-stone-200 bg-white p-5">
              <span className="text-xs font-medium text-stone-500">Movimiento total</span>
              <p className="mt-1 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
                S/ {resumen.volumenTotalSoles.toFixed(2)}
              </p>
              <p className="mt-1 text-xs text-stone-500">Reservas activas y completadas</p>
            </div>
          </div>

          {cargando ? (
            <div className="h-64 animate-pulse rounded-xl border border-stone-200 bg-white" />
          ) : seccion === 'resumen' ? (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18 }}
              className="space-y-6"
            >
              {/* Gráficos visuales simples con datos reales */}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                <div className="rounded-xl border border-stone-200 bg-white p-5">
                  <h2 className="font-display text-base font-bold text-stone-950">
                    Ingresos por método de pago
                  </h2>
                  <p className="mt-0.5 text-xs text-stone-500">
                    Distribución real de las reservas no canceladas
                  </p>

                  {estadisticas.porMetodo.length === 0 ? (
                    <p className="mt-6 text-sm text-stone-500">Aún no hay pagos registrados.</p>
                  ) : (
                    <div className="mt-5 space-y-3.5">
                      {estadisticas.porMetodo.map((item) => {
                        const porcentaje = Math.round((item.monto / maxMontoMetodo) * 100);
                        return (
                          <div key={item.metodo}>
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-stone-800">
                                {item.metodo} ({item.cantidad})
                              </span>
                              <span className="font-mono font-semibold text-stone-950 tabular-nums">
                                S/ {item.monto.toFixed(2)}
                              </span>
                            </div>
                            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-stone-100">
                              <div
                                className="h-full rounded-full bg-emerald-700"
                                style={{ width: `${porcentaje}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-stone-200 bg-white p-5">
                  <h2 className="font-display text-base font-bold text-stone-950">
                    Canchas por distrito
                  </h2>
                  <p className="mt-0.5 text-xs text-stone-500">
                    Cobertura actual de complejos deportivos
                  </p>

                  {estadisticas.porDistrito.length === 0 ? (
                    <p className="mt-6 text-sm text-stone-500">No hay canchas registradas.</p>
                  ) : (
                    <div className="mt-5 space-y-3.5">
                      {estadisticas.porDistrito.map((item) => {
                        const pct = Math.round((item.total / Math.max(canchas.length, 1)) * 100);
                        return (
                          <div key={item.distrito}>
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-stone-800">{item.distrito}</span>
                              <span className="font-mono font-medium text-stone-600 tabular-nums">
                                {item.total} {item.total === 1 ? 'cancha' : 'canchas'}
                              </span>
                            </div>
                            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-stone-100">
                              <div
                                className="h-full rounded-full bg-stone-800"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Últimas reservas y vista rápida de canchas */}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                <div className="rounded-xl border border-stone-200 bg-white p-5">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-base font-bold text-stone-950">
                      Últimas reservas
                    </h2>
                    <button
                      type="button"
                      onClick={() => setSeccion('reservas')}
                      className="text-xs font-semibold text-emerald-700 hover:underline"
                    >
                      Ver todas
                    </button>
                  </div>

                  <div className="mt-4 divide-y divide-stone-100">
                    {reservas.slice(0, 4).map((r) => (
                      <div key={r.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                        <div className="min-w-0">
                          <p className="truncate font-medium text-stone-900">{r.canchaNombre}</p>
                          <p className="truncate text-xs text-stone-500">
                            {r.clienteNombre} · {r.fecha} ({r.horaInicio})
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="font-mono text-xs font-bold text-stone-950 tabular-nums">
                            S/ {r.montoTotal.toFixed(2)}
                          </p>
                          <p
                            className={`text-[11px] font-semibold capitalize ${
                              r.estado === 'confirmada'
                                ? 'text-emerald-700'
                                : r.estado === 'pendiente'
                                  ? 'text-amber-700'
                                  : 'text-stone-500'
                            }`}
                          >
                            {r.estado}
                          </p>
                        </div>
                      </div>
                    ))}
                    {reservas.length === 0 && (
                      <p className="py-4 text-sm text-stone-500">Sin reservas registradas aún.</p>
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-stone-200 bg-white p-5">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-base font-bold text-stone-950">
                      Complejos deportivos
                    </h2>
                    <button
                      type="button"
                      onClick={() => setSeccion('canchas')}
                      className="text-xs font-semibold text-emerald-700 hover:underline"
                    >
                      Administrar
                    </button>
                  </div>

                  <div className="mt-4 divide-y divide-stone-100">
                    {canchas.slice(0, 4).map((c) => (
                      <div key={c.id} className="flex items-center justify-between gap-3 py-2.5">
                        <div className="flex items-center gap-3 min-w-0">
                          {c.imagenUrl && (
                            <img
                              src={c.imagenUrl}
                              alt={c.nombre}
                              referrerPolicy="no-referrer"
                              className="h-10 w-14 shrink-0 rounded-md border border-stone-200 object-cover"
                            />
                          )}
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-stone-900">{c.nombre}</p>
                            <p className="truncate text-xs text-stone-500">
                              {c.distrito} · {c.duenoNombre}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`shrink-0 text-xs font-semibold capitalize ${
                            c.estado === 'activa' ? 'text-emerald-700' : 'text-stone-500'
                          }`}
                        >
                          {c.estado}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </motion.div>
          ) : seccion === 'canchas' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white p-4">
                <h2 className="font-display text-lg font-bold text-stone-950">
                  Supervisión de Canchas
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  {firebaseAdminConectado &&
                    canchas.some((c) => IDS_CANCHAS_EJEMPLO.includes(String(c.id))) && (
                      <button
                        type="button"
                        disabled={sembrando}
                        onClick={manejarLimpiarEjemplosFirestore}
                        className="rounded-lg border border-red-300 bg-red-50 px-3.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-60"
                      >
                        {sembrando ? 'Limpiando...' : 'Quitar canchas de ejemplo'}
                      </button>
                    )}
                  <div className="relative w-full sm:w-72">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                    <input
                      type="text"
                      value={busquedaCancha}
                      onChange={(e) => setBusquedaCancha(e.target.value)}
                      placeholder="Buscar cancha, distrito o dueño..."
                      className="w-full rounded-lg border border-stone-300 py-1.5 pl-9 pr-3 text-sm focus:border-emerald-700 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-stone-200 bg-stone-50 text-xs font-semibold text-stone-600">
                      <th className="px-4 py-3">Complejo</th>
                      <th className="px-4 py-3">Dueño</th>
                      <th className="px-4 py-3">Ubicación</th>
                      <th className="px-4 py-3 text-right">Tarifa / h</th>
                      <th className="px-4 py-3">Estado</th>
                      <th className="px-4 py-3 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {canchasFiltradas.map((c) => (
                      <tr key={`${typeof c.id}:${c.id}`} className="hover:bg-stone-50/80">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            {c.imagenUrl && (
                              <img
                                src={c.imagenUrl}
                                alt={c.nombre}
                                referrerPolicy="no-referrer"
                                className="hidden h-10 w-14 shrink-0 rounded-md border border-stone-200 object-cover sm:block"
                              />
                            )}
                            <div>
                              <div className="font-semibold text-stone-900">{c.nombre}</div>
                              <div className="text-xs text-stone-500">{c.tipoFutbol}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-stone-600">{c.duenoNombre}</td>
                        <td className="px-4 py-3 text-stone-600">
                          {c.ciudad} · {c.distrito}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-stone-950 tabular-nums">
                          S/ {c.precioHora.toFixed(2)}
                        </td>
                        <td
                          className={`px-4 py-3 text-xs font-semibold capitalize ${
                            c.estado === 'activa'
                              ? 'text-emerald-700'
                              : c.estado === 'pendiente'
                                ? 'text-amber-700'
                                : 'text-red-700'
                          }`}
                        >
                          {c.estado}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            {c.estado === 'activa' ? (
                              <button
                                type="button"
                                onClick={() => actualizarEstadoCancha(c.id, 'inactiva')}
                                className="rounded-md border border-stone-300 px-3 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100"
                              >
                                Pausar
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => actualizarEstadoCancha(c.id, 'activa')}
                                className="rounded-md bg-emerald-700 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-800"
                              >
                                Activar
                              </button>
                            )}

                            {confirmEliminarId === c.id ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => manejarEliminarCancha(c.id)}
                                  className="rounded-md bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700"
                                >
                                  Confirmar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmEliminarId(null)}
                                  className="rounded-md border border-stone-300 px-2.5 py-1 text-xs font-medium text-stone-700"
                                >
                                  Cancelar
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmEliminarId(c.id)}
                                className="rounded-md border border-red-200 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                              >
                                Eliminar
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : seccion === 'usuarios' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white p-4">
                <div className="flex flex-wrap items-center gap-1 rounded-lg bg-stone-100 p-1">
                  {(
                    [
                      { id: 'todos', label: 'Todos' },
                      {
                        id: 'por-verificar',
                        label: `Por verificar (${estadisticas.duenosSinVerificar})`,
                      },
                      { id: 'dueno', label: 'Dueños' },
                      { id: 'cliente', label: 'Clientes' },
                      { id: 'admin', label: 'Admins' },
                    ] as const
                  ).map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setFiltroRol(r.id)}
                      className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                        filtroRol === r.id
                          ? 'bg-white text-stone-950 shadow-xs'
                          : 'text-stone-600 hover:text-stone-950'
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>

                <div className="relative w-full sm:w-72">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                  <input
                    type="text"
                    value={busquedaUsuario}
                    onChange={(e) => setBusquedaUsuario(e.target.value)}
                    placeholder="Buscar por nombre, celular o correo..."
                    className="w-full rounded-lg border border-stone-300 py-1.5 pl-9 pr-3 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>
              </div>

              <p className="text-xs text-stone-500">
                Haz clic en cualquier usuario para ver su ficha completa (celular, correo, seguridad de acceso y actividad).
              </p>

              <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-stone-200 bg-stone-50 text-xs font-semibold text-stone-600">
                      <th className="px-4 py-3">Nombre</th>
                      <th className="px-4 py-3">Celular</th>
                      <th className="px-4 py-3">Correo</th>
                      <th className="px-4 py-3">Rol</th>
                      <th className="px-4 py-3">Insignia Anti-Fraude</th>
                      <th className="px-4 py-3">Estado</th>
                      <th className="px-4 py-3 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {usuariosFiltrados.map((u) => (
                      <tr
                        key={`${typeof u.id}:${u.id}`}
                        onClick={() => abrirDetalleUsuario(u)}
                        className="cursor-pointer transition-colors hover:bg-emerald-50/40"
                      >
                        <td className="px-4 py-3">
                          <div className="font-medium text-stone-900">{u.nombre}</div>
                          <div className="text-xs text-stone-500">{u.ciudad}</div>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-stone-700 tabular-nums">
                          {u.telefono || '—'}
                        </td>
                        <td className="px-4 py-3 text-xs text-stone-600">
                          {u.email || <span className="text-stone-400">Sin correo</span>}
                        </td>
                        <td className="px-4 py-3 font-semibold text-stone-800">
                          {u.obtenerEtiquetaRol()}
                        </td>
                        <td className="px-4 py-3">
                          {u.rol === 'dueno' ? (
                            u.estaVerificado() ? (
                              <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800 whitespace-nowrap">
                                <BadgeCheck className="h-3.5 w-3.5" />
                                Verificado
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 whitespace-nowrap">
                                <ShieldAlert className="h-3.5 w-3.5" />
                                Sin permiso
                              </span>
                            )
                          ) : (
                            <span className="text-xs text-stone-400">—</span>
                          )}
                        </td>
                        <td
                          className={`px-4 py-3 text-xs font-semibold capitalize ${
                            u.estaActivo() ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {u.estado}
                        </td>
                        <td
                          className="px-4 py-3 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => abrirDetalleUsuario(u)}
                              className="inline-flex items-center gap-1 rounded-md border border-stone-300 bg-white px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100 whitespace-nowrap"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              Ver datos
                            </button>

                            {admin.puedeVerificarDueno(u) && (
                              <button
                                type="button"
                                onClick={() => alternarVerificacionDueno(u)}
                                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                                  u.estaVerificado()
                                    ? 'border border-amber-300 bg-white text-amber-800 hover:bg-amber-50'
                                    : 'bg-emerald-700 text-white hover:bg-emerald-800'
                                }`}
                              >
                                <BadgeCheck className="h-3.5 w-3.5" />
                                {u.estaVerificado() ? 'Quitar insignia' : 'Dar insignia'}
                              </button>
                            )}

                            {admin.puedeCambiarEstadoUsuario(u.id) ? (
                              <button
                                type="button"
                                onClick={() => alternarUsuario(u)}
                                className="rounded-md border border-stone-300 px-3 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100 whitespace-nowrap"
                              >
                                {u.estaActivo() ? 'Suspender' : 'Activar'}
                              </button>
                            ) : (
                              <span className="text-xs text-stone-400">Tu cuenta</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                    {usuariosFiltrados.length === 0 && (
                      <tr>
                        <td colSpan={7} className="px-4 py-8 text-center text-sm text-stone-500">
                          No hay usuarios que coincidan con este filtro.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white p-4">
                <div className="flex flex-wrap items-center gap-1 rounded-lg bg-stone-100 p-1">
                  {(
                    [
                      { id: 'todas', label: 'Todas' },
                      { id: 'confirmada', label: 'Confirmadas' },
                      { id: 'pendiente', label: 'Pendientes' },
                      { id: 'cancelada', label: 'Canceladas' },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setFiltroEstadoReserva(st.id)}
                      className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                        filtroEstadoReserva === st.id
                          ? 'bg-white text-stone-950 shadow-xs'
                          : 'text-stone-600 hover:text-stone-950'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>

                <div className="relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                  <input
                    type="text"
                    value={busquedaReserva}
                    onChange={(e) => setBusquedaReserva(e.target.value)}
                    placeholder="Código, cliente o cancha..."
                    className="w-full rounded-lg border border-stone-300 py-1.5 pl-9 pr-3 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-stone-200 bg-stone-50 text-xs font-semibold text-stone-600">
                      <th className="px-4 py-3">Código</th>
                      <th className="px-4 py-3">Cliente</th>
                      <th className="px-4 py-3">Cancha</th>
                      <th className="px-4 py-3">Fecha y Bloque</th>
                      <th className="px-4 py-3">Pago</th>
                      <th className="px-4 py-3 text-right">Monto</th>
                      <th className="px-4 py-3">Estado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {reservasFiltradas.map((r) => (
                      <tr key={`${typeof r.id}:${r.id}`} className="hover:bg-stone-50/80">
                        <td className="px-4 py-3 font-mono text-xs font-semibold tabular-nums">
                          {r.codigoReserva}
                        </td>
                        <td className="px-4 py-3 text-stone-900">{r.clienteNombre}</td>
                        <td className="px-4 py-3 text-stone-700">{r.canchaNombre}</td>
                        <td className="px-4 py-3 font-mono text-xs text-stone-600 tabular-nums">
                          {r.fecha} · {r.horaInicio}-{r.horaFin}
                        </td>
                        <td className="px-4 py-3 text-xs text-stone-700">
                          {r.pago?.metodo || '—'} ({r.pago?.estado || '—'})
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-stone-950 tabular-nums">
                          S/ {r.montoTotal.toFixed(2)}
                        </td>
                        <td
                          className={`px-4 py-3 text-xs font-semibold capitalize ${
                            r.estado === 'confirmada'
                              ? 'text-emerald-700'
                              : r.estado === 'pendiente'
                                ? 'text-amber-700'
                                : r.estado === 'cancelada'
                                  ? 'text-red-700'
                                  : 'text-stone-700'
                          }`}
                        >
                          {r.estado}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Modal de Ficha Completa del Usuario al hacer clic */}
      {usuarioDetalle && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-usuario-detalle-titulo"
          onClick={() => setUsuarioDetalleId(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-slate-500 tabular-nums">
                    ID #{String(usuarioDetalle.id)}
                  </span>
                  <span className="text-slate-300">·</span>
                  <span className="text-xs font-semibold text-emerald-700">
                    {usuarioDetalle.obtenerEtiquetaRol()}
                  </span>
                  <span className="text-slate-300">·</span>
                  <span
                    className={`text-xs font-semibold capitalize ${
                      usuarioDetalle.estaActivo() ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {usuarioDetalle.estado}
                  </span>
                </div>
                <h2
                  id="modal-usuario-detalle-titulo"
                  className="mt-1 font-display text-2xl font-bold text-slate-950"
                >
                  {usuarioDetalle.nombre}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setUsuarioDetalleId(null)}
                aria-label="Cerrar ficha del usuario"
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <span className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                  <Phone className="h-3.5 w-3.5 text-emerald-700" />
                  Número de celular
                </span>
                <p className="mt-1 font-mono text-sm font-semibold text-slate-950 tabular-nums">
                  {usuarioDetalle.telefono || 'No registrado'}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <span className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                  <Mail className="h-3.5 w-3.5 text-emerald-700" />
                  Correo electrónico
                </span>
                <p className="mt-1 break-all text-sm font-medium text-slate-950">
                  {usuarioDetalle.email || 'Sin correo (registro por número)'}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <span className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                  <MapPin className="h-3.5 w-3.5 text-emerald-700" />
                  Ciudad y registro
                </span>
                <p className="mt-1 text-sm font-semibold text-slate-950">{usuarioDetalle.ciudad}</p>
                <p className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums">
                  {usuarioDetalle.fechaRegistro.slice(0, 16).replace('T', ' ')}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <span className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                  <User className="h-3.5 w-3.5 text-emerald-700" />
                  Actividad registrada
                </span>
                <p className="mt-1 font-mono text-sm font-semibold text-slate-950 tabular-nums">
                  {canchas.filter((c) => String(c.duenoId) === String(usuarioDetalle.id)).length}{' '}
                  canchas ·{' '}
                  {reservas.filter((r) => String(r.clienteId) === String(usuarioDetalle.id)).length}{' '}
                  reservas
                </p>
              </div>
            </div>

            {/* Seguridad de contraseña (cifrada) + Asignación con clave visible para entrega */}
            <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <KeyRound className="h-3.5 w-3.5 text-emerald-700" />
                    Credencial y Contraseña
                  </span>
                  <p className="mt-1 text-xs text-slate-600">
                    {usuarioDetalle.tienePassword
                      ? 'Por seguridad, la contraseña elegida por el usuario se guarda cifrada (scrypt) y no es visible. Puedes asignar o generar una nueva contraseña visible abajo para entregársela.'
                      : typeof usuarioDetalle.id === 'string'
                        ? 'Acceso autenticado mediante cuenta Google (sin contraseña local).'
                        : 'Sin contraseña asignada aún.'}
                  </p>
                </div>
                {usuarioDetalle.tienePassword && (
                  <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 whitespace-nowrap">
                    Cifrada (scrypt)
                  </span>
                )}
              </div>

              {typeof usuarioDetalle.id === 'number' &&
                usuarioDetalle.rol !== 'admin' &&
                adminToken && (
                  <form
                    onSubmit={(e) => manejarRestablecerPasswordUsuario(e, usuarioDetalle)}
                    className="mt-3 space-y-2.5 border-t border-slate-100 pt-3"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative flex-1 min-w-[200px]">
                        <input
                          type={mostrarNuevaPassword ? 'text' : 'password'}
                          minLength={6}
                          required
                          value={nuevaPasswordUsuario}
                          onChange={(e) => setNuevaPasswordUsuario(e.target.value)}
                          placeholder="Nueva contraseña (mín. 6 caracteres)"
                          className="w-full rounded-lg border border-slate-300 py-1.5 pl-3 pr-9 font-mono text-xs text-slate-900 placeholder:font-sans focus:border-emerald-700 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setMostrarNuevaPassword((v) => !v)}
                          aria-label={mostrarNuevaPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                          className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-500 hover:text-slate-900"
                        >
                          {mostrarNuevaPassword ? (
                            <EyeOff className="h-3.5 w-3.5" />
                          ) : (
                            <Eye className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={generarClaveTemporal}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Generar clave
                      </button>

                      <button
                        type="submit"
                        disabled={cambiandoPassword}
                        className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap"
                      >
                        {cambiandoPassword ? 'Guardando...' : 'Asignar contraseña'}
                      </button>
                    </div>

                    {passwordAsignadaReciente && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs">
                        <div className="text-emerald-950">
                          <span className="font-medium">Nueva contraseña asignada:</span>{' '}
                          <span className="font-mono font-bold select-all">
                            {passwordAsignadaReciente}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={copiarPasswordAsignada}
                          className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                        >
                          {copiadoPassword ? (
                            <>
                              <Check className="h-3 w-3" />
                              Copiada
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              Copiar
                            </>
                          )}
                        </button>
                      </div>
                    )}

                    {mensajePassword && !passwordAsignadaReciente && (
                      <p className="w-full text-xs font-medium text-emerald-700">{mensajePassword}</p>
                    )}
                  </form>
                )}
            </div>

            {/* Acciones directas de administrador sobre el usuario */}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <div className="flex flex-wrap items-center gap-2">
                {admin.puedeVerificarDueno(usuarioDetalle) && (
                  <button
                    type="button"
                    onClick={() => alternarVerificacionDueno(usuarioDetalle)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                      usuarioDetalle.estaVerificado()
                        ? 'border border-amber-300 bg-white text-amber-800 hover:bg-amber-50'
                        : 'bg-emerald-700 text-white hover:bg-emerald-800'
                    }`}
                  >
                    <BadgeCheck className="h-4 w-4" />
                    {usuarioDetalle.estaVerificado()
                      ? 'Quitar insignia anti-fraude'
                      : 'Otorgar insignia anti-fraude'}
                  </button>
                )}

                {admin.puedeCambiarEstadoUsuario(usuarioDetalle.id) && (
                  <button
                    type="button"
                    onClick={() => alternarUsuario(usuarioDetalle)}
                    className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                  >
                    {usuarioDetalle.estaActivo() ? 'Suspender cuenta' : 'Reactivar cuenta'}
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setUsuarioDetalleId(null)}
                className="rounded-lg bg-slate-100 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-200"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
