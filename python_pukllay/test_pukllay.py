from datetime import date, timedelta
import os
import tempfile

from modelos import Administrador, Cancha, Cliente, Dueno, Usuario
from sistema import SistemaPukllay


def ejecutar_pruebas() -> None:
    fd, ruta_temporal = tempfile.mkstemp(suffix=".db")
    os.close(fd)

    fecha_futura = (date.today() + timedelta(days=5)).isoformat()
    fecha_pasada = (date.today() - timedelta(days=2)).isoformat()

    try:
        sistema = SistemaPukllay(ruta_bd=ruta_temporal)

        # 1. Registro e inicio de sesión (Cliente y Dueño)
        cliente = sistema.registrar_usuario(
            "Ana Rojas", "ana@ayacucho.pe", "966111222", "Ayacucho", "cliente", "clave123"
        )
        cliente_otro = sistema.registrar_usuario(
            "Luis Quispe", "luis@ayacucho.pe", "966555666", "Ayacucho", "cliente", "clave789"
        )
        dueno = sistema.registrar_usuario(
            "Pedro Vargas", "pedro@ayacucho.pe", "966333444", "Ayacucho", "dueno", "clave456"
        )
        assert isinstance(cliente, Cliente) and issubclass(Cliente, Usuario)
        assert isinstance(dueno, Dueno) and issubclass(Dueno, Usuario)

        # 2. Dueño agrega nueva cancha y se guarda en SQLite
        cancha_nueva = sistema.registrar_cancha(
            dueno, "Complejo Carmen Alto", "Ayacucho", "Carmen Alto", "Jr. Perú 120", "Fútbol 7", 85.0
        )
        assert isinstance(cancha_nueva, Cancha)

        # Verificar persistencia al abrir una nueva instancia de SistemaPukllay
        sistema_reiniciado = SistemaPukllay(ruta_bd=ruta_temporal)
        canchas_persistidas = sistema_reiniciado.buscar_canchas(ciudad="Ayacucho")
        assert any(c.nombre == "Complejo Carmen Alto" for c in canchas_persistidas)

        # 3. Editar precio
        sistema_reiniciado.editar_precio_cancha(dueno, cancha_nueva.id, 100.0)
        cancha_editada = [c for c in sistema_reiniciado.buscar_canchas(ciudad="Ayacucho") if c.id == cancha_nueva.id][0]
        assert cancha_editada.precio_hora == 100.0

        # 4. Reserva con fecha futura y protección contra doble reserva
        cancha_wari = canchas_persistidas[0]
        horarios = cancha_wari.horarios_disponibles()
        horario = horarios[0]
        horario_2 = horarios[1]

        reserva = sistema_reiniciado.crear_reserva(
            cliente, cancha_wari.id, horario.id, fecha_futura, "Yape", "YP-9988"
        )
        assert reserva.estado == "confirmada"
        assert reserva.pago is not None and reserva.pago.estado == "pagado"

        try:
            sistema_reiniciado.crear_reserva(cliente, cancha_wari.id, horario.id, fecha_futura, "Plin")
            raise AssertionError("Debió rechazar la doble reserva")
        except ValueError:
            pass

        # --- Prueba Corrección 1: Rechazar fechas inválidas y fechas pasadas ---
        for mala_fecha in ("abc", "20261205", fecha_pasada):
            try:
                sistema_reiniciado.crear_reserva(
                    cliente, cancha_wari.id, horario_2.id, mala_fecha, "Yape"
                )
                raise AssertionError(f"Debió rechazar la fecha inválida o pasada: {mala_fecha}")
            except ValueError:
                pass

        # --- Prueba Corrección 2: Permitir solo Yape, Plin, Tarjeta y Efectivo ---
        try:
            sistema_reiniciado.crear_reserva(
                cliente, cancha_wari.id, horario_2.id, fecha_futura, "Bitcoin"
            )
            raise AssertionError("Debió rechazar el método de pago no permitido")
        except ValueError:
            pass

        # --- Prueba Corrección 3: Solo Cliente activo (puede_reservar) puede reservar ---
        admin = sistema_reiniciado.configurar_admin_inicial("Admin Principal", "admin@pukllay.pe", "admin123")
        assert isinstance(admin, Administrador)

        for usuario_no_cliente in (dueno, admin):
            try:
                sistema_reiniciado.crear_reserva(
                    usuario_no_cliente, cancha_wari.id, horario_2.id, fecha_futura, "Yape"
                )
                raise AssertionError(f"No debió permitir reservar a {usuario_no_cliente.rol}")
            except PermissionError:
                pass

        # Verificar también que un Cliente suspendido sea bloqueado por puede_reservar()
        sistema_reiniciado.cambiar_estado_usuario(admin, cliente_otro.id, "suspendido")
        cliente_suspendido = [
            u for u in sistema_reiniciado.listar_usuarios(admin) if u.id == cliente_otro.id
        ][0]
        assert isinstance(cliente_suspendido, Cliente) and not cliente_suspendido.puede_reservar()
        try:
            sistema_reiniciado.crear_reserva(
                cliente_suspendido, cancha_wari.id, horario_2.id, fecha_futura, "Efectivo"
            )
            raise AssertionError("No debió permitir reservar a un cliente suspendido")
        except PermissionError:
            pass
        sistema_reiniciado.cambiar_estado_usuario(admin, cliente_otro.id, "activo")
        cliente_otro_activo = [
            u for u in sistema_reiniciado.listar_usuarios(admin) if u.id == cliente_otro.id
        ][0]

        # --- Prueba Corrección 4: servidor_localhost.py usa fecha local y no UTC ---
        ruta_servidor = os.path.join(os.path.dirname(__file__), "servidor_localhost.py")
        with open(ruta_servidor, encoding="utf-8") as archivo_servidor:
            codigo_servidor = archivo_servidor.read()
        assert "toISOString().slice(0, 10)" not in codigo_servidor
        assert "getFullYear()" in codigo_servidor
        assert "getMonth()" in codigo_servidor
        assert "getDate()" in codigo_servidor

        # --- Prueba Corrección 5: Cancelar reserva con Reserva.cancelar(), Pago.reembolsar() y permisos ---
        # Otro cliente o un dueño no pueden cancelar la reserva de Ana
        for intruso in (cliente_otro_activo, dueno):
            try:
                sistema_reiniciado.cancelar_reserva(intruso, reserva.id)
                raise AssertionError("No debió permitir cancelar una reserva ajena")
            except PermissionError:
                pass

        # Ana (dueña de la reserva) cancela su reserva pagada con Yape -> estado 'cancelada' y pago 'reembolsado'
        cancelada = sistema_reiniciado.cancelar_reserva(cliente, reserva.id)
        assert cancelada.estado == "cancelada"
        assert cancelada.pago is not None and cancelada.pago.estado == "reembolsado"

        # Verificar persistencia en SQLite tras reiniciar el sistema y que el horario quede libre otra vez
        sistema_verif = SistemaPukllay(ruta_bd=ruta_temporal)
        reservas_ana = sistema_verif.listar_reservas_cliente(cliente.id)
        assert reservas_ana[0].estado == "cancelada"
        assert reservas_ana[0].pago is not None and reservas_ana[0].pago.estado == "reembolsado"

        reserva_admin_test = sistema_verif.crear_reserva(
            cliente_otro_activo, cancha_wari.id, horario.id, fecha_futura, "Tarjeta"
        )
        # El Administrador también tiene permiso para cancelar cualquier reserva
        cancelada_admin = sistema_verif.cancelar_reserva(admin, reserva_admin_test.id)
        assert cancelada_admin.estado == "cancelada"
        assert cancelada_admin.pago is not None and cancelada_admin.pago.estado == "reembolsado"

        # 5. Borrar cancha y verificar que ya no exista tras reiniciar
        sistema_verif.eliminar_cancha(dueno, cancha_nueva.id)
        sistema_final = SistemaPukllay(ruta_bd=ruta_temporal)
        assert all(c.id != cancha_nueva.id for c in sistema_final.buscar_canchas(ciudad="Ayacucho"))

        # 6. Administrador supervisa usuarios
        assert len(sistema_final.listar_usuarios(admin)) >= 4

        print("Todas las pruebas POO y persistencia SQLite en Python pasaron correctamente.")
    finally:
        if os.path.exists(ruta_temporal):
            os.remove(ruta_temporal)


if __name__ == "__main__":
    ejecutar_pruebas()
