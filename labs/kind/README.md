# Lab: pods, Services and NetworkPolicy

Goes with [lesson 23, Kubernetes networking](../../src/content/lessons/kubernetes.mdx).

You get a cluster of three nodes on your own machine, with a small web server on two of them. The checks follow a request from pod to pod and through a Service. Then they break the Service and the network policies, and repair them.

| | |
| --- | --- |
| Works on | macOS and Linux, with Docker running |
| Needs | [Docker](https://docs.docker.com/get-started/get-docker/), [kind](https://kind.sigs.k8s.io/docs/user/quick-start/) and [kubectl](https://kubernetes.io/docs/tasks/tools/) |
| Root rights | Not needed, if you may use Docker |
| Changes | One kind cluster called `packet-atlas`, and the folder `out/` with its own kubeconfig. Your current `kubectl` context stays as it is. |
| Network | Downloads about 400 MB the first time |

## Run it

```bash
./setup.sh
./check.sh
./cleanup.sh
```

You can run `setup.sh` twice: it keeps the cluster and puts the original state back. If `kind` is not in your path, use `KIND=/path/to/kind ./setup.sh`.

## What to look at

Point `kubectl` at the lab first:

```bash
export KUBECONFIG="$PWD/out/kubeconfig"
```

- `kubectl -n atlas get pods -o wide` shows each pod's address and node.
- `kubectl -n atlas get endpointslices` shows the pods behind the Service.
- `docker exec packet-atlas-worker ip route` shows how a node finds the pods of the others: one route per node, with no tunnel.
- `docker exec packet-atlas-worker nft list table ip kube-proxy` shows the rules that turn the Service address into a pod address.
- [policy-egress.yaml](policy-egress.yaml) forgets something. [policy-dns.yaml](policy-dns.yaml) adds it.

## Remove the images too

`cleanup.sh` deletes the cluster and keeps the downloaded images for next time. To remove them, look up their names with `docker images`, then use `docker rmi`.

**Tested** on 2026-12-23 with kind 0.33.0, Kubernetes 1.37.0 and Docker Desktop on macOS (Apple silicon). Not tested on Linux.
