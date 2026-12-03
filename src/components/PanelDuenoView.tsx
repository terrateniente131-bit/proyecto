import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  BadgeCheck,
  Bell,
  CheckCheck,
  CheckCircle2,
  ClipboardCheck,
  ImagePlus,
  Plus,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  Cancha,
  Dueno,
  Horario,
  Reserva,
  type EntityId,
  type EstadoReserva,
  type TipoFutbol,
  type UsuarioConcreto,
} from '../models/index.ts';
import {
  actualizarCancha,
  actualizarEstadoReservaDueno,
  agregarHorarioDueno,
  alternarDisponibilidadHorario,
  aprobarReservaPorCodigoDueno,
  eliminarCancha,
  eliminarHorarioDueno,
  registrarCanchaDueno,
  type NotificacionItem,
} from '../services/api.ts';
import {
  actualizarCanchaCloud,
  actualizarEstadoReservaDuenoCloud,
  agregarHorarioCloud,
  alternarDisponibilidadHorarioCloud,
  aprobarReservaPorCodigoCloud,
  eliminarCanchaCloud,
  eliminarHorarioCloud,
  registrarCanchaCloud,
} from '../services/firebaseApi.ts';

interface PanelDuenoViewProps {
  usuario: UsuarioConcreto | null;
  authToken?: string | null;
  canchas: Cancha[];
  reservas: Reserva[];
  notificaciones?: NotificacionItem[];
  onMarcarNotificacionLeida?: (id: number) => void;
  onMarcarTodasNotificacionesLeidas?: () => void;
  cargando: boolean;
  ventanaExterna?: 'solicitudes' | 'canchas';
  onCambiarVentanaExterna?: (ventana: 'solicitudes' | 'canchas') => void;
  abrirFormularioSignal?: number;
  onAbrirAuthRegistroDueno: () => void;
  onRecargar: () => Promise<void>;
}

const IMAGENES_CANCHAS = [
  { label: 'Fútbol 7 · Wari', url: '/src/assets/images/cancha_wari_futbol7_1796043610909.jpg' },
  {
    label: 'Nocturna · Nazarenas',
    url: '/src/assets/images/cancha_nazarenas_futbol6_1796043611154.jpg',
  },
  {
    label: 'Fútbol 11 · Yanamilla',
    url: '/src/assets/images/cancha_yanamilla_futbol11_1796043622784.jpg',
  },
  {
    label: 'Techada · Huamanga',
    url: '/src/assets/images/cancha_huamanga_futbol5_1796043612121.jpg',
  },
];

const DIAS_SEMANA = [
  'Todos los días',
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
  'Domingo',
];

function agruparHorariosPorDia(horarios: Horario[]): Array<{ dia: string; items: Horario[] }> {
  const mapa = new Map<string, Horario[]>();
  for (const dia of DIAS_SEMANA) {
    mapa.set(dia, []);
  }
  for (const h of horarios) {
    const clave = DIAS_SEMANA.includes(h.diaSemana) ? h.diaSemana : 'Todos los días';
    const lista = mapa.get(clave) || [];
    lista.push(h);
    mapa.set(clave, lista);
  }
  return Array.from(mapa.entries())
    .filter(([, items]) => items.length > 0)
    .map(([dia, items]) => ({ dia, items }));
}

async function comprimirImagenAWebDataUrl(archivo: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('El archivo no es una imagen válida.'));
      img.onload = () => {
        const intentar = (maxAncho: number, calidad: number): string => {
          const escala = img.width > maxAncho ? maxAncho / img.width : 1;
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * escala);
          canvas.height = Math.round(img.height * escala);
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            throw new Error('No se pudo procesar la foto.');
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          return canvas.toDataURL('image/jpeg', calidad);
        };
        try {
          let resultado = intentar(720, 0.68);
          if (resultado.length > 320_000) {
            resultado = intentar(560, 0.5);
          }
          resolve(resultado);
        } catch (err) {
          reject(err instanceof Error ? err : new Error('No se pudo procesar la foto.'));
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(archivo);
  });
}

