import { useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import type { UsuarioConcreto } from '../models/index.ts';
import type { NotificacionItem } from '../services/api.ts';

export type VistaActiva = 'explorar' | 'mis-reservas' | 'panel-dueno' | 'panel-admin';
export type VentanaDueno = 'solicitudes' | 'canchas';
export type SeccionAdmin = 'resumen' | 'canchas' | 'usuarios' | 'reservas';

interface HeaderProps {
  vistaActiva: VistaActiva;
  onCambiarVista: (vista: VistaActiva) => void;
  usuario: UsuarioConcreto | null;
  notificaciones?: NotificacionItem[];
  onMarcarLeida?: (id: number) => void;
  onMarcarTodasLeidas?: () => void;
  onAbrirNotificacion?: (notificacion: NotificacionItem) => void;
  duenoVentana?: VentanaDueno;
  onSeleccionarVentanaDueno?: (ventana: VentanaDueno, abrirFormulario?: boolean) => void;
  adminSeccion?: SeccionAdmin;
  onSeleccionarSeccionAdmin?: (seccion: SeccionAdmin) => void;
  onExplorarHoy?: () => void;
  onAbrirAuth: () => void;
  onCerrarSesion: () => void;
}

interface NavAccion {
  id: string;
  label: string;
  activo: boolean;
  onClick: () => void;
}

function formatearFechaCorta(fechaIso: string): string {
  const normalizada = fechaIso.includes('T') ? fechaIso : `${fechaIso.replace(' ', 'T')}Z`;
  const fecha = new Date(normalizada);
  if (Number.isNaN(fecha.getTime())) return fechaIso;
  return fecha.toLocaleString('es-PE', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function Header({
  vistaActiva,
  onCambiarVista,
  usuario,
  notificaciones = [],
  onMarcarLeida,
  onMarcarTodasLeidas,
  onAbrirNotificacion,
  duenoVentana = 'solicitudes',
  onSeleccionarVentanaDueno,
  adminSeccion = 'resumen',
  onSeleccionarSeccionAdmin,
  onExplorarHoy,
  onAbrirAuth,
  onCerrarSesion,
}: HeaderProps) {
  const rol = usuario?.rol ?? 'visitante';
  const esOscuro = rol === 'dueno' || rol === 'admin';
  const [bandejaAbierta, setBandejaAbierta] = useState(false);
  const bandejaRef = useRef<HTMLDivElement | null>(null);

  const noLeidas = notificaciones.filter((n) => !n.leida).length;

  useEffect(() => {
    setBandejaAbierta(false);
  }, [usuario?.id]);

  useEffect(() => {
    if (!bandejaAbierta) return;
    function manejarClickFuera(e: MouseEvent) {
      if (bandejaRef.current && !bandejaRef.current.contains(e.target as Node)) {
        setBandejaAbierta(false);
      }
    }
    function manejarEscape(e: KeyboardEvent) {
      if (e.key === 'Escape') setBandejaAbierta(false);
    }
    document.addEventListener('mousedown', manejarClickFuera);
    document.addEventListener('keydown', manejarEscape);
    return () => {
      document.removeEventListener('mousedown', manejarClickFuera);
      document.removeEventListener('keydown', manejarEscape);
    };
  }, [bandejaAbierta]);

  let navAcciones: NavAccion[];

  if (rol === 'admin') {
    navAcciones = [
      {
        id: 'admin-resumen',
        label: 'Resumen',
        activo: vistaActiva === 'panel-admin' && adminSeccion === 'resumen',
        onClick: () => {
          onSeleccionarSeccionAdmin?.('resumen');
          onCambiarVista('panel-admin');
        },
      },
      {
        id: 'admin-canchas',
        label: 'Canchas',
        activo: vistaActiva === 'panel-admin' && adminSeccion === 'canchas',
        onClick: () => {
          onSeleccionarSeccionAdmin?.('canchas');
          onCambiarVista('panel-admin');
        },
      },
      {
        id: 'admin-usuarios',
        label: 'Dueños y Usuarios',
        activo: vistaActiva === 'panel-admin' && adminSeccion === 'usuarios',
        onClick: () => {
          onSeleccionarSeccionAdmin?.('usuarios');
          onCambiarVista('panel-admin');
        },
      },
      {
        id: 'admin-reservas',
        label: 'Reservas',
        activo: vistaActiva === 'panel-admin' && adminSeccion === 'reservas',
        onClick: () => {
          onSeleccionarSeccionAdmin?.('reservas');
          onCambiarVista('panel-admin');
        },
      },
      {
        id: 'admin-catalogo',
        label: 'Catálogo',
        activo: vistaActiva === 'explorar',
        onClick: () => onCambiarVista('explorar'),
      },
    ];
  } else if (rol === 'dueno') {
    navAcciones = [
      {
        id: 'dueno-solicitudes',
        label: 'Solicitudes',
        activo: vistaActiva === 'panel-dueno' && duenoVentana === 'solicitudes',
        onClick: () => {
          onSeleccionarVentanaDueno?.('solicitudes', false);
          onCambiarVista('panel-dueno');
        },
      },
      {
        id: 'dueno-canchas',
        label: 'Mis Canchas',
        activo: vistaActiva === 'panel-dueno' && duenoVentana === 'canchas',
        onClick: () => {
          onSeleccionarVentanaDueno?.('canchas', false);
          onCambiarVista('panel-dueno');
        },
      },
      {
        id: 'dueno-publicar',
        label: 'Registrar Grass',
        activo: false,
        onClick: () => {
          onSeleccionarVentanaDueno?.('canchas', true);
          onCambiarVista('panel-dueno');
        },
      },
      {
        id: 'dueno-catalogo',
        label: 'Catálogo Público',
        activo: vistaActiva === 'explorar',
        onClick: () => onCambiarVista('explorar'),
      },
    ];
  } else if (rol === 'cliente') {
    navAcciones = [
      {
        id: 'cliente-explorar',
        label: 'Explorar Canchas',
        activo: vistaActiva === 'explorar',
        onClick: () => onCambiarVista('explorar'),
      },
      {
        id: 'cliente-reservas',
        label: 'Mis Reservas',
        activo: vistaActiva === 'mis-reservas',
        onClick: () => onCambiarVista('mis-reservas'),
      },
      {
        id: 'cliente-hoy',
        label: 'Disponibles Hoy',
        activo: false,
        onClick: () => {
          onExplorarHoy?.();
          onCambiarVista('explorar');
        },
      },
    ];
  } else {
    navAcciones = [
      {
        id: 'pub-explorar',
        label: 'Canchas',
        activo: vistaActiva === 'explorar',
        onClick: () => onCambiarVista('explorar'),
      },
      {
        id: 'pub-reservas',
        label: 'Mis Reservas',
        activo: vistaActiva === 'mis-reservas',
        onClick: () => onCambiarVista('mis-reservas'),
      },
      {
        id: 'pub-dueno',
        label: 'Soy Dueño',
        activo: vistaActiva === 'panel-dueno',
        onClick: () => onCambiarVista('panel-dueno'),
      },
      {
        id: 'pub-admin',
        label: 'Administración',
        activo: vistaActiva === 'panel-admin',
        onClick: () => onCambiarVista('panel-admin'),
      },
    ];
  }

  const headerTone =
    rol === 'admin'
      ? 'border-slate-800 bg-slate-950/95 text-white'
      : rol === 'dueno'
        ? 'border-stone-800 bg-stone-900/95 text-white'
        : 'border-stone-200/90 bg-white/95 text-stone-900';

  const mobileNavBorder =
    rol === 'admin'
      ? 'border-slate-800 text-slate-300'
      : rol === 'dueno'
        ? 'border-stone-800 text-stone-300'
        : 'border-stone-100 text-stone-600';

  return (
    <header className={`sticky top-0 z-30 border-b backdrop-blur-sm transition-colors ${headerTone}`}>
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:gap-8 sm:px-6 lg:px-8">
        {/* Zona 1: Wordmark limpio de una sola línea */}
        <button
          type="button"
          onClick={() => {
            if (rol === 'admin') {
              onCambiarVista('panel-admin');
            } else if (rol === 'dueno') {
              onCambiarVista('panel-dueno');
            } else {
              onCambiarVista('explorar');
            }
          }}
          className={`font-display text-xl font-bold tracking-tight whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 ${
            esOscuro
              ? 'text-white focus-visible:outline-emerald-400'
              : 'text-stone-900 focus-visible:outline-emerald-700'
          }`}
        >
          Pukllay Sport
        </button>

        {/* Zona 2: Enlaces de navegación específicos según el rol */}
        <nav
          aria-label="Navegación principal"
          className={`hidden md:flex items-center gap-7 text-sm font-medium ${
            esOscuro ? 'text-stone-300' : 'text-stone-600'
          }`}
        >
          {navAcciones.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors duration-150 ${
                item.activo
                  ? esOscuro
                    ? 'border-emerald-400 text-white font-semibold'
                    : 'border-emerald-700 text-stone-950 font-semibold'
                  : esOscuro
                    ? 'border-transparent text-stone-300 hover:text-white hover:border-stone-600'
                    : 'border-transparent text-stone-600 hover:text-stone-950 hover:border-stone-300'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* Zona 3: Bandeja de notificaciones + Sesión */}
        <div className="flex items-center gap-2.5 shrink-0">
          {usuario && (
            <div ref={bandejaRef} className="relative">
              <button
                type="button"
                aria-label="Abrir bandeja de notificaciones"
                aria-expanded={bandejaAbierta}
                onClick={() => setBandejaAbierta((v) => !v)}
                className={`relative inline-flex items-center justify-center rounded-lg border p-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                  esOscuro
                    ? 'border-stone-700 bg-stone-800/80 text-white hover:bg-stone-800 focus-visible:outline-emerald-400'
                    : 'border-stone-300 bg-white text-stone-800 hover:bg-stone-100 focus-visible:outline-emerald-700'
                }`}
              >
                <Bell className="h-4 w-4" />
                {noLeidas > 0 && (
                  <span className="absolute -right-1.5 -top-1.5 inline-flex min-w-[18px] items-center justify-center rounded-md bg-emerald-600 px-1 py-0.5 font-mono text-[10px] font-bold leading-none text-white tabular-nums">
                    {noLeidas > 99 ? '99+' : noLeidas}
                  </span>
                )}
              </button>

              {bandejaAbierta && (
                <div
                  role="region"
                  aria-label="Bandeja de notificaciones"
                  className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-stone-200 bg-white text-stone-900 shadow-2xl sm:w-96 z-50"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-stone-200 bg-stone-50 px-4 py-3">
                    <div>
                      <h3 className="text-sm font-bold text-stone-950">Notificaciones</h3>
                      <p className="text-[11px] text-stone-500">
                        {noLeidas > 0
                          ? `${noLeidas} ${noLeidas === 1 ? 'mensaje sin leer' : 'mensajes sin leer'}`
                          : 'Bandeja al día'}
                      </p>
                    </div>
                    {noLeidas > 0 && onMarcarTodasLeidas && (
                      <button
                        type="button"
                        onClick={() => onMarcarTodasLeidas()}
                        className="inline-flex items-center gap-1 rounded-md border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-stone-700 hover:bg-stone-100 whitespace-nowrap"
                      >
                        <CheckCheck className="h-3.5 w-3.5 text-emerald-700" />
                        Marcar todas
                      </button>
                    )}
                  </div>

                  <div className="max-h-80 overflow-y-auto divide-y divide-stone-100">
                    {notificaciones.length === 0 ? (
                      <div className="px-4 py-8 text-center text-xs text-stone-500">
                        No tienes notificaciones por el momento. Los avisos de reservas y
                        verificaciones llegarán aquí en tiempo real.
                      </div>
                    ) : (
                      notificaciones.map((notif) => (
                        <button
                          key={notif.id}
                          type="button"
                          onClick={() => {
                            if (!notif.leida) onMarcarLeida?.(notif.id);
                            setBandejaAbierta(false);
                            onAbrirNotificacion?.(notif);
                          }}
                          className={`block w-full px-4 py-3 text-left transition-colors hover:bg-stone-50 ${
                            notif.leida ? 'bg-white' : 'bg-emerald-50/55'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-xs font-bold text-stone-950">
                              {notif.titulo}
                            </span>
                            {!notif.leida && (
                              <span
                                aria-label="No leída"
                                className="mt-1 h-2 w-2 shrink-0 rounded-full bg-emerald-600"
                              />
                            )}
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-stone-600">
                            {notif.mensaje}
                          </p>
                          <span className="mt-1.5 block font-mono text-[10px] text-stone-400">
                            {formatearFechaCorta(notif.fechaCreacion)}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {usuario ? (
            <button
              type="button"
              onClick={onCerrarSesion}
              title={`${usuario.nombre} (${usuario.obtenerEtiquetaRol()})`}
              className={`whitespace-nowrap shrink-0 rounded-lg border px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                esOscuro
                  ? 'border-stone-700 bg-stone-800/80 text-white hover:bg-stone-800 focus-visible:outline-emerald-400'
                  : 'border-stone-300 bg-white text-stone-800 hover:bg-stone-100 focus-visible:outline-emerald-700'
              }`}
            >
              Salir · {usuario.rol === 'admin' ? String(usuario.id) : usuario.nombre.split(' ')[0]}
            </button>
          ) : (
            <button
              type="button"
              onClick={onAbrirAuth}
              className="whitespace-nowrap shrink-0 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
            >
              Entrar
            </button>
          )}
        </div>
      </div>

      {/* Navegación móvil compacta */}
      <nav
        aria-label="Navegación móvil"
        className={`flex md:hidden items-center gap-4 overflow-x-auto border-t px-4 py-2 text-xs font-medium ${mobileNavBorder}`}
      >
        {navAcciones.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={item.onClick}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              item.activo
                ? esOscuro
                  ? 'border-emerald-400 text-white font-semibold'
                  : 'border-emerald-700 text-stone-950 font-semibold'
                : 'border-transparent'
            }`}
          >
            {item.label}
          </button>
        ))}
      </nav>
    </header>
  );
}
