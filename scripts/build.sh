#!/bin/sh
set -eu
mkdir -p public/flags
unzip -oq assets/flags.zip -d public/flags
node scripts/catalog.js
node scripts/public-catalogs.js
node --test tests/*.test.js
