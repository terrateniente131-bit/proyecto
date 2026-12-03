from datetime import date  # Importa la clase date para obtener la fecha actual
from modelos import Administrador, Cliente, Dueno  # Subclases para verificar tipo con isinstance()
from sistema import SistemaPukllay  # Importa el coordinador entre POO y SQLite


def mostrar_canchas(sistema: SistemaPukllay) -> None:
    """Pide una ciudad y muestra por consola las canchas activas con sus horarios."""
    ciudad = input("Ciudad [Ayacucho / Todas]: ").strip() or "Ayacucho"  # Lee filtro de ciudad
    canchas = sistema.buscar_canchas(ciudad=ciudad)  # Obtiene lista de objetos Cancha
    if not canchas:
        print("\nNo se encontraron canchas en esa ciudad.\n")
        return

    print(f"\n--- Canchas disponibles ({ciudad}) ---")
    for c in canchas:  # Recorre cada objeto Cancha usando sus propiedades encapsuladas
        print(f"[{c.id}] {c.nombre} | {c.distrito} | {c.tipo_futbol} | S/ {c.precio_hora:.2f}/h")
        for h in c.horarios_disponibles():  # Recorre cada objeto Horario libre de esa Cancha
            print(f"    - Horario #{h.id}: {h.rango_texto()}")  # Muestra el rango HH:MM - HH:MM
    print()


