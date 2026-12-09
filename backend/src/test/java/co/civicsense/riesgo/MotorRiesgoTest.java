package co.civicsense.riesgo;

import static org.junit.jupiter.api.Assertions.*;

import co.civicsense.riesgo.CalculadoraFactores.Sitio;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

class MotorRiesgoTest {
    private final MotorRiesgo motor = new MotorRiesgo(PesosRiesgo.ACORDADOS);

    @ParameterizedTest
    @CsvSource({"0,0,BAJO", "24,24,BAJO", "24.49,24,BAJO", "24.5,25,MEDIO", "25,25,MEDIO", "49,49,MEDIO", "49.5,50,ALTO",
            "50,50,ALTO", "74.4,74,ALTO", "74.5,75,CRITICO", "75,75,CRITICO", "100,100,CRITICO"})
    void clasificaLosLimites(double factor, int puntaje, NivelRiesgo nivel) {
        var r = motor.evaluar(new Factores(factor, factor, factor, factor));
        assertEquals(puntaje, r.puntaje());
        assertEquals(nivel, r.nivel());
    }

    @Test
    void ponderaYExplicaCadaAporte() {
        var r = motor.evaluar(new Factores(90, 60, 50, 40));
        assertEquals(68, r.puntaje()); // 36 + 18 + 10 + 4
        assertEquals(36, r.aportes().get(Factor.AMENAZA));
        assertEquals(4, r.aportes().get(Factor.EXPOSICION));
        assertEquals(Factor.AMENAZA, r.dominante());
        assertEquals(r, motor.evaluar(new Factores(90, 60, 50, 40)));
    }

    @ParameterizedTest
    @ValueSource(doubles = {-0.1, 100.1, Double.NaN, Double.POSITIVE_INFINITY})
    void rechazaFactoresInvalidos(double v) {
        assertThrows(IllegalArgumentException.class, () -> new Factores(v, 0, 0, 0));
    }

    @Test
    void rechazaPesosQueNoSumanUno() {
        assertThrows(IllegalArgumentException.class, () -> new PesosRiesgo(0.5, 0.3, 0.2, 0.1));
        assertThrows(IllegalArgumentException.class, () -> new PesosRiesgo(1.2, -0.2, 0, 0));
    }

    @Test
    void sinDatoNoSeInterpretaComoFavorable() {
        double bueno = fisica("Concreto", "Bueno"), desconocido = fisica("Sin dato", "Sin dato"), malo = fisica("Material recuperado", "Malo");
        assertTrue(desconocido > bueno && desconocido < malo);
    }

    private static double fisica(String material, String estado) {
        return CalculadoraFactores.calcular(new Sitio("inundacion", "alta", 20.0, null, 2.0, null, 0, material, estado, true, 1, 4, 0, 0, 0, 70.0))
                .factores().vulnerabilidadFisica();
    }
}
