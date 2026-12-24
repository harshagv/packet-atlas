# Lab: a container network by hand

Goes with [lesson 22, Linux networking and overlays](../../src/content/lessons/linux-networking.mdx).

You join two network namespaces with a virtual cable, replace the cable with a bridge, and give the bridge a way to the outside. This is close to what a container runtime does. Then you switch off forwarding and NAT to see what each one was for.

| | |
| --- | --- |
| Works on | Linux. On macOS or Windows, use the container below. |
| Needs | `bash`, `iproute2`, `nftables`, `iputils-ping`, `procps` (names of the Debian and Ubuntu packages) |
| Root rights | Needed, because only root may make namespaces and interfaces |
| Changes | Four network namespaces whose names start with `atlas-`. Your own interfaces, routes and firewall are not touched. |
| Network | None. Nothing leaves your machine. |

## Run it

On Linux:

```bash
sudo ./setup.sh
sudo ./check.sh
sudo ./cleanup.sh
```

With Docker, from this folder. The container has root rights over its own network, and is deleted when you leave it:

```bash
docker run --rm -it --privileged -v "$PWD":/lab -w /lab debian:trixie bash
```

```bash
apt-get update && apt-get install -y iproute2 nftables iputils-ping procps
```

`setup.sh` starts from nothing each time, so you can run it twice.

## What to look at

- `ip netns exec atlas-red bash` opens a shell inside a namespace. `ip addr` and `ip route` there show another world. Leave with `exit`.
- `ip netns exec atlas-host bridge fdb show br br0` lists which MAC address is behind which virtual cable.
- `ip netns exec atlas-host ip route` shows the two networks that the "host" joins.
- Remove the default route from `atlas-red` and try to reach 198.51.100.20. The error is different from the one with forwarding off. Why?

**Tested** on 2026-12-23 in a Debian 13 container on Docker Desktop for macOS (Linux 7.0). Not tested directly on a Linux machine.
