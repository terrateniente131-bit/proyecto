import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import crypto from 'crypto';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { WebSocketServer, type WebSocket } from 'ws';
import { db, inicializarBaseDeDatos } from './src/db/database.ts';
import {
  Administrador,
  Cancha,
  Cliente,
  Dueno,
  Pago,
  Reserva,
  crearInstanciaUsuario,
  type EstadoCancha,
  type EstadoReserva,
  type EstadoUsuario,
  type MetodoPago,
  type RolUsuario,
  type TipoFutbol,
  type UsuarioProps,
} from './src/models/index.ts';

inicializarBaseDeDatos();

const app = express();
app.set('trust proxy', 1);
const PORT = Number(process.env.PORT) || 3000;
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

app.use(express.json({ limit: '3mb' }));

// --- Utilidades de Seguridad (Hash de contraseñas y Tokens Bearer) ---

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

function constantTimeEqualString(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

interface AdminUnicaRow {
  id: number;
  admin_id: string;
  password_hash: string;
  nombre: string;
  email: string;
  fecha_registro: string;
}

const ADMIN_ID_REGEX = /^[A-Za-z0-9_-]{3,32}$/;
const adminLoginAttempts = new Map<string, { count: number; resetAt: number }>();

function checkAdminRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = adminLoginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    adminLoginAttempts.set(ip, { count: 1, resetAt: now + 10 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 20) {
    return false;
  }
  entry.count += 1;
  return true;
}

interface TokenPayload {
  userId: number | string;
  rol: RolUsuario;
  exp: number;
}

function crearTokenSesion(userId: number | string, rol: RolUsuario): string {
  const payload: TokenPayload = {
    userId,
    rol,
    exp: Date.now() + 1000 * 60 * 60 * 12,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${signature}`;
}

function verificarTokenSesion(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, signature] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!payload.userId || !payload.rol || payload.exp < Date.now()) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

interface UsuarioRow {
  id: number;
  nombre: string;
  email: string;
  telefono: string;
  ciudad: string;
  rol: RolUsuario;
  password_hash: string;
  estado: EstadoUsuario;
  verificado: number;
  fecha_registro: string;
}

interface AuthRequest extends Request {
  usuario?: Cliente | Dueno | Administrador;
}

function normalizarTelefono(telefono: string): string {
  return telefono.replace(/[^\d]/g, '');
}

function limpiarEmailInterno(email: string): string {
  return email.startsWith('sin-correo:') ? '' : email;
}

function mapUsuarioRow(row: UsuarioRow): UsuarioProps {
  return {
    id: row.id,
    nombre: row.nombre,
    email: limpiarEmailInterno(row.email),
    telefono: row.telefono,
    ciudad: row.ciudad,
    rol: row.rol,
    estado: row.estado,
    verificado: Boolean(row.verificado),
    tienePassword: Boolean(row.password_hash),
    fechaRegistro: row.fecha_registro,
  };
}

const COOKIE_SESION = 'pukllay_session';
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 12;

function parseCookies(cookieHeader?: string): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const rawVal = part.slice(eqIndex + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(rawVal);
    } catch {
      cookies[key] = rawVal;
    }
  }
  return cookies;
}

function esPeticionHttps(req: Request): boolean {
  const proto = req.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
  return Boolean(req.secure || proto === 'https');
}

function establecerCookieSesion(req: Request, res: Response, token: string): void {
  const partes = [
    `${COOKIE_SESION}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${SESSION_MAX_AGE_SECONDS}`,
    'HttpOnly',
  ];
  if (esPeticionHttps(req)) {
    partes.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    partes.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', partes.join('; '));
}

function limpiarCookieSesion(req: Request, res: Response): void {
  const partes = [
    `${COOKIE_SESION}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
  ];
  if (esPeticionHttps(req)) {
    partes.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    partes.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', partes.join('; '));
}

function resolverTokenDeRequest(req: Request): { token: string | null; viaCookie: boolean } {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer && bearer !== 'cookie') {
      return { token: bearer, viaCookie: false };
    }
  }
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[COOKIE_SESION]?.trim();
  if (cookieToken) {
    return { token: cookieToken, viaCookie: true };
  }
  return { token: null, viaCookie: false };
}

function verificarCsrfSiUsaCookie(req: Request): boolean {
  const xrw = req.get('x-requested-with')?.trim().toLowerCase();
  if (xrw === 'xmlhttprequest') {
    return true;
  }
  const originHeader = req.get('origin')?.trim();
  const hostHeader = (req.get('x-forwarded-host') || req.get('host') || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (!originHeader || !hostHeader) {
    return false;
  }
  try {
    const originHost = new URL(originHeader).host.toLowerCase();
    return originHost === hostHeader;
  } catch {
    return false;
  }
}

function resolverUsuarioDesdePayload(
  payload: TokenPayload,
):
  | { ok: true; usuario: Cliente | Dueno | Administrador }
  | { ok: false; status: number; error: string } {
  if (payload.rol === 'admin' && typeof payload.userId === 'string') {
    const envAdminId = process.env.ADMIN_USER_ID?.trim();
    const envAdminPass = process.env.ADMIN_PASSWORD;
    const rowAdmin = db
      .prepare('SELECT id, admin_id, password_hash, nombre, email, fecha_registro FROM admin_unica WHERE id = 1')
      .get() as AdminUnicaRow | undefined;

    const authorized = rowAdmin
      ? constantTimeEqualString(payload.userId, rowAdmin.admin_id)
      : Boolean(envAdminId && envAdminPass) && constantTimeEqualString(payload.userId, envAdminId!);

    if (!authorized) {
      return { ok: false, status: 401, error: 'Cuenta de administrador no autorizada.' };
    }

    return {
      ok: true,
      usuario: new Administrador({
        id: payload.userId,
        nombre: rowAdmin?.nombre || 'Administrador Pukllay',
        email: rowAdmin?.email || 'admin@pukllaysport.pe',
        telefono: '966000000',
        ciudad: 'Ayacucho',
        estado: 'activo',
        fechaRegistro: rowAdmin?.fecha_registro || new Date().toISOString(),
      }),
    };
  }

  const row = db
    .prepare('SELECT id, nombre, email, telefono, ciudad, rol, password_hash, estado, verificado, fecha_registro FROM usuarios WHERE id = ?')
    .get(payload.userId) as UsuarioRow | undefined;

  if (!row) {
    return { ok: false, status: 401, error: 'Usuario no encontrado.' };
  }

  if (row.estado !== 'activo') {
    return { ok: false, status: 403, error: 'Tu cuenta se encuentra suspendida. Contacta al administrador.' };
  }

  return { ok: true, usuario: crearInstanciaUsuario(mapUsuarioRow(row)) };
}

function requireAuth(req: AuthRequest, res: Response, next: NextFunction): void {
  const { token, viaCookie } = resolverTokenDeRequest(req);
  if (!token) {
    res.status(401).json({ error: 'Debes iniciar sesión para continuar.' });
    return;
  }

  if (viaCookie && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !verificarCsrfSiUsaCookie(req)) {
    res.status(403).json({ error: 'Solicitud rechazada por verificación de origen.' });
    return;
  }

  const payload = verificarTokenSesion(token);
  if (!payload) {
    res.status(401).json({ error: 'Sesión inválida o expirada.' });
    return;
  }

  const resuelto = resolverUsuarioDesdePayload(payload);
  if (!resuelto.ok) {
    res.status(resuelto.status).json({ error: resuelto.error });
    return;
  }

  req.usuario = resuelto.usuario;
  next();
}

function requireRoles(...roles: RolUsuario[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.usuario) {
      res.status(401).json({ error: 'No autenticado.' });
      return;
    }
    if (!roles.includes(req.usuario.rol)) {
      res.status(403).json({ error: 'No tienes permisos para realizar esta acción.' });
      return;
    }
    next();
  };
}

// --- Validación de entradas ---

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TIPOS_FUTBOL_VALIDOS: TipoFutbol[] = ['Fútbol 5', 'Fútbol 6', 'Fútbol 7', 'Fútbol 11'];
const METODOS_PAGO_VALIDOS: MetodoPago[] = ['Yape', 'Plin', 'Tarjeta', 'Efectivo'];

// --- Hub WebSocket en Tiempo Real y Notificaciones ---

interface NotificacionRow {
  id: number;
  destinatario_id: string;
  tipo: string;
  titulo: string;
  mensaje: string;
  reserva_id: number | null;
  cancha_id: number | null;
  leida: number;
  fecha_creacion: string;
}

function mapNotificacionRow(row: NotificacionRow) {
  return {
    id: row.id,
    destinatarioId: row.destinatario_id,
    tipo: row.tipo,
    titulo: row.titulo,
    mensaje: row.mensaje,
    reservaId: row.reserva_id,
    canchaId: row.cancha_id,
    leida: Boolean(row.leida),
    fechaCreacion: row.fecha_creacion,
  };
}

function resolverCredencialesTokenWs(token: string): { userId: string; rol: RolUsuario } | null {
  const payload = verificarTokenSesion(token);
  if (!payload) return null;

  if (payload.rol === 'admin' && typeof payload.userId === 'string') {
    const envAdminId = process.env.ADMIN_USER_ID?.trim();
    const envAdminPass = process.env.ADMIN_PASSWORD;
    const rowAdmin = db
      .prepare('SELECT admin_id FROM admin_unica WHERE id = 1')
      .get() as { admin_id: string } | undefined;

    const authorized = rowAdmin
      ? constantTimeEqualString(payload.userId, rowAdmin.admin_id)
      : Boolean(envAdminId && envAdminPass) && constantTimeEqualString(payload.userId, envAdminId!);

    return authorized ? { userId: payload.userId, rol: 'admin' } : null;
  }

  const userRow = db
    .prepare('SELECT id, rol, estado FROM usuarios WHERE id = ?')
    .get(payload.userId) as { id: number; rol: RolUsuario; estado: EstadoUsuario } | undefined;

  if (!userRow || userRow.estado !== 'activo') return null;
  return { userId: String(userRow.id), rol: userRow.rol };
}

function obtenerNotificacionesUsuario(userId: string, rol: RolUsuario) {
  const rows =
    rol === 'admin'
      ? (db
          .prepare(
            "SELECT * FROM notificaciones WHERE destinatario_id = ? OR destinatario_id = 'ADMIN' ORDER BY id DESC LIMIT 40",
          )
          .all(userId) as NotificacionRow[])
      : (db
          .prepare('SELECT * FROM notificaciones WHERE destinatario_id = ? ORDER BY id DESC LIMIT 40')
          .all(userId) as NotificacionRow[]);

  return rows.map(mapNotificacionRow);
}

const httpServer = http.createServer(app);
const wss = new WebSocketServer({ server: httpServer, path: '/ws' });
const wsClients = new Map<WebSocket, { userId: string | null; rol: RolUsuario | null; isAlive: boolean }>();

