# Lab: VLANs and VXLAN

Goes with [lesson 21, Linux networking and overlays](../../src/content/lessons/linux-networking.mdx), and shows [lesson 3](../../src/content/lessons/layer-2.mdx) on real interfaces.

First, two switches carry two separate networks over one cable. Then two "nodes" in different subnets get one shared Ethernet network on top, as an overlay network for containers does.

| | |
| --- | --- |
| Works on | Linux. On macOS or Windows, use the container below. |
| Needs | `bash`, `iproute2`, `iputils-ping`, `procps`. Optional: `tcpdump` |
| Root rights | Needed, because only root may make namespaces and interfaces |
| Changes | Ten network namespaces whose names start with `atlas-`. Your own interfaces and routes are not touched. |
| Network | None. Nothing leaves your machine. |

## Run it

On Linux:

```bash
sudo ./setup.sh
sudo ./check.sh
sudo ./cleanup.sh
```

With Docker, from this folder:

```bash
docker run --rm -it --privileged -v "$PWD":/lab -w /lab debian:trixie bash
```

```bash
apt-get update && apt-get install -y iproute2 iputils-ping procps tcpdump
```

`setup.sh` starts from nothing each time, so you can run it twice.

## What to look at

- `bridge -n atlas-sw2 vlan show` lists the VLANs of each port. `PVID Egress Untagged` marks an access port.
- `ip netns exec atlas-sw1 tcpdump -nne -i trunk` shows the tag `vlan 10` while `atlas-a` pings 10.0.10.12.
- `ip netns exec atlas-net tcpdump -nn -i to-node1` shows what the router sees while `atlas-pod1` pings 10.0.0.12: only UDP to port 4789 between the two nodes, with the pods' packets inside.
- The pods have an MTU of 1450, because VXLAN adds 50 bytes. Set it to 1500 and see which `ping -M do -s` sizes still get through.

**Tested** on 2026-12-23 in a Debian 13 container on Docker Desktop for macOS (Linux 7.0). Not tested directly on a Linux machine.
