package co.civicsense.zonas;

import co.civicsense.comun.ErrorNegocio;
import co.civicsense.comun.GeoJson;
import co.civicsense.plan.AnalizadorTerritorial;
import co.civicsense.plan.Caso;
import co.civicsense.plan.Priorizador;
import co.civicsense.plan.Priorizador.Prioridad;
import co.civicsense.plan.Resumen;
import co.civicsense.territorio.InmuebleRiesgo;
import co.civicsense.territorio.RepositorioTerritorio;
import co.civicsense.territorio.RepositorioTerritorio.CruceAmenaza;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import org.locationtech.jts.geom.MultiPolygon;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;

@Service
public class ServicioZonas {
    public record DatosZona(@NotBlank @Size(max = 120) String nombre, @Size(max = 1000) String descripcion, @NotNull Zona.Tipo tipo,
                            @Pattern(regexp = "inundacion|deslizamiento|incendio_forestal", message = "amenaza fuera de alcance") String tipoAmenaza,
                            Zona.Prioridad prioridad, @Size(max = 120) String fuente, @NotNull JsonNode geometria) {}
    public record Analisis(double areaHa, List<CruceAmenaza> amenazas, Resumen resumen) {}
    public record ZonaAnalizada(Long id, String nombre, Zona.Tipo tipo, Zona.Prioridad prioridad, Resumen resumen) {}

    private final RepositorioZonas zonas;
    private final RepositorioTerritorio territorio;
    private final AnalizadorTerritorial analizador;

    ServicioZonas(RepositorioZonas zonas, RepositorioTerritorio territorio, AnalizadorTerritorial analizador) {
        this.zonas = zonas;
        this.territorio = territorio;
        this.analizador = analizador;
    }

    public List<Zona> activas() { return zonas.findByEstadoOrderById(Zona.Estado.ACTIVA); }

    public Zona obtener(long id) { return zonas.findById(id).orElseThrow(() -> ErrorNegocio.noEncontrado("La zona " + id)); }

    @Transactional
    public Zona crear(DatosZona d, String usuario) {
        Zona z = new Zona();
        z.creadoPor = usuario;
        z.creadoEn = Instant.now();
        return guardar(z, d);
    }

    @Transactional
    public Zona editar(long id, DatosZona d) {
        Zona z = obtener(id);
        exigirActiva(z);
        return guardar(z, d);
    }

    /** Archivar conserva la zona y sus intervenciones; no hay borrado físico. */
    @Transactional
    public void archivar(long id) {
        Zona z = obtener(id);
        z.estado = Zona.Estado.ARCHIVADA;
        z.actualizadoEn = Instant.now();
    }

    private Zona guardar(Zona z, DatosZona d) {
        if (d.tipo() == Zona.Tipo.AMENAZA && d.tipoAmenaza() == null) {
            throw new ErrorNegocio(HttpStatus.BAD_REQUEST, "solicitud_invalida", "Una zona de amenaza necesita indicar el tipo de amenaza");
        }
        z.nombre = d.nombre().strip();
        z.descripcion = d.descripcion();
        z.tipo = d.tipo();
        z.tipoAmenaza = d.tipoAmenaza();
        z.prioridad = d.prioridad();
        z.fuente = d.fuente() == null || d.fuente().isBlank() ? "Dibujo en el mapa" : d.fuente();
        z.geom = GeoJson.leerPoligonos(d.geometria());
        z.actualizadoEn = Instant.now();
        return zonas.save(z);
    }

    public static void exigirActiva(Zona z) {
        if (z.estado != Zona.Estado.ACTIVA) throw new ErrorNegocio(HttpStatus.CONFLICT, "zona_archivada", "La zona está archivada");
    }

    public Analisis analizar(MultiPolygon g) {
        return new Analisis(territorio.areaHa(g), territorio.amenazasQueCruzan(g), analizador.resumir(casos(territorio.dentroDe(g))));
    }

    /** Totales de varias zonas sin contar dos veces los inmuebles en los solapes. */
    public Resumen consolidar(List<Long> ids) {
        ids.forEach(this::obtener);
        return analizador.resumir(casos(territorio.enZonas(ids)));
    }

    public List<InmuebleRiesgo> inmuebles(long id) { return territorio.dentroDe(obtener(id).geom); }

    public List<Resumen.Escenario> escenarios(long id) { return analizador.escenarios(casos(inmuebles(id))); }

    public List<Prioridad<ZonaAnalizada>> prioridades() {
        List<ZonaAnalizada> l = activas().stream()
                .map(z -> new ZonaAnalizada(z.id, z.nombre, z.tipo, z.prioridad, analizador.resumir(casos(territorio.dentroDe(z.geom))))).toList();
        return Priorizador.ordenar(l, ZonaAnalizada::resumen, z -> "%019d".formatted(z.id()));
    }

    private static List<Caso> casos(List<InmuebleRiesgo> is) { return is.stream().map(Caso::consolidado).toList(); }
}