function enviarJsonWs(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

wss.on('connection', (ws, req) => {
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[COOKIE_SESION]?.trim();
  const credsIniciales = cookieToken ? resolverCredencialesTokenWs(cookieToken) : null;

  wsClients.set(ws, {
    userId: credsIniciales ? credsIniciales.userId : null,
    rol: credsIniciales ? credsIniciales.rol : null,
    isAlive: true,
  });

  if (credsIniciales) {
    enviarJsonWs(ws, {
      tipo: 'auth:ok',
      userId: credsIniciales.userId,
      rol: credsIniciales.rol,
      notificaciones: obtenerNotificacionesUsuario(credsIniciales.userId, credsIniciales.rol),
    });
  }

  ws.on('pong', () => {
    const meta = wsClients.get(ws);
    if (meta) meta.isAlive = true;
  });

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString()) as { tipo?: string; token?: string };
      const meta = wsClients.get(ws);
      if (!meta) return;

      if (msg.tipo === 'auth' && typeof msg.token === 'string') {
        const creds = resolverCredencialesTokenWs(msg.token.trim());
        if (!creds) {
          meta.userId = null;
          meta.rol = null;
          enviarJsonWs(ws, { tipo: 'auth:error', error: 'Sesión inválida o expirada.' });
          return;
        }
        meta.userId = creds.userId;
        meta.rol = creds.rol;
        enviarJsonWs(ws, {
          tipo: 'auth:ok',
          userId: creds.userId,
          rol: creds.rol,
          notificaciones: obtenerNotificacionesUsuario(creds.userId, creds.rol),
        });
      } else if (msg.tipo === 'logout') {
        meta.userId = null;
        meta.rol = null;
      }
    } catch {
      // Ignorar tramas inválidas
    }
  });

  ws.on('close', () => {
    wsClients.delete(ws);
  });

  ws.on('error', () => {
    wsClients.delete(ws);
  });
});

const wsHeartbeat = setInterval(() => {
  for (const [ws, meta] of wsClients.entries()) {
    if (!meta.isAlive) {
      wsClients.delete(ws);
      ws.terminate();
      continue;
    }
    meta.isAlive = false;
    ws.ping();
  }
}, 30_000);
wsHeartbeat.unref();

function emitirATodos(evento: Record<string, unknown>): void {
  for (const ws of wsClients.keys()) {
    enviarJsonWs(ws, evento);
  }
}

function emitirAUsuario(userId: number | string, evento: Record<string, unknown>): void {
  const target = String(userId);
  for (const [ws, meta] of wsClients.entries()) {
    if (meta.userId === target) {
      enviarJsonWs(ws, evento);
    }
  }
}

function emitirAAdmins(evento: Record<string, unknown>): void {
  for (const [ws, meta] of wsClients.entries()) {
    if (meta.rol === 'admin') {
      enviarJsonWs(ws, evento);
    }
  }
}

function emitirCatalogoActualizado(): void {
  emitirATodos({ tipo: 'catalogo:actualizado', fecha: new Date().toISOString() });
}

