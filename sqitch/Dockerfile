FROM sqitch/sqitch:v1.6.0
USER root
RUN apt-get -qq update && apt-get -qq install unzip && rm -rf /var/cache/apt/* /var/lib/apt/lists/*
ARG snapshot
RUN ["/bin/bash", "-c", ": ${snapshot:?Build argument snapshot needs to be set and not null.}"]

WORKDIR /app
COPY deploy ./deploy
COPY verify ./verify
COPY revert ./revert
COPY sqitch* ./
COPY *.sh ./
RUN chown -R sqitch /app
# Set ownership while adding the snapshot to avoid duplicating it in a separate chown layer.
# The snapshot can be gzip (.sql.gz) or a legacy zip; extract-snapshot.sh detects the format.
ADD --chown=sqitch $snapshot /app/snapshot.archive
ENV SNAPSHOT_ARCHIVE=/app/snapshot.archive
ENV SNAPSHOT=/app/snapshot.sql

USER sqitch
ENTRYPOINT ["/bin/bash"]
CMD ["./docker-entrypoint.sh"]
