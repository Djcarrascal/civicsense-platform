package co.civicsense.riesgo;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties("civicsense.riesgo.pesos")
public record PesosRiesgo(double amenaza, double vulnerabilidadFisica, double vulnerabilidadSocial, double exposicion) {
    public static final PesosRiesgo ACORDADOS = new PesosRiesgo(0.40, 0.30, 0.20, 0.10);

    public PesosRiesgo {
        double suma = 0;
        for (double p : new double[] {amenaza, vulnerabilidadFisica, vulnerabilidadSocial, exposicion}) {
            if (!Double.isFinite(p) || p < 0) throw new IllegalArgumentException("Peso inválido: " + p);
            suma += p;
        }
        if (Math.abs(suma - 1) > 1e-9) throw new IllegalArgumentException("Los pesos deben sumar 1 y suman " + suma);
    }

    public double de(Factor f) {
        return switch (f) {
            case AMENAZA -> amenaza;
            case VULNERABILIDAD_FISICA -> vulnerabilidadFisica;
            case VULNERABILIDAD_SOCIAL -> vulnerabilidadSocial;
            case EXPOSICION -> exposicion;
        };
    }
}
