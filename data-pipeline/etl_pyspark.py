"""ETL de CivicSense: limpia, valida y exporta la muestra con trazabilidad.

Cada corrección deja una bandera; ningún valor desconocido se convierte en un
valor favorable. Si una validación falla, no se exporta nada.

Uso: python etl_pyspark.py [--entrada data/raw] [--salida data/processed]
"""

from __future__ import annotations

import argparse
import json
import math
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
# Esquema interno: solo estas columnas salen del ETL. El resto (dirección, avalúo, teléfono,
# sexo y edad del jefe de hogar) se descarta porque el sistema no lo necesita (Ley 1581).
COLUMNAS = {
    "inmuebles": {"id_inmueble": "string", "codigo_predial": "string", "barrio": "string", "localidad": "string", "latitud": "double",
                  "longitud": "double", "id_zona": "string", "tipo_amenaza": "string", "nivel_amenaza": "string", "distancia_cauce_m": "double",
                  "distancia_vegetacion_m": "double", "pendiente_pct": "double", "uso": "string", "ocupacion": "string",
                  "material_predominante": "string", "estado_estructural": "string", "anio_construccion": "int", "pisos": "int",
                  "alcantarillado": "boolean", "muro_contencion": "boolean", "eventos_previos": "int", "fecha_ultima_visita": "date",
                  "num_hogares": "int", "num_personas": "int"},
    "hogares": {"id_hogar": "string", "id_inmueble": "string", "personas": "int", "menores_5": "int", "adultos_mayores": "int",
                "personas_discapacidad": "int", "grupo_sisben": "string", "tenencia": "string", "canal_contacto": "string",
                "acepta_notificaciones": "boolean"},
    "eventos_historicos": {"id_evento": "string", "fecha": "date", "id_zona": "string", "tipo_amenaza": "string", "latitud": "double",
                           "longitud": "double", "lluvia_mm_24h": "double", "viviendas_afectadas": "int", "personas_afectadas": "int"},
    "estaciones_lluvia": {"id_estacion": "string", "nombre": "string", "latitud": "double", "longitud": "double", "zonas_cubiertas": "string"},
    "lluvia_horaria_sep2026": {"id_estacion": "string", "fecha_hora": "timestamp", "lluvia_mm": "double"},
    "costos_referencia": {"codigo": "string", "descripcion": "string", "unidad": "string", "costo_cop": "bigint"},
}
# Nombres del sample oficial del reto -> nombres internos.
ALIAS = {
    "inmuebles": {"pendiente_terreno_pct": "pendiente_pct", "tipo_ocupacion": "ocupacion", "num_pisos": "pisos",
                  "anio_construccion_aprox": "anio_construccion", "tiene_alcantarillado": "alcantarillado",
                  "tiene_muro_contencion": "muro_contencion"},
    "hogares": {"num_personas": "personas", "canal_contacto_preferido": "canal_contacto"},
    "costos_referencia": {"intervencion": "descripcion", "costo_referencia_cop": "costo_cop"},
}
OPCIONALES = {"zonas_cubiertas"}
# Sin estos campos no se puede ubicar ni evaluar un registro.
OBLIGATORIAS = {
    "inmuebles": ["id_inmueble", "barrio", "localidad", "latitud", "longitud", "id_zona", "tipo_amenaza", "nivel_amenaza", "uso",
                  "ocupacion", "eventos_previos", "num_hogares", "num_personas"],
    "hogares": list(COLUMNAS["hogares"]),
    "eventos_historicos": ["id_evento", "fecha", "id_zona", "tipo_amenaza", "latitud", "longitud"],
    "estaciones_lluvia": ["id_estacion", "nombre", "latitud", "longitud"],
    "lluvia_horaria_sep2026": list(COLUMNAS["lluvia_horaria_sep2026"]),
    "costos_referencia": list(COLUMNAS["costos_referencia"]),
}
# Únicos valores que el motor de riesgo sabe puntuar. Un valor nuevo se reporta: no se adivina su riesgo.
AMENAZAS = ["inundacion", "deslizamiento", "incendio_forestal"]
CATEGORIAS = {
    "inmuebles": {"tipo_amenaza": AMENAZAS, "nivel_amenaza": ["alta", "media", "baja"], "estado_estructural": ["Bueno", "Regular", "Malo", "Sin dato"],
                  "material_predominante": ["Concreto", "Bloque/concreto", "Ladrillo", "Mixto", "Madera", "Bahareque", "Material recuperado",
                                            "Materiales recuperados", "Sin dato"]},
    "eventos_historicos": {"tipo_amenaza": AMENAZAS},
}
# Marcas que deja una limpieza previa: se conservan para no perder la trazabilidad.
MARCAS_PREVIAS = ["coord_corregida", "barrio_normalizado"]

