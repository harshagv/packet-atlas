#!/usr/bin/env bash
# Removes everything setup.sh made. Safe to run when there is nothing to remove.
set -euo pipefail

[ "$(uname -s)" = Linux ] || { echo "This lab needs Linux. The README says how to use a container." >&2; exit 1; }
[ "$(id -u)" = 0 ] || { echo "Run this as root: sudo ./cleanup.sh" >&2; exit 1; }

# The cables, the bridge and the firewall rules live inside the namespaces and go with them.
for ns in atlas-red atlas-blue atlas-host atlas-out; do
  if ip netns list | grep -qw -- "$ns"; then ip netns delete "$ns"; fi
done
echo "Clean."
