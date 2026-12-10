package co.civicsense.seguridad;

import co.civicsense.seguridad.Usuarios.Cuenta;
import co.civicsense.seguridad.Usuarios.Rol;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/usuarios")
class UsuariosController {
    record Alta(@NotNull @Pattern(regexp = "[A-Za-z0-9._-]{3,120}") String usuario,
                @NotBlank @Size(min = 12, max = 256) String clave, @NotNull Rol rol) {}
    record CambioRol(@NotNull Rol rol) {}

    private final Usuarios usuarios;

    UsuariosController(Usuarios usuarios) { this.usuarios = usuarios; }

    @GetMapping
    List<Cuenta> listar() { return usuarios.listar(); }

    @GetMapping("/inspectores")
    List<Cuenta> inspectores() { return usuarios.inspectores(); }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    Cuenta crear(@Valid @RequestBody Alta alta, Authentication actor) {
        return usuarios.crear(alta.usuario(), alta.clave(), alta.rol(), actor.getName());
    }

    @PatchMapping("/{usuario}/rol")
    Cuenta cambiarRol(@PathVariable String usuario, @Valid @RequestBody CambioRol cambio, Authentication actor) {
        return usuarios.cambiarRol(usuario, cambio.rol(), actor.getName());
    }
}
