package co.civicsense.intervenciones;

import co.civicsense.plan.Medida;
import co.civicsense.zonas.Zona;
import com.fasterxml.jackson.annotation.JsonAutoDetect;
import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "intervenciones")
@JsonAutoDetect(fieldVisibility = JsonAutoDetect.Visibility.NON_PRIVATE)
public class Intervencion {
    public enum Estado { PROPUESTA, APROBADA, EN_EJECUCION, TERMINADA, DESCARTADA }

    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    Long id;
    Long zonaId;
    String idZonaAmenaza;
    @Enumerated(EnumType.STRING) Medida medida;
    String justificacion;
    @Enumerated(EnumType.STRING) Zona.Prioridad prioridad;
    Long costoEstimadoCop;
    @Enumerated(EnumType.STRING) Estado estado = Estado.PROPUESTA;
    String creadoPor;
    Instant creadoEn;
    Instant actualizadoEn;
}
