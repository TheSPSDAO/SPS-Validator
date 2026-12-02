FROM postgres:16.16-bookworm

ENV POSTGRES_DB ""
ENV POSTGRES_USER ""
ENV POSTGRES_PASSWORD ""
ENV VALIDATOR_DB ""

RUN apt-get update \
    && apt-get -y install --no-install-recommends postgresql-16-partman \
    && rm -rf /var/lib/apt/lists/*

# Separate layer so adding it doesn't invalidate the cached postgres/partman layer above.
# pigz is used by run.sh to compress snapshots inside the container.
RUN apt-get update \
    && apt-get -y install --no-install-recommends pigz \
    && rm -rf /var/lib/apt/lists/*

COPY ./setup-preload.sh /docker-entrypoint-initdb.d/
