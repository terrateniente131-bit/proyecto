import os
import tempfile

from modelos import Administrador, Cancha, Cliente, Dueno, Usuario
from sistema import SistemaPukllay


def ejecutar_pruebas() -> None:
    fd, ruta_temporal = tempfile.mkstemp(suffix=".db")
    os.close(fd)

    try:
        sistema = SistemaPukllay(ruta_bd=ruta_temporal)

        # 1. Registro e inicio de sesión (Cliente y Dueño)
        cliente = sistema.registrar_usuario(
            "Ana Rojas", "ana@ayacucho.pe", "966111222", "Ayacucho", "cliente", "clave123"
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

        # 3. Editar precio y luego eliminar cancha
        sistema_reiniciado.editar_precio_cancha(dueno, cancha_nueva.id, 100.0)
        cancha_editada = [c for c in sistema_reiniciado.buscar_canchas(ciudad="Ayacucho") if c.id == cancha_nueva.id][0]
        assert cancha_editada.precio_hora == 100.0

        # 4. Reserva con otra cancha y protección contra doble reserva
        cancha_wari = canchas_persistidas[0]
        horario = cancha_wari.horarios_disponibles()[0]
        reserva = sistema_reiniciado.crear_reserva(
            cliente, cancha_wari.id, horario.id, "2026-12-01", "Yape", "YP-9988"
        )
        assert reserva.estado == "confirmada"

        try:
            sistema_reiniciado.crear_reserva(cliente, cancha_wari.id, horario.id, "2026-12-01", "Plin")
            raise AssertionError("Debió rechazar la doble reserva")
        except ValueError:
            pass

        # 5. Borrar cancha y verificar que ya no exista tras reiniciar
        sistema_reiniciado.eliminar_cancha(dueno, cancha_nueva.id)
        sistema_final = SistemaPukllay(ruta_bd=ruta_temporal)
        assert all(c.id != cancha_nueva.id for c in sistema_final.buscar_canchas(ciudad="Ayacucho"))

        # 6. Administrador supervisa usuarios
        admin = sistema_final.configurar_admin_inicial("Admin Principal", "admin@pukllay.pe", "admin123")
        assert isinstance(admin, Administrador)
        assert len(sistema_final.listar_usuarios(admin)) >= 3

        print("Todas las pruebas POO y persistencia SQLite en Python pasaron correctamente.")
    finally:
        if os.path.exists(ruta_temporal):
            os.remove(ruta_temporal)


if __name__ == "__main__":
    ejecutar_pruebas()
