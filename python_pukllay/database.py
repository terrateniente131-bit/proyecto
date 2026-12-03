import os  # Permite construir rutas de archivos compatibles con Windows, Linux y Mac
import sqlite3  # Librería estándar de Python para manejar bases de datos SQLite

# Ruta por defecto donde se guardará físicamente el archivo de base de datos en disco
RUTA_BD_DEFECTO = os.path.join(os.path.dirname(__file__), "pukllay_python.db")


def obtener_conexion(ruta_bd: str = RUTA_BD_DEFECTO) -> sqlite3.Connection:
    """Abre y configura una conexión segura hacia la base de datos SQLite."""
    conn = sqlite3.connect(ruta_bd)  # Conecta o crea el archivo .db si aún no existe
    conn.row_factory = sqlite3.Row  # Permite acceder a cada columna por su nombre (ej. fila["nombre"])
    conn.execute("PRAGMA foreign_keys = ON")  # Activa la integridad referencial entre tablas
    return conn  # Devuelve la conexión lista para ejecutar consultas


def inicializar_bd(ruta_bd: str = RUTA_BD_DEFECTO) -> None:
    """Crea las 5 tablas relacionales si no existen y carga canchas iniciales de Ayacucho."""
    with obtener_conexion(ruta_bd) as conn:  # 'with' asegura que los cambios se guarden (commit)
        conn.executescript(  # Ejecuta las sentencias CREATE TABLE para las entidades del sistema
            """
            CREATE TABLE IF NOT EXISTS usuarios (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                nombre TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE,
                telefono TEXT NOT NULL DEFAULT '',
                ciudad TEXT NOT NULL DEFAULT 'Ayacucho',
                rol TEXT NOT NULL CHECK (rol IN ('cliente', 'dueno', 'admin')),
                password_hash TEXT NOT NULL DEFAULT '',
                estado TEXT NOT NULL DEFAULT 'activo' CHECK (estado IN ('activo', 'suspendido'))
            );

            CREATE TABLE IF NOT EXISTS canchas (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                dueno_id INTEGER NOT NULL,
                nombre TEXT NOT NULL,
                ciudad TEXT NOT NULL DEFAULT 'Ayacucho',
                distrito TEXT NOT NULL,
                direccion TEXT NOT NULL,
                tipo_futbol TEXT NOT NULL,
                precio_hora REAL NOT NULL CHECK (precio_hora > 0),
                estado TEXT NOT NULL DEFAULT 'activa' CHECK (estado IN ('activa', 'pendiente', 'inactiva')),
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
                monto_total REAL NOT NULL,
                estado TEXT NOT NULL DEFAULT 'confirmada',
                codigo_reserva TEXT NOT NULL UNIQUE,
                FOREIGN KEY (cliente_id) REFERENCES usuarios(id),
                FOREIGN KEY (cancha_id) REFERENCES canchas(id),
                FOREIGN KEY (horario_id) REFERENCES horarios(id)
            );

            CREATE TABLE IF NOT EXISTS pagos (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                reserva_id INTEGER NOT NULL UNIQUE,
                metodo TEXT NOT NULL,
                monto REAL NOT NULL,
                estado TEXT NOT NULL DEFAULT 'pagado',
                referencia TEXT NOT NULL DEFAULT '',
                FOREIGN KEY (reserva_id) REFERENCES reservas(id) ON DELETE CASCADE
            );
            """
        )

        # Verifica cuántas canchas hay guardadas actualmente en la tabla
        total_canchas = conn.execute("SELECT COUNT(*) FROM canchas").fetchone()[0]
        if total_canchas == 0:  # Solo inserta datos de ejemplo la primera vez que está vacía
            _sembrar_datos_ayacucho(conn)


def _sembrar_datos_ayacucho(conn: sqlite3.Connection) -> None:
    """Inserta canchas iniciales reales de Ayacucho para demostrar el sistema."""
    cur = conn.execute(  # Crea un dueño de ejemplo usando consulta parametrizada (?)
        "INSERT INTO usuarios (nombre, email, telefono, ciudad, rol, password_hash, estado) "
        "VALUES (?, ?, ?, ?, ?, '', 'activo')",
        ("Carlos Mendoza", "cmendoza@complexwari.pe", "966124890", "Ayacucho", "dueno"),
    )
    dueno_id = cur.lastrowid  # Obtiene el ID autogenerado del dueño recién insertado

    canchas = [  # Lista de canchas iniciales en distintos distritos de Ayacucho
        (dueno_id, "Complejo Deportivo Wari", "Ayacucho", "Huamanga", "Av. Mariscal Cáceres 845", "Fútbol 7", 95.0),
        (dueno_id, "Estadio Sintético Las Nazarenas", "Ayacucho", "Jesús Nazareno", "Jr. Las Magnolias 210", "Fútbol 6", 80.0),
        (dueno_id, "Arena Huamanga Fútbol 5", "Ayacucho", "San Juan Bautista", "Av. Ramón Castilla 412", "Fútbol 5", 70.0),
    ]

    bloques = [  # Horarios base que se asignarán a cada cancha
        ("09:00", "10:00"),
        ("17:00", "18:00"),
        ("18:00", "19:00"),
        ("19:00", "20:00"),
        ("20:00", "21:00"),
    ]

    for c in canchas:  # Inserta cada cancha y luego sus 5 bloques horarios asociados
        c_cur = conn.execute(
            "INSERT INTO canchas (dueno_id, nombre, ciudad, distrito, direccion, tipo_futbol, precio_hora, estado) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, 'activa')",
            c,
        )
        cancha_id = c_cur.lastrowid  # ID de la cancha recién creada
        for inicio, fin in bloques:  # Asocia cada Horario con esta cancha_id
            conn.execute(
                "INSERT INTO horarios (cancha_id, dia_semana, hora_inicio, hora_fin, disponible) "
                "VALUES (?, 'Todos los días', ?, ?, 1)",
                (cancha_id, inicio, fin),
            )
