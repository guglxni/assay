#!/usr/bin/env bash
# Move an issue on the "Assay build" board: scripts/board.sh <issue-number> <Todo|Doing|Done>
set -euo pipefail
N=$1; S=$2; OWNER=guglxni; P=4
PID=$(gh project view $P --owner $OWNER --format json --jq .id)
FIELD=$(gh project field-list $P --owner $OWNER --format json --jq '.fields[]|select(.name=="Status")')
FID=$(jq -r .id <<<"$FIELD"); OID=$(jq -r --arg s "$S" '.options[]|select(.name==$s).id' <<<"$FIELD")
IID=$(gh project item-list $P --owner $OWNER --limit 200 --format json --jq ".items[]|select(.content.number==$N).id")
gh project item-edit --project-id "$PID" --id "$IID" --field-id "$FID" --single-select-option-id "$OID" >/dev/null
echo "#$N -> $S"
