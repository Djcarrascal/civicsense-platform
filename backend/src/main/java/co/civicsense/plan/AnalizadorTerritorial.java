package co.civicsense.plan;

import co.civicsense.plan.Costos.Tarifas;
import co.civicsense.plan.ReglasMedida.Decision;
import co.civicsense.plan.Resumen.*;
import co.civicsense.riesgo.Factor;
import co.civicsense.riesgo.NivelRiesgo;
import co.civicsense.territorio.InmuebleRiesgo;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.function.ToIntFunction;
import org.springframework.stereotype.Component;

@Component
public class AnalizadorTerritorial {
    private final SimuladorMedidas simulador;
    private final Costos costos;

    AnalizadorTerritorial(SimuladorMedidas simulador, Costos costos) {
        this.simulador = simulador;
        this.costos = costos;
    }

    public Resumen resumir(List<Caso> casos) { return resumir(casos, costos.tarifas()); }

    Resumen resumir(List<Caso> casos, Tarifas tarifas) {
        Map<NivelRiesgo, Conteo> porNivel = new EnumMap<>(NivelRiesgo.class);
        for (NivelRiesgo n : NivelRiesgo.values()) {
            List<Caso> del = casos.stream().filter(c -> c.principal().nivel() == n).toList();
            porNivel.put(n, new Conteo(del.size(), suma(del, InmuebleRiesgo::personas)));
        }
        if (casos.isEmpty()) {
            return new Resumen(0, 0, 0, porNivel, 0, 0, 0, new PoblacionVulnerable(0, 0, 0), 0, Map.of(), Map.of(),
                    new Informacion(0, 0, 0), null, "No hay inmuebles evaluados dentro del área", null, List.of(), null, new Meta(0, 0, 0, 0, 0, 0));
        }
        Map<Caso, Decision> decisiones = new java.util.LinkedHashMap<>();
        casos.forEach(c -> decisiones.put(c, ReglasMedida.paraInmueble(c)));

        Map<Factor, Double> aportes = new EnumMap<>(Factor.class);
        Map<Factor, Integer> dominante = new EnumMap<>(Factor.class);
        for (Factor f : Factor.values()) {
            aportes.put(f, uno(casos.stream().mapToDouble(c -> c.principal().detalle().aportes().get(f)).average().orElse(0)));
            dominante.put(f, (int) casos.stream().filter(c -> c.principal().detalle().dominante() == f).count());
        }
        List<GrupoMedida> grupos = new ArrayList<>();
        Map<Medida, Integer> cuenta = new EnumMap<>(Medida.class);
        Map<Medida, List<Caso>> porMedida = new EnumMap<>(Medida.class);
        for (Medida m : Medida.values()) {
            List<Caso> g = casos.stream().filter(c -> decisiones.get(c).medida() == m).toList();
            if (g.isEmpty()) continue;
            cuenta.put(m, g.size());
            porMedida.put(m, g);
            grupos.add(new GrupoMedida(m, g.size(), suma(g, InmuebleRiesgo::hogares), suma(g, InmuebleRiesgo::personas),
                    g.stream().mapToLong(c -> tarifas.costo(c, m)).sum(), decisiones.get(g.getFirst()).regla()));
        }
        List<Caso> criticos = casos.stream().filter(c -> c.principal().nivel() == NivelRiesgo.CRITICO).toList();
        List<Caso> severos = casos.stream().filter(c -> c.principal().nivel().compareTo(NivelRiesgo.ALTO) >= 0).toList();
        int porVerificar = contar(casos, ReglasMedida::porVerificar);
        Decision zona = ReglasMedida.paraZona(casos.size(), criticos.size(), severos.size(), porVerificar, cuenta);

        return new Resumen(casos.size(), suma(casos, InmuebleRiesgo::hogares), suma(casos, InmuebleRiesgo::personas), porNivel,
                promedio(casos, c -> c.principal().puntaje()), casos.stream().mapToInt(c -> c.principal().puntaje()).max().orElse(0),
                criticos.size(),
                new PoblacionVulnerable(suma(criticos, InmuebleRiesgo::menores5), suma(criticos, InmuebleRiesgo::adultosMayores), suma(criticos, InmuebleRiesgo::discapacidad)),
                suma(severos, i -> i.menores5() + i.adultosMayores() + i.discapacidad()),
                aportes, dominante,
                new Informacion(contar(casos, InmuebleRiesgo::sinVisita), contar(casos, InmuebleRiesgo::faltanDatos), contar(casos, InmuebleRiesgo::construccionNueva)),
                zona.medida(), zona.regla(), DescripcionPlan.redactar(zona.medida(), porMedida, porVerificar), grupos, grupos.stream().mapToLong(GrupoMedida::costoCop).sum(),
                meta(casos, criticos, c -> decisiones.get(c).medida()));
    }

