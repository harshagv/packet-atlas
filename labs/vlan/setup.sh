#!/usr/bin/env bash
# Two small networks made of network namespaces. The settings of this machine do not change.
#
# VLAN: one trunk cable carries two separate networks.
#   atlas-a 10.0.10.11 (VLAN 10) -- atlas-sw1 ==trunk== atlas-sw2 -- atlas-b 10.0.10.12 (VLAN 10)
#                                                                 -- atlas-c 10.0.10.13 (VLAN 20)
#
# VXLAN: one Ethernet network on top of a routed one.
#   atlas-pod1 10.0.0.11 -- atlas-node1 192.168.1.10 -- atlas-net -- 192.168.2.10 atlas-node2 -- atlas-pod2 10.0.0.12
set -euo pipefail
cd "$(dirname "$0")"

[ "$(uname -s)" = Linux ] || { echo "This lab needs Linux. The README says how to use a container." >&2; exit 1; }
[ "$(id -u)" = 0 ] || { echo "Run this as root: sudo ./setup.sh" >&2; exit 1; }
for tool in ip bridge ping sysctl; do
  command -v "$tool" > /dev/null || { echo "Missing: $tool. The README lists the packages." >&2; exit 1; }
done
./cleanup.sh > /dev/null

namespace() { ip netns add "atlas-$1"; ip -n "atlas-$1" link set lo up; }
cable() { # namespace, interface, namespace, interface
  ip link add "$2" netns "atlas-$1" type veth peer name "$4" netns "atlas-$3"
  ip -n "atlas-$1" link set "$2" up
  ip -n "atlas-$3" link set "$4" up
}

echo "1. Two switches that know about VLANs, joined by a trunk"
for sw in sw1 sw2; do
  namespace "$sw"
  ip -n "atlas-$sw" link add br0 type bridge vlan_filtering 1 vlan_default_pvid 0
  ip -n "atlas-$sw" link set br0 up
done
cable sw1 trunk sw2 trunk
for sw in sw1 sw2; do
  ip -n "atlas-$sw" link set trunk master br0
  bridge -n "atlas-$sw" vlan add dev trunk vid 10
  bridge -n "atlas-$sw" vlan add dev trunk vid 20
done

echo "2. Three computers on access ports"
access() { # name, address, switch, VLAN
  namespace "$1"
  cable "$1" eth0 "$3" "port-$1"
  ip -n "atlas-$1" addr add "$2/24" dev eth0
  ip -n "atlas-$3" link set "port-$1" master br0
  bridge -n "atlas-$3" vlan add dev "port-$1" vid "$4" pvid untagged
}
access a 10.0.10.11 sw1 10
access b 10.0.10.12 sw2 10
access c 10.0.10.13 sw2 20

echo "3. Two nodes in different subnets, with a router between them"
namespace net
ip netns exec atlas-net sysctl -qw net.ipv4.ip_forward=1
for i in 1 2; do
  namespace "node$i"
  cable "node$i" eth0 net "to-node$i"
  ip -n "atlas-node$i" addr add "192.168.$i.10/24" dev eth0
  ip -n atlas-net addr add "192.168.$i.1/24" dev "to-node$i"
  ip -n "atlas-node$i" route add default via "192.168.$i.1"
done

echo "4. A VXLAN tunnel, with a bridge and one pod on each side"
for i in 1 2; do
  node="atlas-node$i"
  other="192.168.$((3 - i)).10"
  ip -n "$node" link add vxlan100 type vxlan id 100 local "192.168.$i.10" dstport 4789 dev eth0
  ip -n "$node" link set vxlan100 mtu 1450
  # Broadcasts, such as ARP, and unknown addresses go to the other node.
  bridge -n "$node" fdb append 00:00:00:00:00:00 dev vxlan100 dst "$other"
  ip -n "$node" link add br0 type bridge
  ip -n "$node" link set br0 up
  ip -n "$node" link set vxlan100 master br0 up
  namespace "pod$i"
  cable "pod$i" eth0 "node$i" "veth-pod$i"
  ip -n "$node" link set "veth-pod$i" mtu 1450 master br0
  ip -n "atlas-pod$i" link set eth0 mtu 1450
  ip -n "atlas-pod$i" addr add "10.0.0.1$i/24" dev eth0
done

echo "Done. Now run ./check.sh"
