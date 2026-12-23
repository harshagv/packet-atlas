#!/usr/bin/env bash
# Checks each part of the network, then breaks it twice and puts it back.
set -uo pipefail

[ "$(uname -s)" = Linux ] || { echo "This lab needs Linux. The README says how to use a container." >&2; exit 1; }
[ "$(id -u)" = 0 ] || { echo "Run this as root: sudo ./check.sh" >&2; exit 1; }
ip netns list | grep -qw atlas-host || { echo "Run ./setup.sh first." >&2; exit 1; }

failed=0
result() { # description, 0 if it went as expected
  if [ "$2" = 0 ]; then printf 'ok    %s\n' "$1"; else printf 'FAIL  %s\n' "$1"; failed=1; fi
}
reaches() { ip netns exec "atlas-$1" ping -c 1 -W 1 "$2" > /dev/null 2>&1; }
works() { if reaches "$2" "$3"; then result "$1" 0; else result "$1" 1; fi; }
fails() { if reaches "$2" "$3"; then result "$1" 1; else result "$1" 0; fi; }
forwarding() { ip netns exec atlas-host sysctl -qw "net.ipv4.ip_forward=$1"; }

echo "One cable between two namespaces"
works "red reaches blue over the cable" red 10.0.9.2

echo "A bridge"
works "red reaches blue through the bridge" red 10.0.0.12
ip -n atlas-host neigh flush dev br0
ip -n atlas-red neigh show 10.0.0.12 | grep -q lladdr
result "red learned blue's MAC address with ARP" $?
fails "blue has no way to an address that nobody has" blue 10.0.0.99

echo "A route to the outside"
works "red reaches the outside" red 198.51.100.20
ip -n atlas-red route get 198.51.100.20 | grep -q "via 10.0.0.1"
result "red sends it to the bridge address, its gateway" $?
if ip -n atlas-out route show | grep -q "10.0.0.0"; then result "the outside has no route to 10.0.0.0/24, so NAT is needed" 1; else result "the outside has no route to 10.0.0.0/24, so NAT is needed" 0; fi

echo "Break it: forwarding off"
forwarding 0
fails "red no longer reaches the outside" red 198.51.100.20
works "red still reaches blue, because a bridge does not route" red 10.0.0.12
forwarding 1
works "forwarding on again: it works" red 198.51.100.20

echo "Break it: no source NAT"
rules=$(ip netns exec atlas-host nft list table ip atlas)
ip netns exec atlas-host nft delete table ip atlas
fails "packets leave, but the answer has no way back" blue 198.51.100.20
printf '%s\n' "$rules" | ip netns exec atlas-host nft -f -
works "NAT on again: it works" blue 198.51.100.20

if [ "$failed" = 0 ]; then echo "All checks passed."; else echo "Some checks failed."; fi
exit "$failed"