function crearYEnviarNotificacion(params: {
  destinatarioId: string;
  tipo: string;
  titulo: string;
  mensaje: string;
  reservaId?: number | null;
  canchaId?: number | null;
}) {
  const info = db
    .prepare(
      `INSERT INTO notificaciones (destinatario_id, tipo, titulo, mensaje, reserva_id, cancha_id)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(
      params.destinatarioId,
      params.tipo,
      params.titulo,
      params.mensaje,
      params.reservaId ?? null,
      params.canchaId ?? null,
    );

  const row = db
    .prepare('SELECT * FROM notificaciones WHERE id = ?')
    .get(Number(info.lastInsertRowid)) as NotificacionRow;
  const notificacion = mapNotificacionRow(row);

  if (params.destinatarioId === 'ADMIN') {
    emitirAAdmins({ tipo: 'notificacion:nueva', notificacion });
  } else {
    emitirAUsuario(params.destinatarioId, { tipo: 'notificacion:nueva', notificacion });
  }
  return notificacion;
}

// --- Rutas de Autenticación y Salud ---

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, sistema: 'Pukllay Sport', timestamp: new Date().toISOString() });
});

app.get('/api/admin/auth/status', (_req, res) => {
  const rowAdmin = db
    .prepare('SELECT id, admin_id FROM admin_unica WHERE id = 1')
    .get() as { id: number; admin_id: string } | undefined;
  const envConfigured = Boolean(
    process.env.ADMIN_USER_ID?.trim() && process.env.ADMIN_PASSWORD,
  );
  res.json({
    configured: Boolean(rowAdmin || envConfigured),
  });
});

app.post('/api/admin/auth/setup', (req, res) => {
  const rowExistente = db.prepare('SELECT id FROM admin_unica WHERE id = 1').get();
  const envConfigured = Boolean(
    process.env.ADMIN_USER_ID?.trim() && process.env.ADMIN_PASSWORD,
  );
  if (rowExistente || envConfigured) {
    res.status(409).json({
      error: 'La cuenta única de administrador ya está configurada.',
    });
    return;
  }

  const { adminId, password, nombre } = req.body as {
    adminId?: string;
    password?: string;
    nombre?: string;
  };

  const cleanId = typeof adminId === 'string' ? adminId.trim() : '';
  const rawPass = typeof password === 'string' ? password : '';
  const cleanNombre =
    typeof nombre === 'string' && nombre.trim().length >= 2
      ? nombre.trim().slice(0, 80)
      : 'Administrador Pukllay';

  if (!ADMIN_ID_REGEX.test(cleanId)) {
    res.status(400).json({
      error: 'El ID de administrador debe tener entre 3 y 32 caracteres alfanuméricos.',
    });
    return;
  }
  if (rawPass.length < 6) {
    res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres.' });
    return;
  }

  const hash = hashPassword(rawPass);
  db.prepare(
    `INSERT INTO admin_unica (id, admin_id, password_hash, nombre, email)
     VALUES (1, ?, ?, ?, ?)`,
  ).run(cleanId, hash, cleanNombre, `${cleanId.toLowerCase()}@pukllaysport.pe`);

  const adminRow = db
    .prepare('SELECT id, admin_id, password_hash, nombre, email, fecha_registro FROM admin_unica WHERE id = 1')
    .get() as AdminUnicaRow;

  const admin = new Administrador({
    id: adminRow.admin_id,
    nombre: adminRow.nombre,
    email: adminRow.email,
    telefono: '966000000',
    ciudad: 'Ayacucho',
    estado: 'activo',
    fechaRegistro: adminRow.fecha_registro,
  });
  const token = crearTokenSesion(admin.id, 'admin');
  establecerCookieSesion(req, res, token);
  res.status(201).json({ token, usuario: admin.toJSON() });
});

app.post('/api/admin/auth/login', (req, res) => {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  if (!checkAdminRateLimit(clientIp)) {
    res.status(429).json({
      error: 'Demasiados intentos de acceso. Espera unos minutos e intenta nuevamente.',
    });
    return;
  }

  const { adminId, password } = req.body as {
    adminId?: string;
    password?: string;
  };

  const cleanId = typeof adminId === 'string' ? adminId.trim() : '';
  const rawPass = typeof password === 'string' ? password : '';

  if (!cleanId || !rawPass) {
    res.status(400).json({ error: 'Ingresa el ID de usuario y la contraseña.' });
    return;
  }

  const envAdminId = process.env.ADMIN_USER_ID?.trim();
  const envAdminPass = process.env.ADMIN_PASSWORD;
  const rowAdmin = db
    .prepare('SELECT id, admin_id, password_hash, nombre, email, fecha_registro FROM admin_unica WHERE id = 1')
    .get() as AdminUnicaRow | undefined;

  let autenticado = false;
  let adminResolvedId = '';
  let adminNombre = 'Administrador Pukllay';
  let adminEmail = 'admin@pukllaysport.pe';
  let adminFecha = new Date().toISOString();

  if (rowAdmin) {
    const idOk = constantTimeEqualString(cleanId, rowAdmin.admin_id);
    const passOk = verifyPassword(rawPass, rowAdmin.password_hash);
    if (idOk && passOk) {
      autenticado = true;
      adminResolvedId = rowAdmin.admin_id;
      adminNombre = rowAdmin.nombre;
      adminEmail = rowAdmin.email || `${rowAdmin.admin_id.toLowerCase()}@pukllaysport.pe`;
      adminFecha = rowAdmin.fecha_registro;
    }
  } else if (envAdminId && envAdminPass) {
    const idOk = constantTimeEqualString(cleanId, envAdminId);
    const passOk = constantTimeEqualString(rawPass, envAdminPass);
    if (idOk && passOk) {
      autenticado = true;
      adminResolvedId = envAdminId;
      adminEmail = `${envAdminId.toLowerCase()}@pukllaysport.pe`;
    }
  } else {
    res.status(503).json({
      error: 'La cuenta única de administrador aún no ha sido configurada.',
    });
    return;
  }

  if (!autenticado) {
    res.status(401).json({ error: 'ID de usuario o contraseña incorrectos.' });
    return;
  }

  adminLoginAttempts.delete(clientIp);
  const admin = new Administrador({
    id: adminResolvedId,
    nombre: adminNombre,
    email: adminEmail,
    telefono: '966000000',
    ciudad: 'Ayacucho',
    estado: 'activo',
    fechaRegistro: adminFecha,
  });
  const token = crearTokenSesion(admin.id, 'admin');
  establecerCookieSesion(req, res, token);
  res.json({ token, usuario: admin.toJSON() });
});

app.get('/api/auth/admin-status', (_req, res) => {
  const adminRow = db
    .prepare("SELECT id, email FROM usuarios WHERE rol = 'admin' AND password_hash != '' LIMIT 1")
    .get() as { id: number; email: string } | undefined;

  res.json({
    adminClaimed: Boolean(adminRow),
    envConfigured: Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0),
  });
});

app.post('/api/auth/claim-admin', (req, res) => {
  const envPasscode = process.env.ADMIN_PASSCODE?.trim();
  const { nombre, email, password, passcode } = req.body as {
    nombre?: string;
    email?: string;
    password?: string;
    passcode?: string;
  };

  if (envPasscode) {
    if (!passcode || passcode !== envPasscode) {
      res.status(403).json({ error: 'Código de administrador incorrecto.' });
      return;
    }
  } else {
    const existingAdmin = db
      .prepare("SELECT id FROM usuarios WHERE rol = 'admin' AND password_hash != '' LIMIT 1")
      .get();
    if (existingAdmin) {
      res.status(409).json({
        error: 'El administrador principal ya fue configurado. Inicia sesión con tu correo y contraseña.',
      });
      return;
    }
  }

  const cleanEmail = (email || '').trim().toLowerCase();
  const cleanNombre = (nombre || 'Administrador Pukllay').trim();

  if (!EMAIL_REGEX.test(cleanEmail)) {
    res.status(400).json({ error: 'Ingresa un correo electrónico válido.' });
    return;
  }
  if (!password || password.length < 6) {
    res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres.' });
    return;
  }

  const duplicate = db.prepare('SELECT id FROM usuarios WHERE email = ?').get(cleanEmail) as
    | { id: number }
    | undefined;
  if (duplicate) {
    res.status(409).json({ error: 'Ya existe una cuenta registrada con ese correo.' });
    return;
  }

  const hash = hashPassword(password);
  const result = db
    .prepare(
      "INSERT INTO usuarios (nombre, email, telefono, ciudad, rol, password_hash, estado) VALUES (?, ?, '966000000', 'Ayacucho', 'admin', ?, 'activo')",
    )
    .run(cleanNombre, cleanEmail, hash);

  const row = db
    .prepare('SELECT id, nombre, email, telefono, ciudad, rol, password_hash, estado, verificado, fecha_registro FROM usuarios WHERE id = ?')
    .get(Number(result.lastInsertRowid)) as UsuarioRow;

  const admin = crearInstanciaUsuario(mapUsuarioRow(row));
  const token = crearTokenSesion(admin.id, admin.rol);
  establecerCookieSesion(req, res, token);

  res.status(201).json({ token, usuario: admin.toJSON() });
});

app.post('/api/auth/register', (req, res) => {
  const { nombre, email, telefono, ciudad, rol, password } = req.body as {
    nombre?: string;
    email?: string;
    telefono?: string;
    ciudad?: string;
    rol?: string;
    password?: string;
  };

  const cleanNombre = (nombre || '').trim();
  const cleanEmail = (email || '').trim().toLowerCase();
  const cleanTelefono = (telefono || '').trim();
  const telDigits = normalizarTelefono(cleanTelefono);
  const cleanCiudad = (ciudad || 'Ayacucho').trim();
  const rolElegido: RolUsuario = rol === 'dueno' ? 'dueno' : 'cliente';

  if (cleanNombre.length < 2) {
    res.status(400).json({ error: 'Ingresa tu nombre completo.' });
    return;
  }
  if (telDigits.length < 6 || telDigits.length > 15) {
    res.status(400).json({ error: 'Ingresa un número de celular válido (entre 6 y 15 dígitos).' });
    return;
  }
  if (cleanEmail && !EMAIL_REGEX.test(cleanEmail)) {
    res.status(400).json({ error: 'Si ingresas un correo, verifica que tenga formato válido.' });
    return;
  }
  if (!password || password.length < 6) {
    res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres.' });
    return;
  }

  const existeTel = db
    .prepare(
      "SELECT id FROM usuarios WHERE REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(telefono, ' ', ''), '-', ''), '+', ''), '(', ''), ')', '') = ?",
    )
    .get(telDigits);
  if (existeTel) {
    res.status(409).json({ error: 'Este número de celular ya está registrado.' });
    return;
  }

  const emailAlmacenado = cleanEmail || `sin-correo:${telDigits}@pukllay.local`;
  if (cleanEmail) {
    const existeEmail = db.prepare('SELECT id FROM usuarios WHERE LOWER(email) = ?').get(cleanEmail);
    if (existeEmail) {
      res.status(409).json({ error: 'Este correo ya está registrado.' });
      return;
    }
  }

  const passwordHash = hashPassword(password);
  const info = db
    .prepare(
      "INSERT INTO usuarios (nombre, email, telefono, ciudad, rol, password_hash, estado) VALUES (?, ?, ?, ?, ?, ?, 'activo')",
    )
    .run(cleanNombre, emailAlmacenado, cleanTelefono, cleanCiudad, rolElegido, passwordHash);

  const row = db
    .prepare('SELECT id, nombre, email, telefono, ciudad, rol, password_hash, estado, verificado, fecha_registro FROM usuarios WHERE id = ?')
    .get(Number(info.lastInsertRowid)) as UsuarioRow;

  const usuario = crearInstanciaUsuario(mapUsuarioRow(row));
  const token = crearTokenSesion(usuario.id, usuario.rol);

  if (rolElegido === 'dueno') {
    crearYEnviarNotificacion({
      destinatarioId: 'ADMIN',
      tipo: 'nuevo_dueno',
      titulo: 'Nuevo dueño registrado',
      mensaje: `${cleanNombre} (${cleanTelefono}) se registró como dueño y espera verificación.`,
    });
  }
  emitirAAdmins({ tipo: 'admin:actualizado' });
  establecerCookieSesion(req, res, token);

  res.status(201).json({ token, usuario: usuario.toJSON() });
});

app.post('/api/auth/login', (req, res) => {
  const { identificador, email, password, passcode } = req.body as {
    identificador?: string;
    email?: string;
    password?: string;
    passcode?: string;
  };

  const rawId = (identificador ?? email ?? '').trim();
  if (!rawId) {
    res.status(400).json({ error: 'Ingresa tu número de celular o correo.' });
    return;
  }

  let row: UsuarioRow | undefined;
  if (rawId.includes('@')) {
    const cleanEmail = rawId.toLowerCase();
    if (!EMAIL_REGEX.test(cleanEmail)) {
      res.status(400).json({ error: 'Correo electrónico inválido.' });
      return;
    }
    row = db
      .prepare('SELECT id, nombre, email, telefono, ciudad, rol, password_hash, estado, verificado, fecha_registro FROM usuarios WHERE LOWER(email) = ?')
      .get(cleanEmail) as UsuarioRow | undefined;
  } else {
    const telDigits = normalizarTelefono(rawId);
    if (telDigits.length < 6) {
      res.status(400).json({ error: 'Ingresa un número de celular válido o tu correo.' });
      return;
    }
    row = db
      .prepare(
        "SELECT id, nombre, email, telefono, ciudad, rol, password_hash, estado, verificado, fecha_registro FROM usuarios WHERE REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(telefono, ' ', ''), '-', ''), '+', ''), '(', ''), ')', '') = ? LIMIT 1",
      )
      .get(telDigits) as UsuarioRow | undefined;
  }

  if (!row) {
    res.status(401).json({ error: 'Número, correo o contraseña incorrectos.' });
    return;
  }

  if (row.estado !== 'activo') {
    res.status(403).json({ error: 'Tu cuenta ha sido suspendida por el administrador.' });
    return;
  }

  const envPasscode = process.env.ADMIN_PASSCODE?.trim();
  const validAdminOverride =
    row.rol === 'admin' && Boolean(envPasscode) && Boolean(passcode) && passcode === envPasscode;

  if (!validAdminOverride) {
    if (!password || !verifyPassword(password, row.password_hash)) {
      res.status(401).json({ error: 'Número, correo o contraseña incorrectos.' });
      return;
    }
  }

  const usuario = crearInstanciaUsuario(mapUsuarioRow(row));
  const token = crearTokenSesion(usuario.id, usuario.rol);
  establecerCookieSesion(req, res, token);

  res.json({ token, usuario: usuario.toJSON() });
});

app.get('/api/auth/session', (req, res) => {
  const { token } = resolverTokenDeRequest(req);
  if (!token) {
    res.json({ autenticado: false, usuario: null });
    return;
  }
  const payload = verificarTokenSesion(token);
  if (!payload) {
    limpiarCookieSesion(req, res);
    res.json({ autenticado: false, usuario: null });
    return;
  }
  const resuelto = resolverUsuarioDesdePayload(payload);
  if (!resuelto.ok) {
    limpiarCookieSesion(req, res);
    res.json({ autenticado: false, usuario: null });
    return;
  }
  res.json({ autenticado: true, usuario: resuelto.usuario.toJSON() });
});

app.post('/api/auth/logout', (req, res) => {
  const { viaCookie } = resolverTokenDeRequest(req);
  if (viaCookie && !verificarCsrfSiUsaCookie(req)) {
    res.status(403).json({ error: 'Solicitud rechazada por verificación de origen.' });
    return;
  }
  limpiarCookieSesion(req, res);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthRequest, res) => {
  res.json({ usuario: req.usuario!.toJSON() });
});

app.get('/api/notificaciones', requireAuth, (req: AuthRequest, res) => {
  const lista = obtenerNotificacionesUsuario(String(req.usuario!.id), req.usuario!.rol);
  res.json({ notificaciones: lista });
});

app.patch('/api/notificaciones/leer-todas', requireAuth, (req: AuthRequest, res) => {
  const userId = String(req.usuario!.id);
  if (req.usuario!.rol === 'admin') {
    db.prepare(
      "UPDATE notificaciones SET leida = 1 WHERE destinatario_id = ? OR destinatario_id = 'ADMIN'",
    ).run(userId);
  } else {
    db.prepare('UPDATE notificaciones SET leida = 1 WHERE destinatario_id = ?').run(userId);
  }
  res.json({ ok: true });
});

app.patch('/api/notificaciones/:id/leer', requireAuth, (req: AuthRequest, res) => {
  const notifId = Number(req.params.id);
  if (!Number.isInteger(notifId) || notifId <= 0) {
    res.status(400).json({ error: 'ID de notificación inválido.' });
    return;
  }

  const row = db
    .prepare('SELECT id, destinatario_id FROM notificaciones WHERE id = ?')
    .get(notifId) as { id: number; destinatario_id: string } | undefined;

  if (!row) {
    res.status(404).json({ error: 'Notificación no encontrada.' });
    return;
  }

  const userId = String(req.usuario!.id);
  const autorizado =
    row.destinatario_id === userId ||
    (req.usuario!.rol === 'admin' && row.destinatario_id === 'ADMIN');

  if (!autorizado) {
    res.status(403).json({ error: 'No autorizado para modificar esta notificación.' });
    return;
  }

  db.prepare('UPDATE notificaciones SET leida = 1 WHERE id = ?').run(notifId);
  res.json({ ok: true });
});

// --- Rutas Públicas de Canchas y Disponibilidad ---

interface CanchaRow {
  id: number;
  dueno_id: number;
  dueno_nombre?: string;
  dueno_verificado?: number;
  nombre: string;
  ciudad: string;
  distrito: string;
  direccion: string;
  tipo_futbol: TipoFutbol;
  precio_hora: number;
  descripcion: string;
  servicios: string;
  imagen_url: string;
  estado: EstadoCancha;
  pago_titular?: string;
  pago_yape?: string;
  pago_plin?: string;
  pago_cuenta?: string;
  pago_qr_url?: string;
  pago_acepta_efectivo?: number;
  pago_instrucciones?: string;
}

interface HorarioRow {
  id: number;
  cancha_id: number;
  dia_semana: string;
  hora_inicio: string;
  hora_fin: string;
  disponible: number;
}

function construirCancha(row: CanchaRow, horariosRows: HorarioRow[] = []): Cancha {
  return new Cancha({
    id: row.id,
    duenoId: row.dueno_id,
    duenoNombre: row.dueno_nombre || '',
    duenoVerificado: Boolean(row.dueno_verificado),
    nombre: row.nombre,
    ciudad: row.ciudad,
    distrito: row.distrito,
    direccion: row.direccion,
    tipoFutbol: row.tipo_futbol,
    precioHora: row.precio_hora,
    descripcion: row.descripcion,
    servicios: row.servicios,
    imagenUrl: row.imagen_url,
    estado: row.estado,
    pagoTitular: row.pago_titular || '',
    pagoYape: row.pago_yape || '',
    pagoPlin: row.pago_plin || '',
    pagoCuenta: row.pago_cuenta || '',
    pagoQrUrl: row.pago_qr_url || '',
    pagoAceptaEfectivo: row.pago_acepta_efectivo !== 0,
    pagoInstrucciones: row.pago_instrucciones || '',
    horarios: horariosRows.map((h) => ({
      id: h.id,
      canchaId: h.cancha_id,
      diaSemana: h.dia_semana,
      horaInicio: h.hora_inicio,
      horaFin: h.hora_fin,
      disponible: Boolean(h.disponible),
    })),
  });
}

function obtenerDiaSemanaDesdeFecha(fecha: string): string {
  const dias = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  const parsed = new Date(`${fecha}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return 'Todos los días';
  return dias[parsed.getDay()] || 'Todos los días';
}

function esImagenValida(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  if (url.startsWith('/src/assets/images/')) return true;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(url) && url.length <= 2_500_000) {
    return true;
  }
  return false;
}

function esQrImagenValida(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  if (url === '') return true;
  return (
    /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(url) && url.length <= 350_000
  );
}

