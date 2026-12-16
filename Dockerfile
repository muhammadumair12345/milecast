FROM node:26-slim AS ui
WORKDIR /build
COPY web/package*.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit
COPY web/ ./
RUN npm run build

FROM python:3.15-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 MILECAST_ENV=production
COPY requirements.txt ./
RUN --mount=type=cache,target=/root/.cache/pip pip install --timeout 60 --retries 6 -r requirements.txt
COPY server/ ./
COPY --from=ui /build/dist ./public
RUN python -m whitenoise.compress --no-brotli public
USER 10001
EXPOSE 8080
CMD ["sh","-c","exec gunicorn dispatch.wsgi:application --bind 0.0.0.0:${PORT:-8080} --threads 4 --timeout 100"]
