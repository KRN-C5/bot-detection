FROM python:3.12.11-slim-bookworm
WORKDIR /app
COPY . /app
RUN mkdir -p /app/dashboard/data && useradd --system --uid 10001 zesk && chown zesk /app/dashboard/data
USER 10001
ENV ZESK_MODE=synthetic-development ZESK_BIND_ADDRESS=0.0.0.0 DASHBOARD_PORT=4400
EXPOSE 4400
HEALTHCHECK --interval=30s --timeout=3s --retries=3 CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:4400/', timeout=2).read(1)"
CMD ["python", "integration/shadow.py"]
