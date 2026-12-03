from .usuario import Usuario  # Importa la clase base Usuario


class Administrador(Usuario):  # Herencia: Administrador hereda de Usuario
    """
    Clase Administrador (subclase de Usuario).
    Controla cuentas de usuarios, supervisa canchas y audita la plataforma.
    """

    def __init__(  # Constructor del Administrador
        self,
        id_usuario: int,  # ID del administrador
        nombre: str,  # Nombre del administrador
        email: str,  # Correo institucional o de gestión
        telefono: str,  # Teléfono de contacto
        ciudad: str = "Ayacucho",  # Ciudad base
        estado: str = "activo",  # Estado de la cuenta
    ):
        super().__init__(  # Invoca al constructor de Usuario con super()
            id_usuario=id_usuario,  # Envía el ID
            nombre=nombre,  # Envía el nombre
            email=email,  # Envía el correo
            telefono=telefono,  # Envía el teléfono
            ciudad=ciudad,  # Envía la ciudad
            rol="admin",  # Asigna el rol de administrador
            estado=estado,  # Envía el estado
        )

    def obtener_rol_texto(self) -> str:  # Polimorfismo: define su propia versión del método
        return "Administrador"  # Retorna la etiqueta 'Administrador'

    def puede_moderar_usuario(self, usuario_objetivo_id: int) -> bool:  # Regla de seguridad propia
        # Verifica que el admin esté activo y evita que se suspenda a sí mismo
        return self.esta_activo() and usuario_objetivo_id != self._id
