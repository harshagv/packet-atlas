#!/usr/bin/env bash
# Removes everything the lab made. Nothing outside ./out was changed.
set -euo pipefail
cd "$(dirname "$0")"
rm -rf out
echo "Removed out/"
