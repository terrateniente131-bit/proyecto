import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  Cancha,
  Cliente,
  Horario,
  Reserva,
  crearInstanciaUsuario,
  type EntityId,
  type UsuarioConcreto,
} from './models/index.ts';
import { obtenerFechaLocalISO } from './utils/horarios.ts';
import { ADMIN_BOOTSTRAP_EMAIL, auth } from './firebase/config.ts';
import {
  cancelarMiReserva,
  cerrarSesionServidor,
  listarCanchasDueno,
  listarCanchasPublicas,
  listarMisReservas,
  listarNotificaciones,
  listarReservasDueno,
  marcarNotificacionLeida,
  marcarTodasNotificacionesLeidas,
  obtenerMiPerfil,
  obtenerResumenAdmin,
  obtenerSesionActual,
  type NotificacionItem,
} from './services/api.ts';
import { useTiempoReal } from './hooks/useTiempoReal.ts';
import {
  cancelarMiReservaCloud,
  cerrarSesionFirebase,
  iniciarSesionGoogle,
  obtenerPerfilUsuarioActual,
  suscribirCatalogoPublico,
  suscribirMisReservasCloud,
  suscribirPanelDuenoCloud,
  suscribirResumenAdminCloud,
} from './services/firebaseApi.ts';
import {
  Header,
  type SeccionAdmin,
  type VentanaDueno,
  type VistaActiva,
} from './components/Header.tsx';
import { ExplorarView } from './components/ExplorarView.tsx';
import { MisReservasView } from './components/MisReservasView.tsx';
import { PanelDuenoView } from './components/PanelDuenoView.tsx';
import { PanelAdminView } from './components/PanelAdminView.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { ReservaModal } from './components/ReservaModal.tsx';