    private Meta meta(List<Caso> casos, List<Caso> criticos, Function<Caso, Medida> medida) {
        ToIntFunction<Caso> despues = c -> simulador.puntajeDespues(c, medida.apply(c));
        List<Caso> bajan = criticos.stream().filter(c -> NivelRiesgo.de(despues.applyAsInt(c)) != NivelRiesgo.CRITICO).toList();
        return new Meta(criticos.size(), criticos.size() - bajan.size(), bajan.size(), suma(bajan, InmuebleRiesgo::personas),
                promedio(casos, c -> c.principal().puntaje()), promedio(casos, despues));
    }

    /** Compara la propuesta por reglas con aplicar una sola medida a todos los inmuebles en riesgo alto o crítico. */
    public List<Escenario> escenarios(List<Caso> casos) {
        if (casos.isEmpty()) return List.of();
        Tarifas t = costos.tarifas();
        return List.of(
                escenario("Propuesta por reglas", casos, c -> ReglasMedida.paraInmueble(c).medida(), t),
                escenario("Mitigar todo el riesgo alto y crítico", casos, c -> severo(c) ? Medida.MITIGAR : null, t),
                escenario("Reubicar todo el riesgo alto y crítico", casos, c -> severo(c) && c.inmueble().hogares() > 0 ? Medida.REUBICAR : null, t));
    }

    private Escenario escenario(String nombre, List<Caso> casos, Function<Caso, Medida> medida, Tarifas t) {
        int intervenidos = 0, criticosDespues = 0, inmueblesQueBajan = 0, personasQueBajan = 0;
        long costo = 0, suma = 0;
        for (Caso c : casos) {
            Medida m = medida.apply(c);
            int p = c.principal().puntaje();
            if (m != null) {
                intervenidos++;
                costo += t.costo(c, m);
                p = simulador.puntajeDespues(c, m);
            }
            if (NivelRiesgo.de(p).compareTo(c.principal().nivel()) < 0) {
                inmueblesQueBajan++;
                personasQueBajan += c.inmueble().personas();
            }
            suma += p;
            if (NivelRiesgo.de(p) == NivelRiesgo.CRITICO) criticosDespues++;
        }
        double antes = promedio(casos, c -> c.principal().puntaje()), despues = uno((double) suma / casos.size());
        return new Escenario(nombre, intervenidos, (int) casos.stream().filter(c -> c.principal().nivel() == NivelRiesgo.CRITICO).count(),
                criticosDespues, antes, despues, uno(antes - despues), costo, inmueblesQueBajan, personasQueBajan);
    }

    private static boolean severo(Caso c) { return c.principal().nivel().compareTo(NivelRiesgo.ALTO) >= 0; }
    private static int suma(List<Caso> cs, ToIntFunction<InmuebleRiesgo> f) { return cs.stream().mapToInt(c -> f.applyAsInt(c.inmueble())).sum(); }
    private static int contar(List<Caso> cs, java.util.function.Predicate<InmuebleRiesgo> p) { return (int) cs.stream().filter(c -> p.test(c.inmueble())).count(); }
    private static double promedio(List<Caso> cs, ToIntFunction<Caso> f) { return uno(cs.stream().mapToInt(f).average().orElse(0)); }
    static double uno(double v) { return Math.round(v * 10) / 10.0; }
}
