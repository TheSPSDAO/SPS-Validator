FROM postgres:16.8-bookworm

ENV POSTGRES_DB ""
ENV POSTGRES_USER ""
ENV POSTGRES_PASSWORD ""
ENV VALIDATOR_DB ""

RUN apt-get update \
    && apt-get -y install --no-install-recommends postgresql-16-partman \
    && rm -rf /var/lib/apt/lists/*

COPY ./setup-preload.sh /docker-entrypoint-initdb.d/
