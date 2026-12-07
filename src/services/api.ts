import {
  Cancha,
  Horario,
  Reserva,
  crearInstanciaUsuario,
  type CanchaProps,
  type EntityId,
  type EstadoCancha,
  type EstadoReserva,
  type EstadoUsuario,
  type HorarioProps,
  type MetodoPago,
  type ReservaProps,
  type RolUsuario,
  type TipoFutbol,
  type UsuarioConcreto,
  type UsuarioProps,
} from '../models/index.ts';

async function requestJson<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
    ...((options.headers as Record<string, string>) || {}),
  };

  if (token && token !== 'cookie') {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(url, {
    ...options,
    credentials: 'include',
    headers,
  });

  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || 'Ocurrió un error al comunicarse con el servidor.');
  }
  return data;
}

export interface AuthResponse {
  token: string;
  usuario: UsuarioProps;
}

export interface NotificacionItem {
  id: number;
  destinatarioId: string;
  tipo: string;
  titulo: string;
  mensaje: string;
  reservaId: number | null;
  canchaId: number | null;
  leida: boolean;
  fechaCreacion: string;
}

export async function obtenerEstadoAdminUnico(): Promise<{
  configured: boolean;
}> {
  return requestJson('/api/admin/auth/status');
}

export async function configurarAdminUnico(payload: {
  adminId: string;
  password: string;
  nombre?: string;
}): Promise<{ token: string; usuario: UsuarioConcreto }> {
  const data = await requestJson<AuthResponse>('/api/admin/auth/setup', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return { token: data.token, usuario: crearInstanciaUsuario(data.usuario) };
}

export async function iniciarSesionAdminUnico(payload: {
  adminId: string;
  password: string;
}): Promise<{ token: string; usuario: UsuarioConcreto }> {
  const data = await requestJson<AuthResponse>('/api/admin/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return { token: data.token, usuario: crearInstanciaUsuario(data.usuario) };
}

export async function obtenerEstadoAdmin(): Promise<{
  adminClaimed: boolean;
  envConfigured: boolean;
}> {
  return requestJson('/api/auth/admin-status');
}

export async function configurarAdminInicial(payload: {
  nombre: string;
  email: string;
  password: string;
  passcode?: string;
}): Promise<{ token: string; usuario: UsuarioConcreto }> {
  const data = await requestJson<AuthResponse>('/api/auth/claim-admin', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return { token: data.token, usuario: crearInstanciaUsuario(data.usuario) };
}

export async function registrarUsuario(payload: {
  nombre: string;
  telefono: string;
  email?: string;
  ciudad: string;
  rol: 'cliente' | 'dueno';
  password: string;
}): Promise<{ token: string; usuario: UsuarioConcreto }> {
  const data = await requestJson<AuthResponse>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return { token: data.token, usuario: crearInstanciaUsuario(data.usuario) };
}

export async function iniciarSesion(payload: {
  identificador: string;
  password: string;
  passcode?: string;
}): Promise<{ token: string; usuario: UsuarioConcreto }> {
  const data = await requestJson<AuthResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return { token: data.token, usuario: crearInstanciaUsuario(data.usuario) };
}

export async function obtenerMiPerfil(token: string): Promise<UsuarioConcreto> {
  const data = await requestJson<{ usuario: UsuarioProps }>('/api/auth/me', {}, token);
  return crearInstanciaUsuario(data.usuario);
}

export async function obtenerSesionActual(): Promise<UsuarioConcreto | null> {
  const data = await requestJson<{ autenticado: boolean; usuario: UsuarioProps | null }>(
    '/api/auth/session',
  );
  if (!data.autenticado || !data.usuario) {
    return null;
  }
  return crearInstanciaUsuario(data.usuario);
}

export async function cerrarSesionServidor(): Promise<void> {
  await requestJson('/api/auth/logout', { method: 'POST' });
}

export async function listarNotificaciones(token: string): Promise<NotificacionItem[]> {
  const data = await requestJson<{ notificaciones: NotificacionItem[] }>(
    '/api/notificaciones',
    {},
    token,
  );
  return data.notificaciones;
}

export async function marcarNotificacionLeida(token: string, id: number): Promise<void> {
  await requestJson(`/api/notificaciones/${id}/leer`, { method: 'PATCH' }, token);
}

export async function marcarTodasNotificacionesLeidas(token: string): Promise<void> {
  await requestJson('/api/notificaciones/leer-todas', { method: 'PATCH' }, token);
}

export async function listarCanchasPublicas(filtros?: {
  ciudad?: string;
  distrito?: string;
  tipo?: string;
  q?: string;
  fecha?: string;
}): Promise<Cancha[]> {
  const params = new URLSearchParams();
  if (filtros?.ciudad && filtros.ciudad !== 'Todas') params.set('ciudad', filtros.ciudad);
  if (filtros?.distrito && filtros.distrito !== 'Todos') params.set('distrito', filtros.distrito);
  if (filtros?.tipo && filtros.tipo !== 'Todos') params.set('tipo', filtros.tipo);
  if (filtros?.q && filtros.q.trim()) params.set('q', filtros.q.trim());
  if (filtros?.fecha) params.set('fecha', filtros.fecha);

  const queryStr = params.toString();
  const data = await requestJson<{ canchas: CanchaProps[] }>(
    `/api/canchas${queryStr ? `?${queryStr}` : ''}`,
  );
  return data.canchas.map((c) => new Cancha(c));
}

export async function obtenerDisponibilidadCancha(
  canchaId: number,
  fecha: string,
): Promise<{
  fecha: string;
  cancha: Cancha;
  horariosSemana: Horario[];
  ocupadosSemana: Array<{ fecha: string; horarioId: EntityId }>;
}> {
  const data = await requestJson<{
    fecha: string;
    cancha: CanchaProps;
    horariosSemana?: HorarioProps[];
    ocupadosSemana?: Array<{ fecha: string; horarioId: EntityId }>;
  }>(`/api/canchas/${canchaId}/disponibilidad?fecha=${encodeURIComponent(fecha)}`);
  const cancha = new Cancha(data.cancha);
  const horariosSemana = (data.horariosSemana || []).map((h) => new Horario(h));
  const ocupadosSemana = data.ocupadosSemana || [];
  return { fecha: data.fecha, cancha, horariosSemana, ocupadosSemana };
}

export async function crearReserva(
  token: string,
  payload: {
    canchaId: number;
    horarioId: number;
    fecha: string;
    metodoPago: MetodoPago;
    referencia?: string;
  },
): Promise<Reserva> {
  const data = await requestJson<{ reserva: ReservaProps }>(
    '/api/reservas',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token,
  );
  return new Reserva(data.reserva);
}

export async function listarMisReservas(token: string): Promise<Reserva[]> {
  const data = await requestJson<{ reservas: ReservaProps[] }>('/api/reservas/mias', {}, token);
  return data.reservas.map((r) => new Reserva(r));
}

export async function cancelarMiReserva(token: string, reservaId: number): Promise<void> {
  await requestJson(`/api/reservas/${reservaId}/cancelar`, { method: 'PATCH' }, token);
}

// --- API del Dueño ---

export async function listarCanchasDueno(token: string): Promise<Cancha[]> {
  const data = await requestJson<{ canchas: CanchaProps[] }>('/api/dueno/canchas', {}, token);
  return data.canchas.map((c) => new Cancha(c));
}

export async function registrarCanchaDueno(
  token: string,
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
  const data = await requestJson<{ cancha: CanchaProps }>(
    '/api/canchas',
    { method: 'POST', body: JSON.stringify(payload) },
    token,
  );
  return new Cancha(data.cancha);
}

export async function actualizarCancha(
  token: string,
  canchaId: number,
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
  await requestJson(
    `/api/canchas/${canchaId}`,
    { method: 'PATCH', body: JSON.stringify(payload) },
    token,
  );
}

export async function eliminarCancha(token: string, canchaId: number): Promise<void> {
  await requestJson(`/api/canchas/${canchaId}`, { method: 'DELETE' }, token);
}

export async function agregarHorarioDueno(
  token: string,
  payload: { canchaId: number; diaSemana: string; horaInicio: string; horaFin: string },
): Promise<void> {
  await requestJson(
    '/api/dueno/horarios',
    { method: 'POST', body: JSON.stringify(payload) },
    token,
  );
}

export async function agregarHorariosLoteDueno(
  token: string,
  payload: { canchaId: number; dias: string[]; horaApertura: string; horaCierre: string },
): Promise<{ ok: boolean; agregados: number; reactivados: number }> {
  return requestJson(
    '/api/dueno/horarios/lote',
    { method: 'POST', body: JSON.stringify(payload) },
    token,
  );
}

export async function alternarDisponibilidadHorario(
  token: string,
  horarioId: number,
): Promise<{ disponible: boolean }> {
  return requestJson(`/api/dueno/horarios/${horarioId}`, { method: 'PATCH' }, token);
}

export async function eliminarHorarioDueno(token: string, horarioId: number): Promise<void> {
  await requestJson(`/api/dueno/horarios/${horarioId}`, { method: 'DELETE' }, token);
}

export async function listarReservasDueno(token: string): Promise<Reserva[]> {
  const data = await requestJson<{ reservas: ReservaProps[] }>('/api/dueno/reservas', {}, token);
  return data.reservas.map((r) => new Reserva(r));
}

export async function actualizarEstadoReservaDueno(
  token: string,
  reservaId: number,
  estado: EstadoReserva,
): Promise<void> {
  await requestJson(
    `/api/dueno/reservas/${reservaId}`,
    { method: 'PATCH', body: JSON.stringify({ estado }) },
    token,
  );
}

export async function aprobarReservaPorCodigoDueno(
  token: string,
  codigoReserva: string,
): Promise<Reserva> {
  const data = await requestJson<{ reserva: ReservaProps }>(
    '/api/dueno/reservas/aprobar-por-codigo',
    { method: 'POST', body: JSON.stringify({ codigoReserva }) },
    token,
  );
  return new Reserva(data.reserva);
}

// --- API del Administrador ---

export async function obtenerResumenAdmin(token: string): Promise<{
  usuarios: UsuarioConcreto[];
  canchas: Cancha[];
  reservas: Reserva[];
}> {
  const data = await requestJson<{
    usuarios: UsuarioProps[];
    canchas: CanchaProps[];
    reservas: ReservaProps[];
  }>('/api/admin/resumen', {}, token);

  return {
    usuarios: data.usuarios.map((u) => crearInstanciaUsuario(u)),
    canchas: data.canchas.map((c) => new Cancha(c)),
    reservas: data.reservas.map((r) => new Reserva(r)),
  };
}

export async function cambiarEstadoUsuarioAdmin(
  token: string,
  usuarioId: number,
  estado: EstadoUsuario,
): Promise<void> {
  await requestJson(
    `/api/admin/usuarios/${usuarioId}/estado`,
    { method: 'PATCH', body: JSON.stringify({ estado }) },
    token,
  );
}

export async function cambiarVerificacionUsuarioAdmin(
  token: string,
  usuarioId: number,
  verificado: boolean,
): Promise<void> {
  await requestJson(
    `/api/admin/usuarios/${usuarioId}/verificacion`,
    { method: 'PATCH', body: JSON.stringify({ verificado }) },
    token,
  );
}

export async function cambiarEstadoCanchaAdmin(
  token: string,
  canchaId: number,
  estado: EstadoCancha,
): Promise<void> {
  await requestJson(
    `/api/admin/canchas/${canchaId}/estado`,
    { method: 'PATCH', body: JSON.stringify({ estado }) },
    token,
  );
}

export async function cambiarPasswordUsuarioAdmin(
  token: string,
  usuarioId: number,
  password: string,
): Promise<void> {
  await requestJson(
    `/api/admin/usuarios/${usuarioId}/password`,
    { method: 'PATCH', body: JSON.stringify({ password }) },
    token,
  );
}