app.get('/api/canchas', (req, res) => {
  const { ciudad, distrito, tipo, q, fecha } = req.query as Record<string, string | undefined>;
  const fechaConsulta =
    typeof fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(fecha)
      ? fecha
      : new Date().toISOString().slice(0, 10);
  const diaConsulta = obtenerDiaSemanaDesdeFecha(fechaConsulta);

  const rows = db
    .prepare(
      `SELECT c.*, u.nombre as dueno_nombre, u.verificado as dueno_verificado
       FROM canchas c
       JOIN usuarios u ON u.id = c.dueno_id
       WHERE c.estado = 'activa' AND u.estado = 'activo'
       ORDER BY c.id ASC`,
    )
    .all() as CanchaRow[];

  const horariosAll = db
    .prepare('SELECT * FROM horarios ORDER BY hora_inicio ASC')
    .all() as HorarioRow[];

  const ocupadosRows = db
    .prepare(
      `SELECT horario_id FROM reservas
       WHERE fecha = ? AND estado IN ('confirmada', 'pendiente', 'completada')`,
    )
    .all(fechaConsulta) as Array<{ horario_id: number }>;

  const ocupadosSet = new Set(ocupadosRows.map((o) => o.horario_id));

  const horariosPorCanchaMap = new Map<number, Map<string, HorarioRow>>();
  for (const h of horariosAll) {
    if (h.dia_semana !== 'Todos los días' && h.dia_semana !== diaConsulta) {
      continue;
    }
    let mapCancha = horariosPorCanchaMap.get(h.cancha_id);
    if (!mapCancha) {
      mapCancha = new Map<string, HorarioRow>();
      horariosPorCanchaMap.set(h.cancha_id, mapCancha);
    }
    const claveHora = `${h.hora_inicio}|${h.hora_fin}`;
    const previo = mapCancha.get(claveHora);
    if (!previo || (previo.dia_semana === 'Todos los días' && h.dia_semana === diaConsulta)) {
      mapCancha.set(claveHora, h);
    }
  }

  const horariosPorCancha = new Map<number, HorarioRow[]>();
  for (const [cId, mapCancha] of horariosPorCanchaMap.entries()) {
    horariosPorCancha.set(
      cId,
      Array.from(mapCancha.values()).sort((a, b) => a.hora_inicio.localeCompare(b.hora_inicio)),
    );
  }

  let canchas = rows.map((r) => {
    const canchaHorarios = (horariosPorCancha.get(r.id) || []).map((h) => ({
      id: h.id,
      canchaId: h.cancha_id,
      diaSemana: h.dia_semana,
      horaInicio: h.hora_inicio,
      horaFin: h.hora_fin,
      disponible: Boolean(h.disponible),
      ocupadoEnFecha: ocupadosSet.has(h.id),
    }));

    return new Cancha({
      id: r.id,
      duenoId: r.dueno_id,
      duenoNombre: r.dueno_nombre || '',
      duenoVerificado: Boolean(r.dueno_verificado),
      nombre: r.nombre,
      ciudad: r.ciudad,
      distrito: r.distrito,
      direccion: r.direccion,
      tipoFutbol: r.tipo_futbol,
      precioHora: r.precio_hora,
      descripcion: r.descripcion,
      servicios: r.servicios,
      imagenUrl: r.imagen_url,
      estado: r.estado,
      pagoTitular: r.pago_titular || '',
      pagoYape: r.pago_yape || '',
      pagoPlin: r.pago_plin || '',
      pagoCuenta: r.pago_cuenta || '',
      pagoQrUrl: r.pago_qr_url || '',
      pagoAceptaEfectivo: r.pago_acepta_efectivo !== 0,
      pagoInstrucciones: r.pago_instrucciones || '',
      horarios: canchaHorarios,
    });
  });

  if (ciudad && ciudad !== 'Todas') {
    canchas = canchas.filter((c) => c.ciudad.toLowerCase() === ciudad.toLowerCase());
  }
  if (distrito && distrito !== 'Todos') {
    canchas = canchas.filter((c) => c.distrito.toLowerCase() === distrito.toLowerCase());
  }
  if (tipo && tipo !== 'Todos') {
    canchas = canchas.filter((c) => c.tipoFutbol === tipo);
  }
  if (q && q.trim().length > 0) {
    const query = q.trim().toLowerCase();
    canchas = canchas.filter(
      (c) =>
        c.nombre.toLowerCase().includes(query) ||
        c.distrito.toLowerCase().includes(query) ||
        c.direccion.toLowerCase().includes(query) ||
        c.servicios.toLowerCase().includes(query),
    );
  }

  res.json({ fecha: fechaConsulta, canchas: canchas.map((c) => c.toJSON()) });
});

app.get('/api/canchas/:id/disponibilidad', (req, res) => {
  const canchaId = Number(req.params.id);
  const fecha = typeof req.query.fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.fecha)
    ? req.query.fecha
    : new Date().toISOString().slice(0, 10);

  if (!Number.isInteger(canchaId) || canchaId <= 0) {
    res.status(400).json({ error: 'ID de cancha inválido.' });
    return;
  }

  const canchaRow = db
    .prepare(
      `SELECT c.*, u.nombre as dueno_nombre, u.verificado as dueno_verificado
       FROM canchas c
       JOIN usuarios u ON u.id = c.dueno_id
       WHERE c.id = ?`,
    )
    .get(canchaId) as CanchaRow | undefined;

  if (!canchaRow) {
    res.status(404).json({ error: 'Cancha no encontrada.' });
    return;
  }

  const diaConsulta = obtenerDiaSemanaDesdeFecha(fecha);
  const horariosCompletosRows = db
    .prepare('SELECT * FROM horarios WHERE cancha_id = ? ORDER BY hora_inicio ASC')
    .all(canchaId) as HorarioRow[];
  const horariosPorHoraMap = new Map<string, HorarioRow>();
  for (const h of horariosCompletosRows) {
    if (h.dia_semana !== 'Todos los días' && h.dia_semana !== diaConsulta) continue;
    const clave = `${h.hora_inicio}|${h.hora_fin}`;
    const previo = horariosPorHoraMap.get(clave);
    if (!previo || (previo.dia_semana === 'Todos los días' && h.dia_semana === diaConsulta)) {
      horariosPorHoraMap.set(clave, h);
    }
  }
  const horariosRows = Array.from(horariosPorHoraMap.values()).sort((a, b) =>
    a.hora_inicio.localeCompare(b.hora_inicio),
  );

  const ocupadosRows = db
    .prepare(
      `SELECT horario_id FROM reservas
       WHERE cancha_id = ? AND fecha = ? AND estado IN ('confirmada', 'pendiente', 'completada')`,
    )
    .all(canchaId, fecha) as Array<{ horario_id: number }>;

  const ocupadosSet = new Set(ocupadosRows.map((o) => o.horario_id));

  const cancha = new Cancha({
    id: canchaRow.id,
    duenoId: canchaRow.dueno_id,
    duenoNombre: canchaRow.dueno_nombre || '',
    duenoVerificado: Boolean(canchaRow.dueno_verificado),
    nombre: canchaRow.nombre,
    ciudad: canchaRow.ciudad,
    distrito: canchaRow.distrito,
    direccion: canchaRow.direccion,
    tipoFutbol: canchaRow.tipo_futbol,
    precioHora: canchaRow.precio_hora,
    descripcion: canchaRow.descripcion,
    servicios: canchaRow.servicios,
    imagenUrl: canchaRow.imagen_url,
    estado: canchaRow.estado,
    pagoTitular: canchaRow.pago_titular || '',
    pagoYape: canchaRow.pago_yape || '',
    pagoPlin: canchaRow.pago_plin || '',
    pagoCuenta: canchaRow.pago_cuenta || '',
    pagoQrUrl: canchaRow.pago_qr_url || '',
    pagoAceptaEfectivo: canchaRow.pago_acepta_efectivo !== 0,
    pagoInstrucciones: canchaRow.pago_instrucciones || '',
    horarios: horariosRows.map((h) => ({
      id: h.id,
      canchaId: h.cancha_id,
      diaSemana: h.dia_semana,
      horaInicio: h.hora_inicio,
      horaFin: h.hora_fin,
      disponible: Boolean(h.disponible),
      ocupadoEnFecha: ocupadosSet.has(h.id),
    })),
  });

  const hoyLocal = new Date().toISOString().slice(0, 10);
  const fechaBaseSemana = fecha < hoyLocal ? fecha : hoyLocal;
  const ocupadosSemanaRows = db
    .prepare(
      `SELECT fecha, horario_id FROM reservas
       WHERE cancha_id = ? AND fecha >= ? AND estado IN ('confirmada', 'pendiente', 'completada')`,
    )
    .all(canchaId, fechaBaseSemana) as Array<{ fecha: string; horario_id: number }>;

  const ocupadosSemana = ocupadosSemanaRows.map((o) => ({
    fecha: o.fecha,
    horarioId: o.horario_id,
  }));

  const horariosSemana = horariosCompletosRows.map((h) => ({
    id: h.id,
    canchaId: h.cancha_id,
    diaSemana: h.dia_semana,
    horaInicio: h.hora_inicio,
    horaFin: h.hora_fin,
    disponible: Boolean(h.disponible),
    ocupadoEnFecha: ocupadosSet.has(h.id),
  }));

  res.json({ fecha, cancha: cancha.toJSON(), horariosSemana, ocupadosSemana });
});

// --- Rutas de Reservas (Cliente) ---

interface ReservaJoinRow {
  id: number;
  cliente_id: number;
  cliente_nombre: string;
  cliente_telefono: string;
  cancha_id: number;
  cancha_nombre: string;
  cancha_distrito: string;
  cancha_ciudad: string;
  horario_id: number;
  fecha: string;
  hora_inicio: string;
  hora_fin: string;
  monto_total: number;
  estado: EstadoReserva;
  codigo_reserva: string;
  fecha_creacion: string;
  pago_id: number | null;
  pago_metodo: MetodoPago | null;
  pago_monto: number | null;
  pago_estado: 'pagado' | 'pendiente' | 'reembolsado' | null;
  pago_referencia: string | null;
  pago_fecha: string | null;
}

function mapReservaJoinRow(row: ReservaJoinRow) {
  const pago =
    row.pago_id && row.pago_metodo && row.pago_estado
      ? new Pago({
          id: row.pago_id,
          reservaId: row.id,
          metodo: row.pago_metodo,
          monto: row.pago_monto ?? row.monto_total,
          estado: row.pago_estado,
          referencia: row.pago_referencia || '',
          fechaPago: row.pago_fecha || row.fecha_creacion,
        }).toJSON()
      : null;

  return new Reserva({
    id: row.id,
    clienteId: row.cliente_id,
    clienteNombre: row.cliente_nombre,
    clienteTelefono: row.cliente_telefono,
    canchaId: row.cancha_id,
    canchaNombre: row.cancha_nombre,
    canchaDistrito: row.cancha_distrito,
    canchaCiudad: row.cancha_ciudad,
    horarioId: row.horario_id,
    fecha: row.fecha,
    horaInicio: row.hora_inicio,
    horaFin: row.hora_fin,
    montoTotal: row.monto_total,
    estado: row.estado,
    codigoReserva: row.codigo_reserva,
    fechaCreacion: row.fecha_creacion,
    pago,
  }).toJSON();
}

app.get('/api/reservas/mias', requireAuth, (req: AuthRequest, res) => {
  const rows = db
    .prepare(
      `SELECT r.*,
              u.nombre as cliente_nombre, u.telefono as cliente_telefono,
              c.nombre as cancha_nombre, c.distrito as cancha_distrito, c.ciudad as cancha_ciudad,
              p.id as pago_id, p.metodo as pago_metodo, p.monto as pago_monto,
              p.estado as pago_estado, p.referencia as pago_referencia, p.fecha_pago as pago_fecha
       FROM reservas r
       JOIN usuarios u ON u.id = r.cliente_id
       JOIN canchas c ON c.id = r.cancha_id
       LEFT JOIN pagos p ON p.reserva_id = r.id
       WHERE r.cliente_id = ?
       ORDER BY r.fecha DESC, r.hora_inicio DESC`,
    )
    .all(req.usuario!.id) as ReservaJoinRow[];

  res.json({ reservas: rows.map(mapReservaJoinRow) });
});