# El sample oficial cotiza por metro, hectárea o vivienda. Para costear por inmueble hay que suponer
# cuánta obra le corresponde a cada uno. SUPUESTOS DEL EQUIPO, por validar con ingeniería.
COSTO_POR_INMUEBLE = {
    "MEJORAMIENTO_VIVIENDA": [("Mejoramiento estructural de vivienda", 1)],
    "REUBICACION": [("Reubicación de vivienda (VIP/VIS)", 1)],
    "VISITA_TECNICA": [("Visita técnica de evaluación", 1)],
    "OBRA_LADERA": [("Muro de contención en ladera", 6), ("Drenaje y manejo de aguas en ladera", 6)],
    "OBRA_INUNDACION": [("Obra de control de inundaciones (canalización de cauce)", 2), ("Limpieza y mantenimiento de cauce", 20)],
    "OBRA_CORTAFUEGO": [("Franja cortafuego y limpieza de vegetación", 0.02)],
}

# Rango geográfico del área metropolitana de Barranquilla.
LAT, LON = (10.85, 11.10), (-74.95, -74.70)


class ErrorDatos(ValueError):
    """Los datos no se pueden publicar. `problemas` los explica para quien subió el archivo."""

    def __init__(self, mensaje: str, problemas: list[str] | None = None):
        super().__init__(mensaje)
        self.problemas = problemas or [mensaje]


def leer_tabla(spark: SparkSession, ruta: Path, tabla: str) -> tuple[DataFrame, int]:
    """Lee como texto, unifica nombres de columna y convierte tipos. Un valor ilegible detiene el proceso."""
    cruda = spark.read.option("header", True).option("encoding", "UTF-8").option("escape", '"').csv(str(ruta))
    n = cruda.count()
    df = cruda.select([F.trim(F.col(f"`{c}`")).alias(c.strip().lstrip("\ufeff").lower()) for c in cruda.columns])
    for origen, destino in ALIAS.get(tabla, {}).items():
        if origen in df.columns and destino not in df.columns:
            df = df.withColumnRenamed(origen, destino)
    if tabla == "costos_referencia" and "codigo" not in df.columns:
        df = costos_por_inmueble(spark, df)
    if tabla == "eventos_historicos" and "tipo_amenaza" not in df.columns:
        # tipo_evento es más fino que la amenaza; el prefijo de la zona la identifica sin ambigüedad.
        df = df.withColumn("tipo_amenaza", F.when(F.col("id_zona").startswith("ZI"), "inundacion")
                           .when(F.col("id_zona").startswith("ZD"), "deslizamiento").when(F.col("id_zona").startswith("ZF"), "incendio_forestal"))
    faltan = [c for c in COLUMNAS[tabla] if c not in df.columns and c not in OPCIONALES]
    if faltan:
        raise ErrorDatos(f"{tabla}: faltan las columnas {', '.join(faltan)}")
    tipadas, ilegibles = [], []
    for c, tipo in COLUMNAS[tabla].items():
        if c not in df.columns:
            continue
        texto = F.when(F.col(c) != "", F.col(c))
        valor = texto if tipo == "string" else (texto.try_cast("double").try_cast(tipo) if tipo in ("int", "bigint") else texto.try_cast(tipo))
        tipadas.append(valor.alias(c))
        ilegibles.append(F.sum((texto.isNotNull() & valor.isNull()).cast("int")).alias(c))
    malas = {c: v for c, v in df.agg(*ilegibles).first().asDict().items() if v}
    if malas:
        problemas = []
        for c, v in malas.items():
            tipo = COLUMNAS[tabla][c]
            valor = F.col(c).try_cast("double").try_cast(tipo) if tipo in ("int", "bigint") else F.col(c).try_cast(tipo)
            ejemplos = [f[0] for f in df.filter((F.col(c) != "") & valor.isNull()).select(c).distinct().limit(3).collect()]
            problemas.append(f"{tabla}: valores de {c} que no se pueden interpretar: {v}. Ejemplos: {', '.join(ejemplos)}")
        raise ErrorDatos(f"{tabla}: valores que no se pueden interpretar {malas}", problemas)
    marcas = [F.col(m).try_cast("boolean").alias(f"_previa_{m}") for m in MARCAS_PREVIAS if tabla == "inmuebles" and m in df.columns]
    tipada = df.select(*tipadas, *marcas)
    revisar_contenido(tipada, tabla)
    return tipada, n


