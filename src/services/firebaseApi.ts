import {
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import {
  Cancha,
  Horario,
  Reserva,
  crearInstanciaUsuario,
  type EstadoCancha,
  type EstadoPago,
  type EstadoReserva,
  type EstadoUsuario,
  type MetodoPago,
  type RolUsuario,
  type TipoFutbol,
  type UsuarioConcreto,
} from '../models/index.ts';
import {
  ADMIN_BOOTSTRAP_EMAIL,
  OperationType,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
} from '../firebase/config.ts';

// Constantes sincronizadas con firebase-blueprint.json y firestore.rules
const ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const FECHA_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const HORA_REGEX = /^\d{2}:\d{2}$/;
const MAX_IMAGEN_LEN = 350_000;

function obtenerDiaSemanaDesdeFecha(fecha: string): string {
  const dias = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  const parsed = new Date(`${fecha}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return 'Todos los días';
  return dias[parsed.getDay()] || 'Todos los días';
}

function timestampAISO(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string' && value.trim()) {
    return value;
  }
  return new Date().toISOString();
}

function docAUsuario(docId: string, data: DocumentData): UsuarioConcreto {
  const email = String(data.email || '').toLowerCase();
  const rol: RolUsuario =
    email === ADMIN_BOOTSTRAP_EMAIL ? 'admin' : (data.rol as RolUsuario) || 'cliente';
  return crearInstanciaUsuario({
    id: docId,
    nombre: String(data.nombre || 'Usuario'),
    email,
    telefono: String(data.telefono || ''),
    ciudad: String(data.ciudad || 'Ayacucho'),
    rol,
    estado: (data.estado as EstadoUsuario) || 'activo',
    verificado: Boolean(data.verificado),
    fechaRegistro: timestampAISO(data.createdAt),
  });
}

function docAHorario(docId: string, data: DocumentData, ocupadosSet?: Set<string>): Horario {
  return new Horario({
    id: docId,
    canchaId: String(data.canchaId || ''),
    diaSemana: String(data.diaSemana || 'Todos los días'),
    horaInicio: String(data.horaInicio || '18:00'),
    horaFin: String(data.horaFin || '19:00'),
    disponible: Boolean(data.disponible),
    ocupadoEnFecha: ocupadosSet ? ocupadosSet.has(docId) : false,
  });
}

function docACancha(docId: string, data: DocumentData, horarios: Horario[] = []): Cancha {
  return new Cancha({
    id: docId,
    duenoId: String(data.duenoUid || ''),
    duenoNombre: String(data.duenoNombre || ''),
    duenoVerificado: Boolean(data.duenoVerificado),
    nombre: String(data.nombre || ''),
    ciudad: String(data.ciudad || 'Ayacucho'),
    distrito: String(data.distrito || 'Huamanga'),
    direccion: String(data.direccion || ''),
    tipoFutbol: (data.tipoFutbol as TipoFutbol) || 'Fútbol 7',
    precioHora: Number(data.precioHora || 80),
    descripcion: String(data.descripcion || ''),
    servicios: String(data.servicios || ''),
    imagenUrl: String(data.imagenUrl || ''),
    estado: (data.estado as EstadoCancha) || 'activa',
    pagoTitular: typeof data.pagoTitular === 'string' ? data.pagoTitular : '',
    pagoYape: typeof data.pagoYape === 'string' ? data.pagoYape : '',
    pagoPlin: typeof data.pagoPlin === 'string' ? data.pagoPlin : '',
    pagoCuenta: typeof data.pagoCuenta === 'string' ? data.pagoCuenta : '',
    pagoQrUrl: typeof data.pagoQrUrl === 'string' ? data.pagoQrUrl : '',
    pagoAceptaEfectivo: data.pagoAceptaEfectivo !== false,
    pagoInstrucciones: typeof data.pagoInstrucciones === 'string' ? data.pagoInstrucciones : '',
    horarios: horarios.map((h) => h.toJSON()),
  });
}

function docAReserva(docId: string, data: DocumentData): Reserva {
  return new Reserva({
    id: docId,
    clienteId: String(data.clienteUid || ''),
    clienteNombre: String(data.clienteNombre || ''),
    clienteTelefono: String(data.clienteTelefono || ''),
    canchaId: String(data.canchaId || ''),
    canchaNombre: String(data.canchaNombre || ''),
    canchaCiudad: String(data.canchaCiudad || ''),
    canchaDistrito: String(data.canchaDistrito || ''),
    horarioId: String(data.horarioId || ''),
    fecha: String(data.fecha || ''),
    horaInicio: String(data.horaInicio || ''),
    horaFin: String(data.horaFin || ''),
    montoTotal: Number(data.montoTotal || 0),
    estado: (data.estado as EstadoReserva) || 'pendiente',
    codigoReserva: String(data.codigoReserva || ''),
    fechaCreacion: timestampAISO(data.createdAt),
    pago: {
      id: docId,
      reservaId: docId,
      metodo: (data.pagoMetodo as MetodoPago) || 'Efectivo',
      monto: Number(data.montoTotal || 0),
      estado: (data.pagoEstado as EstadoPago) || 'pendiente',
      referencia: String(data.pagoReferencia || ''),
      fechaPago: timestampAISO(data.updatedAt || data.createdAt),
    },
  });
}

// --- Autenticación y Perfiles de Usuario ---

export async function obtenerPerfilUsuarioActual(
  firebaseUser: FirebaseUser,
): Promise<UsuarioConcreto | null> {
  const path = `users/${firebaseUser.uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', firebaseUser.uid));
    if (!snap.exists()) {
      return null;
    }
    return docAUsuario(snap.id, snap.data());
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function iniciarSesionGoogle(): Promise<
  | { needsProfile: true; firebaseUser: FirebaseUser }
  | { needsProfile: false; usuario: UsuarioConcreto; firebaseUser: FirebaseUser }
> {
  const cred = await signInWithPopup(auth, googleProvider);
  const firebaseUser = cred.user;
  const existente = await obtenerPerfilUsuarioActual(firebaseUser);
  if (existente) {
    return { needsProfile: false, usuario: existente, firebaseUser };
  }

  // Si coincide con el correo administrador del entorno, crear su perfil automáticamente
  if (
    firebaseUser.email?.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL &&
    firebaseUser.emailVerified
  ) {
    const adminUsuario = await registrarPerfilUsuario(firebaseUser, {
      nombre: firebaseUser.displayName || 'Administrador Pukllay',
      telefono: '966000000',
      ciudad: 'Ayacucho',
      rol: 'admin',
    });
    return { needsProfile: false, usuario: adminUsuario, firebaseUser };
  }

  return { needsProfile: true, firebaseUser };
}

export async function registrarPerfilUsuario(
  firebaseUser: FirebaseUser,
  payload: {
    nombre: string;
    telefono: string;
    ciudad: string;
    rol: RolUsuario;
  },
): Promise<UsuarioConcreto> {
  const nombre = payload.nombre.trim().slice(0, 120);
  const telefono = payload.telefono.trim().slice(0, 30);
  const ciudad = (payload.ciudad.trim() || 'Ayacucho').slice(0, 80);
  const email = (firebaseUser.email || '').trim().toLowerCase().slice(0, 150);

  if (nombre.length < 2) {
    throw new Error('Ingresa un nombre válido de al menos 2 caracteres.');
  }
  if (email.length < 5) {
    throw new Error('Tu cuenta de Google no tiene un correo electrónico válido.');
  }

  const esAdminBootstrap = email === ADMIN_BOOTSTRAP_EMAIL && firebaseUser.emailVerified;
  const rolFinal: RolUsuario = esAdminBootstrap
    ? payload.rol === 'admin'
      ? 'admin'
      : payload.rol
    : payload.rol === 'dueno'
      ? 'dueno'
      : 'cliente';

  const path = `users/${firebaseUser.uid}`;
  try {
    await setDoc(doc(db, 'users', firebaseUser.uid), {
      uid: firebaseUser.uid,
      nombre,
      email,
      telefono,
      ciudad,
      rol: rolFinal,
      estado: 'activo',
      verificado: esAdminBootstrap && rolFinal === 'admin',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const creado = await getDoc(doc(db, 'users', firebaseUser.uid));
    if (!creado.exists()) {
      throw new Error('No se pudo leer el perfil creado.');
    }
    return docAUsuario(creado.id, creado.data());
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function cerrarSesionFirebase(): Promise<void> {
  await signOut(auth);
}

// --- Catálogo Público en Tiempo Real ---

export function suscribirCatalogoPublico(
  fecha: string,
  onData: (canchas: Cancha[]) => void,
  onError?: (err: Error) => void,
): () => void {
  let canchasDocs: Array<{ id: string; data: DocumentData }> = [];
  let horariosDocs: Array<{ id: string; data: DocumentData }> = [];
  let ocupadosSet = new Set<string>();
  let listoCanchas = false;
  let listoHorarios = false;
  let listoLocks = false;

  const diaConsulta = obtenerDiaSemanaDesdeFecha(fecha);

  function emitir() {
    if (!listoCanchas || !listoHorarios || !listoLocks) return;
    const horariosPorCanchaMap = new Map<string, Map<string, Horario>>();
    for (const hItem of horariosDocs) {
      const dia = String(hItem.data.diaSemana || 'Todos los días');
      if (dia !== 'Todos los días' && dia !== diaConsulta) {
        continue;
      }
      const cId = String(hItem.data.canchaId || '');
      let mapCancha = horariosPorCanchaMap.get(cId);
      if (!mapCancha) {
        mapCancha = new Map<string, Horario>();
        horariosPorCanchaMap.set(cId, mapCancha);
      }
      const horario = docAHorario(hItem.id, hItem.data, ocupadosSet);
      const claveHora = `${horario.horaInicio}|${horario.horaFin}`;
      const previo = mapCancha.get(claveHora);
      if (!previo || (previo.diaSemana === 'Todos los días' && horario.diaSemana === diaConsulta)) {
        mapCancha.set(claveHora, horario);
      }
    }

    const horariosPorCancha = new Map<string, Horario[]>();
    for (const [cId, mapCancha] of horariosPorCanchaMap.entries()) {
      horariosPorCancha.set(
        cId,
        Array.from(mapCancha.values()).sort((a, b) => a.horaInicio.localeCompare(b.horaInicio)),
      );
    }

    const canchas = canchasDocs.map((c) =>
      docACancha(c.id, c.data, horariosPorCancha.get(c.id) || []),
    );
    onData(canchas);
  }

  const unsubCanchas = onSnapshot(
    query(collection(db, 'canchas'), where('estado', '==', 'activa')),
    (snap) => {
      canchasDocs = snap.docs.map((d) => ({ id: d.id, data: d.data() }));
      listoCanchas = true;
      emitir();
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'canchas');
      } catch (e) {
        onError?.(e instanceof Error ? e : new Error(String(e)));
      }
    },
  );

  const unsubHorarios = onSnapshot(
    query(collection(db, 'horarios'), where('disponible', '==', true)),
    (snap) => {
      horariosDocs = snap.docs.map((d) => ({ id: d.id, data: d.data() }));
      listoHorarios = true;
      emitir();
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'horarios');
      } catch (e) {
        onError?.(e instanceof Error ? e : new Error(String(e)));
      }
    },
  );

  const unsubLocks = onSnapshot(
    query(
      collection(db, 'slotLocks'),
      where('activo', '==', true),
      where('fecha', '==', fecha),
    ),
    (snap) => {
      const nuevoSet = new Set<string>();
      for (const d of snap.docs) {
        const hId = String(d.data().horarioId || '');
        if (hId) nuevoSet.add(hId);
      }
      ocupadosSet = nuevoSet;
      listoLocks = true;
      emitir();
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'slotLocks');
      } catch (e) {
        onError?.(e instanceof Error ? e : new Error(String(e)));
      }
    },
  );

  return () => {
    unsubCanchas();
    unsubHorarios();
    unsubLocks();
  };
}

export async function obtenerDisponibilidadCanchaCloud(
  canchaId: string,
  fecha: string,
): Promise<{
  fecha: string;
  cancha: Cancha;
  horariosSemana: Horario[];
  ocupadosSemana: Array<{ fecha: string; horarioId: string }>;
}> {
  const idStr = String(canchaId);
  if (!ID_REGEX.test(idStr)) {
    throw new Error('Identificador de cancha inválido.');
  }

  try {
    const canchaSnap = await getDoc(doc(db, 'canchas', idStr));
    if (!canchaSnap.exists()) {
      throw new Error('Cancha no encontrada.');
    }

    const horariosSnap = await getDocs(
      query(
        collection(db, 'horarios'),
        where('canchaId', '==', idStr),
        where('disponible', '==', true),
      ),
    );
    const locksSnap = await getDocs(
      query(
        collection(db, 'slotLocks'),
        where('canchaId', '==', idStr),
        where('activo', '==', true),
      ),
    );

    const ocupadosSemana = locksSnap.docs.map((d) => ({
      fecha: String(d.data().fecha || ''),
      horarioId: String(d.data().horarioId || ''),
    }));
    const ocupadosSet = new Set(
      ocupadosSemana.filter((o) => o.fecha === fecha).map((o) => o.horarioId),
    );
    const diaConsulta = obtenerDiaSemanaDesdeFecha(fecha);

    const horariosSemana = horariosSnap.docs
      .map((d) => docAHorario(d.id, d.data(), ocupadosSet))
      .sort((a, b) => a.horaInicio.localeCompare(b.horaInicio));

    const horariosPorHoraMap = new Map<string, Horario>();
    for (const h of horariosSemana) {
      if (h.diaSemana !== 'Todos los días' && h.diaSemana !== diaConsulta) continue;
      const clave = `${h.horaInicio}|${h.horaFin}`;
      const previo = horariosPorHoraMap.get(clave);
      if (!previo || (previo.diaSemana === 'Todos los días' && h.diaSemana === diaConsulta)) {
        horariosPorHoraMap.set(clave, h);
      }
    }
    const horarios = Array.from(horariosPorHoraMap.values()).sort((a, b) =>
      a.horaInicio.localeCompare(b.horaInicio),
    );

    return {
      fecha,
      cancha: docACancha(canchaSnap.id, canchaSnap.data(), horarios),
      horariosSemana,
      ocupadosSemana,
    };
  } catch (err) {
    if (err instanceof Error && err.message === 'Cancha no encontrada.') {
      throw err;
    }
    handleFirestoreError(err, OperationType.GET, `canchas/${idStr}`);
  }
}

// --- Reservas del Cliente ---

export function suscribirMisReservasCloud(
  clienteUid: string,
  onData: (reservas: Reserva[]) => void,
  onError?: (err: Error) => void,
): () => void {
  return onSnapshot(
    query(collection(db, 'reservas'), where('clienteUid', '==', clienteUid)),
    (snap) => {
      const lista = snap.docs
        .map((d) => docAReserva(d.id, d.data()))
        .sort((a, b) => b.fechaCreacion.localeCompare(a.fechaCreacion));
      onData(lista);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'reservas');
      } catch (e) {
        onError?.(e instanceof Error ? e : new Error(String(e)));
      }
    },
  );
}

