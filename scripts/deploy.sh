#!/usr/bin/env bash
# Builds the whole platform in the current AWS account. Needs aws, terraform, kubectl, helm and docker.
set -euo pipefail
cd "$(dirname "$0")/.."
REGION=${REGION:-us-east-2}
for tool in aws terraform kubectl helm docker git; do command -v $tool >/dev/null || { echo "Missing: $tool"; exit 1; }; done
[ -f terraform/terraform.tfvars ] || { echo "Create terraform/terraform.tfvars from the example first"; exit 1; }

echo "Account: $(aws sts get-caller-identity --query Account --output text)  Region: $REGION"
echo "This creates resources billed by the hour (about \$0.29 an hour)."
read -r -p "Type 'deploy' to continue: " answer; [ "$answer" = deploy ] || exit 1

terraform -chdir=bootstrap init >/dev/null
terraform -chdir=bootstrap apply -auto-approve -var "region=$REGION"
BUCKET=$(terraform -chdir=bootstrap output -raw state_bucket)
terraform -chdir=terraform init -backend-config="bucket=$BUCKET" -backend-config="key=armada.tfstate" -backend-config="region=$REGION"
terraform -chdir=terraform apply -var "region=$REGION"
out() { terraform -chdir=terraform output -raw "$1"; }
aws eks update-kubeconfig --name "$(out cluster_name)" --region "$REGION"

REPO=$(out repository_url); TAG=$(git rev-parse HEAD)
aws ecr get-login-password --region "$REGION" | docker login --username AWS --password-stdin "${REPO%%/*}"
docker build --platform linux/amd64 -t "$REPO:$TAG" services
docker push "$REPO:$TAG" || echo "Image for this commit already pushed"

helm repo add eks https://aws.github.io/eks-charts
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm repo add jenkins https://charts.jenkins.io
helm repo update >/dev/null

helm upgrade --install aws-load-balancer-controller eks/aws-load-balancer-controller -n kube-system \
  --set clusterName="$(out cluster_name)" --set region="$REGION" --set vpcId="$(out vpc_id)" \
  --set serviceAccount.name=aws-load-balancer-controller --wait
helm upgrade --install monitoring prometheus-community/kube-prometheus-stack -n monitoring --create-namespace -f platform/monitoring-values.yaml --wait --timeout 10m
helm upgrade --install armada chart/armada -n armada --create-namespace --wait --timeout 5m \
  --set image.repository="$REPO" --set image.tag="$TAG" --set orders.table="$(out table)" --set orders.queueUrl="$(out queue_url)" \
  --set orders.region="$REGION" --set ingress.enabled=true --set ingress.wafArn="$(out waf_arn)"

kubectl create namespace jenkins --dry-run=client -o yaml | kubectl apply -f -
kubectl apply -f platform/jenkins-rbac.yaml
helm upgrade --install jenkins jenkins/jenkins -n jenkins -f platform/jenkins-values.yaml \
  --set controller.containerEnv[0].name=AWS_REGION --set controller.containerEnv[0].value="$REGION" --wait --timeout 10m

echo
echo "Store: http://$(kubectl -n armada get ingress storefront -o jsonpath='{.status.loadBalancer.ingress[0].hostname}')  (allow a few minutes)"
echo "Grafana:  kubectl -n monitoring port-forward svc/monitoring-grafana 3000:80"
echo "Jenkins:  kubectl -n jenkins port-forward svc/jenkins 8081:8080"