def revisar_contenido(df: DataFrame, tabla: str) -> None:
    problemas = []
    vacios = df.agg(*[F.sum(F.col(c).isNull().cast("int")).alias(c) for c in OBLIGATORIAS[tabla]]).first().asDict()
    for c, v in vacios.items():
        if v:
            problemas.append(f"{tabla}: registros sin {c}, que es obligatorio: {v}")
    for c, validos in CATEGORIAS.get(tabla, {}).items():
        raros = df.filter(~F.col(c).isin(validos)).groupBy(c).count().orderBy(F.desc("count"), c).limit(5).collect()
        if raros:
            problemas.append(f"{tabla}: {c} trae valores que no reconocemos: {', '.join(f'{f[0]} ({f[1]})' for f in raros)}. Se aceptan: {', '.join(validos)}")
    if tabla == "costos_referencia":
        faltan = set(COSTO_POR_INMUEBLE) - {f[0] for f in df.select("codigo").collect()}
        if faltan:
            problemas.append(f"{tabla}: faltan los costos {', '.join(sorted(faltan))}")
    if problemas:
        raise ErrorDatos("; ".join(problemas), problemas)


def costos_por_inmueble(spark: SparkSession, df: DataFrame) -> DataFrame:
    tarifa = {f["descripcion"]: float(f["costo_cop"]) for f in df.collect()}
    usadas = {d for partes in COSTO_POR_INMUEBLE.values() for d, _ in partes}
    if usadas - set(tarifa):
        raise ErrorDatos(f"costos_referencia: faltan las intervenciones {', '.join(sorted(usadas - set(tarifa)))}")
    filas = [(cod, " + ".join(f"{d} × {c}" for d, c in partes), "inmueble", str(round(sum(tarifa[d] * c for d, c in partes))))
             for cod, partes in COSTO_POR_INMUEBLE.items()]
    return spark.createDataFrame(filas, "codigo string, descripcion string, unidad string, costo_cop string")


def adaptar_geojson(gj: dict) -> dict:
    """Unifica los atributos del GeoJSON oficial con los internos, sin tocar las geometrías."""
    features = []
    for f in gj["features"]:
        p = f["properties"]
        features.append({"type": "Feature", "geometry": f["geometry"], "properties": {
            "id_zona": p["id_zona"], "nombre": p.get("nombre") or p.get("nombre_zona") or p["id_zona"], "tipo_amenaza": p["tipo_amenaza"],
            "localidad": (p.get("localidad") or "").removeprefix("Localidad "), "fuente": p.get("fuente") or "desconocida",
            "elemento": "poligono" if p["elemento"] == "zona" else p["elemento"], "nivel_amenaza": p.get("nivel_amenaza"),
            "umbral_lluvia_mm_h": p.get("umbral_lluvia_mm_h")}})
    return {"type": "FeatureCollection", "features": features}


def zonas_provisionales(inm: DataFrame) -> dict:
    """Contorno aproximado de los inmuebles de cada zona, solo para dibujarla mientras falta el archivo oficial.

    No lleva nivel de amenaza ni umbral de lluvia: no se inventan y el motor no usa estos contornos.
    """
    zonas: dict[str, list] = {}
    for f in inm.select("id_zona", "tipo_amenaza", "localidad", "barrio", "longitud", "latitud").collect():
        zonas.setdefault(f["id_zona"], []).append(f)
    features = []
    for z, filas in sorted(zonas.items()):
        barrios = sorted({f["barrio"] for f in filas})
        nombre = " y ".join([", ".join(barrios[:-1]), barrios[-1]]) if len(barrios) > 1 else barrios[0]
        # Un círculo de ~40 m alrededor de cada punto deja margen y evita contornos degenerados.
        puntos = {(round(f["longitud"] + 0.00037 * math.cos(k * math.pi / 6), 6), round(f["latitud"] + 0.00036 * math.sin(k * math.pi / 6), 6))
                  for f in filas for k in range(12)}
        anillo = envolvente(sorted(puntos))
        features.append({"type": "Feature", "properties": {"id_zona": z, "nombre": nombre, "tipo_amenaza": filas[0]["tipo_amenaza"],
                         "localidad": filas[0]["localidad"], "fuente": "provisional", "elemento": "poligono", "nivel_amenaza": None,
                         "umbral_lluvia_mm_h": None}, "geometry": {"type": "Polygon", "coordinates": [[list(p) for p in [*anillo, anillo[0]]]]}})
    return {"type": "FeatureCollection", "features": features}