export async function crearReservaCloud(
  usuario: UsuarioConcreto,
  payload: {
    cancha: Cancha;
    horario: Horario;
    fecha: string;
    metodoPago: MetodoPago;
    referencia?: string;
  },
): Promise<Reserva> {
  if (!usuario.estaActivo()) {
    throw new Error('Tu cuenta está suspendida.');
  }
  const { cancha, horario, fecha, metodoPago } = payload;
  if (!FECHA_REGEX.test(fecha)) {
    throw new Error('Selecciona una fecha válida (YYYY-MM-DD).');
  }
  if (!HORA_REGEX.test(horario.horaInicio) || !HORA_REGEX.test(horario.horaFin)) {
    throw new Error('Horario inválido.');
  }
  if (!cancha.aceptaMetodo(metodoPago)) {
    throw new Error(
      metodoPago === 'Efectivo'
        ? 'El dueño de esta cancha solo acepta pagos digitales configurados.'
        : 'El dueño aún no ha configurado ese medio de pago (número o QR) para esta cancha.',
    );
  }

  const canchaId = String(cancha.id);
  const horarioId = String(horario.id);
  const duenoUid = String(cancha.duenoId);
  const clienteUid = String(usuario.id);
  const lockId = `${canchaId}_${horarioId}_${fecha}`;

  if (!ID_REGEX.test(lockId)) {
    throw new Error('Datos de reserva inválidos.');
  }

  const lockRef = doc(db, 'slotLocks', lockId);
  let lockExistente = false;
  try {
    const lockSnap = await getDoc(lockRef);
    if (lockSnap.exists()) {
      if (lockSnap.data().activo === true) {
        throw new Error('Este horario ya fue reservado para la fecha elegida.');
      }
      lockExistente = true;
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('ya fue reservado')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.GET, `slotLocks/${lockId}`);
  }

  const reservaRef = doc(collection(db, 'reservas'));
  const reservaId = reservaRef.id;
  const codigoNum = Math.floor(1000 + Math.random() * 9000);
  const codigoReserva = `PK-${new Date().getFullYear()}-${codigoNum}`;
  const estado: EstadoReserva = metodoPago === 'Efectivo' ? 'pendiente' : 'confirmada';
  const pagoEstado: EstadoPago = metodoPago === 'Efectivo' ? 'pendiente' : 'pagado';
  const refClean = (payload.referencia || '').trim().slice(0, 80);
  const pagoReferencia =
    refClean ||
    (metodoPago === 'Efectivo'
      ? 'PAGO EN CANCHA'
      : `${metodoPago.toUpperCase()}-${Math.floor(100000 + Math.random() * 900000)}`);

  const reservaData = {
    clienteUid,
    clienteNombre: usuario.nombre.slice(0, 120),
    clienteTelefono: usuario.telefono.slice(0, 30),
    duenoUid,
    canchaId,
    canchaNombre: cancha.nombre.slice(0, 120),
    canchaCiudad: cancha.ciudad.slice(0, 60),
    canchaDistrito: cancha.distrito.slice(0, 80),
    horarioId,
    fecha,
    horaInicio: horario.horaInicio,
    horaFin: horario.horaFin,
    montoTotal: cancha.precioHora,
    estado,
    codigoReserva,
    pagoMetodo: metodoPago,
    pagoEstado,
    pagoReferencia,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(reservaRef, reservaData);
    if (lockExistente) {
      batch.update(lockRef, {
        reservaId,
        clienteUid,
        duenoUid,
        activo: true,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(lockRef, {
        canchaId,
        horarioId,
        fecha,
        reservaId,
        clienteUid,
        duenoUid,
        activo: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();

    return new Reserva({
      id: reservaId,
      clienteId: clienteUid,
      clienteNombre: reservaData.clienteNombre,
      clienteTelefono: reservaData.clienteTelefono,
      canchaId,
      canchaNombre: reservaData.canchaNombre,
      canchaCiudad: reservaData.canchaCiudad,
      canchaDistrito: reservaData.canchaDistrito,
      horarioId,
      fecha,
      horaInicio: reservaData.horaInicio,
      horaFin: reservaData.horaFin,
      montoTotal: reservaData.montoTotal,
      estado,
      codigoReserva,
      fechaCreacion: new Date().toISOString(),
      pago: {
        id: reservaId,
        reservaId,
        metodo: metodoPago,
        monto: reservaData.montoTotal,
        estado: pagoEstado,
        referencia: pagoReferencia,
        fechaPago: new Date().toISOString(),
      },
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `reservas/${reservaId}`);
  }
}

export async function cancelarMiReservaCloud(reserva: Reserva): Promise<void> {
  const reservaId = String(reserva.id);
  const lockId = `${reserva.canchaId}_${reserva.horarioId}_${reserva.fecha}`;
  const nuevoPagoEstado: EstadoPago =
    reserva.pago?.estado === 'pagado' ? 'reembolsado' : 'pendiente';

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'reservas', reservaId), {
      estado: 'cancelada',
      pagoEstado: nuevoPagoEstado,
      updatedAt: serverTimestamp(),
    });
    const lockSnap = await getDoc(doc(db, 'slotLocks', lockId));
    if (lockSnap.exists() && lockSnap.data().activo === true) {
      batch.update(doc(db, 'slotLocks', lockId), {
        activo: false,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `reservas/${reservaId}`);
  }
}

// --- Panel del Dueño / Propietario ---

export function suscribirPanelDuenoCloud(
  duenoUid: string,
  onData: (datos: { canchas: Cancha[]; reservas: Reserva[] }) => void,
  onError?: (err: Error) => void,
): () => void {
  let canchasDocs: Array<{ id: string; data: DocumentData }> = [];
  let horariosDocs: Array<{ id: string; data: DocumentData }> = [];
  let reservasDocs: Array<{ id: string; data: DocumentData }> = [];
  let readyC = false;
  let readyH = false;
  let readyR = false;

  function emitir() {
    if (!readyC || !readyH || !readyR) return;
    const hMap = new Map<string, Horario[]>();
    for (const h of horariosDocs) {
      const cId = String(h.data.canchaId || '');
      const list = hMap.get(cId) || [];
      list.push(docAHorario(h.id, h.data));
      hMap.set(cId, list);
    }
    for (const [, list] of hMap.entries()) {
      list.sort((a, b) => a.horaInicio.localeCompare(b.horaInicio));
    }

    const canchas = canchasDocs.map((c) => docACancha(c.id, c.data, hMap.get(c.id) || []));
    const reservas = reservasDocs
      .map((r) => docAReserva(r.id, r.data))
      .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.horaInicio.localeCompare(a.horaInicio));

    onData({ canchas, reservas });
  }

  const unsubC = onSnapshot(
    query(collection(db, 'canchas'), where('duenoUid', '==', duenoUid)),
    (snap) => {
      canchasDocs = snap.docs.map((d) => ({ id: d.id, data: d.data() }));
      readyC = true;
      emitir();
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'canchas');
      } catch (e) {
        onError?.(e instanceof Error ? e : new Error(String(e)));
      }
    },
  );

  const unsubH = onSnapshot(
    query(collection(db, 'horarios'), where('duenoUid', '==', duenoUid)),
    (snap) => {
      horariosDocs = snap.docs.map((d) => ({ id: d.id, data: d.data() }));
      readyH = true;
      emitir();
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'horarios');
      } catch (e) {
        onError?.(e instanceof Error ? e : new Error(String(e)));
      }
    },
  );

  const unsubR = onSnapshot(
    query(collection(db, 'reservas'), where('duenoUid', '==', duenoUid)),
    (snap) => {
      reservasDocs = snap.docs.map((d) => ({ id: d.id, data: d.data() }));
      readyR = true;
      emitir();
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'reservas');
      } catch (e) {
        onError?.(e instanceof Error ? e : new Error(String(e)));
      }
    },
  );

  return () => {
    unsubC();
    unsubH();
    unsubR();
  };
}