export function PanelDuenoView({
  usuario,
  authToken = null,
  canchas,
  reservas,
  notificaciones = [],
  onMarcarNotificacionLeida,
  onMarcarTodasNotificacionesLeidas,
  cargando,
  ventanaExterna,
  onCambiarVentanaExterna,
  abrirFormularioSignal = 0,
  onAbrirAuthRegistroDueno,
  onRecargar,
}: PanelDuenoViewProps) {
  const [ventanaInterna, setVentanaInterna] = useState<'solicitudes' | 'canchas'>(
    ventanaExterna ?? 'solicitudes',
  );
  const ventanaActiva = ventanaExterna ?? ventanaInterna;
  const setVentanaActiva = (v: 'solicitudes' | 'canchas') => {
    setVentanaInterna(v);
    onCambiarVentanaExterna?.(v);
  };
  const [mostrarFormulario, setMostrarFormulario] = useState(false);

  useEffect(() => {
    if (abrirFormularioSignal > 0 && usuario && (usuario.rol === 'admin' || usuario.estaVerificado())) {
      setVentanaInterna('canchas');
      setMostrarFormulario(true);
    }
  }, [abrirFormularioSignal, usuario]);
  const [nombre, setNombre] = useState('');
  const [ciudad, setCiudad] = useState('Ayacucho');
  const [distrito, setDistrito] = useState('Huamanga');
  const [direccion, setDireccion] = useState('');
  const [tipoFutbol, setTipoFutbol] = useState<TipoFutbol>('Fútbol 7');
  const [precioHora, setPrecioHora] = useState('90');
  const [descripcion, setDescripcion] = useState('');
  const [servicios, setServicios] = useState('Iluminación LED, Vestuarios, Balón incluido');
  const [imagenUrl, setImagenUrl] = useState(IMAGENES_CANCHAS[0].url);
  const [nombreArchivoFoto, setNombreArchivoFoto] = useState('');
  const [procesandoFoto, setProcesandoFoto] = useState(false);
  const [errorForm, setErrorForm] = useState('');
  const [guardando, setGuardando] = useState(false);

  const [nuevoHorarioCanchaId, setNuevoHorarioCanchaId] = useState<EntityId | null>(null);
  const [diaSeleccionado, setDiaSeleccionado] = useState('Lunes');
  const [horaInicio, setHoraInicio] = useState('17:00');
  const [horaFin, setHoraFin] = useState('18:00');

  const [editPrecioId, setEditPrecioId] = useState<EntityId | null>(null);
  const [editPrecioValor, setEditPrecioValor] = useState('');
  const [confirmEliminarCanchaId, setConfirmEliminarCanchaId] = useState<EntityId | null>(null);

  // Estado de ventana de Solicitudes y Aprobación por Código
  const [codigoAprobar, setCodigoAprobar] = useState('');
  const [aprobandoCodigo, setAprobandoCodigo] = useState(false);
  const [errorAprobacion, setErrorAprobacion] = useState('');
  const [mensajeAprobacion, setMensajeAprobacion] = useState('');
  const [filtroEstadoSolicitud, setFiltroEstadoSolicitud] = useState<'todas' | EstadoReserva>('todas');
  const [busquedaSolicitud, setBusquedaSolicitud] = useState('');
  const [confirmCancelarReservaId, setConfirmCancelarReservaId] = useState<EntityId | null>(null);
  const inputCodigoRef = useRef<HTMLInputElement | null>(null);

  if (!usuario || (usuario.rol !== 'dueno' && usuario.rol !== 'admin')) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6">
        <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center">
          <h1 className="font-display text-2xl font-bold text-stone-950">Panel del Dueño</h1>
          <p className="mt-2 text-sm text-stone-600">
            Regístrate o inicia sesión con una cuenta de tipo Dueño para publicar tu campo de
            grass con foto, organizar horarios por día de la semana y gestionar tus reservas.
          </p>
          <button
            type="button"
            onClick={onAbrirAuthRegistroDueno}
            className="mt-6 rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
          >
            Ingresar o Registrarme como Dueño
          </button>
        </div>
      </div>
    );
  }

  const dueno = usuario instanceof Dueno ? usuario : null;
  const puedePublicar = usuario.rol === 'admin' || (dueno ? dueno.puedePublicarCancha() : usuario.estaVerificado());
  const ingresosConfirmados = dueno
    ? dueno.calcularIngresosConfirmados(reservas)
    : reservas
        .filter((r) => r.estado === 'confirmada' || r.estado === 'completada')
        .reduce((acc, r) => acc + r.montoTotal, 0);

  const reservasPendientes = reservas.filter((r) => r.estado === 'pendiente').length;
  const reservasActivas = reservas.filter(
    (r) => r.estado === 'confirmada' || r.estado === 'pendiente',
  ).length;

  const codigoNormalizado = codigoAprobar.trim().toUpperCase();
  const solicitudCoincidente = codigoNormalizado
    ? reservas.find((r) => r.codigoReserva.toUpperCase() === codigoNormalizado) || null
    : null;

  const solicitudesFiltradas = reservas.filter((r) => {
    if (filtroEstadoSolicitud !== 'todas' && r.estado !== filtroEstadoSolicitud) {
      return false;
    }
    if (busquedaSolicitud.trim()) {
      const q = busquedaSolicitud.trim().toLowerCase();
      return (
        r.codigoReserva.toLowerCase().includes(q) ||
        r.clienteNombre.toLowerCase().includes(q) ||
        r.canchaNombre.toLowerCase().includes(q) ||
        r.clienteTelefono.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const usarApiLocal = Boolean(authToken && typeof usuario.id === 'number');

  async function manejarSeleccionarFoto(e: ChangeEvent<HTMLInputElement>) {
    const archivo = e.target.files?.[0];
    if (!archivo) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(archivo.type)) {
      setErrorForm('Sube una imagen en formato JPG, PNG o WebP.');
      return;
    }
    setErrorForm('');
    setProcesandoFoto(true);
    try {
      const dataUrl = await comprimirImagenAWebDataUrl(archivo);
      setImagenUrl(dataUrl);
      setNombreArchivoFoto(archivo.name);
    } catch (err) {
      setErrorForm(err instanceof Error ? err.message : 'No se pudo cargar la foto.');
    } finally {
      setProcesandoFoto(false);
    }
  }

  async function manejarCrearCancha(e: FormEvent) {
    e.preventDefault();
    if (!usuario) return;
    if (!puedePublicar) {
      setErrorForm(
        'Necesitas la insignia de verificación del administrador antes de poder publicar un campo de grass.',
      );
      return;
    }
    setErrorForm('');
    setGuardando(true);
    try {
      const payload = {
        nombre,
        ciudad,
        distrito,
        direccion,
        tipoFutbol,
        precioHora: Number(precioHora),
        descripcion,
        servicios,
        imagenUrl,
      };
      if (usarApiLocal && authToken) {
        await registrarCanchaDueno(authToken, payload);
      } else {
        await registrarCanchaCloud(usuario, payload);
      }
      setNombre('');
      setDireccion('');
      setDescripcion('');
      setNombreArchivoFoto('');
      setImagenUrl(IMAGENES_CANCHAS[0].url);
      setMostrarFormulario(false);
      await onRecargar();
    } catch (err) {
      setErrorForm(err instanceof Error ? err.message : 'No se pudo registrar la cancha.');
    } finally {
      setGuardando(false);
    }
  }

  async function manejarAgregarHorario(canchaId: EntityId) {
    if (!usuario) return;
    setErrorForm('');
    try {
      if (usarApiLocal && authToken && typeof canchaId === 'number') {
        await agregarHorarioDueno(authToken, {
          canchaId,
          diaSemana: diaSeleccionado,
          horaInicio,
          horaFin,
        });
      } else {
        await agregarHorarioCloud(String(usuario.id), {
          canchaId: String(canchaId),
          diaSemana: diaSeleccionado,
          horaInicio,
          horaFin,
        });
      }
      setNuevoHorarioCanchaId(null);
      await onRecargar();
    } catch (err) {
      setErrorForm(err instanceof Error ? err.message : 'Error al agregar horario.');
    }
  }

  async function manejarAlternarHorario(horario: Horario) {
    if (!usuario) return;
    try {
      if (usarApiLocal && authToken && typeof horario.id === 'number') {
        await alternarDisponibilidadHorario(authToken, horario.id);
      } else {
        await alternarDisponibilidadHorarioCloud(String(horario.id), horario.disponible);
      }
      await onRecargar();
    } catch (err) {
      setErrorForm(err instanceof Error ? err.message : 'No se pudo actualizar el horario.');
    }
  }

  async function manejarGuardarPrecio(canchaId: EntityId) {
    if (!usuario) return;
    const val = Number(editPrecioValor);
    if (!Number.isFinite(val) || val <= 0) return;
    try {
      if (usarApiLocal && authToken && typeof canchaId === 'number') {
        await actualizarCancha(authToken, canchaId, { precioHora: val });
      } else {
        await actualizarCanchaCloud(String(canchaId), { precioHora: val });
      }
      setEditPrecioId(null);
      await onRecargar();
    } catch (err) {
      setErrorForm(err instanceof Error ? err.message : 'No se pudo actualizar el precio.');
    }
  }

  async function manejarEstadoCancha(cancha: Cancha) {
    if (!usuario) return;
    const siguiente = cancha.estado === 'activa' ? 'inactiva' : 'activa';
    if (siguiente === 'activa' && !puedePublicar) {
      setErrorForm(
        'Tu cuenta requiere la insignia de verificación del administrador para activar publicaciones.',
      );
      return;
    }
    try {
      if (usarApiLocal && authToken && typeof cancha.id === 'number') {
        await actualizarCancha(authToken, cancha.id, { estado: siguiente });
      } else {
        await actualizarCanchaCloud(String(cancha.id), { estado: siguiente });
      }
      await onRecargar();
    } catch (err) {
      setErrorForm(err instanceof Error ? err.message : 'No se pudo actualizar la cancha.');
    }
  }

  async function manejarEliminarCancha(canchaId: EntityId) {
    if (!usuario) return;
    try {
      if (usarApiLocal && authToken && typeof canchaId === 'number') {
        await eliminarCancha(authToken, canchaId);
      } else {
        await eliminarCanchaCloud(String(canchaId));
      }
      setConfirmEliminarCanchaId(null);
      await onRecargar();
    } catch (err) {
      setErrorForm(err instanceof Error ? err.message : 'No se pudo eliminar la cancha.');
    }
  }

  async function manejarEliminarHorario(horarioId: EntityId) {
    if (!usuario) return;
    try {
      if (usarApiLocal && authToken && typeof horarioId === 'number') {
        await eliminarHorarioDueno(authToken, horarioId);
      } else {
        await eliminarHorarioCloud(String(horarioId));
      }
      await onRecargar();
    } catch (err) {
      setErrorForm(err instanceof Error ? err.message : 'No se pudo eliminar el horario.');
    }
  }

  async function manejarEstadoReserva(reserva: Reserva, estado: EstadoReserva) {
    if (!usuario) return;
    setErrorAprobacion('');
    setMensajeAprobacion('');
    try {
      if (usarApiLocal && authToken && typeof reserva.id === 'number') {
        await actualizarEstadoReservaDueno(authToken, reserva.id, estado);
      } else {
        await actualizarEstadoReservaDuenoCloud(reserva, estado);
      }
      setConfirmCancelarReservaId(null);
      if (estado === 'confirmada') {
        setMensajeAprobacion(
          `Reserva ${reserva.codigoReserva} aprobada para ${reserva.clienteNombre}.`,
        );
      }
      await onRecargar();
    } catch (err) {
      setErrorAprobacion(
        err instanceof Error ? err.message : 'No se pudo actualizar el estado de la reserva.',
      );
    }
  }

  async function manejarAprobarPorCodigo(e: FormEvent) {
    e.preventDefault();
    if (!usuario) return;
    const codigo = codigoAprobar.trim().toUpperCase();
    if (!codigo) {
      setErrorAprobacion('Ingresa el código de reserva del cliente.');
      return;
    }
    setErrorAprobacion('');
    setMensajeAprobacion('');
    setAprobandoCodigo(true);
    try {
      const aprobada =
        usarApiLocal && authToken
          ? await aprobarReservaPorCodigoDueno(authToken, codigo)
          : await aprobarReservaPorCodigoCloud(String(usuario.id), codigo, usuario.rol === 'admin');
      setMensajeAprobacion(
        `Reserva ${aprobada.codigoReserva} aprobada para ${aprobada.clienteNombre} (${aprobada.canchaNombre} · ${aprobada.fecha} ${aprobada.horaInicio}-${aprobada.horaFin}).`,
      );
      setCodigoAprobar('');
      await onRecargar();
    } catch (err) {
      setErrorAprobacion(
        err instanceof Error ? err.message : 'No se pudo aprobar la reserva con ese código.',
      );
    } finally {
      setAprobandoCodigo(false);
    }
  }

  function cargarCodigoEnBuscador(codigo: string) {
    setCodigoAprobar(codigo);
    setErrorAprobacion('');
    setMensajeAprobacion('');
    inputCodigoRef.current?.focus();
    inputCodigoRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  return (
    <div className="mx-auto max-w-7xl space-y-7 px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-3xl font-bold text-stone-950">Panel del Propietario</h1>
            {puedePublicar ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                <BadgeCheck className="h-4 w-4" />
                Propietario Verificado
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">
                <ShieldAlert className="h-4 w-4" />
                Pendiente de insignia
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-stone-600">
            {usuario.nombre} · Solicitudes de reserva, aprobación por código y gestión de tus campos
          </p>
        </div>
        <button
          type="button"
          disabled={!puedePublicar}
          onClick={() => {
            setVentanaActiva('canchas');
            setMostrarFormulario((v) => (ventanaActiva === 'canchas' ? !v : true));
          }}
          title={
            puedePublicar
              ? 'Publicar nuevo campo de grass'
              : 'El administrador debe otorgarte la insignia de verificación primero'
          }
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-stone-300 disabled:text-stone-600 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          {!puedePublicar
            ? 'Publicación bloqueada'
            : ventanaActiva === 'canchas' && mostrarFormulario
              ? 'Cerrar Formulario'
              : 'Registrar Nuevo Grass'}
        </button>
      </div>

      {!puedePublicar && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"
        >
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <div>
            <p className="font-semibold">
              Verificación anti-fraude requerida para publicar canchas
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-amber-900">
              Para proteger a los jugadores contra complejos falsos, el administrador debe revisar tu
              cuenta y otorgarte la <strong>insignia de verificación</strong> antes de que puedas
              registrar o activar un campo de grass.
            </p>
          </div>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-stone-200 bg-white p-5">
          <span className="text-xs font-medium text-stone-500">Por Aprobar</span>
          <p className="mt-1 font-mono text-2xl font-bold text-amber-700 tabular-nums">
            {reservasPendientes}
          </p>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-5">
          <span className="text-xs font-medium text-stone-500">Reservas Activas</span>
          <p className="mt-1 font-mono text-2xl font-bold text-stone-950 tabular-nums">
            {reservasActivas}
          </p>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-5">
          <span className="text-xs font-medium text-stone-500">Canchas Registradas</span>
          <p className="mt-1 font-mono text-2xl font-bold text-stone-950 tabular-nums">
            {canchas.length}
          </p>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-5">
          <span className="text-xs font-medium text-stone-500">Ingresos Confirmados</span>
          <p className="mt-1 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
            S/ {ingresosConfirmados.toFixed(2)}
          </p>
        </div>
      </div>

      {/* Selector de Ventanas del Propietario */}
      <div
        role="tablist"
        aria-label="Ventanas del propietario"
        className="inline-flex flex-wrap gap-1.5 rounded-xl border border-stone-200 bg-white p-1.5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={ventanaActiva === 'solicitudes'}
          onClick={() => setVentanaActiva('solicitudes')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap ${
            ventanaActiva === 'solicitudes'
              ? 'bg-emerald-700 text-white'
              : 'text-stone-700 hover:bg-stone-100'
          }`}
        >
          <ClipboardCheck className="h-4 w-4" />
          <span>Solicitudes de Reserva</span>
          <span
            className={`rounded-md px-1.5 py-0.5 font-mono text-xs tabular-nums ${
              ventanaActiva === 'solicitudes'
                ? 'bg-emerald-800 text-emerald-50'
                : 'bg-stone-100 text-stone-700'
            }`}
          >
            {reservas.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={ventanaActiva === 'canchas'}
          onClick={() => setVentanaActiva('canchas')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap ${
            ventanaActiva === 'canchas'
              ? 'bg-emerald-700 text-white'
              : 'text-stone-700 hover:bg-stone-100'
          }`}
        >
          <span>Mis Canchas y Horarios</span>
          <span
            className={`rounded-md px-1.5 py-0.5 font-mono text-xs tabular-nums ${
              ventanaActiva === 'canchas'
                ? 'bg-emerald-800 text-emerald-50'
                : 'bg-stone-100 text-stone-700'
            }`}
          >
            {canchas.length}
          </span>
        </button>
      </div>

      {ventanaActiva === 'solicitudes' && (
        <div className="space-y-6">
          {/* Bandeja de Notificaciones en Vivo */}
          <section className="rounded-xl border border-stone-200 bg-white p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Bell className="h-5 w-5 text-emerald-700 shrink-0" />
                <div>
                  <h2 className="font-display text-lg font-bold text-stone-950">
                    Bandeja de Notificaciones
                  </h2>
                  <p className="text-xs text-stone-500">
                    Cada reserva o cancelación de tus clientes llega aquí al instante.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {notificaciones.some((n) => !n.leida) && (
                  <>
                    <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-mono text-xs font-semibold text-emerald-800 tabular-nums">
                      {notificaciones.filter((n) => !n.leida).length} sin leer
                    </span>
                    {onMarcarTodasNotificacionesLeidas && (
                      <button
                        type="button"
                        onClick={() => onMarcarTodasNotificacionesLeidas()}
                        className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-100"
                      >
                        <CheckCheck className="h-3.5 w-3.5 text-emerald-700" />
                        Marcar todas leídas
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            {notificaciones.length === 0 ? (
              <div className="rounded-lg border border-dashed border-stone-200 bg-stone-50 px-4 py-5 text-center text-xs text-stone-500">
                Aún no tienes notificaciones en tu bandeja. Cuando un cliente separe una cancha
                desde cualquier computadora, aparecerá aquí inmediatamente.
              </div>
            ) : (
              <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                {notificaciones.slice(0, 12).map((notif) => {
                  const reservaAsociada = notif.reservaId
                    ? reservas.find((r) => r.id === notif.reservaId)
                    : undefined;
                  return (
                    <div
                      key={notif.id}
                      className={`flex flex-wrap items-start justify-between gap-3 rounded-lg border px-4 py-3 text-xs transition-colors ${
                        notif.leida
                          ? 'border-stone-200 bg-white'
                          : 'border-emerald-200 bg-emerald-50/60'
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {!notif.leida && (
                            <span className="inline-block h-2 w-2 rounded-full bg-emerald-600" />
                          )}
                          <span className="font-bold text-stone-950">{notif.titulo}</span>
                          <span className="font-mono text-[11px] text-stone-400">
                            {new Date(
                              notif.fechaCreacion.includes('T')
                                ? notif.fechaCreacion
                                : `${notif.fechaCreacion.replace(' ', 'T')}Z`,
                            ).toLocaleString('es-PE', {
                              day: '2-digit',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        <p className="text-stone-700 leading-relaxed">{notif.mensaje}</p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {reservaAsociada && reservaAsociada.estado === 'pendiente' && (
                          <button
                            type="button"
                            onClick={() => cargarCodigoEnBuscador(reservaAsociada.codigoReserva)}
                            className="rounded-md bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
                          >
                            Usar código
                          </button>
                        )}
                        {!notif.leida && onMarcarNotificacionLeida && (
                          <button
                            type="button"
                            onClick={() => onMarcarNotificacionLeida(notif.id)}
                            className="rounded-md border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-700 hover:bg-stone-100 whitespace-nowrap"
                          >
                            Marcar leída
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Ventana de Aprobación por Código */}
          <section className="rounded-xl border border-stone-200 bg-white p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-bold text-stone-950">
                  Aprobar Reserva por Código
                </h2>
                <p className="mt-1 text-sm text-stone-600">
                  Ingresa el código que presenta el jugador en recepción (ej.{' '}
                  <span className="font-mono font-semibold text-stone-800">PK-2026-102</span>) o
                  selecciónalo de la lista inferior para validar su turno y pago.
                </p>
              </div>
              {reservasPendientes > 0 && (
                <span className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 tabular-nums">
                  {reservasPendientes}{' '}
                  {reservasPendientes === 1 ? 'solicitud pendiente' : 'solicitudes pendientes'}
                </span>
              )}
            </div>

            <form onSubmit={manejarAprobarPorCodigo} className="flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <input
                  ref={inputCodigoRef}
                  type="text"
                  value={codigoAprobar}
                  onChange={(e) => {
                    setCodigoAprobar(e.target.value.toUpperCase());
                    setErrorAprobacion('');
                  }}
                  placeholder="Ingresa el código de reserva (ej. PK-2026-102)"
                  aria-label="Código de reserva"
                  className="w-full rounded-lg border border-stone-300 bg-stone-50/50 px-4 py-2.5 pr-10 font-mono text-sm font-semibold uppercase tracking-wide text-stone-950 placeholder:font-sans placeholder:font-normal placeholder:normal-case placeholder:tracking-normal focus:border-emerald-700 focus:bg-white focus:outline-none"
                />
                {codigoAprobar && (
                  <button
                    type="button"
                    aria-label="Limpiar código"
                    onClick={() => {
                      setCodigoAprobar('');
                      setErrorAprobacion('');
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-stone-400 hover:bg-stone-200 hover:text-stone-700"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                disabled={aprobandoCodigo || !codigoNormalizado}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap"
              >
                <CheckCircle2 className="h-4 w-4" />
                {aprobandoCodigo ? 'Validando...' : 'Aprobar Reserva'}
              </button>
            </form>

            {/* Vista previa en vivo del código ingresado */}
            {solicitudCoincidente && (
              <div className="rounded-lg border border-stone-200 bg-stone-50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-bold text-stone-950 tabular-nums">
                        {solicitudCoincidente.codigoReserva}
                      </span>
                      <span className="text-stone-400">·</span>
                      <span className="font-semibold text-stone-800">
                        {solicitudCoincidente.canchaNombre}
                      </span>
                      <span className="text-stone-400">·</span>
                      <span className="font-semibold capitalize text-stone-700">
                        Estado actual: {solicitudCoincidente.estado}
                      </span>
                    </div>
                    <p className="text-sm text-stone-700">
                      Jugador:{' '}
                      <span className="font-semibold text-stone-950">
                        {solicitudCoincidente.clienteNombre}
                      </span>{' '}
                      ({solicitudCoincidente.clienteTelefono}) · Turno:{' '}
                      <span className="font-mono tabular-nums">
                        {solicitudCoincidente.fecha} {solicitudCoincidente.horaInicio}-
                        {solicitudCoincidente.horaFin}
                      </span>
                    </p>
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-base font-bold text-stone-950 tabular-nums">
                      S/ {solicitudCoincidente.montoTotal.toFixed(2)}
                    </div>
                    <div className="text-xs text-stone-500">
                      {solicitudCoincidente.pago?.metodo || 'Efectivo'} (
                      {solicitudCoincidente.pago?.estado || 'pendiente'})
                    </div>
                  </div>
                </div>
              </div>
            )}

            {errorAprobacion && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700"
              >
                {errorAprobacion}
              </div>
            )}

            {mensajeAprobacion && (
              <div
                role="status"
                className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-medium text-emerald-900"
              >
                {mensajeAprobacion}
              </div>
            )}
          </section>

          {/* Listado de Solicitudes con Reserva */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-bold text-stone-950">
                  Solicitudes de Reserva en tus Canchas
                </h2>
                <p className="text-xs text-stone-500">
                  Revisa las solicitudes entrantes, carga su código o apruébalas directamente.
                </p>
              </div>

              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                <input
                  type="text"
                  value={busquedaSolicitud}
                  onChange={(e) => setBusquedaSolicitud(e.target.value)}
                  placeholder="Buscar por código, cliente o cancha..."
                  className="w-full rounded-lg border border-stone-300 bg-white py-2 pl-9 pr-3 text-xs text-stone-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'todas', label: 'Todas', count: reservas.length },
                  { id: 'pendiente', label: 'Pendientes', count: reservasPendientes },
                  {
                    id: 'confirmada',
                    label: 'Confirmadas',
                    count: reservas.filter((r) => r.estado === 'confirmada').length,
                  },
                  {
                    id: 'completada',
                    label: 'Completadas',
                    count: reservas.filter((r) => r.estado === 'completada').length,
                  },
                  {
                    id: 'cancelada',
                    label: 'Canceladas',
                    count: reservas.filter((r) => r.estado === 'cancelada').length,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFiltroEstadoSolicitud(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    filtroEstadoSolicitud === tab.id
                      ? 'border-emerald-700 bg-emerald-700 text-white'
                      : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="font-mono tabular-nums opacity-80">{tab.count}</span>
                </button>
              ))}
            </div>

            {cargando ? (
              <div className="h-36 animate-pulse rounded-xl border border-stone-200 bg-white" />
            ) : solicitudesFiltradas.length === 0 ? (
              <div className="rounded-xl border border-stone-200 bg-white p-8 text-center text-sm text-stone-600">
                No hay solicitudes que coincidan con el filtro seleccionado.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-stone-200 bg-stone-50 text-xs font-semibold text-stone-600">
                      <th className="px-4 py-3">Código</th>
                      <th className="px-4 py-3">Cliente</th>
                      <th className="px-4 py-3">Cancha</th>
                      <th className="px-4 py-3">Fecha y Hora</th>
                      <th className="px-4 py-3">Pago</th>
                      <th className="px-4 py-3 text-right">Monto</th>
                      <th className="px-4 py-3">Estado</th>
                      <th className="px-4 py-3 text-right">Gestión</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {solicitudesFiltradas.map((r) => (
                      <tr key={r.id} className="hover:bg-stone-50/80">
                        <td className="px-4 py-3">
                          <div className="font-mono text-xs font-bold text-stone-950 tabular-nums">
                            {r.codigoReserva}
                          </div>
                          {r.estado === 'pendiente' && (
                            <button
                              type="button"
                              onClick={() => cargarCodigoEnBuscador(r.codigoReserva)}
                              className="mt-1 text-[11px] font-semibold text-emerald-700 hover:text-emerald-900 hover:underline"
                            >
                              Usar código
                            </button>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-stone-900">{r.clienteNombre}</div>
                          <div className="text-xs text-stone-500">{r.clienteTelefono}</div>
                        </td>
                        <td className="px-4 py-3 text-stone-700">{r.canchaNombre}</td>
                        <td className="px-4 py-3 font-mono text-xs text-stone-700 tabular-nums whitespace-nowrap">
                          {r.fecha} · {r.horaInicio}-{r.horaFin}
                        </td>
                        <td className="px-4 py-3 text-xs text-stone-600">
                          <div className="font-medium text-stone-800">
                            {r.pago?.metodo || 'Efectivo'}
                          </div>
                          <div className="capitalize text-stone-500">
                            {r.pago?.estado || 'pendiente'}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-stone-950 tabular-nums whitespace-nowrap">
                          S/ {r.montoTotal.toFixed(2)}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-block rounded-md border px-2 py-0.5 text-xs font-semibold capitalize ${
                              r.estado === 'pendiente'
                                ? 'border-amber-200 bg-amber-50 text-amber-800'
                                : r.estado === 'confirmada'
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                  : r.estado === 'completada'
                                    ? 'border-stone-200 bg-stone-100 text-stone-800'
                                    : 'border-red-200 bg-red-50 text-red-700'
                            }`}
                          >
                            {r.estado}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {r.estado === 'pendiente' && (
                              <button
                                type="button"
                                onClick={() => manejarEstadoReserva(r, 'confirmada')}
                                className="rounded-md bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
                              >
                                Aprobar
                              </button>
                            )}
                            {r.estado === 'confirmada' && (
                              <button
                                type="button"
                                onClick={() => manejarEstadoReserva(r, 'completada')}
                                className="rounded-md border border-stone-300 px-2.5 py-1 text-xs font-semibold text-stone-800 hover:bg-stone-100 whitespace-nowrap"
                              >
                                Completar
                              </button>
                            )}
                            {(r.estado === 'pendiente' || r.estado === 'confirmada') &&
                              (confirmCancelarReservaId === r.id ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => manejarEstadoReserva(r, 'cancelada')}
                                    className="rounded-md bg-red-600 px-2 py-1 text-xs font-semibold text-white hover:bg-red-700 whitespace-nowrap"
                                  >
                                    Confirmar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmCancelarReservaId(null)}
                                    className="rounded-md border border-stone-300 px-2 py-1 text-xs text-stone-700 hover:bg-stone-100"
                                  >
                                    No
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmCancelarReservaId(r.id)}
                                  className="rounded-md border border-red-200 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 whitespace-nowrap"
                                >
                                  Cancelar
                                </button>
                              ))}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {ventanaActiva === 'canchas' && (
        <div className="space-y-6">
          {/* Formulario de Registro de Grass con Subida de Foto */}
          {mostrarFormulario && (
        <form
          onSubmit={manejarCrearCancha}
          className="rounded-xl border border-stone-200 bg-white p-6 space-y-6"
        >
          <div>
            <h2 className="font-display text-xl font-bold text-stone-950">
              Registrar Campo de Grass Sintético
            </h2>
            <p className="mt-1 text-sm text-stone-600">
              Completa los datos de tu cancha y sube una foto real para que los jugadores la
              reconozcan.
            </p>
          </div>

          {errorForm && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {errorForm}
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-8">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700">
                    Nombre del complejo
                  </label>
                  <input
                    type="text"
                    required
                    value={nombre}
                    onChange={(e) => setNombre(e.target.value)}
                    placeholder="Ej. Complejo Los Libertadores"
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700">Ciudad</label>
                  <select
                    value={ciudad}
                    onChange={(e) => setCiudad(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  >
                    <option value="Ayacucho">Ayacucho</option>
                    <option value="Huancayo">Huancayo</option>
                    <option value="Cusco">Cusco</option>
                    <option value="Lima">Lima</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700">Distrito</label>
                  <input
                    type="text"
                    required
                    value={distrito}
                    onChange={(e) => setDistrito(e.target.value)}
                    placeholder="Ej. Huamanga"
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700">Dirección</label>
                  <input
                    type="text"
                    required
                    value={direccion}
                    onChange={(e) => setDireccion(e.target.value)}
                    placeholder="Av. Independencia 320"
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700">Modalidad</label>
                  <select
                    value={tipoFutbol}
                    onChange={(e) => setTipoFutbol(e.target.value as TipoFutbol)}
                    className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  >
                    <option value="Fútbol 5">Fútbol 5</option>
                    <option value="Fútbol 6">Fútbol 6</option>
                    <option value="Fútbol 7">Fútbol 7</option>
                    <option value="Fútbol 11">Fútbol 11</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700">
                    Precio por hora (S/)
                  </label>
                  <input
                    type="number"
                    required
                    min="10"
                    step="1"
                    value={precioHora}
                    onChange={(e) => setPrecioHora(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700">
                  Servicios incluidos
                </label>
                <input
                  type="text"
                  value={servicios}
                  onChange={(e) => setServicios(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700">Descripción</label>
                <textarea
                  rows={2}
                  value={descripcion}
                  onChange={(e) => setDescripcion(e.target.value)}
                  placeholder="Detalles del grass sintético, iluminación y acceso..."
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>
            </div>

            {/* Columna de Foto del Grass */}
            <div className="space-y-3 lg:col-span-4">
              <span className="block text-xs font-semibold text-stone-700">
                Foto del campo de grass
              </span>

              <div className="overflow-hidden rounded-xl border border-stone-200 bg-stone-100">
                <img
                  src={imagenUrl}
                  alt="Vista previa del campo"
                  referrerPolicy="no-referrer"
                  className="aspect-[4/3] w-full object-cover"
                />
              </div>

              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-emerald-700 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900 transition-colors hover:bg-emerald-100">
                <ImagePlus className="h-4 w-4" />
                <span>
                  {procesandoFoto
                    ? 'Procesando imagen...'
                    : nombreArchivoFoto
                      ? `Foto cargada: ${nombreArchivoFoto}`
                      : 'Subir foto desde mi equipo'}
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={manejarSeleccionarFoto}
                  className="sr-only"
                />
              </label>

              <div>
                <span className="block text-[11px] font-medium text-stone-500">
                  O elige una foto de referencia:
                </span>
                <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                  {IMAGENES_CANCHAS.map((img) => (
                    <button
                      key={img.url}
                      type="button"
                      onClick={() => {
                        setImagenUrl(img.url);
                        setNombreArchivoFoto('');
                      }}
                      className={`rounded-md border px-2 py-1 text-left text-[11px] font-medium transition-colors truncate ${
                        imagenUrl === img.url && !nombreArchivoFoto
                          ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                          : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                      }`}
                    >
                      {img.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-3 border-t border-stone-100 pt-4">
            <button
              type="button"
              onClick={() => setMostrarFormulario(false)}
              className="rounded-lg border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={guardando || procesandoFoto}
              className="rounded-lg bg-emerald-700 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              {guardando ? 'Guardando...' : 'Publicar Grass'}
            </button>
          </div>
        </form>
      )}

      {/* Mis Canchas y Horarios por Día de la Semana */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-bold text-stone-950">
          Mis Canchas y Horarios por Día
        </h2>

        {cargando ? (
          <div className="h-32 animate-pulse rounded-xl border border-stone-200 bg-white" />
        ) : canchas.length === 0 ? (
          <div className="rounded-xl border border-stone-200 bg-white p-8 text-center">
            <p className="text-sm text-stone-600">
              Aún no has registrado ningún campo deportivo. Haz clic en «Registrar Nuevo Grass»
              para publicar el primero con su foto y horarios.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {canchas.map((cancha) => {
              const gruposPorDia = agruparHorariosPorDia(cancha.horarios);
              return (
                <div
                  key={cancha.id}
                  className="rounded-xl border border-stone-200 bg-white p-5 space-y-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex items-start gap-4">
                      {cancha.imagenUrl && (
                        <img
                          src={cancha.imagenUrl}
                          alt={cancha.nombre}
                          referrerPolicy="no-referrer"
                          className="hidden h-20 w-28 shrink-0 rounded-lg border border-stone-200 object-cover sm:block"
                        />
                      )}
                      <div>
                        <p className="text-xs font-medium text-stone-500">
                          {cancha.ciudad} · {cancha.distrito} · {cancha.tipoFutbol}
                        </p>
                        <h3 className="mt-0.5 font-display text-lg font-bold text-stone-950">
                          {cancha.nombre}
                        </h3>
                        <p className="text-xs text-stone-500">{cancha.direccion}</p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      {editPrecioId === cancha.id ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            value={editPrecioValor}
                            onChange={(e) => setEditPrecioValor(e.target.value)}
                            className="w-24 rounded-md border border-stone-300 px-2 py-1 font-mono text-sm"
                          />
                          <button
                            type="button"
                            onClick={() => manejarGuardarPrecio(cancha.id)}
                            className="rounded-md bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white"
                          >
                            Guardar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditPrecioId(cancha.id);
                            setEditPrecioValor(String(cancha.precioHora));
                          }}
                          className="rounded-md border border-stone-200 px-3 py-1.5 font-mono text-sm font-semibold text-stone-900 hover:border-stone-300 tabular-nums"
                        >
                          S/ {cancha.precioHora.toFixed(2)} / h · Editar
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={cancha.estado !== 'activa' && !puedePublicar}
                        onClick={() => manejarEstadoCancha(cancha)}
                        title={
                          cancha.estado !== 'activa' && !puedePublicar
                            ? 'Necesitas la insignia de verificación del administrador para activar'
                            : undefined
                        }
                        className={`rounded-md border px-3 py-1.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${
                          cancha.estado === 'activa'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : 'border-stone-300 bg-stone-100 text-stone-700'
                        }`}
                      >
                        {cancha.estado === 'activa' ? 'Activa' : 'Inactiva'}
                      </button>

                      {confirmEliminarCanchaId === cancha.id ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => manejarEliminarCancha(cancha.id)}
                            className="rounded-md bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                          >
                            Confirmar borrado
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmEliminarCanchaId(null)}
                            className="rounded-md border border-stone-300 px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmEliminarCanchaId(cancha.id)}
                          className="rounded-md border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                        >
                          Eliminar
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Gestión de Horarios por Día */}
                  <div className="border-t border-stone-100 pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-xs font-semibold text-stone-800">
                          Horarios organizados por día de la semana
                        </span>
                        <span className="ml-2 text-xs text-stone-500">
                          (Haz clic en una hora para cambiar entre Libre / Bloqueado)
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setNuevoHorarioCanchaId(
                            nuevoHorarioCanchaId === cancha.id ? null : cancha.id,
                          )
                        }
                        className="rounded-md border border-emerald-700/30 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                      >
                        + Agregar horario por día
                      </button>
                    </div>

                    {nuevoHorarioCanchaId === cancha.id && (
                      <div className="mt-3 space-y-3 rounded-lg border border-stone-200 bg-stone-50 p-4">
                        <div>
                          <span className="block text-xs font-semibold text-stone-700">
                            1. Elige el día de la semana
                          </span>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {DIAS_SEMANA.map((dia) => (
                              <button
                                key={dia}
                                type="button"
                                onClick={() => setDiaSeleccionado(dia)}
                                className={`rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors ${
                                  diaSeleccionado === dia
                                    ? 'border-emerald-700 bg-emerald-700 text-white'
                                    : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-100'
                                }`}
                              >
                                {dia}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-end gap-3">
                          <div>
                            <label className="block text-[11px] font-semibold text-stone-600">
                              Hora inicio
                            </label>
                            <input
                              type="time"
                              value={horaInicio}
                              onChange={(e) => setHoraInicio(e.target.value)}
                              className="mt-1 rounded-md border border-stone-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-stone-600">
                              Hora fin
                            </label>
                            <input
                              type="time"
                              value={horaFin}
                              onChange={(e) => setHoraFin(e.target.value)}
                              className="mt-1 rounded-md border border-stone-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => manejarAgregarHorario(cancha.id)}
                            className="rounded-md bg-emerald-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                          >
                            Guardar en {diaSeleccionado}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Tabla / Agrupación visual por días */}
                    <div className="mt-4 divide-y divide-stone-100 rounded-lg border border-stone-200 bg-stone-50/50">
                      {gruposPorDia.map(({ dia, items }) => (
                        <div
                          key={dia}
                          className="flex flex-col gap-2.5 p-3 sm:flex-row sm:items-center sm:gap-4"
                        >
                          <div className="w-32 shrink-0 text-xs font-bold text-stone-800">
                            {dia}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {items.map((h) => (
                              <div
                                key={h.id}
                                className={`inline-flex items-center overflow-hidden rounded-md border font-mono text-xs font-medium tabular-nums ${
                                  h.disponible
                                    ? 'border-emerald-300 bg-white text-emerald-950'
                                    : 'border-stone-200 bg-stone-100 text-stone-500'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => manejarAlternarHorario(h)}
                                  className="flex items-center gap-2 px-2.5 py-1.5 transition-colors hover:bg-stone-50"
                                >
                                  <span className={!h.disponible ? 'line-through' : ''}>
                                    {h.getRangoTexto()}
                                  </span>
                                  <span
                                    className={`font-sans text-[10px] font-semibold ${
                                      h.disponible ? 'text-emerald-700' : 'text-stone-400'
                                    }`}
                                  >
                                    {h.disponible ? 'Libre' : 'Cerrado'}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  title="Eliminar bloque horario"
                                  onClick={() => manejarEliminarHorario(h.id)}
                                  className="border-l border-stone-200 px-2 py-1.5 text-stone-400 hover:bg-red-50 hover:text-red-700"
                                >
                                  ×
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
        </div>
      )}
    </div>
  );
}
