#!/usr/bin/env bash
# Deletes the cluster and its kubeconfig. Other kind clusters are left alone.
set -euo pipefail
cd "$(dirname "$0")"
KIND=${KIND:-kind}
command -v "$KIND" > /dev/null || { echo "Missing: $KIND" >&2; exit 1; }
"$KIND" delete cluster --name packet-atlas
rm -rf out
echo "Clean. The downloaded images stay in Docker; the README says how to remove them."
