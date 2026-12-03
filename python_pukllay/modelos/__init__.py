# Archivo __init__.py: convierte la carpeta 'modelos' en un paquete importable de Python
from .usuario import Usuario  # Clase padre abstracta
from .cliente import Cliente  # Subclase Cliente
from .dueno import Dueno  # Subclase Dueno
from .administrador import Administrador  # Subclase Administrador
from .horario import Horario  # Clase Horario
from .cancha import Cancha  # Clase Cancha
from .pago import Pago  # Clase Pago
from .reserva import Reserva  # Clase Reserva


def crear_usuario_desde_fila(fila: dict) -> Usuario:
    """
    Función auxiliar sencilla: lee una fila de la base de datos y devuelve
    el objeto específico (Cliente, Dueno o Administrador) según el rol.
    """
    rol = fila["rol"]  # Obtiene el rol almacenado en el registro de SQLite
    if rol == "dueno":  # Si el rol es dueño, instancia un objeto Dueno
        return Dueno(
            fila["id"], fila["nombre"], fila["email"], fila["telefono"], fila["ciudad"], fila["estado"]
        )
    if rol == "admin":  # Si el rol es admin, instancia un objeto Administrador
        return Administrador(
            fila["id"], fila["nombre"], fila["email"], fila["telefono"], fila["ciudad"], fila["estado"]
        )
    return Cliente(  # Por defecto instancia un objeto Cliente
        fila["id"], fila["nombre"], fila["email"], fila["telefono"], fila["ciudad"], fila["estado"]
    )


__all__ = [  # Lista pública de símbolos exportados por el paquete modelos
    "Usuario",
    "Cliente",
    "Dueno",
    "Administrador",
    "Horario",
    "Cancha",
    "Pago",
    "Reserva",
    "crear_usuario_desde_fila",
]
