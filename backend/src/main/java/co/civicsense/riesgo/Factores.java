package co.civicsense.riesgo;

/** Los cuatro factores, cada uno normalizado de 0 a 100. */
public record Factores(double amenaza, double vulnerabilidadFisica, double vulnerabilidadSocial, double exposicion) {
    public Factores {
        for (double v : new double[] {amenaza, vulnerabilidadFisica, vulnerabilidadSocial, exposicion}) {
            if (!Double.isFinite(v) || v < 0 || v > 100) {
                throw new IllegalArgumentException("Cada factor debe ser un número finito entre 0 y 100: " + v);
            }
        }
    }

    public double valor(Factor f) {
        return switch (f) {
            case AMENAZA -> amenaza;
            case VULNERABILIDAD_FISICA -> vulnerabilidadFisica;
            case VULNERABILIDAD_SOCIAL -> vulnerabilidadSocial;
            case EXPOSICION -> exposicion;
        };
    }
}
