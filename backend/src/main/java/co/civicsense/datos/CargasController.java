package co.civicsense.datos;

import co.civicsense.datos.ServicioCargas.Previa;
import co.civicsense.datos.ServicioCargas.Registro;
import java.security.Principal;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/** Solo funcionarios: lo protege la regla general de seguridad. */
@RestController
@RequestMapping("/api/cargas")
class CargasController {
    private final ServicioCargas servicio;

    CargasController(ServicioCargas servicio) { this.servicio = servicio; }

    @GetMapping
    List<Registro> historial() { return servicio.historial(); }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    Previa subir(@RequestParam List<MultipartFile> archivos, @RequestParam String origen, Principal usuario) {
        return servicio.subir(archivos, origen, usuario.getName());
    }

    @PostMapping("/{id}/aplicar")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void aplicar(@PathVariable long id) { servicio.aplicar(id); }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void descartar(@PathVariable long id) { servicio.descartar(id); }

    @PostMapping("/restaurar")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void restaurar() { servicio.restaurar(); }
}
