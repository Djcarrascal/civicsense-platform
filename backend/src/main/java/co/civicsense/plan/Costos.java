package co.civicsense.plan;

import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Costeo con la tabla de referencia. Si falta la de una obra, falla en vez de inventar un valor.
 * El control de ocupación y la comunicación son gestión de la entidad: sin referencia, no suman.
 */
@Component
public class Costos {
    private final JdbcClient db;

    Costos(JdbcClient db) { this.db = db; }

    public Tarifas tarifas() {
        return new Tarifas(db.sql("SELECT codigo, costo_cop FROM costos_referencia")
                .query((rs, n) -> Map.entry(rs.getString(1), rs.getLong(2))).list().stream()
                .collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue)));
    }

    public record Tarifas(Map<String, Long> valor) {
        long de(String codigo) {
            Long v = valor.get(codigo);
            if (v == null) throw new IllegalStateException("Falta el costo de referencia " + codigo);
            return v;
        }

        private long opcional(String codigo) { return valor.getOrDefault(codigo, 0L); }

        public long costo(Caso c, Medida m) {
            var i = c.inmueble();
            var e = c.principal();
            return switch (m) {
                case REUBICAR -> i.hogares() * de("REUBICACION");
                case MITIGAR -> de(switch (e.tipoAmenaza()) {
                    case "inundacion" -> "OBRA_INUNDACION";
                    case "deslizamiento" -> "OBRA_LADERA";
                    default -> "OBRA_CORTAFUEGO";
                }) + (SimuladorMedidas.requiereMejoramiento(e.factores()) ? de("MEJORAMIENTO_VIVIENDA") : 0);
                case VIGILAR -> opcional("CONTROL_OCUPACION") + (i.sinVisita() || i.faltanDatos() ? de("VISITA_TECNICA") : 0);
                case COMUNICAR -> i.hogares() * opcional("COMUNICACION");
            };
        }
    }
}
