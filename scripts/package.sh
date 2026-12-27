#!/bin/bash
# Builds the installers for the platform it runs on, into main/dist/.
set -e

cd "$(dirname "$0")/.."

rm -rf ./renderer/dist ./main/dist

cd ./renderer
npm ci
npm run make-index-files
npm run build

cd ../main
npm ci
npm run build
npm run package
