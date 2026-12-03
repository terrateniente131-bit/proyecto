from .usuario import Usuario  # Importa la clase padre Usuario


class Dueno(Usuario):  # Herencia: Dueno hereda todos los atributos y métodos de Usuario
    """
    Clase Dueno (subclase de Usuario).
    Representa al propietario de uno o más complejos de grass sintético.
    """

    def __init__(  # Constructor de la clase Dueno
        self,
        id_usuario: int,  # ID del dueño
        nombre: str,  # Nombre del propietario
        email: str,  # Correo del propietario
        telefono: str,  # Teléfono del propietario
        ciudad: str = "Ayacucho",  # Ciudad donde opera
        estado: str = "activo",  # Estado de la cuenta
    ):
        super().__init__(  # Reutiliza la inicialización de la clase padre Usuario
            id_usuario=id_usuario,  # Envía el ID
            nombre=nombre,  # Envía el nombre
            email=email,  # Envía el correo
            telefono=telefono,  # Envía el teléfono
            ciudad=ciudad,  # Envía la ciudad
            rol="dueno",  # Fija el rol específico como 'dueno'
            estado=estado,  # Envía el estado
        )

    def obtener_rol_texto(self) -> str:  # Polimorfismo: sobrescribe el método abstracto de Usuario
        return "Dueño"  # Retorna la etiqueta correspondiente a este tipo de usuario

    def puede_registrar_cancha(self) -> bool:  # Método propio del dueño
        return self.esta_activo()  # Solo permite publicar canchas si su cuenta está activa

    def calcular_ingresos_confirmados(self, reservas: list) -> float:  # Método de negocio del dueño
        total = 0.0  # Acumulador inicializado en cero
        for reserva in reservas:  # Recorre cada objeto Reserva recibido en la lista
            if reserva.estado in ("confirmada", "completada"):  # Filtra solo reservas válidas/cobradas
                total += reserva.monto_total  # Suma el monto de la reserva al acumulador
        return total  # Devuelve el ingreso total calculado
