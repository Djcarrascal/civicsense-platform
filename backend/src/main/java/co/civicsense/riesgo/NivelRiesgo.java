package co.civicsense.riesgo;

/** Bajo 0–24, medio 25–49, alto 50–74, crítico 75–100. */
public enum NivelRiesgo {
    BAJO, MEDIO, ALTO, CRITICO;

    public static NivelRiesgo de(int puntaje) {
        if (puntaje < 0 || puntaje > 100) throw new IllegalArgumentException("Puntaje fuera de 0–100: " + puntaje);
        return puntaje >= 75 ? CRITICO : puntaje >= 50 ? ALTO : puntaje >= 25 ? MEDIO : BAJO;
    }
}
