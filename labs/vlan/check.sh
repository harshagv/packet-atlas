#!/usr/bin/env bash
# Checks both networks, then breaks each of them once and puts it back.
set -uo pipefail

[ "$(uname -s)" = Linux ] || { echo "This lab needs Linux. The README says how to use a container." >&2; exit 1; }
[ "$(id -u)" = 0 ] || { echo "Run this as root: sudo ./check.sh" >&2; exit 1; }
ip netns list | grep -qw atlas-sw1 || { echo "Run ./setup.sh first." >&2; exit 1; }

failed=0
result() { # description, 0 if it went as expected
  if [ "$2" = 0 ]; then printf 'ok    %s\n' "$1"; else printf 'FAIL  %s\n' "$1"; failed=1; fi
}
# A second try, because the first ping after a change may be lost while ARP and the bridges learn.
reaches() { local from=$1; shift; ip netns exec "atlas-$from" ping -c 1 -W 1 "$@" > /dev/null 2>&1 || ip netns exec "atlas-$from" ping -c 1 -W 1 "$@" > /dev/null 2>&1; }
works() { local what=$1; shift; if reaches "$@"; then result "$what" 0; else result "$what" 1; fi; }
fails() { local what=$1; shift; if reaches "$@"; then result "$what" 1; else result "$what" 0; fi; }

echo "VLANs"
works "a reaches b: both are in VLAN 10" a 10.0.10.12
fails "a does not reach c: same subnet, but VLAN 20" a 10.0.10.13

echo "Break it: c's port in the right VLAN, then back"
bridge -n atlas-sw2 vlan del dev port-c vid 20
bridge -n atlas-sw2 vlan add dev port-c vid 10 pvid untagged
works "with its port in VLAN 10, c answers" a 10.0.10.13
bridge -n atlas-sw2 vlan del dev port-c vid 10
bridge -n atlas-sw2 vlan add dev port-c vid 20 pvid untagged

echo "Break it: VLAN 10 missing on one end of the trunk"
bridge -n atlas-sw1 vlan del dev trunk vid 10
fails "a no longer reaches b" a 10.0.10.12
bridge -n atlas-sw1 vlan add dev trunk vid 10
works "VLAN 10 allowed again: it works" a 10.0.10.12

echo "VXLAN"
works "pod1 reaches pod2, although the nodes are in different subnets" pod1 10.0.0.12
ip -n atlas-net route show | grep -q "10.0.0.0"
result "the router between the nodes knows nothing about 10.0.0.0/24" $((1 - $?))
works "a packet of 1450 bytes fits" pod1 -M "do" -s 1422 10.0.0.12
fails "a packet of 1451 bytes does not" pod1 -M "do" -s 1423 10.0.0.12

echo "Break it: node1 forgets where the other end of the tunnel is"
bridge -n atlas-node1 fdb del 00:00:00:00:00:00 dev vxlan100 dst 192.168.2.10
bridge -n atlas-node1 fdb flush dev vxlan100 2> /dev/null
ip -n atlas-node1 link set vxlan100 down
ip -n atlas-pod1 neigh flush all
fails "pod1 no longer reaches pod2" pod1 10.0.0.12
ip -n atlas-node1 link set vxlan100 up
bridge -n atlas-node1 fdb append 00:00:00:00:00:00 dev vxlan100 dst 192.168.2.10
works "with the entry back, it works" pod1 10.0.0.12

if [ "$failed" = 0 ]; then echo "All checks passed."; else echo "Some checks failed."; fi
exit "$failed"
