#!/bin/bash
BACKEND="${BACKEND:-http://localhost:4000}"
SHOW_ID="${SHOW_ID:-1}"
USER="concurrent_user"
for i in {1..8}; do
  curl -s -X POST "$BACKEND/shows/$SHOW_ID/book" -H 'Content-Type: application/json' \
    -d "{"user_id":"${USER}_${i}","seats":[1]}" &
done
wait
echo "done"
