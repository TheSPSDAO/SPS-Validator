#!/usr/bin/env bash

POSTGRES_HOST=${POSTGRES_HOST:-localhost}
POSTGRES_USER=${POSTGRES_USER:-postgres}
POSTGRES_DB=${POSTGRES_DB:-postgres}

# ask for the password if PGPASSWORD is not set
if [ -z "$PGPASSWORD" ]; then
  read -s -r -p "Password for $POSTGRES_USER@$POSTGRES_HOST/$POSTGRES_DB: " PGPASSWORD
fi

# Run the snapshot.freshsnapshot function first
echo "Running snapshot.freshsnapshot() function to prepare the snapshot..."
PGPASSWORD=$PGPASSWORD psql -h "$POSTGRES_HOST" -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT snapshot.freshsnapshot();"
echo "Snapshot function executed successfully."

# ask if they want to slimify it with the snapshot.slimifysnapshot() function
read -p "Would you like to slimify the snapshot? (y/n)" -n 1 -r
echo    # (optional) move to a new line
if [[ $REPLY =~ ^[Yy]$ ]]; then
    echo "Running snapshot.slimifysnapshot() function to slimify the snapshot..."
    PGPASSWORD=$PGPASSWORD psql -h "$POSTGRES_HOST" -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT snapshot.slimifysnapshot();"
    echo "Slimify function executed successfully."
fi

# get the latest change from the sqitch.changes table with psql
echo "Getting the latest change from the sqitch.changes table..."
CHANGE=$(PGPASSWORD=$PGPASSWORD psql -h "$POSTGRES_HOST" -U "$POSTGRES_USER" -d "$POSTGRES_DB" -t -c "SELECT change FROM sqitch.changes WHERE project = 'splinterlands-validator' ORDER BY committed_at DESC LIMIT 1")
# trim whitespace from the change
CHANGE=$(echo "$CHANGE" | xargs echo -n)
echo "Latest change: $CHANGE"

# pigz writes standard gzip using every core; fall back to gzip when it isn't installed.
if command -v pigz >/dev/null 2>&1; then
  COMPRESSOR=pigz
else
  COMPRESSOR=gzip
fi

# Stream the "-- to_change:" header and the dump straight into the compressor, so the
# uncompressed SQL never has to be written to disk.
echo "Creating snapshot.sql.gz file (compressing with $COMPRESSOR)..."
if ! (
  set -o pipefail
  {
    echo "-- to_change:$CHANGE"
    PGPASSWORD=$PGPASSWORD pg_dump --no-owner --no-acl \
      --no-comments --no-publications --no-security-labels \
      --schema snapshot -T snapshot.snapshot_history -T snapshot.state \
      -T snapshot.validator_transactions_backup -T snapshot.validator_transaction_players_backup \
      -T snapshot.blocks_backup -T snapshot.balances_backup \
      --no-subscriptions --no-tablespaces --data-only \
      --host "${POSTGRES_HOST}" \
      --username "${POSTGRES_USER}" \
      "${POSTGRES_DB}"
  } | "$COMPRESSOR" > snapshot.sql.gz
); then
  rm -f snapshot.sql.gz
  echo "Failed to create snapshot.sql.gz"
  exit 1
fi

echo "Snapshot created. You can find it in snapshot.sql.gz"
