FROM sqitch/sqitch:v1.6.0
USER root
RUN apt-get -qq update && apt-get -qq install unzip && apt-get -qq install curl && rm -rf /var/cache/apt/* /var/lib/apt/lists/*

WORKDIR /app
COPY deploy ./deploy
COPY verify ./verify
COPY revert ./revert
COPY sqitch* ./
COPY *.sh ./

# when running this image, SNAPSHOT_ARCHIVE (or the legacy SNAPSHOT_ZIP) should be set to a url it can be
# downloaded from. The snapshot can be gzip (.sql.gz) or a legacy zip.
# ENV SNAPSHOT_ARCHIVE=/app/snapshot.archive
ENV SNAPSHOT=/app/snapshot.sql

RUN chown -R sqitch /app
USER sqitch
ENTRYPOINT ["/bin/bash"]
CMD ["./docker-entrypoint.sh"]
