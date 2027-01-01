# Deploying Armada into an AWS account

**This creates resources billed by the hour (about $210 a month).** Set an AWS Budget first and destroy it when finished.

## Tools

Git, AWS CLI v2, Terraform 1.10+, kubectl, Helm 3 and Docker (running). On Windows use Git Bash.

## Deploy

```sh
aws configure                      # or aws sso login
aws sts get-caller-identity        # check this is the account you mean
git clone https://github.com/LouisCDev/armada && cd armada
cp terraform/terraform.tfvars.example terraform/terraform.tfvars
curl -s https://checkip.amazonaws.com   # put this address in terraform.tfvars as x.x.x.x/32
bash scripts/deploy.sh
```

Allow about 20 to 30 minutes. The script prints the store address and the commands for Grafana and Jenkins.

Passwords:

```sh
kubectl -n monitoring get secret monitoring-grafana -o jsonpath='{.data.admin-password}' | base64 -d; echo
kubectl -n jenkins get secret jenkins -o jsonpath='{.data.jenkins-admin-password}' | base64 -d; echo
```

The AWS steps of this script have not yet been run against a live account. If one fails, fix it and run the script again; each step is safe to repeat.

## Destroy

```sh
bash scripts/destroy.sh
```

It removes the Ingress first so the load balancer is deleted before the network. Afterwards check that nothing is left:

```sh
aws elbv2 describe-load-balancers --query "LoadBalancers[].LoadBalancerName"
aws eks list-clusters
```

The state bucket is kept. Delete it in the S3 console if you are finished for good.
