from datetime import date, datetime  # Permite validar formato YYYY-MM-DD y comparar con la fecha de hoy
import hashlib  # Módulo estándar para cifrar contraseñas con el algoritmo scrypt
import hmac  # Permite comparar hashes de forma segura (evita ataques de tiempo)
import os  # Genera bytes aleatorios (sal) y lee variables de entorno
import secrets  # Genera códigos aleatorios seguros para las reservas

from database import RUTA_BD_DEFECTO, inicializar_bd, obtener_conexion  # Funciones de BD SQLite
from modelos import (  # Importa las 8 clases POO del paquete 'modelos'
    Administrador,
    Cancha,
    Cliente,
    Dueno,
    Horario,
    Pago,
    Reserva,
    Usuario,
    crear_usuario_desde_fila,
)


def _hash_password(password: str) -> str:
    """Convierte una contraseña en texto plano a un hash seguro con sal aleatoria."""
    salt = os.urandom(16).hex()  # Genera 16 bytes aleatorios únicos por cada usuario
    clave = hashlib.scrypt(password.encode("utf-8"), salt=salt.encode("utf-8"), n=16384, r=8, p=1)
    return f"{salt}:{clave.hex()}"  # Guarda sal y hash juntos separados por ':'


def _verificar_password(password: str, stored_hash: str) -> bool:
    """Compara la contraseña ingresada contra el hash guardado en la base de datos."""
    if ":" not in stored_hash:  # Si no tiene el formato salt:hash, no es válida para login
        return False
    salt, key_hex = stored_hash.split(":", 1)  # Separa la sal y el hash guardado
    esperada = hashlib.scrypt(password.encode("utf-8"), salt=salt.encode("utf-8"), n=16384, r=8, p=1)
    return hmac.compare_digest(esperada.hex(), key_hex)  # Comparación segura de cadenas