def envolvente(puntos: list[tuple[float, float]]) -> list[tuple[float, float]]:
    """Envolvente convexa antihoraria (cadena monótona de Andrew). Recibe los puntos ordenados."""
    def media(ps):
        h: list[tuple[float, float]] = []
        for p in ps:
            while len(h) > 1 and (h[-1][0] - h[-2][0]) * (p[1] - h[-2][1]) <= (h[-1][1] - h[-2][1]) * (p[0] - h[-2][0]):
                h.pop()
            h.append(p)
        return h[:-1]
    return media(puntos) + media(puntos[::-1])


def limpiar_inmuebles(df: DataFrame) -> DataFrame:
    df = df.dropDuplicates(["id_inmueble"]).withColumn("localidad", F.regexp_replace("localidad", "^Localidad ", ""))
    previa = lambda m: F.coalesce(F.col(f"_previa_{m}"), F.lit(False)) if f"_previa_{m}" in df.columns else F.lit(False)  # noqa: E731
    coord_previa, barrio_previo = previa("coord_corregida"), previa("barrio_normalizado")

    invertida = (F.col("latitud") < 0) & (F.col("longitud") > 0)
    df = (df.withColumn("coord_corregida", invertida | coord_previa)
          .withColumn("_lat", F.when(invertida, F.col("longitud")).otherwise(F.col("latitud")))
          .withColumn("_lon", F.when(invertida, F.col("latitud")).otherwise(F.col("longitud")))
          .drop("latitud", "longitud").withColumnRenamed("_lat", "latitud").withColumnRenamed("_lon", "longitud"))

    # La forma canónica sale de los propios datos: la variante no mayúscula del mismo nombre, con tildes si las hay.
    # Si todo el archivo viene en mayúsculas no hay variante y se usa mayúscula inicial.
    clave = F.translate(F.upper("barrio"), "ÁÉÍÓÚ", "AEIOU")
    canon = (df.filter(F.col("barrio") != F.upper("barrio"))
             .groupBy(clave.alias("_clave")).agg(F.max("barrio").alias("_canon")))
    inicial = F.initcap("barrio")
    for palabra in ("De", "Del", "La", "Las", "Los", "El", "Y"):
        inicial = F.regexp_replace(inicial, f"(?<= ){palabra}(?= )", palabra.lower())
    df = (df.withColumn("_clave", clave).join(canon, "_clave", "left")
          .withColumn("_canon", F.coalesce("_canon", F.when(F.col("barrio") == F.upper("barrio"), inicial))))
    df = (df.withColumn("barrio_normalizado", (F.col("_canon").isNotNull() & (F.col("barrio") != F.col("_canon"))) | barrio_previo)
          .withColumn("barrio", F.coalesce("_canon", "barrio")).drop("_clave", "_canon"))

    for campo in ("estado_estructural", "material_predominante"):
        bandera = "estado_estructural_faltante" if campo == "estado_estructural" else "material_predominante_faltante"
        df = df.withColumn(bandera, F.col(campo).isNull() | (F.col(campo) == "Sin dato")).fillna({campo: "Sin dato"})

    return (df.withColumn("es_construccion_nueva_2026", F.coalesce(F.col("anio_construccion") == 2026, F.lit(False)))
            .withColumn("sin_visita_tecnica", F.col("fecha_ultima_visita").isNull())
            .drop(*[f"_previa_{m}" for m in MARCAS_PREVIAS])
            .orderBy("id_inmueble"))


