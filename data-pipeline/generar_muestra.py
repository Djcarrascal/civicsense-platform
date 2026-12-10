"""Genera la muestra SINTÉTICA de CivicSense (solo biblioteca estándar).

Todo lo que produce es inventado: barrios, zonas, cauces, inmuebles, hogares,
eventos, lluvia y costos. Se ubica sobre Barranquilla para que el mapa sea
legible, pero no representa ningún mapa oficial de amenaza.

Siembra errores intencionales (duplicados, coordenadas invertidas, barrios en
mayúsculas, vacíos) para que el ETL tenga algo real que detectar y corregir.

Uso: python generar_muestra.py [--salida data/muestra_propia] [--semilla 2026]
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import random
from datetime import date, datetime, timedelta
from pathlib import Path

M_LAT = 110_600.0
M_LON = 111_320.0 * math.cos(math.radians(10.97))

N_INMUEBLES, N_HOGARES, N_PERSONAS = 910, 1220, 4560
N_INFORMALES, N_NUEVAS, N_SIN_VISITA, N_COMERCIALES = 380, 41, 290, 25
N_EVENTOS, HORAS_LLUVIA = 140, 720

# id, nombre, amenaza, localidad, barrios, (lon, lat), inmuebles, umbral mm/24h, rumbo del cauce
ZONAS = [
    ("ZI-01", "Arroyo Las Garzas", "inundacion", "Suroriente", ("Brisas del Caño", "Las Garzas"), (-74.7850, 10.9420), 78, 70, 65),
    ("ZI-02", "Caño Las Iguanas", "inundacion", "Suroriente", ("El Trupillo", "Puerto Iguana"), (-74.7810, 10.9620), 70, 70, 20),
    ("ZI-03", "Arroyo del Mercado", "inundacion", "Norte-Centro Histórico", ("Callejón Viejo", "La Barcaza"), (-74.7890, 10.9800), 62, 80, 50),
    ("ZI-04", "Arroyo Matarratón", "inundacion", "Suroccidente", ("Matarratón", "Nuevo Amanecer"), (-74.8230, 10.9440), 82, 60, 110),
    ("ZI-05", "Arroyo El Totumo", "inundacion", "Suroccidente", ("El Totumo", "Villa Ceiba"), (-74.8090, 10.9620), 70, 65, 80),
    ("ZI-06", "Arroyo Los Almendros", "inundacion", "Riomar", ("Los Almendros", "Altos del Roble"), (-74.8170, 11.0060), 52, 85, 40),
    ("ZI-07", "Caño La Marea", "inundacion", "Riomar", ("La Marea", "Playa Mangle"), (-74.8370, 11.0180), 51, 85, 75),
    ("ZD-01", "Ladera Loma Seca", "deslizamiento", "Suroccidente", ("Loma Seca", "El Filo"), (-74.8400, 10.9560), 80, 75, 0),
    ("ZD-02", "Ladera El Cardón", "deslizamiento", "Suroccidente", ("El Cardón", "Cuesta Blanca"), (-74.8450, 10.9700), 76, 75, 0),
    ("ZD-03", "Ladera Las Terrazas", "deslizamiento", "Suroccidente", ("Las Terrazas", "Vista al Río"), (-74.8290, 10.9740), 68, 80, 0),
    ("ZD-04", "Ladera Campo Arcilla", "deslizamiento", "Norte-Centro Histórico", ("Campo Arcilla", "El Barranco"), (-74.8360, 10.9880), 64, 80, 0),
    ("ZD-05", "Ladera La Greda", "deslizamiento", "Metropolitana", ("La Greda", "Siete Escalones"), (-74.8100, 10.9300), 57, 75, 0),
    ("ZF-01", "Matorral Loma Seca", "incendio_forestal", "Suroccidente", ("Loma Seca", "Monte Claro"), (-74.8425, 10.9582), 54, None, 0),
    ("ZF-02", "Cerro Trupial", "incendio_forestal", "Riomar", ("Cerro Trupial", "Altos del Roble"), (-74.8500, 11.0030), 46, None, 0),
]

# Precariedad urbana inventada por zona (0 consolidada, 1 muy precaria): da variedad al territorio sintético.
PRECARIEDAD = {"ZI-01": 0.45, "ZI-02": 0.75, "ZI-03": 0.30, "ZI-04": 0.95, "ZI-05": 0.55, "ZI-06": 0.05, "ZI-07": 0.10,
               "ZD-01": 0.95, "ZD-02": 0.85, "ZD-03": 0.50, "ZD-04": 0.30, "ZD-05": 0.70, "ZF-01": 0.50, "ZF-02": 0.05}

ESTACIONES = [
    ("EST-01", "Estación sintética Suroccidente", 10.9580, -74.8300),
    ("EST-02", "Estación sintética Suroriente", 10.9520, -74.7840),
    ("EST-03", "Estación sintética Centro", 10.9830, -74.8050),
    ("EST-04", "Estación sintética Riomar", 11.0110, -74.8330),
]

COSTOS = [
    ("MEJORAMIENTO_VIVIENDA", "Mejoramiento estructural de vivienda", "inmueble", 26_000_000),
    ("OBRA_INUNDACION", "Obra de drenaje y control de desbordamiento (prorrateo)", "inmueble", 15_000_000),
    ("OBRA_LADERA", "Contención y drenaje de ladera (prorrateo)", "inmueble", 19_000_000),
    ("OBRA_CORTAFUEGO", "Franja cortafuego y limpieza de cobertura (prorrateo)", "inmueble", 2_500_000),
    ("REUBICACION", "Reubicación de hogar", "hogar", 130_000_000),
    ("VISITA_TECNICA", "Visita técnica de evaluación", "inmueble", 320_000),
    ("CONTROL_OCUPACION", "Vigilancia y control de ocupación (anual)", "inmueble", 480_000),
    ("COMUNICACION", "Comunicación y preparación familiar", "hogar", 45_000),
]


# --------------------------------------------------------------- geometría
def a_lonlat(centro, x, y):
    return centro[0] + x / M_LON, centro[1] + y / M_LAT


def a_metros(centro, lon, lat):
    return (lon - centro[0]) * M_LON, (lat - centro[1]) * M_LAT


def dentro(p, anillo):
    x, y = p
    ok = False
    for (x1, y1), (x2, y2) in zip(anillo, anillo[1:]):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            ok = not ok
    return ok


def distancia_linea(p, linea):
    mejor = math.inf
    for (x1, y1), (x2, y2) in zip(linea, linea[1:]):
        dx, dy = x2 - x1, y2 - y1
        t = max(0.0, min(1.0, ((p[0] - x1) * dx + (p[1] - y1) * dy) / (dx * dx + dy * dy)))
        mejor = min(mejor, math.hypot(p[0] - x1 - t * dx, p[1] - y1 - t * dy))
    return mejor


def cauce(rng, rumbo):
    """Polilínea suave de ~1,1 km: función de una variable rotada, nunca se cruza."""
    f1, f2 = rng.uniform(0, 6.28), rng.uniform(0, 6.28)
    a = math.radians(rumbo)
    pts = []
    for i in range(23):
        u = -550 + i * 50
        v = 55 * math.sin(u / 210 + f1) + 18 * math.sin(u / 95 + f2)
        pts.append((u * math.cos(a) - v * math.sin(a), u * math.sin(a) + v * math.cos(a)))
    return pts


def franja(linea, ancho):
    izq, der = [], []
    for i, (x, y) in enumerate(linea):
        (x0, y0), (x1, y1) = linea[max(0, i - 1)], linea[min(len(linea) - 1, i + 1)]
        n = math.hypot(x1 - x0, y1 - y0)
        nx, ny = -(y1 - y0) / n, (x1 - x0) / n
        izq.append((x + nx * ancho, y + ny * ancho))
        der.append((x - nx * ancho, y - ny * ancho))
    anillo = izq + der[::-1]
    return anillo + [anillo[0]]


def mancha(rng, radio):
    """Polígono en estrella alrededor del centro: siempre simple."""
    fases = [rng.uniform(0, 6.28) for _ in range(3)]
    pts = []
    for i in range(36):
        t = 2 * math.pi * i / 36
        r = radio * (1 + 0.16 * math.sin(2 * t + fases[0]) + 0.10 * math.sin(3 * t + fases[1]) + 0.05 * math.sin(5 * t + fases[2]))
        pts.append((r * math.cos(t), r * math.sin(t)))
    return pts + [pts[0]]


def escalar(anillo, k):
    return [(x * k, y * k) for x, y in anillo]


# ------------------------------------------------------------------ tablas
def repartir(rng, total, n, minimo, maximo):
    """n enteros en [minimo, maximo] que suman exactamente total."""
    v = [minimo] * n
    resto = total - minimo * n
    while resto:
        i = rng.randrange(n)
        if v[i] < maximo:
            v[i] += 1
            resto -= 1
    return v


def generar(salida: Path, semilla: int) -> None:
    rng = random.Random(semilla)
    salida.mkdir(parents=True, exist_ok=True)
    features, geo = [], {}

    for zid, nombre, amenaza, localidad, _, centro, _, umbral, rumbo in ZONAS:
        if amenaza == "inundacion":
            linea = cauce(rng, rumbo)
            media, alta, fuera = franja(linea, 150), franja(linea, 60), franja(linea, 210)
        else:
            linea = None
            media = mancha(rng, 400 if amenaza == "deslizamiento" else 360)
            alta, fuera = escalar(media, 0.55), escalar(media, 1.2)
        geo[zid] = (linea, media, alta, fuera)
        base = {"id_zona": zid, "nombre": nombre, "tipo_amenaza": amenaza, "localidad": localidad,
                "umbral_lluvia_mm_h": umbral, "fuente": "sintetico"}
        for nivel, anillo in (("media", media), ("alta", alta)):
            ring = [[round(c, 6) for c in a_lonlat(centro, *p)] for p in anillo]
            ring[-1] = ring[0]
            features.append({"type": "Feature", "properties": {**base, "elemento": "poligono", "nivel_amenaza": nivel},
                             "geometry": {"type": "Polygon", "coordinates": [ring]}})
        if linea:
            features.append({"type": "Feature", "properties": {**base, "elemento": "cauce", "nivel_amenaza": None},
                             "geometry": {"type": "LineString", "coordinates": [[round(c, 6) for c in a_lonlat(centro, *p)] for p in linea]}})
    (salida / "zonas_amenaza.geojson").write_text(
        json.dumps({"type": "FeatureCollection", "features": features}, ensure_ascii=False), encoding="utf-8")

    # --- inmuebles: ubicación y sitio
    filas = []
    for zid, _, amenaza, localidad, barrios, centro, n, _, _ in ZONAS:
        linea, media, alta, fuera = geo[zid]
        for _ in range(n):
            k = PRECARIEDAD[zid]
            nivel = rng.choices(("alta", "media", "baja"), (0.10 + 0.50 * k, 0.45, 0.45 - 0.40 * k))[0]
            while True:
                p = (rng.uniform(-750, 750), rng.uniform(-750, 750))
                real = "alta" if dentro(p, alta) else "media" if dentro(p, media) else "baja" if dentro(p, fuera) else None
                if real == nivel and not (linea and distancia_linea(p, linea) < 8):
                    break
            lon, lat = a_lonlat(centro, *p)
            pendiente = {"deslizamiento": {"alta": (28, 48), "media": (16, 32), "baja": (8, 18)}}.get(
                amenaza, {"alta": (1, 6), "media": (1, 8), "baja": (2, 10)})[nivel]
            filas.append({
                "barrio": barrios[0] if p[0] < 0 else barrios[1], "localidad": localidad,
                "latitud": round(lat, 6), "longitud": round(lon, 6), "id_zona": zid, "tipo_amenaza": amenaza,
                "nivel_amenaza": nivel,
                "distancia_cauce_m": round(distancia_linea(p, linea)) if linea else "",
                "distancia_vegetacion_m": round({"alta": rng.uniform(2, 30), "media": rng.uniform(20, 80), "baja": rng.uniform(70, 160)}[nivel]) if amenaza == "incendio_forestal" else "",
                "pendiente_pct": round(rng.uniform(*pendiente), 1),
            })
    assert len(filas) == N_INMUEBLES
    rng.shuffle(filas)

    comerciales = set(rng.sample(range(N_INMUEBLES), N_COMERCIALES))
    candidatos = [i for i in range(N_INMUEBLES) if i not in comerciales]
    pesos = {"alta": 3, "media": 2, "baja": 1}
    informales = set(sorted(candidatos, key=lambda i: -rng.random() ** (1 / (pesos[filas[i]["nivel_amenaza"]] * (0.1 + PRECARIEDAD[filas[i]["id_zona"]]))))[:N_INFORMALES])
    nuevas = set(rng.sample(sorted(informales), N_NUEVAS))
    sin_visita = set(rng.sample(sorted(nuevas), 30))
    sin_visita |= set(rng.sample([i for i in range(N_INMUEBLES) if i not in nuevas], N_SIN_VISITA - 30))

    for i, f in enumerate(filas):
        informal, k = i in informales, PRECARIEDAD[f["id_zona"]]
        f["id_inmueble"] = f"CS-{i + 1:05d}"
        f["codigo_predial"] = "" if informal else f"SINT-{rng.randrange(10**9):09d}"
        f["uso"] = "Comercial" if i in comerciales else rng.choices(("Residencial", "Mixto"), (88, 12))[0]
        f["ocupacion"] = "Informal" if informal else "Formal"
        f["material_predominante"] = rng.choices(
            ("Concreto", "Ladrillo", "Madera", "Material recuperado"), (6, 40, 30 + 10 * k, 14 + 20 * k) if informal else (55 - 30 * k, 40, 2 + 14 * k, 4 * k))[0]
        f["estado_estructural"] = rng.choices(("Bueno", "Regular", "Malo"), (14, 46, 25 + 35 * k) if informal else (70 - 45 * k, 30 + 10 * k, 2 + 20 * k))[0]
        f["anio_construccion"] = 2026 if i in nuevas else rng.randint(1996 if informal else 1968, 2025)
        f["pisos"] = 1 if informal else rng.choices((1, 2, 3), (60, 32, 8))[0]
        f["alcantarillado"] = str(rng.random() < (0.45 if informal else 0.95)).lower()
        f["muro_contencion"] = str(rng.random() < 0.18).lower() if f["tipo_amenaza"] == "deslizamiento" else ""
        f["eventos_previos"] = 0 if i in nuevas else rng.choices((0, 1, 2, 3, 4), {"alta": (30, 30, 20, 13, 7), "media": (60, 25, 10, 4, 1), "baja": (88, 10, 2, 0, 0)}[f["nivel_amenaza"]])[0]
        f["fecha_ultima_visita"] = "" if i in sin_visita else str(date(2022, 1, 1) + timedelta(days=rng.randrange(1650)) if i not in nuevas else date(2026, 3, 1) + timedelta(days=rng.randrange(180)))

    # --- hogares (sin nombres, documentos ni teléfonos)
    por_inmueble = repartir(rng, N_HOGARES, len(candidatos), 1, 4)
    asignacion = [i for i, n in zip(candidatos, por_inmueble) for _ in range(n)]
    tamanos = repartir(rng, N_PERSONAS, N_HOGARES, 1, 9)
    hogares = []
    for k, (i, n) in enumerate(zip(asignacion, tamanos)):
        informal = i in informales
        resto = n - 1
        menores = min(resto, rng.choices((0, 1, 2, 3), (48, 32, 15, 5))[0])
        mayores = min(n - menores, rng.choices((0, 1, 2), (72, 21, 7))[0])
        hogares.append({
            "id_hogar": f"HS-{k + 1:05d}", "id_inmueble": filas[i]["id_inmueble"], "personas": n, "menores_5": menores,
            "adultos_mayores": mayores, "personas_discapacidad": int(rng.random() < 0.07),
            "grupo_sisben": rng.choices(("A", "B", "C", "D", "Sin encuesta"), (46, 36, 10, 1, 7) if informal else (18, 40, 30, 9, 3))[0],
            "tenencia": rng.choices(("Posesión sin título", "Arriendo", "Cedida"), (72, 20, 8))[0] if informal else rng.choices(("Propia", "Arriendo", "Cedida"), (58, 35, 7))[0],
            "canal_contacto": rng.choice(("WhatsApp", "SMS", "Llamada", "Visita")),
            "acepta_notificaciones": str(rng.random() < 0.8).lower(),
        })
    for f in filas:
        propios = [h for h in hogares if h["id_inmueble"] == f["id_inmueble"]]
        f["num_hogares"], f["num_personas"] = len(propios), sum(h["personas"] for h in propios)

    # --- errores intencionales
    ids = rng.sample(range(N_INMUEBLES), 3 + 6 + 22 + 15)
    for i in ids[:3]:
        filas[i]["latitud"], filas[i]["longitud"] = filas[i]["longitud"], filas[i]["latitud"]
    for i in ids[3:9]:
        filas[i]["barrio"] = filas[i]["barrio"].upper()
    for i in ids[9:31]:
        filas[i]["estado_estructural"] = ""
    for i in ids[31:46]:
        filas[i]["material_predominante"] = ""
    crudas = filas + [dict(filas[i]) for i in rng.sample(range(N_INMUEBLES), 5)]

    columnas = ["id_inmueble", "codigo_predial", "barrio", "localidad", "latitud", "longitud", "id_zona", "tipo_amenaza",
                "nivel_amenaza", "distancia_cauce_m", "distancia_vegetacion_m", "pendiente_pct", "uso", "ocupacion",
                "material_predominante", "estado_estructural", "anio_construccion", "pisos", "alcantarillado",
                "muro_contencion", "eventos_previos", "fecha_ultima_visita", "num_hogares", "num_personas"]
    escribir(salida / "inmuebles.csv", columnas, crudas)
    escribir(salida / "hogares.csv", list(hogares[0]), hogares)

    # --- eventos, estaciones, lluvia, costos
    eventos = []
    for k in range(N_EVENTOS):
        z = rng.choice(ZONAS)
        fecha = date(2015, 1, 1) + timedelta(days=rng.randrange(4200))
        humedo = z[2] != "incendio_forestal"
        fecha = fecha.replace(month=rng.choice((5, 6, 9, 10, 11) if humedo else (1, 2, 3)), day=min(fecha.day, 28))
        lon, lat = a_lonlat(z[5], rng.uniform(-220, 220), rng.uniform(-220, 220))
        viviendas = rng.randint(1, 14)
        eventos.append({"id_evento": f"EV-{k + 1:04d}", "fecha": str(fecha), "id_zona": z[0], "tipo_amenaza": z[2],
                        "latitud": round(lat, 6), "longitud": round(lon, 6),
                        "lluvia_mm_24h": round(rng.uniform(45, 135), 1) if humedo else 0.0,
                        "viviendas_afectadas": viviendas, "personas_afectadas": viviendas * rng.randint(2, 5)})
    escribir(salida / "eventos_historicos.csv", list(eventos[0]), eventos)
    escribir(salida / "estaciones_lluvia.csv", ["id_estacion", "nombre", "latitud", "longitud"],
             [dict(zip(("id_estacion", "nombre", "latitud", "longitud"), e)) for e in ESTACIONES])
    lluvia = []
    for e, *_ in ESTACIONES:
        tormentas = {rng.randrange(HORAS_LLUVIA - 8): rng.uniform(5, 24) for _ in range(9)}
        serie = [0.0] * HORAS_LLUVIA
        for inicio, pico in tormentas.items():
            for h in range(rng.randint(3, 7)):
                serie[inicio + h] += max(0.0, pico * math.exp(-((h - 2) ** 2) / 3) * rng.uniform(0.7, 1.2))
        for h, mm in enumerate(serie):
            lluvia.append({"id_estacion": e, "fecha_hora": (datetime(2026, 9, 1) + timedelta(hours=h)).strftime("%Y-%m-%d %H:%M"), "lluvia_mm": round(mm, 1)})
    escribir(salida / "lluvia_horaria_sep2026.csv", ["id_estacion", "fecha_hora", "lluvia_mm"], lluvia)
    escribir(salida / "costos_referencia.csv", ["codigo", "descripcion", "unidad", "costo_cop"],
             [dict(zip(("codigo", "descripcion", "unidad", "costo_cop"), c)) for c in COSTOS])
    print(f"Muestra sintética escrita en {salida} ({len(crudas)} filas de inmuebles, {len(hogares)} hogares)")


def escribir(ruta: Path, columnas, filas) -> None:
    with ruta.open("w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=columnas)
        w.writeheader()
        w.writerows(filas)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--salida", type=Path, default=Path(__file__).parent / "data" / "muestra_propia")
    ap.add_argument("--semilla", type=int, default=2026)
    a = ap.parse_args()
    generar(a.salida, a.semilla)
