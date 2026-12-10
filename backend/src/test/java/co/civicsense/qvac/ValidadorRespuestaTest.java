package co.civicsense.qvac;

import static org.junit.jupiter.api.Assertions.*;

import co.civicsense.plan.Resumen;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class ValidadorRespuestaTest {
    private static final List<String> HECHOS = List.of("Inmuebles: 72; personas: 1220", "Riesgo promedio: 54,6 de 100");

    @Test
    void aceptaCifrasRespaldadasEnCualquierFormato() {
        assertTrue(ValidadorRespuesta.problema("Hay 72 inmuebles, 1.220 personas y un promedio de 54.6.", HECHOS).isEmpty());
        assertTrue(ValidadorRespuesta.problema("1. Inspeccionar\n2. Mitigar", HECHOS).isEmpty());
    }

    @Test
    void rechazaAfirmacionesFalsasConCifrasReales() {
        var r = new Resumen(72, 80, 1220, Map.of(), 54.6, 88, 9, null, 0, Map.of(), Map.of(), null, null, null, null, List.of(), 0L,
                new Resumen.Meta(9, 0, 9, 40, 54.6, 40));
        var hechos = List.of("Inmuebles: 72; críticos: 9; promedio 54,6; máximo 88 de 100; después 0");
        for (String mala : List.of("El riesgo es 0.", "El riesgo de la zona es de 9", "No hay riesgo en la zona", "El riesgo es nulo", "Hay 72 inmuebles críticos")) {
            assertTrue(ValidadorRespuesta.problema(mala, hechos, r).isPresent(), mala);
        }
        for (String buena : List.of("El riesgo promedio es 54,6 de 100.", "Hay 9 inmuebles en riesgo crítico de 72.", "El riesgo máximo es de 88",
                "Los inmuebles críticos pasarían de 9 a 0")) {
            assertTrue(ValidadorRespuesta.problema(buena, hechos, r).isEmpty(), buena);
        }
    }

    @Test
    void rechazaCifrasInventadasYVacios() {
        assertTrue(ValidadorRespuesta.problema("Hay 73 inmuebles", HECHOS).orElseThrow().contains("73"));
        assertTrue(ValidadorRespuesta.problema("Bajará un 35 %", HECHOS).isPresent());
        assertTrue(ValidadorRespuesta.problema(" ", HECHOS).isPresent());
        assertTrue(ValidadorRespuesta.problema(null, HECHOS).isPresent());
    }
}
