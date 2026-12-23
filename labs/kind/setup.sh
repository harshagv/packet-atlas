#!/usr/bin/env bash
# Makes a small Kubernetes cluster in Docker and puts a web server and two clients in it.
# It uses its own kubeconfig file, so your current kubectl context does not change.
set -euo pipefail
cd "$(dirname "$0")"

KIND=${KIND:-kind}
CLUSTER=packet-atlas
for tool in docker kubectl "$KIND"; do
  command -v "$tool" > /dev/null || { echo "Missing: $tool. The README says where to get it." >&2; exit 1; }
done
docker info > /dev/null 2>&1 || { echo "Docker is not running." >&2; exit 1; }

mkdir -p out
export KUBECONFIG=$PWD/out/kubeconfig
if "$KIND" get clusters 2> /dev/null | grep -qx "$CLUSTER"; then
  echo "1. The cluster exists already"
  "$KIND" export kubeconfig --name "$CLUSTER" --kubeconfig "$KUBECONFIG" 2> /dev/null
else
  echo "1. Making a cluster of three nodes. The first time this downloads about 400 MB."
  "$KIND" create cluster --name "$CLUSTER" --config cluster.yaml --kubeconfig "$KUBECONFIG" --wait 120s
fi

echo "2. Starting the pods and the Service"
kubectl delete networkpolicy --all --namespace atlas --ignore-not-found > /dev/null 2>&1 || true
kubectl apply -f app.yaml
kubectl --namespace atlas rollout status deployment/web --timeout=180s
kubectl --namespace atlas wait --for=condition=Ready pod/client pod/stranger --timeout=120s

echo "Done. Now run ./check.sh, or look around with:"
echo "  export KUBECONFIG=$KUBECONFIG"
