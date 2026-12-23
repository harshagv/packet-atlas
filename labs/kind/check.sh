#!/usr/bin/env bash
# Checks how pods reach each other, then breaks the Service and the policies and repairs them.
set -uo pipefail
cd "$(dirname "$0")" || exit 1

[ -f out/kubeconfig ] || { echo "Run ./setup.sh first." >&2; exit 1; }
export KUBECONFIG=$PWD/out/kubeconfig

failed=0
result() { # description, 0 if it went as expected
  if [ "$2" = 0 ]; then printf 'ok    %s\n' "$1"; else printf 'FAIL  %s\n' "$1"; failed=1; fi
}
same() { if [ -n "$2" ] && [ "$2" = "$3" ]; then result "$1" 0; else result "$1" 1; fi; }
k() { kubectl --namespace atlas "$@"; }
# shellcheck disable=SC2329 # called by name, through within
get() { k exec "$1" -c shell -- curl -s -o /dev/null --max-time 2 "http://$2" 2> /dev/null; }
# Changes need a moment to reach every node, so each check may try for a while.
within() { local end=$((SECONDS + 30)); until "$@"; do [ "$SECONDS" -lt "$end" ] || return 1; sleep 1; done; }
# shellcheck disable=SC2329
blocked() { ! get "$@"; }
works() { within get "$2" "$3"; result "$1" $?; }
fails() { within blocked "$2" "$3"; result "$1" $?; }

k delete networkpolicy --all > /dev/null
k apply -f app.yaml > /dev/null
read -r pod1 pod2 <<< "$(k get pods -l app=web -o jsonpath='{.items[*].status.podIP}')"

echo "Pods"
works "two containers in one pod talk over localhost" client localhost:9000/hostname
works "the client reaches the first web pod at $pod1" client "$pod1:8080/hostname"
works "and the second one, on another node, at $pod2" client "$pod2:8080/hostname"
seen=$(k exec client -c shell -- curl -s --max-time 2 "http://$pod1:8080/clientip")
same "the web pod sees the client's own address, so there is no NAT between pods" "${seen%:*}" "$(k get pod client -o jsonpath='{.status.podIP}')"

echo "Service"
works "the name web leads to a pod" client web/hostname
# shellcheck disable=SC2016 # the loop runs inside the pod
names=$(k exec client -c shell -- sh -c 'for i in $(seq 20); do curl -s --max-time 2 http://web/hostname; echo; done' | sort -u | grep -c web)
same "twenty requests reach both pods" "$names" 2
listed=$(k get endpointslices -l kubernetes.io/service-name=web -o jsonpath='{.items[*].endpoints[*].addresses[0]}')
same "the EndpointSlice lists two pods" "$(wc -w <<< "$listed" | tr -d ' ')" 2

echo "Break it: the Service selects a label that no pod has"
k patch service web -p '{"spec":{"selector":{"app":"wbe"}}}' > /dev/null
fails "the Service no longer answers" client web/hostname
works "but the pod itself is fine" client "$pod1:8080/hostname"
k patch service web -p '{"spec":{"selector":{"app":"web"}}}' > /dev/null
works "with the right label it works again" client web/hostname

echo "NetworkPolicy"
works "before: the stranger may connect to web" stranger web/hostname
k apply -f policy-ingress.yaml > /dev/null
fails "after: the stranger is blocked" stranger web/hostname
works "the client is allowed" client web/hostname

echo "Break it: an egress rule that forgets DNS"
k apply -f policy-egress.yaml > /dev/null
fails "the client no longer reaches the name web" client web/hostname
works "but the pod's address still works" client "$pod1:8080/hostname"
k apply -f policy-dns.yaml > /dev/null
works "with DNS allowed it works again" client web/hostname
k delete networkpolicy --all > /dev/null

if [ "$failed" = 0 ]; then echo "All checks passed."; else echo "Some checks failed."; fi
exit "$failed"
