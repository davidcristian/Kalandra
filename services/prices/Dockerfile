# Build from the repo root, since the image needs the app's namespaceMap.json:
# docker build -f services/prices/Dockerfile .
FROM python:3.12.15-slim-trixie

RUN useradd --system --uid 10001 --no-create-home prices \
    && mkdir -p /srv/prices /srv/history \
    && chown prices /srv/prices /srv/history

WORKDIR /app
COPY services/prices/price_service ./price_service
COPY app/renderer/public/data/namespaceMap.json ./namespaceMap.json

ENV PYTHONUNBUFFERED=1 \
    PRICE_OUTPUT_DIR=/srv/prices \
    PRICE_HISTORY_DIR=/srv/history \
    PRICE_NAMESPACE_MAP=/app/namespaceMap.json

USER prices
CMD ["python", "-m", "price_service"]