def main() -> None:
    """Función principal que ejecuta el menú interactivo en consola."""
    sistema = SistemaPukllay()  # Crea la instancia principal del sistema e inicializa SQLite
    usuario_actual = None  # Al inicio no hay ningún usuario con sesión iniciada

    while True:  # Bucle infinito hasta que el usuario elija '0. Salir'
        print("=== PUKLLAY SPORT (Sistema POO en Python) ===")
        if usuario_actual:  # Si hay sesión, llama al método polimórfico mostrar_perfil()
            print(f"Sesión activa: {usuario_actual.mostrar_perfil()}")
        else:
            print("Sesión: Invitado")

        print("1. Explorar canchas y horarios")
        print("2. Registrarse (Cliente o Dueño)")
        print("3. Iniciar sesión")
        print("4. Realizar reserva (requiere sesión)")
        print("5. Ver mis reservas (requiere sesión)")
        print("6. Agregar nueva cancha de grass (Dueño)")
        print("7. Eliminar una cancha de grass (Dueño/Admin)")
        print("8. Editar precio de una cancha (Dueño/Admin)")
        print("9. Listar usuarios (Administrador)")
        print("10. Configurar Administrador inicial")
        print("11. Cancelar una reserva (Dueño de la reserva/Admin)")
        print("0. Salir")

        opcion = input("Elige una opción: ").strip()  # Lee la opción elegida por teclado

        try:  # Captura errores de validación o permisos para mostrarlos sin cerrar el programa
            if opcion == "1":
                mostrar_canchas(sistema)

            elif opcion == "2":
                nombre = input("Nombre completo: ")
                email = input("Correo electrónico: ")
                telefono = input("Teléfono: ")
                ciudad = input("Ciudad [Ayacucho]: ") or "Ayacucho"
                rol = input("Rol ('cliente' o 'dueno') [cliente]: ").strip().lower() or "cliente"
                password = input("Contraseña (mín. 6 caracteres): ")
                usuario_actual = sistema.registrar_usuario(nombre, email, telefono, ciudad, rol, password)
                print(f"\nCuenta creada: {usuario_actual.mostrar_perfil()}\n")

            elif opcion == "3":
                email = input("Correo: ")
                password = input("Contraseña: ")
                usuario_actual = sistema.iniciar_sesion(email, password)  # Retorna Cliente, Dueno o Administrador
                print(f"\nBienvenido: {usuario_actual.mostrar_perfil()}\n")

            elif opcion == "4":
                if not usuario_actual:
                    print("\nDebes iniciar sesión primero.\n")
                    continue
                mostrar_canchas(sistema)
                cancha_id = int(input("ID de la cancha: "))
                horario_id = int(input("ID del horario: "))
                fecha = input(f"Fecha YYYY-MM-DD [{date.today().isoformat()}]: ").strip() or date.today().isoformat()
                metodo = input("Método de pago (Yape/Plin/Tarjeta/Efectivo) [Yape]: ").strip() or "Yape"
                reserva = sistema.crear_reserva(usuario_actual, cancha_id, horario_id, fecha, metodo)
                print(
                    f"\nReserva creada: {reserva.codigo_reserva} | {reserva.cancha_nombre} | "
                    f"{reserva.fecha} {reserva.hora_inicio}-{reserva.hora_fin} | S/ {reserva.monto_total:.2f}\n"
                )

            elif opcion == "5":
                if not usuario_actual:
                    print("\nDebes iniciar sesión primero.\n")
                    continue
                reservas = sistema.listar_reservas_cliente(usuario_actual.id)
                print("\n--- Mis Reservas ---")
                for r in reservas:  # Recorre cada objeto Reserva retornado
                    estado_pago = r.pago.estado if r.pago else "sin pago"
                    print(
                        f"[ID {r.id}] {r.codigo_reserva} | {r.cancha_nombre} | {r.fecha} {r.hora_inicio}-{r.hora_fin} | "
                        f"S/ {r.monto_total:.2f} | Estado: {r.estado} | Pago: {estado_pago}"
                    )
                print()

            elif opcion == "6":
                if not isinstance(usuario_actual, Dueno):  # Verifica que el objeto sea instancia de Dueno
                    print("\nDebes iniciar sesión con una cuenta de Dueño.\n")
                    continue
                nombre = input("Nombre del complejo: ")
                ciudad = input("Ciudad [Ayacucho]: ") or "Ayacucho"
                distrito = input("Distrito: ")
                direccion = input("Dirección: ")
                tipo = input("Modalidad (Fútbol 5/6/7/11) [Fútbol 7]: ") or "Fútbol 7"
                precio = float(input("Precio por hora (S/): "))
                cancha = sistema.registrar_cancha(usuario_actual, nombre, ciudad, distrito, direccion, tipo, precio)
                print(f"\nCancha guardada en BD: {cancha.nombre} (ID {cancha.id})\n")

            elif opcion == "7":
                if not isinstance(usuario_actual, (Dueno, Administrador)):  # Verifica si es Dueno o Administrador
                    print("\nDebes iniciar sesión como Dueño o Administrador.\n")
                    continue
                mostrar_canchas(sistema)
                cancha_id = int(input("ID de la cancha a eliminar: "))
                sistema.eliminar_cancha(usuario_actual, cancha_id)
                print("\nCancha eliminada de la base de datos.\n")

            elif opcion == "8":
                if not isinstance(usuario_actual, (Dueno, Administrador)):
                    print("\nDebes iniciar sesión como Dueño o Administrador.\n")
                    continue
                cancha_id = int(input("ID de la cancha: "))
                nuevo_precio = float(input("Nuevo precio por hora (S/): "))
                sistema.editar_precio_cancha(usuario_actual, cancha_id, nuevo_precio)
                print("\nPrecio actualizado en la base de datos.\n")

            elif opcion == "9":
                if not isinstance(usuario_actual, Administrador):  # Verifica que sea Administrador
                    print("\nAcceso exclusivo para Administrador.\n")
                    continue
                for u in sistema.listar_usuarios(usuario_actual):
                    print(f"[{u.id}] {u.mostrar_perfil()} | Estado: {u.estado}")
                print()

            elif opcion == "10":
                nombre = input("Nombre del Administrador: ")
                email = input("Correo: ")
                password = input("Contraseña (mín. 6 caracteres): ")
                usuario_actual = sistema.configurar_admin_inicial(nombre, email, password)
                print(f"\nAdministrador configurado: {usuario_actual.mostrar_perfil()}\n")

            elif opcion == "11":
                if not usuario_actual:
                    print("\nDebes iniciar sesión primero.\n")
                    continue
                if isinstance(usuario_actual, Cliente):
                    reservas = sistema.listar_reservas_cliente(usuario_actual.id)
                    if not reservas:
                        print("\nNo tienes reservas para cancelar.\n")
                        continue
                    print("\n--- Tus Reservas ---")
                    for r in reservas:
                        print(
                            f"[ID {r.id}] {r.codigo_reserva} | {r.cancha_nombre} | "
                            f"{r.fecha} {r.hora_inicio}-{r.hora_fin} | Estado: {r.estado}"
                        )
                reserva_id = int(input("ID de la reserva a cancelar: "))
                cancelada = sistema.cancelar_reserva(usuario_actual, reserva_id)
                estado_pago = cancelada.pago.estado if cancelada.pago else "sin pago"
                print(
                    f"\nReserva {cancelada.codigo_reserva} cancelada "
                    f"(Estado: {cancelada.estado} | Pago: {estado_pago}).\n"
                )

            elif opcion == "0":
                print("Hasta luego.")
                break  # Sale del bucle while y finaliza el programa
            else:
                print("\nOpción no válida.\n")
        except Exception as exc:  # Muestra cualquier error amigable sin detener el menú
            print(f"\nError: {exc}\n")


if __name__ == "__main__":  # Punto de entrada: solo ejecuta main() si se corre este archivo directamente
    main()
