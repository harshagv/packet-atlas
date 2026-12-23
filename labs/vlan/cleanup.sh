#!/usr/bin/env bash
# Removes everything setup.sh made. Safe to run when there is nothing to remove.
set -euo pipefail

[ "$(uname -s)" = Linux ] || { echo "This lab needs Linux. The README says how to use a container." >&2; exit 1; }
[ "$(id -u)" = 0 ] || { echo "Run this as root: sudo ./cleanup.sh" >&2; exit 1; }

for ns in atlas-a atlas-b atlas-c atlas-sw1 atlas-sw2 atlas-pod1 atlas-pod2 atlas-node1 atlas-node2 atlas-net; do
  if ip netns list | grep -qw -- "$ns"; then ip netns delete "$ns"; fi
done
echo "Clean."
