FROM python:3.12-slim

WORKDIR /app

# System deps for scipy/numpy
RUN apt-get update && apt-get install -y --no-install-recommends \
    gcc g++ libgomp1 \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY galaxyforge/ ./galaxyforge/
COPY apps/api/ ./apps/api/
COPY Distribution.png resources.json ./

ENV PYTHONPATH=/app

CMD ["uvicorn", "apps.api.app.main:app", "--host", "0.0.0.0", "--port", "8000"]
