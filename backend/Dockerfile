# ── Main API container ─────────────────────────────────────────────────────
FROM python:3.11-slim

WORKDIR /app

# System deps needed to call the Docker CLI from inside the container
# (main API needs to spawn sandbox containers on the host's Docker daemon)
RUN apt-get update && apt-get install -y --no-install-recommends \
        docker.io curl \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

EXPOSE 8000
CMD ["uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "8000"]
