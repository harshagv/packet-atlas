#!/usr/bin/env bash
# Builds a small network out of network namespaces, the way a container runtime does.
#
#   atlas-red  10.0.0.11 --+
#                          +-- br0 10.0.0.1 [atlas-host] 198.51.100.10 -- 198.51.100.20 atlas-out
#   atlas-blue 10.0.0.12 --+
#
# The "host" is a namespace too, so the real network settings of this machine do not change.
set -euo pipefail
cd "$(dirname "$0")"

[ "$(uname -s)" = Linux ] || { echo "This lab needs Linux. The README says how to use a container." >&2; exit 1; }
[ "$(id -u)" = 0 ] || { echo "Run this as root: sudo ./setup.sh" >&2; exit 1; }
for tool in ip nft ping sysctl; do
  command -v "$tool" > /dev/null || { echo "Missing: $tool. The README lists the packages." >&2; exit 1; }
done
./cleanup.sh > /dev/null

echo "1. Four namespaces, each with its own interfaces, routes and firewall"
for ns in atlas-red atlas-blue atlas-host atlas-out; do
  ip netns add "$ns"
  ip -n "$ns" link set lo up
done

echo "2. Two namespaces joined by one virtual cable"
ip link add cable0 netns atlas-red type veth peer name cable0 netns atlas-blue
ip -n atlas-red addr add 10.0.9.1/30 dev cable0
ip -n atlas-blue addr add 10.0.9.2/30 dev cable0
ip -n atlas-red link set cable0 up
ip -n atlas-blue link set cable0 up

echo "3. A bridge, so that more than two can talk"
ip -n atlas-host link add br0 type bridge
ip -n atlas-host addr add 10.0.0.1/24 dev br0
ip -n atlas-host link set br0 up
plug() { # name, address
  ip link add eth0 netns "atlas-$1" type veth peer name "veth-$1" netns atlas-host
  ip -n atlas-host link set "veth-$1" master br0 up
  ip -n "atlas-$1" addr add "$2/24" dev eth0
  ip -n "atlas-$1" link set eth0 up
  ip -n "atlas-$1" route add default via 10.0.0.1
}
plug red 10.0.0.11
plug blue 10.0.0.12

echo "4. A way out: an uplink, IP forwarding and source NAT"
ip link add uplink netns atlas-host type veth peer name eth0 netns atlas-out
ip -n atlas-host addr add 198.51.100.10/24 dev uplink
ip -n atlas-host link set uplink up
ip -n atlas-out addr add 198.51.100.20/24 dev eth0
ip -n atlas-out link set eth0 up
ip netns exec atlas-host sysctl -qw net.ipv4.ip_forward=1
ip netns exec atlas-host nft -f - <<'RULES'
table ip atlas {
  chain postrouting {
    type nat hook postrouting priority srcnat;
    ip saddr 10.0.0.0/24 oifname "uplink" masquerade
  }
}
RULES

echo "Done. Now run ./check.sh"
