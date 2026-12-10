package co.civicsense.riesgo;

import java.util.ArrayList;
import java.util.List;

/**
 * Traduce atributos observados a factores 0–100 y deja escrito cada paso.
 * Los puntos son criterio experto del equipo (ver docs/metodologia.md), no una calibración estadística.
 * "Sin dato" vale un punto intermedio-alto y genera advertencia: lo desconocido nunca cuenta como bajo.
 */
public final class CalculadoraFactores {
    public static final double SIN_DATO = 60;

    public record Sitio(String tipoAmenaza, String nivelAmenaza, Double distanciaCauceM, Double distanciaVegetacionM,
                        Double pendientePct, Boolean muroContencion, int eventosPrevios,
                        String material, String estado, Boolean alcantarillado,
                        int hogares, int personas, int menores5, int adultosMayores, int discapacidad, Double sisbenPromedio) {}

    public record Detalle(Factor factor, String variable, String valor, double puntos) {}

    public record Calculo(Factores factores, List<Detalle> detalle) {}

    private CalculadoraFactores() {}

    public static Calculo calcular(Sitio s) {
        List<Detalle> d = new ArrayList<>();
        return new Calculo(new Factores(amenaza(s, d), fisica(s, d), social(s, d), exposicion(s, d)), List.copyOf(d));
    }

    private static double amenaza(Sitio s, List<Detalle> d) {
        double t = anotar(d, Factor.AMENAZA, "Nivel de amenaza del sitio", s.nivelAmenaza(), switch (s.nivelAmenaza()) {
            case "alta" -> 80;
            case "media" -> 50;
            case "baja" -> 20;
            default -> throw new IllegalArgumentException("Nivel de amenaza desconocido: " + s.nivelAmenaza());
        });
        switch (s.tipoAmenaza()) {
            case "inundacion" -> {
                if (s.distanciaCauceM() != null) {
                    double m = s.distanciaCauceM();
                    t += anotar(d, Factor.AMENAZA, "Distancia al cauce", Math.round(m) + " m", m <= 30 ? 10 : m <= 100 ? 5 : 0);
                }
            }
            case "deslizamiento" -> {
                if (s.pendientePct() != null) {
                    double p = s.pendientePct();
                    t += anotar(d, Factor.AMENAZA, "Pendiente del terreno", p + " %", p >= 35 ? 10 : p >= 20 ? 5 : 0);
                }
                if (Boolean.TRUE.equals(s.muroContencion())) {
                    t += anotar(d, Factor.AMENAZA, "Muro de contención", "Sí", -10);
                }
            }
            case "incendio_forestal" -> {
                if (s.distanciaVegetacionM() != null) {
                    double m = s.distanciaVegetacionM();
                    t += anotar(d, Factor.AMENAZA, "Distancia a la vegetación", Math.round(m) + " m", m <= 15 ? 10 : m <= 50 ? 5 : 0);
                }
            }
            default -> throw new IllegalArgumentException("Amenaza fuera de alcance: " + s.tipoAmenaza());
        }
        t += anotar(d, Factor.AMENAZA, "Eventos previos", String.valueOf(s.eventosPrevios()), Math.min(10, 4 * s.eventosPrevios()));
        return acotar(t);
    }

    private static double fisica(Sitio s, List<Detalle> d) {
        double material = switch (s.material()) {
            case "Concreto" -> 15;
            case "Bloque/concreto" -> 25;
            case "Ladrillo" -> 35;
            case "Mixto" -> 55;
            case "Madera", "Bahareque" -> 75;
            case "Material recuperado", "Materiales recuperados" -> 95;
            default -> SIN_DATO;
        };
        double estado = switch (s.estado()) {
            case "Bueno" -> 15;
            case "Regular" -> 50;
            case "Malo" -> 95;
            default -> SIN_DATO;
        };
        double t = anotar(d, Factor.VULNERABILIDAD_FISICA, "Material predominante", s.material(), 0.40 * material)
                + anotar(d, Factor.VULNERABILIDAD_FISICA, "Estado estructural", s.estado(), 0.50 * estado);
        if (!Boolean.TRUE.equals(s.alcantarillado())) {
            t += anotar(d, Factor.VULNERABILIDAD_FISICA, "Alcantarillado", s.alcantarillado() == null ? "Sin dato" : "No", 10);
        }
        return acotar(t);
    }

    private static double social(Sitio s, List<Detalle> d) {
        if (s.personas() == 0) {
            return anotar(d, Factor.VULNERABILIDAD_SOCIAL, "Hogares", "Sin hogares residentes", 0);
        }
        double sisben = s.sisbenPromedio() == null ? SIN_DATO : s.sisbenPromedio();
        double cuidado = Math.min(100, 150.0 * (s.menores5() + s.adultosMayores() + s.discapacidad()) / s.personas());
        return acotar(anotar(d, Factor.VULNERABILIDAD_SOCIAL, "Condición socioeconómica (Sisbén agregado)", Math.round(sisben) + "/100", 0.5 * sisben)
                + anotar(d, Factor.VULNERABILIDAD_SOCIAL, "Menores de 5, adultos mayores y discapacidad",
                        (s.menores5() + s.adultosMayores() + s.discapacidad()) + " de " + s.personas() + " personas", 0.5 * cuidado));
    }

    private static double exposicion(Sitio s, List<Detalle> d) {
        return acotar(anotar(d, Factor.EXPOSICION, "Inmueble en el área", "Sí", 20)
                + anotar(d, Factor.EXPOSICION, "Personas residentes", String.valueOf(s.personas()), Math.min(80, 10 * s.personas())));
    }

    private static double anotar(List<Detalle> d, Factor f, String variable, String valor, double puntos) {
        d.add(new Detalle(f, variable, valor, Math.round(puntos * 10) / 10.0));
        return puntos;
    }

    private static double acotar(double v) {
        return Math.max(0, Math.min(100, v));
    }
}
