#!/bin/sh
set -e

# A fresh volume starts from the latest backup in R2; an empty bucket means a brand-new database.
litestream restore -if-db-not-exists -if-replica-exists /data/secret-santa.db

exec litestream replicate -exec "node_modules/.bin/tsx server/index.ts"