class SistemaPukllay:
    """
    Clase coordinadora del sistema.
    Conecta las clases POO (Usuario, Cancha, Horario, Reserva, Pago) con SQLite.
    """

    METODOS_PAGO_VALIDOS = ("Yape", "Plin", "Tarjeta", "Efectivo")

    def __init__(self, ruta_bd: str = RUTA_BD_DEFECTO):
        self.ruta_bd = ruta_bd  # Guarda la ruta del archivo SQLite que usará esta instancia
        inicializar_bd(self.ruta_bd)  # Asegura que las tablas existan al arrancar el sistema

    # --- Registro e Inicio de Sesión ---

    def registrar_usuario(
        self,
        nombre: str,
        email: str,
        telefono: str,
        ciudad: str,
        rol: str,
        password: str,
    ) -> Usuario:
        """Registra un nuevo Cliente o Dueño en SQLite y devuelve el objeto POO creado."""
        if rol not in ("cliente", "dueno"):  # Restringe el registro público a cliente o dueño
            raise ValueError("El rol de registro debe ser 'cliente' o 'dueno'.")
        if len(password) < 6:  # Exige una longitud mínima para la contraseña
            raise ValueError("La contraseña debe tener al menos 6 caracteres.")

        email_limpio = email.strip().lower()  # Normaliza el correo antes de guardarlo
        pwd_hash = _hash_password(password)  # Cifra la contraseña antes de enviarla a SQLite

        with obtener_conexion(self.ruta_bd) as conn:
            existe = conn.execute("SELECT id FROM usuarios WHERE email = ?", (email_limpio,)).fetchone()
            if existe:  # Evita correos duplicados en la plataforma
                raise ValueError("Ya existe una cuenta registrada con ese correo.")

            cur = conn.execute(  # Inserta el usuario usando parámetros (?) contra inyección SQL
                "INSERT INTO usuarios (nombre, email, telefono, ciudad, rol, password_hash, estado) "
                "VALUES (?, ?, ?, ?, ?, ?, 'activo')",
                (nombre.strip(), email_limpio, telefono.strip(), ciudad.strip() or "Ayacucho", rol, pwd_hash),
            )
            fila = dict(conn.execute("SELECT * FROM usuarios WHERE id = ?", (cur.lastrowid,)).fetchone())
            return crear_usuario_desde_fila(fila)  # Instancia Cliente o Dueno según el rol

    def configurar_admin_inicial(
        self, nombre: str, email: str, password: str, passcode: str = ""
    ) -> Administrador:
        """Crea la cuenta de Administrador principal la primera vez que se configura."""
        admin_passcode = os.environ.get("ADMIN_PASSCODE", "").strip()
        with obtener_conexion(self.ruta_bd) as conn:
            if admin_passcode:  # Si hay clave de entorno configurada, la verifica
                if passcode != admin_passcode:
                    raise PermissionError("Clave de administrador incorrecta.")
            else:
                admin_existente = conn.execute(
                    "SELECT id FROM usuarios WHERE rol = 'admin' AND password_hash != '' LIMIT 1"
                ).fetchone()
                if admin_existente:  # Bloquea la creación si ya existe un admin configurado
                    raise ValueError("El administrador principal ya fue configurado.")

            email_limpio = email.strip().lower()
            pwd_hash = _hash_password(password)
            cur = conn.execute(
                "INSERT INTO usuarios (nombre, email, telefono, ciudad, rol, password_hash, estado) "
                "VALUES (?, ?, '966000000', 'Ayacucho', 'admin', ?, 'activo')",
                (nombre.strip(), email_limpio, pwd_hash),
            )
            fila = dict(conn.execute("SELECT * FROM usuarios WHERE id = ?", (cur.lastrowid,)).fetchone())
            return crear_usuario_desde_fila(fila)  # type: ignore[return-value]

    def iniciar_sesion(self, email: str, password: str) -> Usuario:
        """Valida credenciales en SQLite y retorna el objeto Cliente, Dueno o Administrador."""
        email_limpio = email.strip().lower()
        with obtener_conexion(self.ruta_bd) as conn:
            row = conn.execute("SELECT * FROM usuarios WHERE email = ?", (email_limpio,)).fetchone()
            if not row or not _verificar_password(password, row["password_hash"]):
                raise ValueError("Correo o contraseña incorrectos.")
            if row["estado"] != "activo":  # Bloquea el acceso si fue suspendido por el admin
                raise PermissionError("Tu cuenta está suspendida.")
            return crear_usuario_desde_fila(dict(row))  # Polimorfismo: retorna la subclase correcta

    # --- Búsqueda de Canchas y Horarios ---

    def buscar_canchas(
        self, ciudad: str = "Ayacucho", distrito: str = "", tipo_futbol: str = ""
    ) -> list[Cancha]:
        """Consulta canchas activas y construye objetos Cancha con sus objetos Horario."""
        with obtener_conexion(self.ruta_bd) as conn:
            filas = conn.execute(
                "SELECT * FROM canchas WHERE estado = 'activa' ORDER BY id ASC"
            ).fetchall()

            resultado: list[Cancha] = []  # Lista que contendrá objetos Cancha
            for f in filas:
                if ciudad and ciudad != "Todas" and f["ciudad"].lower() != ciudad.lower():
                    continue  # Omite si no coincide la ciudad filtrada
                if distrito and f["distrito"].lower() != distrito.lower():
                    continue  # Omite si no coincide el distrito filtrado
                if tipo_futbol and f["tipo_futbol"] != tipo_futbol:
                    continue  # Omite si no coincide el tipo de fútbol

                cancha = Cancha(  # Instancia un objeto Cancha con los datos de SQLite
                    id_cancha=f["id"],
                    dueno_id=f["dueno_id"],
                    nombre=f["nombre"],
                    ciudad=f["ciudad"],
                    distrito=f["distrito"],
                    direccion=f["direccion"],
                    tipo_futbol=f["tipo_futbol"],
                    precio_hora=f["precio_hora"],
                    estado=f["estado"],
                )
                horarios = conn.execute(  # Carga los horarios pertenecientes a esta cancha
                    "SELECT * FROM horarios WHERE cancha_id = ? ORDER BY hora_inicio ASC",
                    (cancha.id,),
                ).fetchall()
                for h in horarios:
                    cancha.agregar_horario(  # Relación de composición: Cancha agrega cada Horario
                        Horario(
                            id_horario=h["id"],
                            cancha_id=h["cancha_id"],
                            dia_semana=h["dia_semana"],
                            hora_inicio=h["hora_inicio"],
                            hora_fin=h["hora_fin"],
                            disponible=bool(h["disponible"]),
                        )
                    )
                resultado.append(cancha)  # Agrega el objeto Cancha completo al resultado
            return resultado

    # --- Operaciones de Cliente (Reservas) ---

    def crear_reserva(
        self,
        cliente: Usuario,
        cancha_id: int,
        horario_id: int,
        fecha: str,
        metodo_pago: str = "Yape",
        referencia: str = "",
    ) -> Reserva:
        """Verifica disponibilidad en SQLite y registra una Reserva junto con su Pago."""
        if not isinstance(cliente, Cliente):  # Solo la subclase Cliente puede reservar
            raise PermissionError("Solo un usuario con rol Cliente puede realizar reservas.")
        if not cliente.puede_reservar():  # Delega al método propio de Cliente
            raise PermissionError("El cliente no está habilitado para reservar (cuenta suspendida).")

        fecha_limpia = fecha.strip() if isinstance(fecha, str) else ""
        try:
            if len(fecha_limpia) != 10:
                raise ValueError
            fecha_obj = datetime.strptime(fecha_limpia, "%Y-%m-%d").date()
        except ValueError:
            raise ValueError("La fecha debe tener el formato válido YYYY-MM-DD.")

        if fecha_obj < date.today():
            raise ValueError("No se puede reservar en una fecha anterior a hoy.")

        fecha = fecha_limpia

        metodo_limpio = metodo_pago.strip() if isinstance(metodo_pago, str) else ""
        if metodo_limpio not in self.METODOS_PAGO_VALIDOS:
            raise ValueError(
                f"Método de pago no válido. Solo se permite: {', '.join(self.METODOS_PAGO_VALIDOS)}."
            )
        metodo_pago = metodo_limpio

        with obtener_conexion(self.ruta_bd) as conn:
            cancha_row = conn.execute(
                "SELECT * FROM canchas WHERE id = ? AND estado = 'activa'", (cancha_id,)
            ).fetchone()
            if not cancha_row:
                raise ValueError("La cancha no existe o no está activa.")

            horario_row = conn.execute(
                "SELECT * FROM horarios WHERE id = ? AND cancha_id = ? AND disponible = 1",
                (horario_id, cancha_id),
            ).fetchone()
            if not horario_row:
                raise ValueError("El horario seleccionado no está disponible.")

            # Verifica que no exista otra reserva activa para esa misma cancha, horario y fecha
            ocupado = conn.execute(
                "SELECT id FROM reservas WHERE cancha_id = ? AND horario_id = ? AND fecha = ? "
                "AND estado IN ('confirmada', 'pendiente', 'completada')",
                (cancha_id, horario_id, fecha),
            ).fetchone()
            if ocupado:
                raise ValueError("Ese horario ya está reservado para la fecha elegida.")

            codigo = f"PK-2026-{secrets.randbelow(9000) + 1000}"  # Código único de comprobante
            estado_reserva = "pendiente" if metodo_pago == "Efectivo" else "confirmada"
            estado_pago = "pendiente" if metodo_pago == "Efectivo" else "pagado"

            cur_res = conn.execute(  # Guarda la reserva en la tabla 'reservas'
                "INSERT INTO reservas (cliente_id, cancha_id, horario_id, fecha, hora_inicio, hora_fin, monto_total, estado, codigo_reserva) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    cliente.id,
                    cancha_id,
                    horario_id,
                    fecha,
                    horario_row["hora_inicio"],
                    horario_row["hora_fin"],
                    cancha_row["precio_hora"],
                    estado_reserva,
                    codigo,
                ),
            )
            reserva_id = cur_res.lastrowid  # ID generado para asociar el Pago

            cur_pago = conn.execute(  # Guarda el pago asociado en la tabla 'pagos'
                "INSERT INTO pagos (reserva_id, metodo, monto, estado, referencia) VALUES (?, ?, ?, ?, ?)",
                (reserva_id, metodo_pago, cancha_row["precio_hora"], estado_pago, referencia),
            )

            pago = Pago(  # Instancia el objeto Pago
                id_pago=cur_pago.lastrowid,
                reserva_id=reserva_id,
                metodo=metodo_pago,
                monto=cancha_row["precio_hora"],
                estado=estado_pago,
                referencia=referencia,
            )

            return Reserva(  # Retorna el objeto Reserva con su objeto Pago asociado
                id_reserva=reserva_id,
                cliente_id=cliente.id,
                cancha_id=cancha_id,
                horario_id=horario_id,
                fecha=fecha,
                hora_inicio=horario_row["hora_inicio"],
                hora_fin=horario_row["hora_fin"],
                monto_total=cancha_row["precio_hora"],
                estado=estado_reserva,
                codigo_reserva=codigo,
                cancha_nombre=cancha_row["nombre"],
                cliente_nombre=cliente.nombre,
                pago=pago,
            )

    def listar_reservas_cliente(self, cliente_id: int) -> list[Reserva]:
        """Devuelve todas las reservas de un cliente reconstruidas como objetos Reserva + Pago."""
        with obtener_conexion(self.ruta_bd) as conn:
            filas = conn.execute(
                "SELECT r.*, c.nombre as cancha_nombre, p.id as pago_id, p.metodo as pago_metodo, "
                "p.monto as pago_monto, p.estado as pago_estado, p.referencia as pago_ref "
                "FROM reservas r "
                "JOIN canchas c ON c.id = r.cancha_id "
                "LEFT JOIN pagos p ON p.reserva_id = r.id "
                "WHERE r.cliente_id = ? ORDER BY r.id DESC",
                (cliente_id,),
            ).fetchall()

            lista: list[Reserva] = []
            for f in filas:
                pago = (
                    Pago(f["pago_id"], f["id"], f["pago_metodo"], f["pago_monto"], f["pago_estado"], f["pago_ref"])
                    if f["pago_id"]
                    else None
                )
                lista.append(
                    Reserva(
                        id_reserva=f["id"],
                        cliente_id=f["cliente_id"],
                        cancha_id=f["cancha_id"],
                        horario_id=f["horario_id"],
                        fecha=f["fecha"],
                        hora_inicio=f["hora_inicio"],
                        hora_fin=f["hora_fin"],
                        monto_total=f["monto_total"],
                        estado=f["estado"],
                        codigo_reserva=f["codigo_reserva"],
                        cancha_nombre=f["cancha_nombre"],
                        pago=pago,
                    )
                )
            return lista

    def cancelar_reserva(self, usuario: Usuario, reserva_id: int) -> Reserva:
        """
        Cancela una reserva usando Reserva.cancelar() (que invoca Pago.reembolsar() si estaba pagada)
        y guarda el nuevo estado de la reserva y del pago en SQLite.
        Solo permite cancelar al dueño de la reserva o al Administrador.
        """
        if not usuario.esta_activo():
            raise PermissionError("Usuario suspendido.")

        with obtener_conexion(self.ruta_bd) as conn:
            fila = conn.execute(
                "SELECT r.*, c.nombre as cancha_nombre, p.id as pago_id, p.metodo as pago_metodo, "
                "p.monto as pago_monto, p.estado as pago_estado, p.referencia as pago_ref "
                "FROM reservas r "
                "JOIN canchas c ON c.id = r.cancha_id "
                "LEFT JOIN pagos p ON p.reserva_id = r.id "
                "WHERE r.id = ?",
                (reserva_id,),
            ).fetchone()

            if not fila:
                raise ValueError("Reserva no encontrada.")

            if fila["cliente_id"] != usuario.id and not isinstance(usuario, Administrador):
                raise PermissionError(
                    "Solo el dueño de la reserva o el administrador puede cancelarla."
                )

            if fila["estado"] == "cancelada":
                raise ValueError("La reserva ya se encuentra cancelada.")
            if fila["estado"] == "completada":
                raise ValueError("No se puede cancelar una reserva completada.")

            pago = (
                Pago(
                    id_pago=fila["pago_id"],
                    reserva_id=fila["id"],
                    metodo=fila["pago_metodo"],
                    monto=fila["pago_monto"],
                    estado=fila["pago_estado"],
                    referencia=fila["pago_ref"],
                )
                if fila["pago_id"]
                else None
            )

            reserva = Reserva(
                id_reserva=fila["id"],
                cliente_id=fila["cliente_id"],
                cancha_id=fila["cancha_id"],
                horario_id=fila["horario_id"],
                fecha=fila["fecha"],
                hora_inicio=fila["hora_inicio"],
                hora_fin=fila["hora_fin"],
                monto_total=fila["monto_total"],
                estado=fila["estado"],
                codigo_reserva=fila["codigo_reserva"],
                cancha_nombre=fila["cancha_nombre"],
                pago=pago,
            )

            # Reserva.cancelar() cambia estado a 'cancelada' y llama a Pago.reembolsar() si estaba pagado
            reserva.cancelar()

            conn.execute(
                "UPDATE reservas SET estado = ? WHERE id = ?",
                (reserva.estado, reserva.id),
            )
            if reserva.pago:
                conn.execute(
                    "UPDATE pagos SET estado = ? WHERE id = ?",
                    (reserva.pago.estado, reserva.pago.id),
                )

            return reserva

    # --- Operaciones de Dueño (Agregar, Editar y Borrar Grass en SQLite) ---

    def registrar_cancha(
        self,
        dueno: Dueno,
        nombre: str,
        ciudad: str,
        distrito: str,
        direccion: str,
        tipo_futbol: str,
        precio_hora: float,
    ) -> Cancha:
        """Guarda un nuevo campo de grass en SQLite y le crea 3 horarios iniciales."""
        if not dueno.puede_registrar_cancha():  # Verifica regla de negocio en el objeto Dueno
            raise PermissionError("El dueño no está activo.")
        with obtener_conexion(self.ruta_bd) as conn:
            cur = conn.execute(
                "INSERT INTO canchas (dueno_id, nombre, ciudad, distrito, direccion, tipo_futbol, precio_hora, estado) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, 'activa')",
                (dueno.id, nombre.strip(), ciudad.strip(), distrito.strip(), direccion.strip(), tipo_futbol, precio_hora),
            )
            cancha_id = cur.lastrowid  # Obtiene el ID asignado por SQLite
            cancha = Cancha(cancha_id, dueno.id, nombre, ciudad, distrito, direccion, tipo_futbol, precio_hora)

            for ini, fin in [("18:00", "19:00"), ("19:00", "20:00"), ("20:00", "21:00")]:
                h_cur = conn.execute(
                    "INSERT INTO horarios (cancha_id, dia_semana, hora_inicio, hora_fin, disponible) "
                    "VALUES (?, 'Todos los días', ?, ?, 1)",
                    (cancha_id, ini, fin),
                )
                cancha.agregar_horario(Horario(h_cur.lastrowid, cancha_id, "Todos los días", ini, fin, True))

            return cancha

    def listar_canchas_dueno(self, dueno_id: int) -> list[Cancha]:
        """Obtiene únicamente las canchas pertenecientes a un dueño específico."""
        with obtener_conexion(self.ruta_bd) as conn:
            filas = conn.execute(
                "SELECT * FROM canchas WHERE dueno_id = ? ORDER BY id DESC",
                (dueno_id,),
            ).fetchall()
            resultado: list[Cancha] = []
            for f in filas:
                cancha = Cancha(
                    id_cancha=f["id"],
                    dueno_id=f["dueno_id"],
                    nombre=f["nombre"],
                    ciudad=f["ciudad"],
                    distrito=f["distrito"],
                    direccion=f["direccion"],
                    tipo_futbol=f["tipo_futbol"],
                    precio_hora=f["precio_hora"],
                    estado=f["estado"],
                )
                horarios = conn.execute(
                    "SELECT * FROM horarios WHERE cancha_id = ? ORDER BY hora_inicio ASC",
                    (cancha.id,),
                ).fetchall()
                for h in horarios:
                    cancha.agregar_horario(
                        Horario(h["id"], h["cancha_id"], h["dia_semana"], h["hora_inicio"], h["hora_fin"], bool(h["disponible"]))
                    )
                resultado.append(cancha)
            return resultado

    def editar_precio_cancha(self, usuario: Usuario, cancha_id: int, nuevo_precio: float) -> None:
        """Actualiza el precio por hora de una cancha en SQLite validando propiedad."""
        if nuevo_precio <= 0:
            raise ValueError("El precio por hora debe ser mayor a cero.")
        with obtener_conexion(self.ruta_bd) as conn:
            fila = conn.execute("SELECT id, dueno_id FROM canchas WHERE id = ?", (cancha_id,)).fetchone()
            if not fila:
                raise ValueError("Cancha no encontrada.")
            if fila["dueno_id"] != usuario.id and usuario.rol != "admin":  # Control de acceso por dueño/admin
                raise PermissionError("No tienes permiso para modificar esta cancha.")
            conn.execute("UPDATE canchas SET precio_hora = ? WHERE id = ?", (float(nuevo_precio), cancha_id))

    def eliminar_cancha(self, usuario: Usuario, cancha_id: int) -> None:
        """Elimina una cancha y sus registros relacionados en SQLite."""
        with obtener_conexion(self.ruta_bd) as conn:
            fila = conn.execute("SELECT id, dueno_id FROM canchas WHERE id = ?", (cancha_id,)).fetchone()
            if not fila:
                raise ValueError("Cancha no encontrada.")
            if fila["dueno_id"] != usuario.id and usuario.rol != "admin":  # Control de propiedad
                raise PermissionError("No tienes permiso para eliminar esta cancha.")
            conn.execute(
                "DELETE FROM pagos WHERE reserva_id IN (SELECT id FROM reservas WHERE cancha_id = ?)",
                (cancha_id,),
            )
            conn.execute("DELETE FROM reservas WHERE cancha_id = ?", (cancha_id,))
            conn.execute("DELETE FROM horarios WHERE cancha_id = ?", (cancha_id,))
            conn.execute("DELETE FROM canchas WHERE id = ?", (cancha_id,))

    def existe_admin(self) -> bool:
        """Indica si ya existe un Administrador principal registrado en la base de datos."""
        with obtener_conexion(self.ruta_bd) as conn:
            row = conn.execute(
                "SELECT id FROM usuarios WHERE rol = 'admin' AND password_hash != '' LIMIT 1"
            ).fetchone()
            return row is not None

    # --- Operaciones de Administrador ---

    def listar_usuarios(self, admin: Administrador) -> list[Usuario]:
        """Retorna la lista de todos los usuarios convertidos a sus respectivas subclases POO."""
        if admin.rol != "admin":
            raise PermissionError("Solo el administrador puede listar usuarios.")
        with obtener_conexion(self.ruta_bd) as conn:
            filas = conn.execute("SELECT * FROM usuarios ORDER BY id ASC").fetchall()
            return [crear_usuario_desde_fila(dict(f)) for f in filas]

    def cambiar_estado_usuario(self, admin: Administrador, usuario_id: int, nuevo_estado: str) -> None:
        """Activa o suspende la cuenta de un usuario usando la validación del objeto Administrador."""
        if not admin.puede_moderar_usuario(usuario_id):  # Método propio de Administrador
            raise PermissionError("No autorizado para modificar este usuario.")
        with obtener_conexion(self.ruta_bd) as conn:
            conn.execute("UPDATE usuarios SET estado = ? WHERE id = ?", (nuevo_estado, usuario_id))
