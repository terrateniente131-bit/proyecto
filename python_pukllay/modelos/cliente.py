from .usuario import Usuario  # Importa la clase padre Usuario desde el mismo paquete


class Cliente(Usuario):  # Herencia: Cliente hereda atributos y métodos de la clase Usuario
    """
    Clase Cliente (subclase de Usuario).
    Representa al usuario que busca campos deportivos y realiza reservas.
    """

    def __init__(  # Constructor de la clase hija Cliente
        self,
        id_usuario: int,  # ID del cliente
        nombre: str,  # Nombre del cliente
        email: str,  # Correo del cliente
        telefono: str,  # Teléfono de contacto
        ciudad: str = "Ayacucho",  # Ciudad del cliente
        estado: str = "activo",  # Estado inicial de la cuenta
    ):
        super().__init__(  # super() llama al constructor de la clase padre Usuario
            id_usuario=id_usuario,  # Pasa el ID al constructor padre
            nombre=nombre,  # Pasa el nombre al constructor padre
            email=email,  # Pasa el correo al constructor padre
            telefono=telefono,  # Pasa el teléfono al constructor padre
            ciudad=ciudad,  # Pasa la ciudad al constructor padre
            rol="cliente",  # Fija automáticamente el rol como 'cliente'
            estado=estado,  # Pasa el estado de la cuenta
        )

    def obtener_rol_texto(self) -> str:  # Polimorfismo: implementa el método abstracto del padre
        return "Cliente"  # Devuelve la etiqueta legible específica de esta clase

    def puede_reservar(self) -> bool:  # Método propio exclusivo de la lógica de Cliente
        return self.esta_activo()  # Usa el método heredado esta_activo() para validar permiso