export async function registrarCanchaCloud(
  usuario: UsuarioConcreto,
  payload: {
    nombre: string;
    ciudad: string;
    distrito: string;
    direccion: string;
    tipoFutbol: TipoFutbol;
    precioHora: number;
    descripcion: string;
    servicios: string;
    imagenUrl: string;
    pagoTitular?: string;
    pagoYape?: string;
    pagoPlin?: string;
    pagoCuenta?: string;
    pagoQrUrl?: string;
    pagoAceptaEfectivo?: boolean;
    pagoInstrucciones?: string;
  },
): Promise<Cancha> {
  if (usuario.rol !== 'admin' && !usuario.estaVerificado()) {
    throw new Error(
      'Tu cuenta de dueño aún no tiene la insignia de verificación del administrador para publicar un campo de grass.',
    );
  }

  const nombre = payload.nombre.trim().slice(0, 120);
  const ciudad = (payload.ciudad.trim() || 'Ayacucho').slice(0, 60);
  const distrito = payload.distrito.trim().slice(0, 80);
  const direccion = payload.direccion.trim().slice(0, 180);
  const descripcion = payload.descripcion.trim().slice(0, 600);
  const servicios = payload.servicios.trim().slice(0, 300);
  const imagenUrl = payload.imagenUrl.trim();
  const precioHora = Number(payload.precioHora);
  const pagoTitular = (payload.pagoTitular || '').trim().slice(0, 120);
  const pagoYape = (payload.pagoYape || '').trim().slice(0, 30);
  const pagoPlin = (payload.pagoPlin || '').trim().slice(0, 30);
  const pagoCuenta = (payload.pagoCuenta || '').trim().slice(0, 180);
  const pagoQrUrl = (payload.pagoQrUrl || '').trim();
  const pagoAceptaEfectivo = payload.pagoAceptaEfectivo !== false;
  const pagoInstrucciones = (payload.pagoInstrucciones || '').trim().slice(0, 300);

  if (nombre.length < 2 || distrito.length < 2 || direccion.length < 3) {
    throw new Error('Completa el nombre, distrito y dirección de tu cancha.');
  }
  if (!Number.isFinite(precioHora) || precioHora <= 0 || precioHora > 5000) {
    throw new Error('El precio por hora debe estar entre S/ 1 y S/ 5000.');
  }
  if (!imagenUrl || imagenUrl.length > MAX_IMAGEN_LEN) {
    throw new Error('La imagen seleccionada excede el tamaño permitido (máximo 350 KB).');
  }
  if (pagoQrUrl.length > 250_000) {
    throw new Error('La imagen QR excede el tamaño permitido (máximo 250 KB).');
  }
  if (!pagoYape && !pagoPlin && !pagoCuenta && !pagoQrUrl && !pagoAceptaEfectivo) {
    throw new Error(
      'Configura al menos un método de pago (Yape, Plin, QR, cuenta bancaria o efectivo).',
    );
  }

  const duenoUid = String(usuario.id);
  const canchaRef = doc(collection(db, 'canchas'));
  const canchaId = canchaRef.id;

  const bloquesIniciales = [
    { diaSemana: 'Todos los días', horaInicio: '18:00', horaFin: '19:00' },
    { diaSemana: 'Todos los días', horaInicio: '19:00', horaFin: '20:00' },
    { diaSemana: 'Todos los días', horaInicio: '20:00', horaFin: '21:00' },
  ];

  try {
    const batch = writeBatch(db);
    batch.set(canchaRef, {
      duenoUid,
      duenoNombre: usuario.nombre.slice(0, 120),
      duenoVerificado: true,
      nombre,
      ciudad,
      distrito,
      direccion,
      tipoFutbol: payload.tipoFutbol,
      precioHora,
      descripcion,
      servicios,
      imagenUrl,
      estado: 'activa',
      pagoTitular,
      pagoYape,
      pagoPlin,
      pagoCuenta,
      pagoQrUrl,
      pagoAceptaEfectivo,
      pagoInstrucciones,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const horariosCreados: Horario[] = [];
    for (const b of bloquesIniciales) {
      const hRef = doc(collection(db, 'horarios'));
      batch.set(hRef, {
        canchaId,
        duenoUid,
        diaSemana: b.diaSemana,
        horaInicio: b.horaInicio,
        horaFin: b.horaFin,
        disponible: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      horariosCreados.push(
        new Horario({
          id: hRef.id,
          canchaId,
          diaSemana: b.diaSemana,
          horaInicio: b.horaInicio,
          horaFin: b.horaFin,
          disponible: true,
        }),
      );
    }

    await batch.commit();

    return new Cancha({
      id: canchaId,
      duenoId: duenoUid,
      duenoNombre: usuario.nombre,
      duenoVerificado: true,
      nombre,
      ciudad,
      distrito,
      direccion,
      tipoFutbol: payload.tipoFutbol,
      precioHora,
      descripcion,
      servicios,
      imagenUrl,
      estado: 'activa',
      pagoTitular,
      pagoYape,
      pagoPlin,
      pagoCuenta,
      pagoQrUrl,
      pagoAceptaEfectivo,
      pagoInstrucciones,
      horarios: horariosCreados.map((h) => h.toJSON()),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `canchas/${canchaId}`);
  }
}

export async function actualizarCanchaCloud(
  canchaId: string,
  payload: {
    precioHora?: number;
    descripcion?: string;
    servicios?: string;
    estado?: EstadoCancha;
    pagoTitular?: string;
    pagoYape?: string;
    pagoPlin?: string;
    pagoCuenta?: string;
    pagoQrUrl?: string;
    pagoAceptaEfectivo?: boolean;
    pagoInstrucciones?: string;
  },
): Promise<void> {
  const path = `canchas/${canchaId}`;
  const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (payload.precioHora !== undefined) {
    if (!Number.isFinite(payload.precioHora) || payload.precioHora <= 0 || payload.precioHora > 5000) {
      throw new Error('Precio inválido.');
    }
    updates.precioHora = payload.precioHora;
  }
  if (payload.descripcion !== undefined) {
    updates.descripcion = payload.descripcion.trim().slice(0, 600);
  }
  if (payload.servicios !== undefined) {
    updates.servicios = payload.servicios.trim().slice(0, 300);
  }
  if (payload.estado !== undefined) {
    updates.estado = payload.estado;
  }
  if (payload.pagoTitular !== undefined) {
    updates.pagoTitular = payload.pagoTitular.trim().slice(0, 120);
  }
  if (payload.pagoYape !== undefined) {
    updates.pagoYape = payload.pagoYape.trim().slice(0, 30);
  }
  if (payload.pagoPlin !== undefined) {
    updates.pagoPlin = payload.pagoPlin.trim().slice(0, 30);
  }
  if (payload.pagoCuenta !== undefined) {
    updates.pagoCuenta = payload.pagoCuenta.trim().slice(0, 180);
  }
  if (payload.pagoQrUrl !== undefined) {
    const qr = payload.pagoQrUrl.trim();
    if (qr.length > 250_000) {
      throw new Error('La imagen QR excede el tamaño permitido (máximo 250 KB).');
    }
    updates.pagoQrUrl = qr;
  }
  if (payload.pagoAceptaEfectivo !== undefined) {
    updates.pagoAceptaEfectivo = Boolean(payload.pagoAceptaEfectivo);
  }
  if (payload.pagoInstrucciones !== undefined) {
    updates.pagoInstrucciones = payload.pagoInstrucciones.trim().slice(0, 300);
  }

  try {
    await updateDoc(doc(db, 'canchas', canchaId), updates);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function eliminarCanchaCloud(canchaId: string): Promise<void> {
  const path = `canchas/${canchaId}`;
  try {
    const horariosSnap = await getDocs(
      query(collection(db, 'horarios'), where('canchaId', '==', canchaId)),
    );
    const batch = writeBatch(db);
    for (const h of horariosSnap.docs) {
      batch.delete(h.ref);
    }
    batch.delete(doc(db, 'canchas', canchaId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function agregarHorarioCloud(
  duenoUid: string,
  payload: { canchaId: string; diaSemana: string; horaInicio: string; horaFin: string },
): Promise<void> {
  if (!HORA_REGEX.test(payload.horaInicio) || !HORA_REGEX.test(payload.horaFin)) {
    throw new Error('Formato de hora inválido (HH:MM).');
  }
  const hRef = doc(collection(db, 'horarios'));
  try {
    await setDoc(hRef, {
      canchaId: payload.canchaId,
      duenoUid,
      diaSemana: payload.diaSemana,
      horaInicio: payload.horaInicio,
      horaFin: payload.horaFin,
      disponible: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `horarios/${hRef.id}`);
  }
}

export async function agregarHorariosLoteCloud(
  duenoUid: string,
  payload: {
    canchaId: string;
    dias: string[];
    horaApertura: string;
    horaCierre: string;
    horariosExistentes: Horario[];
  },
): Promise<{ agregados: number; reactivados: number }> {
  const hIni = Number(payload.horaApertura.split(':')[0]);
  const hFin = Number(payload.horaCierre.split(':')[0]);
  if (!Number.isInteger(hIni) || !Number.isInteger(hFin) || hIni >= hFin) {
    throw new Error('La hora de cierre debe ser posterior a la de apertura.');
  }

  const existentesMap = new Map<string, Horario>();
  for (const h of payload.horariosExistentes) {
    existentesMap.set(`${h.diaSemana}|${h.horaInicio}|${h.horaFin}`, h);
  }

  const batch = writeBatch(db);
  let agregados = 0;
  let reactivados = 0;

  for (const dia of payload.dias) {
    for (let h = hIni; h < hFin; h += 1) {
      const horaInicio = `${String(h).padStart(2, '0')}:00`;
      const horaFin = `${String(h + 1).padStart(2, '0')}:00`;
      const existente = existentesMap.get(`${dia}|${horaInicio}|${horaFin}`);
      if (!existente) {
        const hRef = doc(collection(db, 'horarios'));
        batch.set(hRef, {
          canchaId: payload.canchaId,
          duenoUid,
          diaSemana: dia,
          horaInicio,
          horaFin,
          disponible: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        agregados += 1;
      } else if (!existente.disponible) {
        batch.update(doc(db, 'horarios', String(existente.id)), {
          disponible: true,
          updatedAt: serverTimestamp(),
        });
        reactivados += 1;
      }
    }
  }

  if (agregados === 0 && reactivados === 0) {
    return { agregados: 0, reactivados: 0 };
  }

  try {
    await batch.commit();
    return { agregados, reactivados };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `horarios/lote/${payload.canchaId}`);
  }
}

export async function alternarDisponibilidadHorarioCloud(
  horarioId: string,
  actualDisponible: boolean,
): Promise<{ disponible: boolean }> {
  const path = `horarios/${horarioId}`;
  const siguiente = !actualDisponible;
  try {
    await updateDoc(doc(db, 'horarios', horarioId), {
      disponible: siguiente,
      updatedAt: serverTimestamp(),
    });
    return { disponible: siguiente };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function eliminarHorarioCloud(horarioId: string): Promise<void> {
  const path = `horarios/${horarioId}`;
  try {
    await deleteDoc(doc(db, 'horarios', horarioId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function actualizarEstadoReservaDuenoCloud(
  reserva: Reserva,
  estado: EstadoReserva,
): Promise<void> {
  const reservaId = String(reserva.id);
  const path = `reservas/${reservaId}`;
  let pagoEstado: EstadoPago = reserva.pago?.estado || 'pendiente';
  if ((estado === 'confirmada' || estado === 'completada') && pagoEstado === 'pendiente') {
    pagoEstado = 'pagado';
  } else if (estado === 'cancelada' && pagoEstado === 'pagado') {
    pagoEstado = 'reembolsado';
  }

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'reservas', reservaId), {
      estado,
      pagoEstado,
      updatedAt: serverTimestamp(),
    });
    if (estado === 'cancelada') {
      const lockId = `${reserva.canchaId}_${reserva.horarioId}_${reserva.fecha}`;
      const lockSnap = await getDoc(doc(db, 'slotLocks', lockId));
      if (lockSnap.exists() && lockSnap.data().activo === true) {
        batch.update(doc(db, 'slotLocks', lockId), {
          activo: false,
          updatedAt: serverTimestamp(),
        });
      }
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function aprobarReservaPorCodigoCloud(
  duenoUid: string,
  codigoReserva: string,
  esAdmin = false,
): Promise<Reserva> {
  const codigo = codigoReserva.trim().toUpperCase();
  if (codigo.length < 4 || codigo.length > 24) {
    throw new Error('Ingresa un código de reserva válido (ej. PK-2026-102).');
  }

  try {
    const q = esAdmin
      ? query(collection(db, 'reservas'), where('codigoReserva', '==', codigo))
      : query(
          collection(db, 'reservas'),
          where('duenoUid', '==', duenoUid),
          where('codigoReserva', '==', codigo),
        );

    const snap = await getDocs(q);
    if (snap.empty) {
      throw new Error(`No se encontró ninguna solicitud con el código ${codigo} en tus canchas.`);
    }

    const docSnap = snap.docs[0];
    const reserva = docAReserva(docSnap.id, docSnap.data());

    if (reserva.estado === 'cancelada') {
      throw new Error(`La reserva ${reserva.codigoReserva} fue cancelada y no puede aprobarse.`);
    }
    if (reserva.estado === 'completada') {
      throw new Error(`La reserva ${reserva.codigoReserva} ya figura como completada.`);
    }
    if (reserva.estado === 'confirmada') {
      throw new Error(`La reserva ${reserva.codigoReserva} ya se encuentra aprobada.`);
    }

    await updateDoc(doc(db, 'reservas', docSnap.id), {
      estado: 'confirmada',
      pagoEstado: 'pagado',
      updatedAt: serverTimestamp(),
    });

    const actualizado = await getDoc(doc(db, 'reservas', docSnap.id));
    return docAReserva(actualizado.id, actualizado.data() || docSnap.data());
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('No se encontró') ||
        err.message.includes('fue cancelada') ||
        err.message.includes('ya figura') ||
        err.message.includes('ya se encuentra'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, 'reservas');
  }
}

// --- Panel del Administrador y Datos Base de Ayacucho ---

export function suscribirResumenAdminCloud(
  onData: (datos: {
    usuarios: UsuarioConcreto[];
    canchas: Cancha[];
    reservas: Reserva[];
  }) => void,
  onError?: (err: Error) => void,
): () => void {
  let usersDocs: Array<{ id: string; data: DocumentData }> = [];
  let canchasDocs: Array<{ id: string; data: DocumentData }> = [];
  let horariosDocs: Array<{ id: string; data: DocumentData }> = [];
  let reservasDocs: Array<{ id: string; data: DocumentData }> = [];
  let rU = false;
  let rC = false;
  let rH = false;
  let rR = false;

  function emitir() {
    if (!rU || !rC || !rH || !rR) return;
    const hMap = new Map<string, Horario[]>();
    for (const h of horariosDocs) {
      const cId = String(h.data.canchaId || '');
      const list = hMap.get(cId) || [];
      list.push(docAHorario(h.id, h.data));
      hMap.set(cId, list);
    }

    const usuarios = usersDocs.map((u) => docAUsuario(u.id, u.data));
    const canchas = canchasDocs.map((c) => docACancha(c.id, c.data, hMap.get(c.id) || []));
    const reservas = reservasDocs
      .map((r) => docAReserva(r.id, r.data))
      .sort((a, b) => b.fechaCreacion.localeCompare(a.fechaCreacion));

    onData({ usuarios, canchas, reservas });
  }

  const unsubU = onSnapshot(
    collection(db, 'users'),
    (snap) => {
      usersDocs = snap.docs.map((d) => ({ id: d.id, data: d.data() }));
      rU = true;
      emitir();
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'users');
      } catch (e) {
        onError?.(e instanceof Error ? e : new Error(String(e)));
      }
    },
  );

  const unsubC = onSnapshot(
    collection(db, 'canchas'),
    (snap) => {
      canchasDocs = snap.docs.map((d) => ({ id: d.id, data: d.data() }));
      rC = true;
      emitir();
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'canchas');
      } catch (e) {
        onError?.(e instanceof Error ? e : new Error(String(e)));
      }
    },
  );

  const unsubH = onSnapshot(
    collection(db, 'horarios'),
    (snap) => {
      horariosDocs = snap.docs.map((d) => ({ id: d.id, data: d.data() }));
      rH = true;
      emitir();
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'horarios');
      } catch (e) {
        onError?.(e instanceof Error ? e : new Error(String(e)));
      }
    },
  );

  const unsubR = onSnapshot(
    collection(db, 'reservas'),
    (snap) => {
      reservasDocs = snap.docs.map((d) => ({ id: d.id, data: d.data() }));
      rR = true;
      emitir();
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'reservas');
      } catch (e) {
        onError?.(e instanceof Error ? e : new Error(String(e)));
      }
    },
  );

  return () => {
    unsubU();
    unsubC();
    unsubH();
    unsubR();
  };
}

export async function cambiarEstadoUsuarioAdminCloud(
  usuarioId: string,
  estado: EstadoUsuario,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', usuarioId), {
      estado,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${usuarioId}`);
  }
}

export async function cambiarEstadoCanchaAdminCloud(
  canchaId: string,
  estado: EstadoCancha,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'canchas', canchaId), {
      estado,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `canchas/${canchaId}`);
  }
}

export async function cambiarVerificacionDuenoAdminCloud(
  duenoUid: string,
  verificado: boolean,
): Promise<void> {
  const path = `users/${duenoUid}`;
  try {
    const canchasSnap = await getDocs(
      query(collection(db, 'canchas'), where('duenoUid', '==', duenoUid)),
    );
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', duenoUid), {
      verificado,
      updatedAt: serverTimestamp(),
    });
    for (const cDoc of canchasSnap.docs) {
      const updates: Record<string, unknown> = {
        duenoVerificado: verificado,
        updatedAt: serverTimestamp(),
      };
      if (!verificado && cDoc.data().estado === 'activa') {
        updates.estado = 'inactiva';
      }
      batch.update(cDoc.ref, updates);
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export const IDS_CANCHAS_EJEMPLO = [
  'cancha-wari-ayacucho',
  'cancha-nazarenas-ayacucho',
  'cancha-yanamilla-ayacucho',
  'cancha-huamanga-ayacucho',
];

export async function limpiarCanchasEjemploCloud(): Promise<number> {
  try {
    const batch = writeBatch(db);
    let eliminadas = 0;

    for (const cId of IDS_CANCHAS_EJEMPLO) {
      const cRef = doc(db, 'canchas', cId);
      const snap = await getDoc(cRef);
      if (snap.exists()) {
        batch.delete(cRef);
        eliminadas += 1;
      }

      const horariosSnap = await getDocs(
        query(collection(db, 'horarios'), where('canchaId', '==', cId)),
      );
      for (const h of horariosSnap.docs) {
        batch.delete(h.ref);
      }

      const reservasSnap = await getDocs(
        query(collection(db, 'reservas'), where('canchaId', '==', cId)),
      );
      for (const r of reservasSnap.docs) {
        batch.delete(r.ref);
      }

      const locksSnap = await getDocs(
        query(collection(db, 'slotLocks'), where('canchaId', '==', cId)),
      );
      for (const l of locksSnap.docs) {
        batch.delete(l.ref);
      }
    }

    if (eliminadas > 0) {
      await batch.commit();
    }
    return eliminadas;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'canchas');
  }
}