export default function App() {
  const hoyISO = obtenerFechaLocalISO(0);

  const [vistaActiva, setVistaActiva] = useState<VistaActiva>('explorar');
  const [sessionChecked, setSessionChecked] = useState(false);
  const [firebaseChecked, setFirebaseChecked] = useState(false);
  const authReady = sessionChecked && firebaseChecked;
  const [firebasePendiente, setFirebasePendiente] = useState<FirebaseUser | null>(null);
  const [firebaseUsuario, setFirebaseUsuario] = useState<UsuarioConcreto | null>(null);
  const [firebaseAdminConectado, setFirebaseAdminConectado] = useState(false);

  // Sesión local por número de celular y contraseña (en memoria, sin localStorage)
  const [localUsuario, setLocalUsuario] = useState<UsuarioConcreto | null>(null);
  const [localToken, setLocalToken] = useState<string | null>(null);

  // Sesión única cifrada de administrador en memoria (no localStorage)
  const [adminUnicoUsuario, setAdminUnicoUsuario] = useState<UsuarioConcreto | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);

  const [aviso, setAviso] = useState<string>('');
  const [notificaciones, setNotificaciones] = useState<NotificacionItem[]>([]);
  const [catalogoRefreshSignal, setCatalogoRefreshSignal] = useState(0);

  const [authAbierto, setAuthAbierto] = useState(false);
  const [modoAuthInicial, setModoAuthInicial] = useState<'login' | 'register' | 'admin'>('login');

  // Estado catálogo público (Firestore + SQLite local)
  const [canchasFirestore, setCanchasFirestore] = useState<Cancha[]>([]);
  const [canchasLocales, setCanchasLocales] = useState<Cancha[]>([]);
  const [cargandoCanchas, setCargandoCanchas] = useState(true);
  const [ciudad, setCiudad] = useState('Todas');
  const [distrito, setDistrito] = useState('Todos');
  const [tipoFutbol, setTipoFutbol] = useState('Todos');
  const [busqueda, setBusqueda] = useState('');
  const [fechaCatalogo, setFechaCatalogo] = useState(hoyISO);
  const [canchaParaReservar, setCanchaParaReservar] = useState<Cancha | null>(null);
  const [horarioPreseleccionadoId, setHorarioPreseleccionadoId] = useState<EntityId | null>(null);

  // Estado Cliente
  const [misReservas, setMisReservas] = useState<Reserva[]>([]);
  const [cargandoMisReservas, setCargandoMisReservas] = useState(false);

  // Estado Dueño
  const [canchasDueno, setCanchasDueno] = useState<Cancha[]>([]);
  const [reservasDueno, setReservasDueno] = useState<Reserva[]>([]);
  const [cargandoDueno, setCargandoDueno] = useState(false);
  const [duenoVentana, setDuenoVentana] = useState<VentanaDueno>('solicitudes');
  const [duenoFormSignal, setDuenoFormSignal] = useState(0);

  // Estado Administrador (combinación de registros SQLite locales + Firestore en la nube)
  const [adminLocalData, setAdminLocalData] = useState<{
    usuarios: UsuarioConcreto[];
    canchas: Cancha[];
    reservas: Reserva[];
  }>({ usuarios: [], canchas: [], reservas: [] });
  const [adminCloudData, setAdminCloudData] = useState<{
    usuarios: UsuarioConcreto[];
    canchas: Cancha[];
    reservas: Reserva[];
  }>({ usuarios: [], canchas: [], reservas: [] });
  const [cargandoAdminLocal, setCargandoAdminLocal] = useState(false);
  const [cargandoAdminCloud, setCargandoAdminCloud] = useState(false);
  const [adminSeccion, setAdminSeccion] = useState<SeccionAdmin>('resumen');

  // Solo la cuenta única cifrada ADMINPOO posee el rol admin efectivo en la aplicación
  const usuario = adminUnicoUsuario ?? localUsuario ?? firebaseUsuario;
  const tokenActivo = adminToken ?? localToken;

  const mostrarAviso = useCallback((mensaje: string) => {
    setAviso(mensaje);
    setTimeout(() => {
      setAviso((actual) => (actual === mensaje ? '' : actual));
    }, 4500);
  }, []);

  const cargarCatalogoLocal = useCallback(async () => {
    try {
      const lista = await listarCanchasPublicas({ fecha: fechaCatalogo });
      setCanchasLocales(lista);
      return lista;
    } catch {
      return [] as Cancha[];
    }
  }, [fechaCatalogo]);

  const cargarMisReservasLocal = useCallback(async () => {
    if (!localToken) return;
    setCargandoMisReservas(true);
    try {
      const lista = await listarMisReservas(localToken);
      setMisReservas(lista);
    } catch {
      setMisReservas([]);
    } finally {
      setCargandoMisReservas(false);
    }
  }, [localToken]);

  const cargarPanelDuenoLocal = useCallback(async () => {
    if (!localToken) return;
    setCargandoDueno(true);
    try {
      const [canchasRes, reservasRes] = await Promise.all([
        listarCanchasDueno(localToken),
        listarReservasDueno(localToken),
      ]);
      setCanchasDueno(canchasRes);
      setReservasDueno(reservasRes);
    } catch {
      setCanchasDueno([]);
      setReservasDueno([]);
    } finally {
      setCargandoDueno(false);
    }
  }, [localToken]);

  // Restaurar sesión persistente (cookie HttpOnly) al actualizar la página (F5)
  useEffect(() => {
    let cancelado = false;
    void obtenerSesionActual()
      .then((usuarioSesion) => {
        if (cancelado || !usuarioSesion) return;
        if (usuarioSesion.rol === 'admin') {
          setLocalUsuario(null);
          setLocalToken(null);
          setAdminToken('cookie');
          setAdminUnicoUsuario(usuarioSesion);
          setAdminSeccion('resumen');
          setVistaActiva('panel-admin');
        } else {
          setAdminUnicoUsuario(null);
          setAdminToken(null);
          setLocalToken('cookie');
          setLocalUsuario(usuarioSesion);
          if (usuarioSesion.rol === 'dueno') {
            setVistaActiva('panel-dueno');
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelado) {
          setSessionChecked(true);
        }
      });

    return () => {
      cancelado = true;
    };
  }, []);

  // Observador persistente de sesión Firebase Auth (solo Cliente / Dueño o sincronización nube)
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setFirebaseUsuario(null);
        setFirebaseAdminConectado(false);
        setFirebasePendiente(null);
        setFirebaseChecked(true);
        return;
      }

      const esAdminFirebase =
        fbUser.email?.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL && Boolean(fbUser.emailVerified);
      setFirebaseAdminConectado(esAdminFirebase);

      try {
        const perfil = await obtenerPerfilUsuarioActual(fbUser);
        if (perfil) {
          // Impedir que una sesión Google normal obtenga el rol admin en la interfaz:
          // solo la cuenta única cifrada ADMINPOO puede ingresar como Administrador.
          const perfilSeguro =
            perfil.rol === 'admin'
              ? crearInstanciaUsuario({ ...perfil.toJSON(), rol: 'cliente' })
              : perfil;
          setFirebaseUsuario(perfilSeguro);
          setFirebasePendiente(null);
          if (perfilSeguro.rol === 'dueno') {
            setVistaActiva((actual) => (actual === 'explorar' ? 'panel-dueno' : actual));
          }
        } else {
          setFirebaseUsuario(null);
          setFirebasePendiente(fbUser);
        }
      } catch {
        setFirebaseUsuario(null);
      } finally {
        setFirebaseChecked(true);
      }
    });

    return () => unsubscribe();
  }, []);

  // Carga del catálogo local SQLite (canchas activas + horarios)
  useEffect(() => {
    if (!authReady) return;
    void cargarCatalogoLocal().finally(() => {
      setCargandoCanchas(false);
    });
  }, [authReady, cargarCatalogoLocal]);

  // Suscripción en tiempo real al catálogo compartido en Firestore
  useEffect(() => {
    if (!authReady) return;
    setCargandoCanchas(true);
    const unsub = suscribirCatalogoPublico(
      fechaCatalogo,
      (lista) => {
        setCanchasFirestore(lista);
        setCargandoCanchas(false);
      },
      () => {
        setCargandoCanchas(false);
      },
    );
    return () => unsub();
  }, [authReady, fechaCatalogo]);

  // Catálogo efectivo: si hay sesión local por celular se priorizan canchas SQLite para permitir reservas directas
  const canchasTodas = useMemo(() => {
    if (localToken) {
      return canchasLocales;
    }
    if (canchasFirestore.length === 0) {
      return canchasLocales;
    }
    const nombresEnNube = new Set(canchasFirestore.map((c) => c.nombre.trim().toLowerCase()));
    const extrasLocales = canchasLocales.filter(
      (c) => !nombresEnNube.has(c.nombre.trim().toLowerCase()),
    );
    return [...canchasFirestore, ...extrasLocales];
  }, [localToken, canchasLocales, canchasFirestore]);

  // Suscripción o carga de Mis Reservas (sesión local por celular o Firebase)
  useEffect(() => {
    if (!authReady || adminUnicoUsuario) {
      setMisReservas([]);
      return;
    }
    if (localToken && localUsuario) {
      void cargarMisReservasLocal();
      return;
    }
    if (!firebaseUsuario) {
      setMisReservas([]);
      return;
    }
    setCargandoMisReservas(true);
    const unsub = suscribirMisReservasCloud(
      String(firebaseUsuario.id),
      (lista) => {
        setMisReservas(lista);
        setCargandoMisReservas(false);
      },
      () => {
        setCargandoMisReservas(false);
      },
    );
    return () => unsub();
  }, [
    authReady,
    adminUnicoUsuario,
    localToken,
    localUsuario,
    firebaseUsuario,
    cargarMisReservasLocal,
  ]);

  // Panel del Dueño / Propietario (sesión local por celular o Firebase)
  useEffect(() => {
    if (!authReady || adminUnicoUsuario) {
      setCanchasDueno([]);
      setReservasDueno([]);
      return;
    }
    if (localToken && localUsuario && localUsuario.rol === 'dueno') {
      void cargarPanelDuenoLocal();
      return;
    }
    if (!firebaseUsuario || firebaseUsuario.rol !== 'dueno') {
      setCanchasDueno([]);
      setReservasDueno([]);
      return;
    }
    setCargandoDueno(true);
    const unsub = suscribirPanelDuenoCloud(
      String(firebaseUsuario.id),
      (datos) => {
        setCanchasDueno(datos.canchas);
        setReservasDueno(datos.reservas);
        setCargandoDueno(false);
      },
      () => {
        setCargandoDueno(false);
      },
    );
    return () => unsub();
  }, [
    authReady,
    adminUnicoUsuario,
    localToken,
    localUsuario,
    firebaseUsuario,
    cargarPanelDuenoLocal,
  ]);

  const cargarResumenLocalAdmin = useCallback(async () => {
    if (!adminToken) return;
    setCargandoAdminLocal(true);
    try {
      const localData = await obtenerResumenAdmin(adminToken);
      setAdminLocalData(localData);
    } catch {
      // Mantiene los datos previos si falla temporalmente
    } finally {
      setCargandoAdminLocal(false);
    }
  }, [adminToken]);

  // Carga del resumen local SQLite + suscripción en tiempo real a Firestore (cuando ADMINPOO está activo)
  useEffect(() => {
    if (!authReady || !adminUnicoUsuario || adminUnicoUsuario.rol !== 'admin') {
      setAdminLocalData({ usuarios: [], canchas: [], reservas: [] });
      setAdminCloudData({ usuarios: [], canchas: [], reservas: [] });
      return;
    }

    void cargarResumenLocalAdmin();

    if (!firebaseAdminConectado) {
      setAdminCloudData({ usuarios: [], canchas: [], reservas: [] });
      return;
    }

    setCargandoAdminCloud(true);
    const unsub = suscribirResumenAdminCloud(
      (datos) => {
        setAdminCloudData(datos);
        setCargandoAdminCloud(false);
      },
      () => {
        setCargandoAdminCloud(false);
      },
    );
    return () => unsub();
  }, [authReady, adminUnicoUsuario, firebaseAdminConectado, cargarResumenLocalAdmin]);

  // Carga inicial de notificaciones REST cuando inicia sesión local o admin
  useEffect(() => {
    if (!tokenActivo) {
      setNotificaciones([]);
      return;
    }
    void listarNotificaciones(tokenActivo)
      .then((lista) => setNotificaciones(lista))
      .catch(() => {});
  }, [tokenActivo]);

  // Conexión WebSocket en tiempo real entre computadoras
  useTiempoReal({
    token: tokenActivo,
    onAuthNotificaciones: useCallback((lista: NotificacionItem[]) => {
      setNotificaciones(lista);
    }, []),
    onNuevaNotificacion: useCallback(
      (nueva: NotificacionItem) => {
        setNotificaciones((prev) => [nueva, ...prev.filter((item) => item.id !== nueva.id)].slice(0, 40));
        mostrarAviso(`${nueva.titulo}: ${nueva.mensaje}`);
      },
      [mostrarAviso],
    ),
    onCatalogoActualizado: useCallback(() => {
      void cargarCatalogoLocal();
      setCatalogoRefreshSignal((n) => n + 1);
    }, [cargarCatalogoLocal]),
    onDuenoActualizado: useCallback(() => {
      if (localToken && localUsuario?.rol === 'dueno') {
        void cargarPanelDuenoLocal();
      }
    }, [localToken, localUsuario, cargarPanelDuenoLocal]),
    onClienteActualizado: useCallback(() => {
      if (localToken && localUsuario) {
        void cargarMisReservasLocal();
      }
    }, [localToken, localUsuario, cargarMisReservasLocal]),
    onPerfilActualizado: useCallback(() => {
      if (!localToken) return;
      void obtenerMiPerfil(localToken)
        .then((perfil) => {
          setLocalUsuario(perfil);
        })
        .catch(() => {});
    }, [localToken]),
    onAdminActualizado: useCallback(() => {
      if (adminToken) {
        void cargarResumenLocalAdmin();
      }
    }, [adminToken, cargarResumenLocalAdmin]),
  });

  const adminUsuarios = useMemo(() => {
    const mapa = new Map<string, UsuarioConcreto>();
    for (const u of adminCloudData.usuarios) mapa.set(`cloud:${u.id}`, u);
    for (const u of adminLocalData.usuarios) mapa.set(`local:${u.id}`, u);
    return Array.from(mapa.values());
  }, [adminCloudData.usuarios, adminLocalData.usuarios]);

  const adminCanchas = useMemo(() => {
    const mapa = new Map<string, Cancha>();
    for (const c of adminCloudData.canchas) mapa.set(`cloud:${c.id}`, c);
    if (!firebaseAdminConectado) {
      for (const c of canchasFirestore) mapa.set(`cloud:${c.id}`, c);
    }
    for (const c of adminLocalData.canchas) mapa.set(`local:${c.id}`, c);
    return Array.from(mapa.values());
  }, [adminCloudData.canchas, adminLocalData.canchas, firebaseAdminConectado, canchasFirestore]);

  const adminReservas = useMemo(() => {
    const mapa = new Map<string, Reserva>();
    for (const r of adminCloudData.reservas) mapa.set(`cloud:${r.id}`, r);
    for (const r of adminLocalData.reservas) mapa.set(`local:${r.id}`, r);
    return Array.from(mapa.values());
  }, [adminCloudData.reservas, adminLocalData.reservas]);

  const cargandoAdmin = cargandoAdminLocal || cargandoAdminCloud;

  // Filtrado OOP sobre el catálogo disponible
  const canchasFiltradas = useMemo(() => {
    const buscador = new Cliente({
      id: 'visitante',
      nombre: 'Visitante',
      email: 'visitante@pukllay.pe',
      telefono: '',
      ciudad: 'Ayacucho',
      estado: 'activo',
    });
    return buscador.buscarCanchas(canchasTodas, {
      ciudad,
      distrito,
      tipoFutbol,
      texto: busqueda,
    });
  }, [canchasTodas, ciudad, distrito, tipoFutbol, busqueda]);

  function manejarAutenticado(nuevoUsuario: UsuarioConcreto) {
    const perfilSeguro =
      nuevoUsuario.rol === 'admin'
        ? crearInstanciaUsuario({ ...nuevoUsuario.toJSON(), rol: 'cliente' })
        : nuevoUsuario;
    setAdminUnicoUsuario(null);
    setAdminToken(null);
    setLocalUsuario(null);
    setLocalToken(null);
    setFirebaseUsuario(perfilSeguro);
    setFirebasePendiente(null);
    mostrarAviso(`Hola, ${perfilSeguro.nombre.split(' ')[0]}. Conectado en la nube.`);
    if (perfilSeguro.rol === 'dueno' && !canchaParaReservar) {
      setVistaActiva('panel-dueno');
    } else if (
      perfilSeguro.rol === 'cliente' &&
      (vistaActiva === 'panel-dueno' || vistaActiva === 'panel-admin')
    ) {
      setVistaActiva('explorar');
    }
  }

  async function manejarLocalAutenticado(token: string, nuevoUsuario: UsuarioConcreto) {
    await cerrarSesionFirebase().catch(() => {});
    setAdminUnicoUsuario(null);
    setAdminToken(null);
    setFirebaseUsuario(null);
    setFirebaseAdminConectado(false);
    setFirebasePendiente(null);
    setLocalToken(token);
    setLocalUsuario(nuevoUsuario);

    // Si el visitante abrió una cancha de Firestore antes de iniciar sesión por celular,
    // reasignamos la cancha equivalente en SQLite por nombre para reservar sin fallos.
    if (canchaParaReservar && typeof canchaParaReservar.id !== 'number') {
      const lista = canchasLocales.length > 0 ? canchasLocales : await cargarCatalogoLocal();
      const equivalente = lista.find(
        (c) => c.nombre.trim().toLowerCase() === canchaParaReservar.nombre.trim().toLowerCase(),
      );
      if (equivalente) {
        setHorarioPreseleccionadoId(null);
        setCanchaParaReservar(equivalente);
      }
    }

    mostrarAviso(`Hola, ${nuevoUsuario.nombre.split(' ')[0]}. Sesión iniciada con tu celular.`);
    if (nuevoUsuario.rol === 'dueno' && !canchaParaReservar) {
      setVistaActiva('panel-dueno');
    } else if (
      nuevoUsuario.rol === 'cliente' &&
      (vistaActiva === 'panel-dueno' || vistaActiva === 'panel-admin')
    ) {
      setVistaActiva('explorar');
    }
  }

  function manejarAdminAutenticado(token: string, adminUsuario: UsuarioConcreto) {
    setLocalUsuario(null);
    setLocalToken(null);
    setAdminToken(token);
    setAdminUnicoUsuario(adminUsuario);
    setAdminSeccion('resumen');
    mostrarAviso(`Bienvenido, ${adminUsuario.id}. Sesión única de administrador verificada.`);
    if (!canchaParaReservar) {
      setVistaActiva('panel-admin');
    }
  }

  async function manejarConectarFirebaseAdmin() {
    try {
      const res = await iniciarSesionGoogle();
      if (
        res.firebaseUser.email?.toLowerCase() !== ADMIN_BOOTSTRAP_EMAIL ||
        !res.firebaseUser.emailVerified
      ) {
        mostrarAviso(
          `Iniciaste sesión con ${res.firebaseUser.email || 'otra cuenta'}, pero la administración de Firestore requiere ${ADMIN_BOOTSTRAP_EMAIL}.`,
        );
        return;
      }
      setFirebaseAdminConectado(true);
      mostrarAviso('Nube Firestore conectada con la sesión de administrador.');
    } catch (err) {
      mostrarAviso(
        err instanceof Error ? err.message : 'No se pudo conectar la sesión Google con Firestore.',
      );
    }
  }

  async function manejarCerrarSesion() {
    await Promise.all([
      cerrarSesionServidor().catch(() => {}),
      cerrarSesionFirebase().catch(() => {}),
    ]);
    setAdminUnicoUsuario(null);
    setAdminToken(null);
    setLocalUsuario(null);
    setLocalToken(null);
    setFirebaseUsuario(null);
    setFirebaseAdminConectado(false);
    setFirebasePendiente(null);
    setNotificaciones([]);
    setMisReservas([]);
    setCanchasDueno([]);
    setReservasDueno([]);
    setAdminLocalData({ usuarios: [], canchas: [], reservas: [] });
    setAdminCloudData({ usuarios: [], canchas: [], reservas: [] });
    setVistaActiva('explorar');
    mostrarAviso('Cerraste sesión.');
  }

  async function manejarMarcarNotificacionLeida(id: number) {
    setNotificaciones((prev) => prev.map((n) => (n.id === id ? { ...n, leida: true } : n)));
    if (tokenActivo) {
      await marcarNotificacionLeida(tokenActivo, id).catch(() => {});
    }
  }

  async function manejarMarcarTodasNotificacionesLeidas() {
    setNotificaciones((prev) => prev.map((n) => ({ ...n, leida: true })));
    if (tokenActivo) {
      await marcarTodasNotificacionesLeidas(tokenActivo).catch(() => {});
    }
  }

  function manejarAbrirNotificacion(notif: NotificacionItem) {
    if (usuario?.rol === 'dueno') {
      setDuenoVentana('solicitudes');
      setVistaActiva('panel-dueno');
    } else if (usuario?.rol === 'admin') {
      setAdminSeccion(notif.tipo === 'nuevo_dueno' ? 'usuarios' : 'reservas');
      setVistaActiva('panel-admin');
    } else if (usuario?.rol === 'cliente') {
      setVistaActiva('mis-reservas');
    }
  }

  async function manejarCancelarReserva(reserva: Reserva) {
    if (localToken && typeof reserva.id === 'number') {
      await cancelarMiReserva(localToken, reserva.id);
      await Promise.all([cargarMisReservasLocal(), cargarCatalogoLocal()]);
    } else {
      await cancelarMiReservaCloud(reserva);
    }
    mostrarAviso('Reserva cancelada y horario liberado.');
  }

  function manejarSeleccionarVentanaDueno(ventana: VentanaDueno, abrirFormulario = false) {
    setDuenoVentana(ventana);
    if (abrirFormulario) {
      setDuenoFormSignal((n) => n + 1);
    }
  }

  function manejarExplorarHoy() {
    setFechaCatalogo(hoyISO);
    setVistaActiva('explorar');
    setTimeout(() => {
      document.getElementById('catalogo-canchas')?.scrollIntoView({ behavior: 'smooth' });
    }, 60);
  }

  const fondoRol =
    usuario?.rol === 'admin'
      ? 'bg-slate-100 text-slate-900'
      : usuario?.rol === 'dueno'
        ? 'bg-stone-100 text-stone-900'
        : 'bg-[#F7F8F7] text-stone-900';

  const footerRol =
    usuario?.rol === 'admin'
      ? {
          clase: 'border-slate-200 bg-white text-slate-500',
          marca: 'text-slate-950',
          detalle: 'Consola de Administración · Supervisión, usuarios e insignias anti-fraude',
        }
      : usuario?.rol === 'dueno'
        ? {
            clase: 'border-stone-200 bg-white text-stone-500',
            marca: 'text-stone-950',
            detalle: 'Panel para Propietarios · Gestión de canchas, horarios y aprobación por código',
          }
        : {
            clase: 'border-stone-200 bg-white text-stone-500',
            marca: 'text-stone-900',
            detalle: 'Campos de grass sintético en Ayacucho, Perú · Reservas al instante',
          };

  return (
    <div className={`flex min-h-screen flex-col transition-colors ${fondoRol}`}>
      <Header
        vistaActiva={vistaActiva}
        onCambiarVista={setVistaActiva}
        usuario={usuario}
        notificaciones={notificaciones}
        onMarcarLeida={manejarMarcarNotificacionLeida}
        onMarcarTodasLeidas={manejarMarcarTodasNotificacionesLeidas}
        onAbrirNotificacion={manejarAbrirNotificacion}
        duenoVentana={duenoVentana}
        onSeleccionarVentanaDueno={manejarSeleccionarVentanaDueno}
        adminSeccion={adminSeccion}
        onSeleccionarSeccionAdmin={setAdminSeccion}
        onExplorarHoy={manejarExplorarHoy}
        onAbrirAuth={() => {
          setModoAuthInicial(firebasePendiente ? 'register' : 'login');
          setAuthAbierto(true);
        }}
        onCerrarSesion={manejarCerrarSesion}
      />

      {aviso && (
        <div
          role="status"
          className="border-b border-emerald-200 bg-emerald-50 px-4 py-2.5 text-center text-xs font-semibold text-emerald-900"
        >
          {aviso}
        </div>
      )}

      <main className="flex-1">
        {vistaActiva === 'explorar' && (
          <ExplorarView
            usuario={usuario}
            reservasCliente={misReservas}
            canchas={canchasFiltradas}
            cargando={cargandoCanchas}
            ciudad={ciudad}
            distrito={distrito}
            tipoFutbol={tipoFutbol}
            busqueda={busqueda}
            fecha={fechaCatalogo}
            onCambiarCiudad={setCiudad}
            onCambiarDistrito={setDistrito}
            onCambiarTipo={setTipoFutbol}
            onCambiarBusqueda={setBusqueda}
            onCambiarFecha={setFechaCatalogo}
            onSeleccionarCancha={(cancha: Cancha, horarioPre?: Horario) => {
              setHorarioPreseleccionadoId(horarioPre ? horarioPre.id : null);
              setCanchaParaReservar(cancha);
            }}
            onIrAPanelDueno={() => setVistaActiva('panel-dueno')}
            onIrAMisReservas={() => setVistaActiva('mis-reservas')}
            onIrAPanelAdmin={() => setVistaActiva('panel-admin')}
          />
        )}

        {vistaActiva === 'mis-reservas' && (
          <MisReservasView
            usuario={usuario}
            reservas={misReservas}
            cargando={cargandoMisReservas}
            onAbrirAuth={() => {
              setModoAuthInicial(firebasePendiente ? 'register' : 'login');
              setAuthAbierto(true);
            }}
            onIrAExplorar={() => setVistaActiva('explorar')}
            onCancelarReserva={manejarCancelarReserva}
          />
        )}

        {vistaActiva === 'panel-dueno' && (
          <PanelDuenoView
            usuario={usuario}
            authToken={localToken}
            canchas={canchasDueno}
            reservas={reservasDueno}
            notificaciones={notificaciones}
            onMarcarNotificacionLeida={manejarMarcarNotificacionLeida}
            onMarcarTodasNotificacionesLeidas={manejarMarcarTodasNotificacionesLeidas}
            cargando={cargandoDueno}
            ventanaExterna={duenoVentana}
            onCambiarVentanaExterna={setDuenoVentana}
            abrirFormularioSignal={duenoFormSignal}
            onAbrirAuthRegistroDueno={() => {
              setModoAuthInicial('register');
              setAuthAbierto(true);
            }}
            onRecargar={async () => {
              if (localToken) {
                await Promise.all([cargarPanelDuenoLocal(), cargarCatalogoLocal()]);
              }
            }}
          />
        )}

        {vistaActiva === 'panel-admin' && (
          <PanelAdminView
            usuario={usuario}
            usuarios={adminUsuarios}
            canchas={adminCanchas}
            reservas={adminReservas}
            cargando={cargandoAdmin}
            adminToken={adminToken}
            firebaseAdminConectado={firebaseAdminConectado}
            seccionExterna={adminSeccion}
            onCambiarSeccionExterna={setAdminSeccion}
            onConectarFirebaseAdmin={manejarConectarFirebaseAdmin}
            onAbrirAuthAdmin={() => {
              setModoAuthInicial('admin');
              setAuthAbierto(true);
            }}
            onRecargar={cargarResumenLocalAdmin}
          />
        )}
      </main>

      <footer className={`border-t ${footerRol.clase}`}>
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs sm:px-6 lg:px-8">
          <div className={`font-display font-semibold ${footerRol.marca}`}>Pukllay Sport</div>
          <div>{footerRol.detalle}</div>
        </div>
      </footer>

      <AuthModal
        abierto={authAbierto}
        modoInicial={modoAuthInicial}
        firebasePendiente={firebasePendiente}
        onCerrar={() => setAuthAbierto(false)}
        onAutenticado={manejarAutenticado}
        onLocalAutenticado={manejarLocalAutenticado}
        onAdminAutenticado={manejarAdminAutenticado}
      />

      <ReservaModal
        canchaInicial={canchaParaReservar}
        fechaInicial={fechaCatalogo}
        horarioPreseleccionadoId={horarioPreseleccionadoId}
        refreshSignal={catalogoRefreshSignal}
        usuario={usuario}
        authToken={localToken}
        onCerrar={() => {
          setCanchaParaReservar(null);
          setHorarioPreseleccionadoId(null);
        }}
        onRequiereLogin={() => {
          setModoAuthInicial(firebasePendiente ? 'register' : 'login');
          setAuthAbierto(true);
        }}
        onReservaExitosa={(mensaje) => {
          if (localToken) {
            void Promise.all([cargarMisReservasLocal(), cargarCatalogoLocal()]);
          }
          if (mensaje) mostrarAviso(mensaje);
        }}
      />
    </div>
  );
}
