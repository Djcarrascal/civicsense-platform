"""ETL de CivicSense: limpia, valida y exporta la muestra con trazabilidad.

Cada corrección deja una bandera; ningún valor desconocido se convierte en un
valor favorable. Si una validación falla, no se exporta nada.

Uso: python etl_pyspark.py [--entrada data/raw] [--salida data/processed]
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
from datetime import datetime, timezone
from pathlib import Path

from pyspark.sql import DataFrame, SparkSession, Window
from pyspark.sql import functions as F

TABLAS = ["inmuebles", "hogares", "eventos_historicos", "estaciones_lluvia", "lluvia_horaria_sep2026", "costos_referencia"]
LLAVES = {"inmuebles": ["id_inmueble"], "hogares": ["id_hogar"], "eventos_historicos": ["id_evento"],
          "estaciones_lluvia": ["id_estacion"], "lluvia_horaria_sep2026": ["id_estacion", "fecha_hora"],
          "costos_referencia": ["codigo"]}
# Rango geográfico del área metropolitana de Barranquilla.
LAT, LON = (10.85, 11.10), (-74.95, -74.70)


def limpiar_inmuebles(df: DataFrame) -> DataFrame:
    df = df.dropDuplicates(["id_inmueble"])

    invertida = (F.col("latitud") < 0) & (F.col("longitud") > 0)
    df = (df.withColumn("coord_corregida", invertida)
          .withColumn("_lat", F.when(invertida, F.col("longitud")).otherwise(F.col("latitud")))
          .withColumn("_lon", F.when(invertida, F.col("latitud")).otherwise(F.col("longitud")))
          .drop("latitud", "longitud").withColumnRenamed("_lat", "latitud").withColumnRenamed("_lon", "longitud"))

    # La forma canónica sale de los propios datos: la variante no mayúscula del mismo nombre.
    canon = (df.filter(F.col("barrio") != F.upper("barrio"))
             .groupBy(F.upper("barrio").alias("_clave")).agg(F.first("barrio").alias("_canon")))
    df = df.withColumn("_clave", F.upper("barrio")).join(canon, "_clave", "left")
    df = (df.withColumn("barrio_normalizado", F.col("_canon").isNotNull() & (F.col("barrio") != F.col("_canon")))
          .withColumn("barrio", F.coalesce("_canon", "barrio")).drop("_clave", "_canon"))

    for campo in ("estado_estructural", "material_predominante"):
        bandera = "estado_estructural_faltante" if campo == "estado_estructural" else "material_predominante_faltante"
        df = df.withColumn(bandera, F.col(campo).isNull()).fillna({campo: "Sin dato"})

    return (df.withColumn("es_construccion_nueva_2026", F.col("anio_construccion") == 2026)
            .withColumn("sin_visita_tecnica", F.col("fecha_ultima_visita").isNull())
            .orderBy("id_inmueble"))


def validar(t: dict[str, DataFrame]) -> dict[str, bool]:
    inm, hog, llu = t["inmuebles"], t["hogares"], t["lluvia_horaria_sep2026"]
    suma = hog.groupBy("id_inmueble").agg(F.count("*").alias("h"), F.sum("personas").alias("p"))
    cruce = inm.join(suma, "id_inmueble", "left").fillna({"h": 0, "p": 0})
    vacio = lambda df: df.isEmpty()  # noqa: E731
    return {
        "llaves_primarias_unicas": all(vacio(t[n].groupBy(*k).count().filter("count > 1")) for n, k in LLAVES.items()),
        "integridad_hogares_inmuebles": vacio(hog.join(inm, "id_inmueble", "left_anti")),
        "integridad_lluvia_estaciones": vacio(llu.join(t["estaciones_lluvia"], "id_estacion", "left_anti")),
        "coordenadas_en_rango": vacio(inm.filter(~(F.col("latitud").between(*LAT) & F.col("longitud").between(*LON)))),
        "barrios_normalizados": vacio(inm.filter(F.col("barrio") == F.upper("barrio"))),
        "sin_nulos_en_estado_y_material": vacio(inm.filter(F.col("estado_estructural").isNull() | F.col("material_predominante").isNull())),
        "conteos_hogares_por_inmueble": vacio(cruce.filter((F.col("h") != F.col("num_hogares")) | (F.col("p") != F.col("num_personas")))),
        "sin_hogar_solo_comercial": vacio(inm.filter((F.col("num_hogares") == 0) & (F.col("uso") != "Comercial"))),
        "lluvia_sin_negativos": vacio(llu.filter("lluvia_mm < 0")),
        "conteos_internos_hogares": vacio(hog.filter(
            "personas < 1 OR menores_5 + adultos_mayores > personas OR personas_discapacidad > personas")),
    }


def validar_geojson(gj: dict, zonas: set[str]) -> None:
    ids = set()
    for f in gj["features"]:
        ids.add(f["properties"]["id_zona"])
        if f["geometry"]["type"] == "Polygon":
            for anillo in f["geometry"]["coordinates"]:
                if len(anillo) < 4 or anillo[0] != anillo[-1]:
                    raise ValueError(f"Anillo mal formado en {f['properties']['id_zona']}")
    if zonas - ids:
        raise ValueError(f"Inmuebles con zona sin geometría: {sorted(zonas - ids)}")


def escribir_csv(df: DataFrame, destino: Path) -> None:
    tmp = destino.with_suffix(".tmp")
    df.coalesce(1).write.mode("overwrite").option("header", True).option("timestampFormat", "yyyy-MM-dd HH:mm").csv(str(tmp))
    next(tmp.glob("part-*.csv")).replace(destino)
    shutil.rmtree(tmp)


def ejecutar(entrada: Path, salida: Path) -> dict:
    spark = (SparkSession.builder.master("local[2]").appName("civicsense-etl")
             .config("spark.sql.shuffle.partitions", "4").config("spark.ui.enabled", "false")
             .config("spark.sql.session.timeZone", "America/Bogota").getOrCreate())
    spark.sparkContext.setLogLevel("ERROR")
    crudas = {n: spark.read.option("header", True).option("inferSchema", True).csv(str(entrada / f"{n}.csv")) for n in TABLAS}
    limpias = {n: df.dropDuplicates(LLAVES[n]).orderBy(*LLAVES[n]) for n, df in crudas.items() if n != "inmuebles"}
    limpias["inmuebles"] = limpiar_inmuebles(crudas["inmuebles"])
    limpias = {n: limpias[n].cache() for n in TABLAS}

    geojson = json.loads((entrada / "zonas_amenaza.geojson").read_text(encoding="utf-8"))
    validar_geojson(geojson, {r[0] for r in limpias["inmuebles"].select("id_zona").distinct().collect()})
    validaciones = validar(limpias)
    inm = limpias["inmuebles"]
    cuenta = lambda cond: inm.filter(cond).count()  # noqa: E731
    reporte = {
        "generado_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "origen_datos": "sintetico",
        "tablas": {n: {"filas_antes": (a := crudas[n].count()), "filas_despues": (d := limpias[n].count()), "duplicados_eliminados": a - d} for n in TABLAS},
        "limpieza_inmuebles": {
            "coordenadas_invertidas_corregidas": cuenta("coord_corregida"),
            "barrios_normalizados": cuenta("barrio_normalizado"),
            "estado_estructural_sin_dato": cuenta("estado_estructural_faltante"),
            "material_predominante_sin_dato": cuenta("material_predominante_faltante"),
            "informales_sin_codigo_predial_preservados": cuenta("codigo_predial IS NULL"),
            "construcciones_nuevas_2026": cuenta("es_construccion_nueva_2026"),
            "sin_visita_tecnica": cuenta("sin_visita_tecnica"),
        },
        "validaciones": validaciones,
    }
    fallidas = [k for k, ok in validaciones.items() if not ok]
    if fallidas:
        spark.stop()
        raise ValueError(f"Validaciones fallidas, no se exporta: {fallidas}")

    salida.mkdir(parents=True, exist_ok=True)
    for n, df in limpias.items():
        escribir_csv(df, salida / f"{n}.csv")
    (salida / "zonas_amenaza.geojson").write_text(json.dumps(geojson, ensure_ascii=False), encoding="utf-8")
    (salida / "reporte_calidad.json").write_text(json.dumps(reporte, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (salida / "reporte_calidad.md").write_text(a_markdown(reporte), encoding="utf-8")
    spark.stop()
    return reporte


def a_markdown(r: dict) -> str:
    lineas = ["# Reporte de calidad", "", f"Generado: {r['generado_utc']} · Origen: **{r['origen_datos']}**", "",
              "| Tabla | Antes | Después | Duplicados |", "|---|---:|---:|---:|"]
    lineas += [f"| {n} | {t['filas_antes']} | {t['filas_despues']} | {t['duplicados_eliminados']} |" for n, t in r["tablas"].items()]
    lineas += ["", "## Limpieza de inmuebles", ""] + [f"- {k.replace('_', ' ')}: {v}" for k, v in r["limpieza_inmuebles"].items()]
    lineas += ["", "## Validaciones", ""] + [f"- [{'x' if ok else ' '}] {k.replace('_', ' ')}" for k, ok in r["validaciones"].items()]
    return "\n".join(lineas) + "\n"


if __name__ == "__main__":
    aqui = Path(__file__).parent
    ap = argparse.ArgumentParser()
    ap.add_argument("--entrada", type=Path, default=aqui / "data" / "raw")
    ap.add_argument("--salida", type=Path, default=aqui / "data" / "processed")
    a = ap.parse_args()
    try:
        print(json.dumps(ejecutar(a.entrada, a.salida), ensure_ascii=False, indent=2))
    except ValueError as e:
        sys.exit(str(e))
