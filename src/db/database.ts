import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

const rawDbPath = process.env.DATABASE_PATH?.trim();
const DB_PATH = rawDbPath
  ? path.resolve(rawDbPath)
  : path.resolve(process.cwd(), 'pukllay.db');

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const db = new Database(DB_PATH);

try {
  db.pragma('wal_checkpoint(TRUNCATE)');
} catch {
  // Ignorar si la base de datos no estaba en modo WAL
}
db.pragma('journal_mode = DELETE');
db.pragma('synchronous = FULL');
db.pragma('foreign_keys = ON');

export function inicializarBaseDeDatos(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS usuarios (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nombre TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      telefono TEXT NOT NULL DEFAULT '',
      ciudad TEXT NOT NULL DEFAULT 'Ayacucho',
      rol TEXT NOT NULL CHECK (rol IN ('cliente', 'dueno', 'admin')),
      password_hash TEXT NOT NULL DEFAULT '',
      estado TEXT NOT NULL DEFAULT 'activo' CHECK (estado IN ('activo', 'suspendido')),
      verificado INTEGER NOT NULL DEFAULT 0,
      fecha_registro TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS canchas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      dueno_id INTEGER NOT NULL,
      nombre TEXT NOT NULL,
      ciudad TEXT NOT NULL DEFAULT 'Ayacucho',
      distrito TEXT NOT NULL,
      direccion TEXT NOT NULL,
      tipo_futbol TEXT NOT NULL CHECK (tipo_futbol IN ('Fútbol 5', 'Fútbol 6', 'Fútbol 7', 'Fútbol 11')),
      precio_hora REAL NOT NULL CHECK (precio_hora > 0),
      descripcion TEXT NOT NULL DEFAULT '',
      servicios TEXT NOT NULL DEFAULT '',
      imagen_url TEXT NOT NULL DEFAULT '',
      estado TEXT NOT NULL DEFAULT 'activa' CHECK (estado IN ('activa', 'pendiente', 'inactiva')),
      pago_titular TEXT NOT NULL DEFAULT '',
      pago_yape TEXT NOT NULL DEFAULT '',
      pago_plin TEXT NOT NULL DEFAULT '',
      pago_cuenta TEXT NOT NULL DEFAULT '',
      pago_qr_url TEXT NOT NULL DEFAULT '',
      pago_acepta_efectivo INTEGER NOT NULL DEFAULT 1,
      pago_instrucciones TEXT NOT NULL DEFAULT '',
      fecha_creacion TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (dueno_id) REFERENCES usuarios(id)
    );

    CREATE TABLE IF NOT EXISTS horarios (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cancha_id INTEGER NOT NULL,
      dia_semana TEXT NOT NULL DEFAULT 'Todos los días',
      hora_inicio TEXT NOT NULL,
      hora_fin TEXT NOT NULL,
      disponible INTEGER NOT NULL DEFAULT 1,
      FOREIGN KEY (cancha_id) REFERENCES canchas(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reservas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cliente_id INTEGER NOT NULL,
      cancha_id INTEGER NOT NULL,
      horario_id INTEGER NOT NULL,
      fecha TEXT NOT NULL,
      hora_inicio TEXT NOT NULL,
      hora_fin TEXT NOT NULL,
      monto_total REAL NOT NULL CHECK (monto_total >= 0),
      estado TEXT NOT NULL DEFAULT 'confirmada' CHECK (estado IN ('confirmada', 'pendiente', 'cancelada', 'completada')),
      codigo_reserva TEXT NOT NULL UNIQUE,
      fecha_creacion TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (cliente_id) REFERENCES usuarios(id),
      FOREIGN KEY (cancha_id) REFERENCES canchas(id),
      FOREIGN KEY (horario_id) REFERENCES horarios(id)
    );

    CREATE TABLE IF NOT EXISTS pagos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reserva_id INTEGER NOT NULL UNIQUE,
      metodo TEXT NOT NULL CHECK (metodo IN ('Yape', 'Plin', 'Tarjeta', 'Efectivo')),
      monto REAL NOT NULL CHECK (monto >= 0),
      estado TEXT NOT NULL DEFAULT 'pagado' CHECK (estado IN ('pagado', 'pendiente', 'reembolsado')),
      referencia TEXT NOT NULL DEFAULT '',
      fecha_pago TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (reserva_id) REFERENCES reservas(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS admin_unica (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      admin_id TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      nombre TEXT NOT NULL DEFAULT 'Administrador Pukllay',
      email TEXT NOT NULL DEFAULT '',
      fecha_registro TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notificaciones (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      destinatario_id TEXT NOT NULL,
      tipo TEXT NOT NULL DEFAULT 'sistema',
      titulo TEXT NOT NULL,
      mensaje TEXT NOT NULL,
      reserva_id INTEGER,
      cancha_id INTEGER,
      leida INTEGER NOT NULL DEFAULT 0,
      fecha_creacion TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_notif_dest ON notificaciones(destinatario_id, id DESC);
  `);

  const cols = db.prepare("PRAGMA table_info('usuarios')").all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === 'verificado')) {
    db.exec('ALTER TABLE usuarios ADD COLUMN verificado INTEGER NOT NULL DEFAULT 0');
  }

  const canchaCols = db.prepare("PRAGMA table_info('canchas')").all() as Array<{ name: string }>;
  const canchaColNames = new Set(canchaCols.map((c) => c.name));
  const nuevasColumnasCancha: Array<[string, string]> = [
    ['pago_titular', "TEXT NOT NULL DEFAULT ''"],
    ['pago_yape', "TEXT NOT NULL DEFAULT ''"],
    ['pago_plin', "TEXT NOT NULL DEFAULT ''"],
    ['pago_cuenta', "TEXT NOT NULL DEFAULT ''"],
    ['pago_qr_url', "TEXT NOT NULL DEFAULT ''"],
    ['pago_acepta_efectivo', 'INTEGER NOT NULL DEFAULT 1'],
    ['pago_instrucciones', "TEXT NOT NULL DEFAULT ''"],
  ];
  for (const [col, def] of nuevasColumnasCancha) {
    if (!canchaColNames.has(col)) {
      db.exec(`ALTER TABLE canchas ADD COLUMN ${col} ${def}`);
    }
  }
}