def incumplimientos(t: dict[str, DataFrame]) -> dict[str, tuple[str, list[DataFrame]]]:
    """Cada validación con su explicación y los registros que la incumplen (primera columna: identificador)."""
    inm, hog, llu = t["inmuebles"], t["hogares"], t["lluvia_horaria_sep2026"]
    suma = hog.groupBy("id_inmueble").agg(F.count("*").alias("h"), F.sum("personas").alias("p"))
    cruce = inm.join(suma, "id_inmueble", "left").fillna({"h": 0, "p": 0})
    return {
        "llaves_primarias_unicas": ("identificadores repetidos", [t[n].groupBy(*k).count().filter("count > 1") for n, k in LLAVES.items()]),
        "integridad_hogares_inmuebles": ("hogares que pertenecen a un inmueble que no está en la base",
                                         [hog.join(inm, "id_inmueble", "left_anti").select("id_hogar")]),
        "integridad_lluvia_estaciones": ("estaciones con lluvia que no están en la lista de estaciones",
                                         [llu.join(t["estaciones_lluvia"], "id_estacion", "left_anti").select("id_estacion").distinct()]),
        "coordenadas_en_rango": ("inmuebles ubicados fuera de Barranquilla y su área metropolitana",
                                 [inm.filter(~(F.col("latitud").between(*LAT) & F.col("longitud").between(*LON)))]),
        "barrios_normalizados": ("barrios escritos en mayúscula sostenida", [inm.filter(F.col("barrio") == F.upper("barrio"))]),
        "sin_nulos_en_estado_y_material": ("inmuebles sin estado o material y sin la marca de dato faltante",
                                           [inm.filter(F.col("estado_estructural").isNull() | F.col("material_predominante").isNull())]),
        "conteos_hogares_por_inmueble": ("inmuebles cuyo número de hogares o personas no coincide con la tabla de hogares",
                                         [cruce.filter((F.col("h") != F.col("num_hogares")) | (F.col("p") != F.col("num_personas"))).select("id_inmueble")]),
        "sin_hogar_solo_comercial": ("inmuebles sin hogares que no son de uso comercial",
                                     [inm.filter((F.col("num_hogares") == 0) & (F.col("uso") != "Comercial"))]),
        "lluvia_sin_negativos": ("registros con lluvia negativa", [llu.filter("lluvia_mm < 0")]),
        "conteos_internos_hogares": ("hogares con más niños, adultos mayores o personas con discapacidad que integrantes, o con conteos negativos", [hog.filter(
            "personas < 1 OR menores_5 + adultos_mayores > personas OR personas_discapacidad > personas "
            "OR least(menores_5, adultos_mayores, personas_discapacidad) < 0")]),
    }


def explicar(revision: dict[str, tuple[str, list[DataFrame]]], fallidas: list[str]) -> list[str]:
    problemas = []
    for k in fallidas:
        texto, malos = revision[k]
        total = sum(df.count() for df in malos)
        ejemplos = [str(f[0]) for df in malos for f in df.limit(5).collect()][:5]
        problemas.append(f"{texto[0].upper()}{texto[1:]}: {total}. Ejemplos: {', '.join(ejemplos)}")
    return problemas


def validar_geojson(gj: dict, zonas: set[str]) -> None:
    ids = set()
    for f in gj["features"]:
        ids.add(f["properties"]["id_zona"])
        if f["geometry"]["type"] == "Polygon":
            for anillo in f["geometry"]["coordinates"]:
                if len(anillo) < 4 or anillo[0] != anillo[-1]:
                    raise ErrorDatos(f"zonas_amenaza: un polígono de {f['properties']['id_zona']} no está cerrado")
    if zonas - ids:
        raise ErrorDatos(f"Hay inmuebles en zonas que no están en zonas_amenaza.geojson: {', '.join(sorted(zonas - ids))}")


def escribir_csv(df: DataFrame, destino: Path) -> None:
    tmp = destino.with_suffix(".tmp")
    df.coalesce(1).write.mode("overwrite").option("header", True).option("escape", '"').option("timestampFormat", "yyyy-MM-dd HH:mm").csv(str(tmp))
    next(tmp.glob("part-*.csv")).replace(destino)
    shutil.rmtree(tmp)


def abrir_spark() -> SparkSession:
    spark = (SparkSession.builder.master("local[2]").appName("civicsense-etl")
             .config("spark.sql.shuffle.partitions", "4").config("spark.ui.enabled", "false")
             .config("spark.sql.session.timeZone", "America/Bogota").getOrCreate())
    spark.sparkContext.setLogLevel("ERROR")
    return spark


def ejecutar(entrada: Path, salida: Path) -> dict:
    spark = abrir_spark()
    try:
        return procesar(spark, entrada, salida)
    finally:
        spark.stop()


