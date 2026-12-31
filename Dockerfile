FROM python:3.12-slim
WORKDIR /app
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
RUN groupadd --gid 10001 lexi && useradd --uid 10001 --gid 10001 -M lexi && mkdir /data && chown lexi:lexi /data
COPY run.py LexiGraph-Research.html ./
COPY server/ server/
COPY source/mathwn/cli.py source/mathwn/
COPY examples/context_cases.json examples/
COPY web/ web/
COPY vendor/ vendor/
USER lexi
EXPOSE 8765
HEALTHCHECK --interval=25s --timeout=5s --start-period=25s --retries=3 CMD ["python","-c","import urllib.request; urllib.request.urlopen('http://127.0.0.1:8765/api/v1/health',timeout=4).read()"]
CMD ["python","run.py","--lan","--db","/data/classroom.sqlite3"]
