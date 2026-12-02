#!/usr/bin/env bash
set -euo pipefail
IFS=$'\n\t'

SCRIPT_NAME=$0
TMP_TEMPLATE="${TMPDIR:-/tmp/}$(basename "$0").XXXXXXXXXXXX"

function usage {
    echo "usage: $SCRIPT_NAME [-h] FILE [ENV]"
    echo "  -h      display help"
    echo "  FILE    snapshot file (.sql.gz or legacy .zip) or http url"
    echo "  Required environment variables:"
    echo "    - SNAPSHOT - where to extract the snapshot SQL file."
}

while getopts ":h" option; do
   case $option in
      h) # Display usage instructions
         usage
         exit;;
      *) # Unsupported flag
         usage
         exit 1;;
   esac
done

if [ -z ${SNAPSHOT+x} ]
then
  echo "SNAPSHOT is unset."
  usage
  exit 1
fi

if [ -z ${1+x} ]
then
  echo "FILE was not provided."
  usage
  exit 1
fi

FILE="$1"

DOWNLOADED="false"
# if FILE starts with http:// or https://, download it to a temp dir then extract it like normal (then delete it)
# this only exists to support splinterlands QA environments at the moment.
if [[ "$FILE" == http://* || "$FILE" == https://* ]]; then
  echo "Downloading $FILE..."
  FILE=$(mktemp "$TMP_TEMPLATE")
  curl -sSL "$1" -o "$FILE"
  DOWNLOADED="true"
fi

if [ ! -f "$FILE" ]; then
  echo "FILE $FILE does not seem to be a file"
  usage
  exit 1
fi

# Detect the format from the magic bytes rather than the extension, since existing setups
# download snapshots to a fixed file name (e.g. validator-data-latest.zip).
magic=$(head -c 4 "$FILE" | od -An -tx1 | tr -d ' \n')
case "$magic" in
  1f8b*)
    echo "Extracting gzip snapshot..."
    gzip -dc "$FILE" > "$SNAPSHOT"
    ;;
  504b0304)
    echo "Extracting zip snapshot..."
    unzip_dir=$(mktemp -d "$TMP_TEMPLATE")
    unzip "$FILE" -d "$unzip_dir"
    snapshot_file=$(find "$unzip_dir" -maxdepth 1 -type f -iname "*.sql" | head -n 1)
    if [ -z "$snapshot_file" ]; then
      echo "No .sql file found in zip snapshot $FILE"
      rm -r "$unzip_dir"
      exit 1
    fi
    mv "$snapshot_file" "$SNAPSHOT"
    rm -r "$unzip_dir"
    ;;
  *)
    echo "FILE $FILE is not a gzip or zip snapshot"
    exit 1
    ;;
esac

# if we downloaded the file, delete it
if [ "$DOWNLOADED" == "true" ]; then
  rm -f "$FILE"
fi
