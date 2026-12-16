FROM node:22-bookworm-slim AS ui
WORKDIR /ui
COPY frontend/package*.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PORT=8000
WORKDIR /site
COPY requirements-web.txt ./
RUN python -m pip install --no-cache-dir -r requirements-web.txt
COPY app/ ./app/
COPY schema.py ./
COPY --from=ui /ui/dist ./frontend/dist/
USER 10001:10001
EXPOSE 8000
CMD ["sh", "-c", "exec python -m uvicorn app.production:create_app --factory --host 0.0.0.0 --port \"$PORT\""]
