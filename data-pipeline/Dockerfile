# Servicio interno de limpieza: el mismo ETL de PySpark, llamado por el backend.
FROM python:3.12-slim-trixie
RUN apt-get update && apt-get install -y --no-install-recommends openjdk-21-jre-headless procps && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN grep -v pytest requirements.txt | pip install --no-cache-dir -r /dev/stdin
COPY etl_pyspark.py lectura.py servicio.py ./
RUN useradd -m app
USER app
ENV HOST=0.0.0.0 PORT=11600 SPARK_LOCAL_IP=127.0.0.1 PYTHONUNBUFFERED=1
EXPOSE 11600
CMD ["python", "servicio.py"]
