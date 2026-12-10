package co.civicsense.plan;

import static org.junit.jupiter.api.Assertions.*;

import co.civicsense.riesgo.Factores;
import co.civicsense.riesgo.MotorRiesgo;
import co.civicsense.riesgo.PesosRiesgo;
import co.civicsense.territorio.Evaluacion;
import co.civicsense.territorio.InmuebleRiesgo;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class PlanTest {
    private static final MotorRiesgo MOTOR = new MotorRiesgo(PesosRiesgo.ACORDADOS);
    private final SimuladorMedidas simulador = new SimuladorMedidas(MOTOR);

    private static Evaluacion ev(String zona, String tipo, double a, double vf, double vs, double ex) {
        Factores f = new Factores(a, vf, vs, ex);
        var r = MOTOR.evaluar(f);
        return new Evaluacion(zona, zona, tipo, "alta", f, r.puntaje(), r.nivel(), new Evaluacion.Detalle(r.aportes(), r.dominante(), List.of()), "prueba");
    }

    private static Caso caso(boolean sinVisita, boolean faltaDato, boolean nueva, int hogares, Evaluacion... e) {
        return Caso.consolidado(new InmuebleRiesgo("X", "b", "l", 0, 0, "Residencial", "Formal", "Madera", "Malo", 2000, true, null, false, false,
                faltaDato, false, nueva, sinVisita, hogares, hogares * 4, 1, 0, 0, List.of(e)));
    }

    @Test
    void reubicarExigeRiesgoExtremoVisitaYDatos() {
        Evaluacion extremo = ev("Z", "deslizamiento", 95, 85, 70, 60);
        assertEquals(Medida.REUBICAR, ReglasMedida.paraInmueble(caso(false, false, false, 1, extremo)).medida());
        assertEquals(Medida.MITIGAR, ReglasMedida.paraInmueble(caso(true, false, false, 1, extremo)).medida(), "sin visita");
        assertEquals(Medida.MITIGAR, ReglasMedida.paraInmueble(caso(false, true, false, 1, extremo)).medida(), "datos faltantes");
        assertEquals(Medida.MITIGAR, ReglasMedida.paraInmueble(caso(false, false, false, 0, extremo)).medida(), "sin hogares");
    }

    @Test
    void riesgoMenorSeVigilaOSeComunica() {
        Evaluacion medio = ev("Z", "inundacion", 40, 30, 40, 40);
        assertEquals(Medida.VIGILAR, ReglasMedida.paraInmueble(caso(false, false, true, 1, medio)).medida());
        assertEquals(Medida.VIGILAR, ReglasMedida.paraInmueble(caso(true, false, false, 1, medio)).medida());
        assertEquals(Medida.COMUNICAR, ReglasMedida.paraInmueble(caso(false, false, false, 1, medio)).medida());
    }

    @Test
    void mitigarUnaAmenazaNoBorraLaOtra() {
        Caso c = caso(false, false, false, 1, ev("A", "deslizamiento", 100, 50, 80, 80), ev("B", "incendio_forestal", 95, 50, 80, 80));
        // La obra trata A (79 → 65), pero B sigue en 77: ese es el riesgo que queda.
        assertEquals(79, c.principal().puntaje());
        assertEquals(77, simulador.puntajeDespues(c, Medida.MITIGAR));
        assertEquals(0, simulador.puntajeDespues(c, Medida.REUBICAR));
        assertEquals(79, simulador.puntajeDespues(c, Medida.VIGILAR));
    }

    @Test
    void costoDesconocidoNoSeInventa() {
        Caso c = caso(false, false, false, 2, ev("A", "deslizamiento", 90, 70, 50, 50));
        assertEquals(200, new Costos.Tarifas(Map.of("REUBICACION", 100L)).costo(c, Medida.REUBICAR));
        assertThrows(IllegalStateException.class, () -> new Costos.Tarifas(Map.of()).costo(c, Medida.MITIGAR));
    }

    @Test
    void laZonaSoloSeMitigaSiYaHayRiesgoCritico() {
        assertEquals(Medida.MITIGAR, ReglasMedida.paraZona(100, 5, 60, 30, Map.of()).medida(), "justo en el mínimo");
        assertEquals(Medida.VIGILAR, ReglasMedida.paraZona(100, 4, 60, 25, Map.of()).medida(), "casi sin críticos y mucho por verificar");
        assertEquals(Medida.COMUNICAR, ReglasMedida.paraZona(100, 0, 60, 24, Map.of()).medida(), "sin críticos y con información");
        assertEquals(Medida.VIGILAR, ReglasMedida.paraZona(100, 10, 39, 30, Map.of()).medida(), "poco riesgo alto");
        assertEquals(Medida.REUBICAR, ReglasMedida.paraZona(100, 30, 60, 30, Map.of(Medida.REUBICAR, 20)).medida());
        assertTrue(ReglasMedida.paraZona(50, 0, 28, 17, Map.of()).regla().startsWith("No hay inmuebles críticos y el 34 %"));
    }

    @Test
    void describeLaObraSegunLaAmenaza() {
        Caso agua = caso(false, false, false, 1, ev("A", "inundacion", 90, 70, 50, 50)), ladera = caso(false, false, false, 1, ev("B", "deslizamiento", 90, 70, 50, 50));
        assertEquals("Mitigar: control y limpieza del cauce en 2 inmuebles y muro de contención y drenaje en 1 inmueble. Además, reubicar 1 e informar a las familias de 1",
                DescripcionPlan.redactar(Medida.MITIGAR, Map.of(Medida.MITIGAR, List.of(agua, agua, ladera), Medida.REUBICAR, List.of(agua), Medida.COMUNICAR, List.of(agua)), 0));
        assertEquals("Vigilar: visita técnica y control de ocupación en 17 inmuebles (16 de ellos en riesgo alto o crítico)", DescripcionPlan.redactar(Medida.VIGILAR, Map.of(Medida.VIGILAR, List.of(agua)), 17));
    }
}
