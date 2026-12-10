package co.civicsense.datos;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;

/** Una base completa ya limpia por el ETL: sus seis tablas, las zonas y el reporte de calidad. */
record PaqueteDatos(Map<String, byte[]> archivos) {
    static final List<String> TABLAS = List.of("inmuebles", "hogares", "eventos_historicos", "estaciones_lluvia",
            "lluvia_horaria_sep2026", "costos_referencia");
    static final String ZONAS = "zonas_amenaza.geojson", REPORTE = "reporte_calidad.json";

    PaqueteDatos {
        for (String n : nombres()) if (!archivos.containsKey(n)) throw new IllegalStateException("Falta " + n + " en los datos limpios");
    }

    static List<String> nombres() { return Stream.concat(TABLAS.stream().map(t -> t + ".csv"), Stream.of(ZONAS, REPORTE)).toList(); }

    static PaqueteDatos deCarpeta(Path dir) {
        Map<String, byte[]> m = new LinkedHashMap<>();
        try {
            for (String n : nombres()) m.put(n, Files.readAllBytes(dir.resolve(n)));
        } catch (IOException e) {
            throw new UncheckedIOException("Faltan datos procesados en " + dir.toAbsolutePath() + "; ejecuta el ETL", e);
        }
        return new PaqueteDatos(m);
    }

    static PaqueteDatos deZip(byte[] zip) {
        Map<String, byte[]> m = new LinkedHashMap<>();
        try (ZipInputStream z = new ZipInputStream(new ByteArrayInputStream(zip))) {
            for (ZipEntry e; (e = z.getNextEntry()) != null; ) if (nombres().contains(e.getName())) m.put(e.getName(), z.readAllBytes());
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        return new PaqueteDatos(m);
    }

    static byte[] zip(Map<String, byte[]> contenido) {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        try (ZipOutputStream z = new ZipOutputStream(b)) {
            for (var e : contenido.entrySet()) {
                z.putNextEntry(new ZipEntry(e.getKey()));
                z.write(e.getValue());
                z.closeEntry();
            }
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        return b.toByteArray();
    }

    String texto(String nombre) { return new String(archivos.get(nombre), StandardCharsets.UTF_8); }
}
