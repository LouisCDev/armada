#!/usr/bin/env bash
# Removes the load balancer first, then everything Terraform made.
set -euo pipefail
cd "$(dirname "$0")/.."
REGION=${REGION:-us-east-2}
echo "Account: $(aws sts get-caller-identity --query Account --output text)"
read -r -p "Type 'destroy' to delete the whole platform: " answer; [ "$answer" = destroy ] || exit 1
# The ingress owns the load balancer, which Terraform does not know about
helm uninstall armada -n armada --wait || true
for i in $(seq 30); do
  [ -z "$(aws elbv2 describe-load-balancers --region "$REGION" --query "LoadBalancers[?starts_with(LoadBalancerName,'k8s-armada')].LoadBalancerName" --output text)" ] && break
  sleep 10
done
helm uninstall jenkins -n jenkins || true
helm uninstall monitoring -n monitoring || true
helm uninstall aws-load-balancer-controller -n kube-system || true
terraform -chdir=terraform destroy -var "region=$REGION"