app.post('/api/reservas', requireAuth, (req: AuthRequest, res) => {
  const { canchaId, horarioId, fecha, metodoPago, referencia } = req.body as {
    canchaId?: number;
    horarioId?: number;
    fecha?: string;
    metodoPago?: MetodoPago;
    referencia?: string;
  };

  if (!canchaId || !horarioId || !fecha || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
    res.status(400).json({ error: 'Datos de reserva incompletos o fecha inválida.' });
    return;
  }

  const metodo: MetodoPago = METODOS_PAGO_VALIDOS.includes(metodoPago as MetodoPago)
    ? (metodoPago as MetodoPago)
    : 'Yape';

  const cleanRef = (referencia || '').trim().slice(0, 60);

  try {
    const reservaCreada = db.transaction(() => {
      const canchaRow = db
        .prepare("SELECT * FROM canchas WHERE id = ? AND estado = 'activa'")
        .get(Number(canchaId)) as CanchaRow | undefined;

      if (!canchaRow) {
        throw new Error('CANCHA_NO_DISPONIBLE');
      }

      const aceptaEfectivo = canchaRow.pago_acepta_efectivo !== 0;
      const tieneYape = Boolean(canchaRow.pago_yape?.trim() || canchaRow.pago_qr_url?.trim());
      const tienePlin = Boolean(canchaRow.pago_plin?.trim() || canchaRow.pago_qr_url?.trim());
      const tieneCuenta = Boolean(canchaRow.pago_cuenta?.trim());

      if (metodo === 'Efectivo' && !aceptaEfectivo) {
        throw new Error('EFECTIVO_NO_ACEPTADO');
      }
      if (metodo === 'Yape' && !tieneYape) {
        throw new Error('METODO_NO_HABILITADO');
      }
      if (metodo === 'Plin' && !tienePlin) {
        throw new Error('METODO_NO_HABILITADO');
      }
      if (metodo === 'Tarjeta' && !tieneCuenta) {
        throw new Error('METODO_NO_HABILITADO');
      }

      const horarioRow = db
        .prepare('SELECT * FROM horarios WHERE id = ? AND cancha_id = ?')
        .get(Number(horarioId), Number(canchaId)) as HorarioRow | undefined;

      if (!horarioRow || !horarioRow.disponible) {
        throw new Error('HORARIO_NO_DISPONIBLE');
      }

      const conflicto = db
        .prepare(
          `SELECT id FROM reservas
           WHERE cancha_id = ? AND horario_id = ? AND fecha = ? AND estado IN ('confirmada', 'pendiente', 'completada')`,
        )
        .get(Number(canchaId), Number(horarioId), fecha);

      if (conflicto) {
        throw new Error('HORARIO_OCUPADO');
      }

      const codigoReserva = `PK-${new Date().getFullYear()}-${crypto.randomInt(1000, 9999)}`;
      const estadoReserva: EstadoReserva = metodo === 'Efectivo' ? 'pendiente' : 'confirmada';
      const estadoPago = metodo === 'Efectivo' ? 'pendiente' : 'pagado';
      const refFinal = cleanRef || (metodo === 'Efectivo' ? 'PAGO EN CANCHA' : `${metodo.toUpperCase()}-${crypto.randomInt(100000, 999999)}`);

      const resInsert = db
        .prepare(
          `INSERT INTO reservas (cliente_id, cancha_id, horario_id, fecha, hora_inicio, hora_fin, monto_total, estado, codigo_reserva)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          req.usuario!.id,
          canchaRow.id,
          horarioRow.id,
          fecha,
          horarioRow.hora_inicio,
          horarioRow.hora_fin,
          canchaRow.precio_hora,
          estadoReserva,
          codigoReserva,
        );

      const reservaId = Number(resInsert.lastInsertRowid);

      db.prepare(
        `INSERT INTO pagos (reserva_id, metodo, monto, estado, referencia)
         VALUES (?, ?, ?, ?, ?)`,
      ).run(reservaId, metodo, canchaRow.precio_hora, estadoPago, refFinal);

      return reservaId;
    })();

    const fullRow = db
      .prepare(
        `SELECT r.*,
                c.dueno_id as cancha_dueno_id,
                u.nombre as cliente_nombre, u.telefono as cliente_telefono,
                c.nombre as cancha_nombre, c.distrito as cancha_distrito, c.ciudad as cancha_ciudad,
                p.id as pago_id, p.metodo as pago_metodo, p.monto as pago_monto,
                p.estado as pago_estado, p.referencia as pago_referencia, p.fecha_pago as pago_fecha
         FROM reservas r
         JOIN usuarios u ON u.id = r.cliente_id
         JOIN canchas c ON c.id = r.cancha_id
         LEFT JOIN pagos p ON p.reserva_id = r.id
         WHERE r.id = ?`,
      )
      .get(reservaCreada) as ReservaJoinRow & { cancha_dueno_id: number };

    crearYEnviarNotificacion({
      destinatarioId: String(fullRow.cancha_dueno_id),
      tipo: 'nueva_reserva',
      titulo: `Nueva reserva en ${fullRow.cancha_nombre}`,
      mensaje: `${fullRow.cliente_nombre} (${fullRow.cliente_telefono}) reservó el ${fullRow.fecha} de ${fullRow.hora_inicio} a ${fullRow.hora_fin} · Código ${fullRow.codigo_reserva} (${metodo}, S/ ${fullRow.monto_total.toFixed(2)}).`,
      reservaId: fullRow.id,
      canchaId: fullRow.cancha_id,
    });
    emitirAUsuario(fullRow.cancha_dueno_id, {
      tipo: 'dueno:reservas_actualizadas',
      reservaId: fullRow.id,
    });
    emitirCatalogoActualizado();
    emitirAAdmins({ tipo: 'admin:actualizado' });

    res.status(201).json({ reserva: mapReservaJoinRow(fullRow) });
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (message === 'CANCHA_NO_DISPONIBLE') {
      res.status(404).json({ error: 'La cancha seleccionada no está disponible.' });
      return;
    }
    if (message === 'EFECTIVO_NO_ACEPTADO') {
      res.status(400).json({ error: 'El dueño de esta cancha solo acepta pagos digitales configurados.' });
      return;
    }
    if (message === 'METODO_NO_HABILITADO') {
      res.status(400).json({
        error: 'El dueño aún no ha configurado ese medio de pago (número o QR) para esta cancha.',
      });
      return;
    }
    if (message === 'HORARIO_NO_DISPONIBLE') {
      res.status(400).json({ error: 'El bloque horario seleccionado no está habilitado.' });
      return;
    }
    if (message === 'HORARIO_OCUPADO') {
      res.status(409).json({ error: 'Este horario ya fue reservado para la fecha elegida.' });
      return;
    }
    res.status(500).json({ error: 'No se pudo completar la reserva.' });
  }
});

app.patch('/api/reservas/:id/cancelar', requireAuth, (req: AuthRequest, res) => {
  const reservaId = Number(req.params.id);
  const row = db
    .prepare(
      `SELECT r.id, r.cliente_id, r.cancha_id, r.fecha, r.hora_inicio, r.hora_fin, r.codigo_reserva, r.estado,
              c.dueno_id, c.nombre as cancha_nombre, u.nombre as cliente_nombre
       FROM reservas r
       JOIN canchas c ON c.id = r.cancha_id
       JOIN usuarios u ON u.id = r.cliente_id
       WHERE r.id = ?`,
    )
    .get(reservaId) as
    | {
        id: number;
        cliente_id: number;
        cancha_id: number;
        fecha: string;
        hora_inicio: string;
        hora_fin: string;
        codigo_reserva: string;
        estado: EstadoReserva;
        dueno_id: number;
        cancha_nombre: string;
        cliente_nombre: string;
      }
    | undefined;

  if (!row) {
    res.status(404).json({ error: 'Reserva no encontrada.' });
    return;
  }

  if (row.cliente_id !== req.usuario!.id && req.usuario!.rol !== 'admin') {
    res.status(403).json({ error: 'No puedes cancelar una reserva que no te pertenece.' });
    return;
  }

  if (row.estado === 'cancelada' || row.estado === 'completada') {
    res.status(400).json({ error: 'Esta reserva ya no puede cancelarse.' });
    return;
  }

  db.transaction(() => {
    db.prepare("UPDATE reservas SET estado = 'cancelada' WHERE id = ?").run(reservaId);
    db.prepare("UPDATE pagos SET estado = 'reembolsado' WHERE reserva_id = ? AND estado = 'pagado'").run(
      reservaId,
    );
  })();

  crearYEnviarNotificacion({
    destinatarioId: String(row.dueno_id),
    tipo: 'reserva_cancelada',
    titulo: `Reserva cancelada · ${row.cancha_nombre}`,
    mensaje: `${row.cliente_nombre} canceló el turno ${row.fecha} ${row.hora_inicio}-${row.hora_fin} (Código ${row.codigo_reserva}).`,
    reservaId: row.id,
    canchaId: row.cancha_id,
  });
  emitirAUsuario(row.dueno_id, { tipo: 'dueno:reservas_actualizadas', reservaId: row.id });
  emitirAUsuario(row.cliente_id, { tipo: 'cliente:reservas_actualizadas', reservaId: row.id });
  emitirCatalogoActualizado();
  emitirAAdmins({ tipo: 'admin:actualizado' });

  res.json({ ok: true });
});

// --- Rutas del Dueño ---

app.get('/api/dueno/canchas', requireAuth, requireRoles('dueno', 'admin'), (req: AuthRequest, res) => {
  const rows = db
    .prepare(
      `SELECT c.*, u.nombre as dueno_nombre, u.verificado as dueno_verificado
       FROM canchas c
       JOIN usuarios u ON u.id = c.dueno_id
       WHERE c.dueno_id = ?
       ORDER BY c.id DESC`,
    )
    .all(req.usuario!.id) as CanchaRow[];

  const horariosAll = db.prepare('SELECT * FROM horarios ORDER BY hora_inicio ASC').all() as HorarioRow[];
  const horariosMap = new Map<number, HorarioRow[]>();
  for (const h of horariosAll) {
    const list = horariosMap.get(h.cancha_id) || [];
    list.push(h);
    horariosMap.set(h.cancha_id, list);
  }

  const canchas = rows.map((r) => construirCancha(r, horariosMap.get(r.id) || []).toJSON());
  res.json({ canchas });
});

app.post('/api/canchas', requireAuth, requireRoles('dueno', 'admin'), (req: AuthRequest, res) => {
  if (req.usuario!.rol === 'dueno' && !req.usuario!.estaVerificado()) {
    res.status(403).json({
      error:
        'Tu cuenta de dueño aún no tiene la insignia de verificación del administrador para publicar canchas.',
    });
    return;
  }

  const {
    nombre,
    ciudad,
    distrito,
    direccion,
    tipoFutbol,
    precioHora,
    descripcion,
    servicios,
    imagenUrl,
    pagoTitular,
    pagoYape,
    pagoPlin,
    pagoCuenta,
    pagoQrUrl,
    pagoAceptaEfectivo,
    pagoInstrucciones,
  } = req.body as {
    nombre?: string;
    ciudad?: string;
    distrito?: string;
    direccion?: string;
    tipoFutbol?: TipoFutbol;
    precioHora?: number;
    descripcion?: string;
    servicios?: string;
    imagenUrl?: string;
    pagoTitular?: string;
    pagoYape?: string;
    pagoPlin?: string;
    pagoCuenta?: string;
    pagoQrUrl?: string;
    pagoAceptaEfectivo?: boolean;
    pagoInstrucciones?: string;
  };

  if (!nombre || nombre.trim().length < 3) {
    res.status(400).json({ error: 'El nombre de la cancha debe tener al menos 3 caracteres.' });
    return;
  }
  if (!distrito || !direccion) {
    res.status(400).json({ error: 'Distrito y dirección son obligatorios.' });
    return;
  }
  const precio = Number(precioHora);
  if (!Number.isFinite(precio) || precio <= 0) {
    res.status(400).json({ error: 'Ingresa un precio por hora válido mayor a cero.' });
    return;
  }
  const cleanPagoTitular = typeof pagoTitular === 'string' ? pagoTitular.trim().slice(0, 120) : '';
  const cleanPagoYape = typeof pagoYape === 'string' ? pagoYape.trim().slice(0, 30) : '';
  const cleanPagoPlin = typeof pagoPlin === 'string' ? pagoPlin.trim().slice(0, 30) : '';
  const cleanPagoCuenta = typeof pagoCuenta === 'string' ? pagoCuenta.trim().slice(0, 180) : '';
  const rawQr = typeof pagoQrUrl === 'string' ? pagoQrUrl.trim() : '';
  if (rawQr && !esQrImagenValida(rawQr)) {
    res.status(400).json({
      error: 'La imagen QR debe ser JPG, PNG o WebP y pesar como máximo 350 KB.',
    });
    return;
  }
  const aceptaEfectivo = pagoAceptaEfectivo !== false;
  const cleanInstrucciones =
    typeof pagoInstrucciones === 'string' ? pagoInstrucciones.trim().slice(0, 300) : '';

  if (!cleanPagoYape && !cleanPagoPlin && !cleanPagoCuenta && !rawQr && !aceptaEfectivo) {
    res.status(400).json({
      error: 'Configura al menos un método de pago (Yape, Plin, QR, cuenta bancaria o efectivo).',
    });
    return;
  }

  const tipoValido: TipoFutbol = TIPOS_FUTBOL_VALIDOS.includes(tipoFutbol as TipoFutbol)
    ? (tipoFutbol as TipoFutbol)
    : 'Fútbol 7';

  const imagenPorDefecto = '/src/assets/images/cancha_wari_futbol7_1796043610909.jpg';
  const imagenFinal = esImagenValida(imagenUrl) ? imagenUrl : imagenPorDefecto;

  const estadoInicial: EstadoCancha = 'activa';

  const nuevaCanchaId = db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO canchas (
           dueno_id, nombre, ciudad, distrito, direccion, tipo_futbol, precio_hora,
           descripcion, servicios, imagen_url, estado,
           pago_titular, pago_yape, pago_plin, pago_cuenta, pago_qr_url, pago_acepta_efectivo, pago_instrucciones
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        req.usuario!.id,
        nombre.trim(),
        (ciudad || 'Ayacucho').trim(),
        distrito.trim(),
        direccion.trim(),
        tipoValido,
        precio,
        (descripcion || 'Campo de grass sintético con mantenimiento profesional.').trim(),
        (servicios || 'Iluminación LED, Vestuarios, Balón incluido').trim(),
        imagenFinal,
        estadoInicial,
        cleanPagoTitular,
        cleanPagoYape,
        cleanPagoPlin,
        cleanPagoCuenta,
        rawQr,
        aceptaEfectivo ? 1 : 0,
        cleanInstrucciones,
      );

    const canchaId = Number(info.lastInsertRowid);
    const insertHorario = db.prepare(
      "INSERT INTO horarios (cancha_id, dia_semana, hora_inicio, hora_fin, disponible) VALUES (?, 'Todos los días', ?, ?, 1)",
    );

    const baseSlots = [
      ['09:00', '10:00'],
      ['17:00', '18:00'],
      ['18:00', '19:00'],
      ['19:00', '20:00'],
      ['20:00', '21:00'],
      ['21:00', '22:00'],
    ];
    for (const [ini, fin] of baseSlots) {
      insertHorario.run(canchaId, ini, fin);
    }

    return canchaId;
  })();

  const row = db
    .prepare(
      'SELECT c.*, u.nombre as dueno_nombre, u.verificado as dueno_verificado FROM canchas c JOIN usuarios u ON u.id = c.dueno_id WHERE c.id = ?',
    )
    .get(nuevaCanchaId) as CanchaRow;
  const horarios = db.prepare('SELECT * FROM horarios WHERE cancha_id = ?').all(nuevaCanchaId) as HorarioRow[];

  emitirCatalogoActualizado();
  emitirAAdmins({ tipo: 'admin:actualizado' });

  res.status(201).json({ cancha: construirCancha(row, horarios).toJSON() });
});

app.patch('/api/canchas/:id', requireAuth, requireRoles('dueno', 'admin'), (req: AuthRequest, res) => {
  const canchaId = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM canchas WHERE id = ?').get(canchaId) as CanchaRow | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Cancha no encontrada.' });
    return;
  }

  if (existing.dueno_id !== req.usuario!.id && req.usuario!.rol !== 'admin') {
    res.status(403).json({ error: 'No eres dueño de esta cancha.' });
    return;
  }

  const {
    precioHora,
    descripcion,
    servicios,
    estado,
    pagoTitular,
    pagoYape,
    pagoPlin,
    pagoCuenta,
    pagoQrUrl,
    pagoAceptaEfectivo,
    pagoInstrucciones,
  } = req.body as {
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
  };

  const nuevoPrecio = precioHora !== undefined ? Number(precioHora) : existing.precio_hora;
  if (!Number.isFinite(nuevoPrecio) || nuevoPrecio <= 0) {
    res.status(400).json({ error: 'El precio por hora debe ser mayor a cero.' });
    return;
  }

  const nuevoEstado: EstadoCancha =
    estado && ['activa', 'pendiente', 'inactiva'].includes(estado) ? estado : existing.estado;

  if (nuevoEstado === 'activa' && req.usuario!.rol === 'dueno' && !req.usuario!.estaVerificado()) {
    res.status(403).json({
      error: 'Necesitas la insignia de verificación del administrador para activar esta cancha.',
    });
    return;
  }

  const nuevoTitular =
    pagoTitular !== undefined ? String(pagoTitular).trim().slice(0, 120) : existing.pago_titular || '';
  const nuevoYape =
    pagoYape !== undefined ? String(pagoYape).trim().slice(0, 30) : existing.pago_yape || '';
  const nuevoPlin =
    pagoPlin !== undefined ? String(pagoPlin).trim().slice(0, 30) : existing.pago_plin || '';
  const nuevaCuenta =
    pagoCuenta !== undefined ? String(pagoCuenta).trim().slice(0, 180) : existing.pago_cuenta || '';
  let nuevoQr = existing.pago_qr_url || '';
  if (pagoQrUrl !== undefined) {
    const rawQr = String(pagoQrUrl).trim();
    if (rawQr && !esQrImagenValida(rawQr)) {
      res.status(400).json({
        error: 'La imagen QR debe ser JPG, PNG o WebP y pesar como máximo 350 KB.',
      });
      return;
    }
    nuevoQr = rawQr;
  }
  const nuevoAceptaEfectivo =
    pagoAceptaEfectivo !== undefined
      ? Boolean(pagoAceptaEfectivo)
      : existing.pago_acepta_efectivo !== 0;
  const nuevasInstrucciones =
    pagoInstrucciones !== undefined
      ? String(pagoInstrucciones).trim().slice(0, 300)
      : existing.pago_instrucciones || '';

  if (!nuevoYape && !nuevoPlin && !nuevaCuenta && !nuevoQr && !nuevoAceptaEfectivo) {
    res.status(400).json({
      error: 'Mantén al menos un método de pago habilitado (Yape, Plin, QR, cuenta o efectivo).',
    });
    return;
  }

  db.prepare(
    `UPDATE canchas
     SET precio_hora = ?, descripcion = ?, servicios = ?, estado = ?,
         pago_titular = ?, pago_yape = ?, pago_plin = ?, pago_cuenta = ?,
         pago_qr_url = ?, pago_acepta_efectivo = ?, pago_instrucciones = ?
     WHERE id = ?`,
  ).run(
    nuevoPrecio,
    descripcion !== undefined ? descripcion.trim() : existing.descripcion,
    servicios !== undefined ? servicios.trim() : existing.servicios,
    nuevoEstado,
    nuevoTitular,
    nuevoYape,
    nuevoPlin,
    nuevaCuenta,
    nuevoQr,
    nuevoAceptaEfectivo ? 1 : 0,
    nuevasInstrucciones,
    canchaId,
  );

  emitirCatalogoActualizado();
  emitirAAdmins({ tipo: 'admin:actualizado' });

  res.json({ ok: true });
});

app.delete('/api/canchas/:id', requireAuth, requireRoles('dueno', 'admin'), (req: AuthRequest, res) => {
  const canchaId = Number(req.params.id);
  const existing = db.prepare('SELECT id, dueno_id FROM canchas WHERE id = ?').get(canchaId) as
    | { id: number; dueno_id: number }
    | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Cancha no encontrada.' });
    return;
  }

  if (existing.dueno_id !== req.usuario!.id && req.usuario!.rol !== 'admin') {
    res.status(403).json({ error: 'No tienes permiso para eliminar esta cancha.' });
    return;
  }

  db.transaction(() => {
    db.prepare(
      'DELETE FROM pagos WHERE reserva_id IN (SELECT id FROM reservas WHERE cancha_id = ?)',
    ).run(canchaId);
    db.prepare('DELETE FROM reservas WHERE cancha_id = ?').run(canchaId);
    db.prepare('DELETE FROM horarios WHERE cancha_id = ?').run(canchaId);
    db.prepare('DELETE FROM canchas WHERE id = ?').run(canchaId);
  })();

  emitirCatalogoActualizado();
  emitirAAdmins({ tipo: 'admin:actualizado' });

  res.json({ ok: true });
});

app.post('/api/dueno/horarios', requireAuth, requireRoles('dueno', 'admin'), (req: AuthRequest, res) => {
  const { canchaId, diaSemana, horaInicio, horaFin } = req.body as {
    canchaId?: number;
    diaSemana?: string;
    horaInicio?: string;
    horaFin?: string;
  };

  const cancha = db.prepare('SELECT id, dueno_id FROM canchas WHERE id = ?').get(Number(canchaId)) as
    | { id: number; dueno_id: number }
    | undefined;

  if (!cancha) {
    res.status(404).json({ error: 'Cancha no encontrada.' });
    return;
  }
  if (cancha.dueno_id !== req.usuario!.id && req.usuario!.rol !== 'admin') {
    res.status(403).json({ error: 'No autorizado.' });
    return;
  }

  if (!horaInicio || !horaFin || horaInicio >= horaFin) {
    res.status(400).json({ error: 'La hora de fin debe ser posterior a la hora de inicio.' });
    return;
  }

  const resInsert = db
    .prepare(
      'INSERT INTO horarios (cancha_id, dia_semana, hora_inicio, hora_fin, disponible) VALUES (?, ?, ?, ?, 1)',
    )
    .run(cancha.id, (diaSemana || 'Todos los días').trim(), horaInicio, horaFin);

  const nuevo = db
    .prepare('SELECT * FROM horarios WHERE id = ?')
    .get(Number(resInsert.lastInsertRowid)) as HorarioRow;

  emitirCatalogoActualizado();

  res.status(201).json({
    horario: {
      id: nuevo.id,
      canchaId: nuevo.cancha_id,
      diaSemana: nuevo.dia_semana,
      horaInicio: nuevo.hora_inicio,
      horaFin: nuevo.hora_fin,
      disponible: Boolean(nuevo.disponible),
    },
  });
});

app.post('/api/dueno/horarios/lote', requireAuth, requireRoles('dueno', 'admin'), (req: AuthRequest, res) => {
  const { canchaId, dias, horaApertura, horaCierre } = req.body as {
    canchaId?: number;
    dias?: string[];
    horaApertura?: string;
    horaCierre?: string;
  };

  const DIAS_VALIDOS = new Set([
    'Todos los días',
    'Lunes',
    'Martes',
    'Miércoles',
    'Jueves',
    'Viernes',
    'Sábado',
    'Domingo',
  ]);
  const HORA_HHMM = /^\d{2}:\d{2}$/;

  const cancha = db.prepare('SELECT id, dueno_id FROM canchas WHERE id = ?').get(Number(canchaId)) as
    | { id: number; dueno_id: number }
    | undefined;

  if (!cancha) {
    res.status(404).json({ error: 'Cancha no encontrada.' });
    return;
  }
  if (cancha.dueno_id !== req.usuario!.id && req.usuario!.rol !== 'admin') {
    res.status(403).json({ error: 'No autorizado.' });
    return;
  }

  const diasLimpios = Array.isArray(dias)
    ? Array.from(new Set(dias.map((d) => String(d).trim()).filter((d) => DIAS_VALIDOS.has(d))))
    : [];
  if (diasLimpios.length === 0) {
    res.status(400).json({ error: 'Selecciona al menos un día de la semana.' });
    return;
  }

  if (
    typeof horaApertura !== 'string' ||
    typeof horaCierre !== 'string' ||
    !HORA_HHMM.test(horaApertura) ||
    !HORA_HHMM.test(horaCierre) ||
    horaApertura >= horaCierre
  ) {
    res.status(400).json({ error: 'El horario de cierre debe ser posterior al de apertura.' });
    return;
  }

  const hIni = Number(horaApertura.split(':')[0]);
  const hFin = Number(horaCierre.split(':')[0]);
  if (!Number.isInteger(hIni) || !Number.isInteger(hFin) || hIni < 0 || hFin > 23 || hIni >= hFin) {
    res.status(400).json({ error: 'Selecciona horas en punto válidas entre 00:00 y 23:00.' });
    return;
  }

  const bloques: Array<{ horaInicio: string; horaFin: string }> = [];
  for (let h = hIni; h < hFin; h += 1) {
    bloques.push({
      horaInicio: `${String(h).padStart(2, '0')}:00`,
      horaFin: `${String(h + 1).padStart(2, '0')}:00`,
    });
  }

  const outcome = db.transaction(() => {
    const existentes = db
      .prepare('SELECT id, dia_semana, hora_inicio, hora_fin, disponible FROM horarios WHERE cancha_id = ?')
      .all(cancha.id) as HorarioRow[];

    const existenteMap = new Map<string, HorarioRow>();
    for (const row of existentes) {
      existenteMap.set(`${row.dia_semana}|${row.hora_inicio}|${row.hora_fin}`, row);
    }

    const insertStmt = db.prepare(
      'INSERT INTO horarios (cancha_id, dia_semana, hora_inicio, hora_fin, disponible) VALUES (?, ?, ?, ?, 1)',
    );
    const reactivateStmt = db.prepare('UPDATE horarios SET disponible = 1 WHERE id = ?');

    let agregados = 0;
    let reactivados = 0;

    for (const dia of diasLimpios) {
      for (const b of bloques) {
        const key = `${dia}|${b.horaInicio}|${b.horaFin}`;
        const prev = existenteMap.get(key);
        if (!prev) {
          insertStmt.run(cancha.id, dia, b.horaInicio, b.horaFin);
          agregados += 1;
        } else if (!prev.disponible) {
          reactivateStmt.run(prev.id);
          reactivados += 1;
        }
      }
    }

    return { agregados, reactivados };
  })();

  emitirCatalogoActualizado();
  res.status(201).json({ ok: true, ...outcome });
});

app.patch('/api/dueno/horarios/:id', requireAuth, requireRoles('dueno', 'admin'), (req: AuthRequest, res) => {
  const horarioId = Number(req.params.id);
  const row = db
    .prepare(
      `SELECT h.*, c.dueno_id
       FROM horarios h
       JOIN canchas c ON c.id = h.cancha_id
       WHERE h.id = ?`,
    )
    .get(horarioId) as (HorarioRow & { dueno_id: number }) | undefined;

  if (!row) {
    res.status(404).json({ error: 'Horario no encontrado.' });
    return;
  }
  if (row.dueno_id !== req.usuario!.id && req.usuario!.rol !== 'admin') {
    res.status(403).json({ error: 'No autorizado.' });
    return;
  }

  const nuevoEstado = row.disponible ? 0 : 1;
  db.prepare('UPDATE horarios SET disponible = ? WHERE id = ?').run(nuevoEstado, horarioId);
  emitirCatalogoActualizado();
  res.json({ ok: true, disponible: Boolean(nuevoEstado) });
});

app.delete('/api/dueno/horarios/:id', requireAuth, requireRoles('dueno', 'admin'), (req: AuthRequest, res) => {
  const horarioId = Number(req.params.id);
  const row = db
    .prepare(
      `SELECT h.id, c.dueno_id
       FROM horarios h
       JOIN canchas c ON c.id = h.cancha_id
       WHERE h.id = ?`,
    )
    .get(horarioId) as { id: number; dueno_id: number } | undefined;

  if (!row) {
    res.status(404).json({ error: 'Horario no encontrado.' });
    return;
  }
  if (row.dueno_id !== req.usuario!.id && req.usuario!.rol !== 'admin') {
    res.status(403).json({ error: 'No autorizado.' });
    return;
  }

  db.transaction(() => {
    db.prepare(
      'DELETE FROM pagos WHERE reserva_id IN (SELECT id FROM reservas WHERE horario_id = ?)',
    ).run(horarioId);
    db.prepare('DELETE FROM reservas WHERE horario_id = ?').run(horarioId);
    db.prepare('DELETE FROM horarios WHERE id = ?').run(horarioId);
  })();

  emitirCatalogoActualizado();
  res.json({ ok: true });
});

app.get('/api/dueno/reservas', requireAuth, requireRoles('dueno', 'admin'), (req: AuthRequest, res) => {
  const rows = db
    .prepare(
      `SELECT r.*,
              u.nombre as cliente_nombre, u.telefono as cliente_telefono,
              c.nombre as cancha_nombre, c.distrito as cancha_distrito, c.ciudad as cancha_ciudad,
              p.id as pago_id, p.metodo as pago_metodo, p.monto as pago_monto,
              p.estado as pago_estado, p.referencia as pago_referencia, p.fecha_pago as pago_fecha
       FROM reservas r
       JOIN usuarios u ON u.id = r.cliente_id
       JOIN canchas c ON c.id = r.cancha_id
       LEFT JOIN pagos p ON p.reserva_id = r.id
       WHERE c.dueno_id = ?
       ORDER BY r.fecha DESC, r.hora_inicio DESC`,
    )
    .all(req.usuario!.id) as ReservaJoinRow[];

  res.json({ reservas: rows.map(mapReservaJoinRow) });
});

app.patch('/api/dueno/reservas/:id', requireAuth, requireRoles('dueno', 'admin'), (req: AuthRequest, res) => {
  const reservaId = Number(req.params.id);
  const { estado } = req.body as { estado?: EstadoReserva };

  const row = db
    .prepare(
      `SELECT r.id, r.cliente_id, r.cancha_id, r.fecha, r.hora_inicio, r.hora_fin, r.codigo_reserva,
              c.dueno_id, c.nombre as cancha_nombre
       FROM reservas r
       JOIN canchas c ON c.id = r.cancha_id
       WHERE r.id = ?`,
    )
    .get(reservaId) as
    | {
        id: number;
        cliente_id: number;
        cancha_id: number;
        fecha: string;
        hora_inicio: string;
        hora_fin: string;
        codigo_reserva: string;
        dueno_id: number;
        cancha_nombre: string;
      }
    | undefined;

  if (!row) {
    res.status(404).json({ error: 'Reserva no encontrada.' });
    return;
  }
  if (row.dueno_id !== req.usuario!.id && req.usuario!.rol !== 'admin') {
    res.status(403).json({ error: 'No autorizado.' });
    return;
  }

  if (!estado || !['confirmada', 'completada', 'cancelada'].includes(estado)) {
    res.status(400).json({ error: 'Estado de reserva inválido.' });
    return;
  }

  db.transaction(() => {
    db.prepare('UPDATE reservas SET estado = ? WHERE id = ?').run(estado, reservaId);
    if (estado === 'confirmada' || estado === 'completada') {
      db.prepare("UPDATE pagos SET estado = 'pagado' WHERE reserva_id = ? AND estado = 'pendiente'").run(
        reservaId,
      );
    } else if (estado === 'cancelada') {
      db.prepare("UPDATE pagos SET estado = 'reembolsado' WHERE reserva_id = ? AND estado = 'pagado'").run(
        reservaId,
      );
    }
  })();

  const titulo =
    estado === 'confirmada'
      ? 'Reserva aprobada'
      : estado === 'completada'
        ? 'Partido completado'
        : 'Reserva cancelada por el dueño';
  const mensaje =
    estado === 'confirmada'
      ? `Tu reserva ${row.codigo_reserva} en ${row.cancha_nombre} (${row.fecha} ${row.hora_inicio}-${row.hora_fin}) fue confirmada.`
      : estado === 'completada'
        ? `Tu reserva ${row.codigo_reserva} en ${row.cancha_nombre} fue marcada como completada.`
        : `El dueño canceló tu reserva ${row.codigo_reserva} en ${row.cancha_nombre} (${row.fecha} ${row.hora_inicio}-${row.hora_fin}).`;

  crearYEnviarNotificacion({
    destinatarioId: String(row.cliente_id),
    tipo: `reserva_${estado}`,
    titulo,
    mensaje,
    reservaId: row.id,
    canchaId: row.cancha_id,
  });
  emitirAUsuario(row.cliente_id, { tipo: 'cliente:reservas_actualizadas', reservaId: row.id });
  emitirAUsuario(row.dueno_id, { tipo: 'dueno:reservas_actualizadas', reservaId: row.id });
  emitirCatalogoActualizado();
  emitirAAdmins({ tipo: 'admin:actualizado' });

  res.json({ ok: true });
});

app.post(
  '/api/dueno/reservas/aprobar-por-codigo',
  requireAuth,
  requireRoles('dueno', 'admin'),
  (req: AuthRequest, res) => {
    const { codigoReserva } = req.body as { codigoReserva?: string };
    const codigo = typeof codigoReserva === 'string' ? codigoReserva.trim().toUpperCase() : '';

    if (codigo.length < 4 || codigo.length > 32) {
      res.status(400).json({ error: 'Ingresa un código de reserva válido (ej. PK-2026-102).' });
      return;
    }

    const row = db
      .prepare(
        `SELECT r.*,
                c.dueno_id as cancha_dueno_id,
                u.nombre as cliente_nombre, u.telefono as cliente_telefono,
                c.nombre as cancha_nombre, c.distrito as cancha_distrito, c.ciudad as cancha_ciudad,
                p.id as pago_id, p.metodo as pago_metodo, p.monto as pago_monto,
                p.estado as pago_estado, p.referencia as pago_referencia, p.fecha_pago as pago_fecha
         FROM reservas r
         JOIN usuarios u ON u.id = r.cliente_id
         JOIN canchas c ON c.id = r.cancha_id
         LEFT JOIN pagos p ON p.reserva_id = r.id
         WHERE UPPER(r.codigo_reserva) = ?`,
      )
      .get(codigo) as (ReservaJoinRow & { cancha_dueno_id: number }) | undefined;

    if (!row) {
      res.status(404).json({ error: `No se encontró ninguna solicitud con el código ${codigo}.` });
      return;
    }

    if (row.cancha_dueno_id !== req.usuario!.id && req.usuario!.rol !== 'admin') {
      res.status(403).json({ error: 'Ese código corresponde a una cancha de otro propietario.' });
      return;
    }

    if (row.estado === 'cancelada') {
      res.status(400).json({ error: `La reserva ${row.codigo_reserva} fue cancelada y no puede aprobarse.` });
      return;
    }

    if (row.estado === 'completada') {
      res.status(400).json({ error: `La reserva ${row.codigo_reserva} ya figura como completada.` });
      return;
    }

    if (row.estado === 'confirmada') {
      res.status(400).json({ error: `La reserva ${row.codigo_reserva} ya se encuentra aprobada.` });
      return;
    }

    db.transaction(() => {
      db.prepare("UPDATE reservas SET estado = 'confirmada' WHERE id = ?").run(row.id);
      db.prepare("UPDATE pagos SET estado = 'pagado' WHERE reserva_id = ? AND estado = 'pendiente'").run(
        row.id,
      );
    })();

    const updatedRow = db
      .prepare(
        `SELECT r.*,
                u.nombre as cliente_nombre, u.telefono as cliente_telefono,
                c.nombre as cancha_nombre, c.distrito as cancha_distrito, c.ciudad as cancha_ciudad,
                p.id as pago_id, p.metodo as pago_metodo, p.monto as pago_monto,
                p.estado as pago_estado, p.referencia as pago_referencia, p.fecha_pago as pago_fecha
         FROM reservas r
         JOIN usuarios u ON u.id = r.cliente_id
         JOIN canchas c ON c.id = r.cancha_id
         LEFT JOIN pagos p ON p.reserva_id = r.id
         WHERE r.id = ?`,
      )
      .get(row.id) as ReservaJoinRow;

    crearYEnviarNotificacion({
      destinatarioId: String(row.cliente_id),
      tipo: 'reserva_confirmada',
      titulo: 'Reserva aprobada',
      mensaje: `Tu código ${updatedRow.codigo_reserva} en ${updatedRow.cancha_nombre} (${updatedRow.fecha} ${updatedRow.hora_inicio}-${updatedRow.hora_fin}) fue aprobado por el dueño.`,
      reservaId: updatedRow.id,
      canchaId: updatedRow.cancha_id,
    });
    emitirAUsuario(row.cliente_id, {
      tipo: 'cliente:reservas_actualizadas',
      reservaId: updatedRow.id,
    });
    emitirAUsuario(row.cancha_dueno_id, {
      tipo: 'dueno:reservas_actualizadas',
      reservaId: updatedRow.id,
    });
    emitirCatalogoActualizado();
    emitirAAdmins({ tipo: 'admin:actualizado' });

    res.json({ reserva: mapReservaJoinRow(updatedRow) });
  },
);

// --- Rutas de Administrador ---

app.get('/api/admin/resumen', requireAuth, requireRoles('admin'), (_req: AuthRequest, res) => {
  const usuariosRows = db
    .prepare(
      'SELECT id, nombre, email, telefono, ciudad, rol, password_hash, estado, verificado, fecha_registro FROM usuarios ORDER BY id DESC',
    )
    .all() as UsuarioRow[];

  const canchasRows = db
    .prepare(
      `SELECT c.*, u.nombre as dueno_nombre, u.verificado as dueno_verificado
       FROM canchas c
       JOIN usuarios u ON u.id = c.dueno_id
       ORDER BY c.id DESC`,
    )
    .all() as CanchaRow[];

  const reservasRows = db
    .prepare(
      `SELECT r.*,
              u.nombre as cliente_nombre, u.telefono as cliente_telefono,
              c.nombre as cancha_nombre, c.distrito as cancha_distrito, c.ciudad as cancha_ciudad,
              p.id as pago_id, p.metodo as pago_metodo, p.monto as pago_monto,
              p.estado as pago_estado, p.referencia as pago_referencia, p.fecha_pago as pago_fecha
       FROM reservas r
       JOIN usuarios u ON u.id = r.cliente_id
       JOIN canchas c ON c.id = r.cancha_id
       LEFT JOIN pagos p ON p.reserva_id = r.id
       ORDER BY r.id DESC`,
    )
    .all() as ReservaJoinRow[];

  const usuarios = usuariosRows.map((u) => crearInstanciaUsuario(mapUsuarioRow(u)).toJSON());

  const canchas = canchasRows.map((c) => construirCancha(c).toJSON());
  const reservas = reservasRows.map(mapReservaJoinRow);

  res.json({ usuarios, canchas, reservas });
});

app.patch('/api/admin/usuarios/:id/estado', requireAuth, requireRoles('admin'), (req: AuthRequest, res) => {
  const targetId = Number(req.params.id);
  const { estado } = req.body as { estado?: EstadoUsuario };

  const admin = req.usuario as Administrador;
  if (!admin.puedeCambiarEstadoUsuario(targetId)) {
    res.status(400).json({ error: 'No puedes cambiar el estado de tu propia cuenta de administrador.' });
    return;
  }

  if (estado !== 'activo' && estado !== 'suspendido') {
    res.status(400).json({ error: 'Estado inválido.' });
    return;
  }

  const result = db.prepare('UPDATE usuarios SET estado = ? WHERE id = ?').run(estado, targetId);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Usuario no encontrado.' });
    return;
  }

  crearYEnviarNotificacion({
    destinatarioId: String(targetId),
    tipo: 'cuenta_estado',
    titulo: estado === 'activo' ? 'Cuenta reactivada' : 'Cuenta suspendida',
    mensaje:
      estado === 'activo'
        ? 'El administrador reactivó tu cuenta en Pukllay Sport.'
        : 'Tu cuenta fue suspendida por el administrador.',
  });
  emitirAUsuario(targetId, { tipo: 'usuario:perfil_actualizado' });
  emitirCatalogoActualizado();
  emitirAAdmins({ tipo: 'admin:actualizado' });

  res.json({ ok: true });
});

app.patch('/api/admin/usuarios/:id/verificacion', requireAuth, requireRoles('admin'), (req: AuthRequest, res) => {
  const targetId = Number(req.params.id);
  const { verificado } = req.body as { verificado?: unknown };

  if (!Number.isInteger(targetId) || targetId <= 0) {
    res.status(400).json({ error: 'ID de usuario inválido.' });
    return;
  }
  if (typeof verificado !== 'boolean') {
    res.status(400).json({ error: 'Indica un valor booleano para la verificación.' });
    return;
  }

  const target = db
    .prepare('SELECT id, rol FROM usuarios WHERE id = ?')
    .get(targetId) as { id: number; rol: RolUsuario } | undefined;

  if (!target) {
    res.status(404).json({ error: 'Usuario no encontrado.' });
    return;
  }
  if (target.rol !== 'dueno') {
    res.status(400).json({ error: 'La insignia de publicación solo aplica a cuentas de tipo Dueño.' });
    return;
  }

  db.transaction(() => {
    db.prepare('UPDATE usuarios SET verificado = ? WHERE id = ?').run(verificado ? 1 : 0, targetId);
    if (!verificado) {
      db.prepare("UPDATE canchas SET estado = 'inactiva' WHERE dueno_id = ? AND estado = 'activa'").run(
        targetId,
      );
    }
  })();

  crearYEnviarNotificacion({
    destinatarioId: String(targetId),
    tipo: 'verificacion_dueno',
    titulo: verificado
      ? 'Insignia de verificación otorgada'
      : 'Insignia de verificación retirada',
    mensaje: verificado
      ? 'Ya puedes publicar y activar tus campos de grass sintético en el catálogo público.'
      : 'El administrador retiró temporalmente tu insignia de publicación.',
  });
  emitirAUsuario(targetId, { tipo: 'usuario:perfil_actualizado' });
  emitirAUsuario(targetId, { tipo: 'dueno:reservas_actualizadas' });
  emitirCatalogoActualizado();
  emitirAAdmins({ tipo: 'admin:actualizado' });

  res.json({ ok: true, verificado });
});

app.patch('/api/admin/usuarios/:id/password', requireAuth, requireRoles('admin'), (req: AuthRequest, res) => {
  const targetId = Number(req.params.id);
  const { password } = req.body as { password?: string };

  if (!Number.isInteger(targetId) || targetId <= 0) {
    res.status(400).json({ error: 'ID de usuario inválido.' });
    return;
  }
  if (!password || password.length < 6 || password.length > 120) {
    res.status(400).json({ error: 'La nueva contraseña debe tener entre 6 y 120 caracteres.' });
    return;
  }

  const target = db.prepare('SELECT id, rol FROM usuarios WHERE id = ?').get(targetId) as
    | { id: number; rol: RolUsuario }
    | undefined;

  if (!target) {
    res.status(404).json({ error: 'Usuario no encontrado.' });
    return;
  }
  if (target.rol === 'admin') {
    res.status(400).json({ error: 'No se puede restablecer esta cuenta desde aquí.' });
    return;
  }

  const nuevoHash = hashPassword(password);
  db.prepare('UPDATE usuarios SET password_hash = ? WHERE id = ?').run(nuevoHash, targetId);
  res.json({ ok: true, tienePassword: true });
});

app.patch('/api/admin/canchas/:id/estado', requireAuth, requireRoles('admin'), (req: AuthRequest, res) => {
  const canchaId = Number(req.params.id);
  const { estado } = req.body as { estado?: EstadoCancha };

  if (!estado || !['activa', 'pendiente', 'inactiva'].includes(estado)) {
    res.status(400).json({ error: 'Estado de cancha inválido.' });
    return;
  }

  const canchaRow = db
    .prepare('SELECT id, dueno_id, nombre FROM canchas WHERE id = ?')
    .get(canchaId) as { id: number; dueno_id: number; nombre: string } | undefined;
  if (!canchaRow) {
    res.status(404).json({ error: 'Cancha no encontrada.' });
    return;
  }

  db.prepare('UPDATE canchas SET estado = ? WHERE id = ?').run(estado, canchaId);

  crearYEnviarNotificacion({
    destinatarioId: String(canchaRow.dueno_id),
    tipo: 'cancha_estado',
    titulo: `Cancha ${canchaRow.nombre} (${estado})`,
    mensaje: `El administrador actualizó el estado de tu cancha ${canchaRow.nombre} a "${estado}".`,
    canchaId: canchaRow.id,
  });
  emitirAUsuario(canchaRow.dueno_id, { tipo: 'dueno:reservas_actualizadas' });
  emitirCatalogoActualizado();
  emitirAAdmins({ tipo: 'admin:actualizado' });

  res.json({ ok: true });
});

// --- Integración Vite Dev Middleware / Estáticos ---

async function iniciarServidor() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Pukllay Sport ejecutándose en http://0.0.0.0:${PORT}`);
  });
}

iniciarServidor();