def procesar(spark: SparkSession, entrada: Path, salida: Path, origen: str = "sintetico", conservadas: frozenset[str] = frozenset()) -> dict:
    """conservadas: tablas que vienen de la carga vigente y no de un archivo nuevo."""
    leidas = {n: leer_tabla(spark, entrada / f"{n}.csv", n) for n in TABLAS}
    crudas, filas_antes = {n: t[0] for n, t in leidas.items()}, {n: t[1] for n, t in leidas.items()}
    limpias = {n: df.dropDuplicates(LLAVES[n]).orderBy(*LLAVES[n]) for n, df in crudas.items() if n != "inmuebles"}
    limpias["inmuebles"] = limpiar_inmuebles(crudas["inmuebles"])
    limpias = {n: limpias[n].cache() for n in TABLAS}

    advertencias = []
    archivo_zonas = entrada / "zonas_amenaza.geojson"
    if archivo_zonas.exists():
        geojson = adaptar_geojson(json.loads(archivo_zonas.read_text(encoding="utf-8-sig")))
    else:
        geojson = zonas_provisionales(limpias["inmuebles"])
        advertencias.append("Falta zonas_amenaza.geojson: los contornos de las zonas son aproximados y no hay umbrales de lluvia ni cauces.")
    for n, df in crudas.items():
        distintos = df.distinct().groupBy(*LLAVES[n]).count().filter("count > 1").count()
        if distintos:
            advertencias.append(f"{n}: {distintos} identificadores se repiten con datos distintos; se conservó un solo registro de cada uno. Conviene revisarlos.")
    if "inmuebles" not in conservadas and any(c.startswith("_previa_") for c in crudas["inmuebles"].columns):
        advertencias.append("inmuebles.csv ya traía marcas de una limpieza anterior; se conservaron sus correcciones.")
    futuros = [f[0] for f in limpias["eventos_historicos"].filter(F.col("fecha") > F.current_date()).select("id_evento").collect()]
    if futuros:
        advertencias.append(f"Eventos con fecha futura, por verificar: {', '.join(futuros)}.")
    validar_geojson(geojson, {r[0] for r in limpias["inmuebles"].select("id_zona").distinct().collect()})
    revision = incumplimientos(limpias)
    validaciones = {k: all(df.isEmpty() for df in malos) for k, (_, malos) in revision.items()}
    inm = limpias["inmuebles"]
    cuenta = lambda cond: inm.filter(cond).count()  # noqa: E731
    reporte = {
        "generado_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "origen_datos": origen,
        "tablas": {n: {"filas_antes": filas_antes[n], "filas_despues": (d := limpias[n].count()), "duplicados_eliminados": crudas[n].count() - d} for n in TABLAS},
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
        "advertencias": advertencias,
    }
    fallidas = [k for k, ok in validaciones.items() if not ok]
    if fallidas:
        raise ErrorDatos(f"Validaciones fallidas, no se exporta: {fallidas}", explicar(revision, fallidas))

    salida.mkdir(parents=True, exist_ok=True)
    for n, df in limpias.items():
        escribir_csv(df, salida / f"{n}.csv")
    (salida / "zonas_amenaza.geojson").write_text(json.dumps(geojson, ensure_ascii=False), encoding="utf-8")
    (salida / "reporte_calidad.json").write_text(json.dumps(reporte, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (salida / "reporte_calidad.md").write_text(a_markdown(reporte), encoding="utf-8")
    return reporte


def a_markdown(r: dict) -> str:
    lineas = ["# Reporte de calidad", "", f"Generado: {r['generado_utc']} · Origen: **{r['origen_datos']}**", "",
              "| Tabla | Antes | Después | Duplicados |", "|---|---:|---:|---:|"]
    lineas += [f"| {n} | {t['filas_antes']} | {t['filas_despues']} | {t['duplicados_eliminados']} |" for n, t in r["tablas"].items()]
    lineas += ["", "## Limpieza de inmuebles", ""] + [f"- {k.replace('_', ' ')}: {v}" for k, v in r["limpieza_inmuebles"].items()]
    lineas += ["", "## Validaciones", ""] + [f"- [{'x' if ok else ' '}] {k.replace('_', ' ')}" for k, ok in r["validaciones"].items()]
    if r["advertencias"]:
        lineas += ["", "## Advertencias", ""] + [f"- {a}" for a in r["advertencias"]]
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
