# Build from the repo root, since the image needs two data files of the app:
# docker build -f services/prices/Dockerfile .
FROM python:3.12.15-slim-trixie

RUN useradd --system --uid 10001 --no-create-home prices \
    && mkdir -p /srv/prices /srv/history \
    && chown prices /srv/prices /srv/history

WORKDIR /app
COPY services/prices/price_service ./price_service
COPY app/renderer/public/data/namespaceMap.json ./namespaceMap.json
COPY app/renderer/public/data/en/items.ndjson ./items.ndjson

ENV PYTHONUNBUFFERED=1 \
    PRICE_OUTPUT_DIR=/srv/prices \
    PRICE_HISTORY_DIR=/srv/history \
    PRICE_NAMESPACE_MAP=/app/namespaceMap.json \
    PRICE_ITEM_DATA=/app/items.ndjson

USER prices
CMD ["python", "-m", "price_service"]
