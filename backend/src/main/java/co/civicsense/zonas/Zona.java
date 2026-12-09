package co.civicsense.zonas;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import org.locationtech.jts.geom.MultiPolygon;

/** Zona registrada por una persona usuaria. Los indicadores no se guardan: se calculan al consultarla. */
@Entity
@Table(name = "zonas")
public class Zona {
    public enum Tipo { AMENAZA, INTERVENCION, SEGUIMIENTO }
    public enum Estado { ACTIVA, ARCHIVADA }
    public enum Prioridad { ALTA, MEDIA, BAJA }

    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    Long id;
    String nombre;
    String descripcion;
    @Enumerated(EnumType.STRING) Tipo tipo;
    String tipoAmenaza;
    @Column(columnDefinition = "geometry(MultiPolygon,4326)") MultiPolygon geom;
    @Enumerated(EnumType.STRING) Estado estado = Estado.ACTIVA;
    @Enumerated(EnumType.STRING) Prioridad prioridad;
    String fuente;
    String creadoPor;
    Instant creadoEn;
    Instant actualizadoEn;

    public Long getId() { return id; }
    public String getNombre() { return nombre; }
    public MultiPolygon getGeom() { return geom; }
}
