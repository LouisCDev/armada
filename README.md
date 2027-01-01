# Armada

Three microservices on Amazon EKS behind a load balancer and web application firewall, with Helm releases, Jenkins delivery, autoscaling, network isolation, Prometheus, Grafana and event-driven order fulfilment.

![Armada architecture on AWS](docs/architecture.png)

> **Status: verified on Kubernetes in CI, not deployed to EKS.** Every push builds the image, starts a real cluster, installs Prometheus and Grafana, deploys the chart, places an order through all three services, confirms a stray pod is blocked by network policy, and checks the metric and dashboard. The EKS infrastructure is validated and planned, not applied.

## What is in it

| Area | Implementation |
| --- | --- |
| Services | Storefront, orders and inventory in Node.js, each with health and metrics endpoints |
| Kubernetes | Helm chart: rolling updates, HPA, PodDisruptionBudgets, zone spreading, non-root read-only containers |
| Network | Default-deny network policies; only storefront is reachable from the load balancer |
| Edge | AWS Load Balancer Controller creates the ALB from the Ingress, with WAF attached |
| AWS access | EKS Pod Identity per workload: no keys in the cluster |
| Events | Orders publishes to SQS; Lambda marks orders shipped in DynamoDB; dead-letter queue |
| Delivery | Jenkins configured as code: test, rootless image build, push, approve, atomic Helm upgrade |
| Monitoring | kube-prometheus-stack, ServiceMonitor, alert rules, Grafana dashboard |
| Infrastructure | Terraform: VPC, EKS 1.37 with KMS-encrypted secrets and audit logs, managed nodes |

## Run on your own machine

Needs Docker, kind, kubectl and Helm.

```sh
kind create cluster
docker build -t armada:local services && kind load docker-image armada:local
helm install armada chart/armada -n armada --create-namespace --set monitoring.enabled=false
kubectl -n armada port-forward svc/storefront 8080:8080
```

## Deploy to AWS

See [DEPLOY.md](DEPLOY.md). It costs about $0.29 an hour.

## Estimated cost

us-east-2 on-demand prices checked in December 2026, 730 hours, light traffic, before tax.

| Item | Per month |
| --- | --- |
| EKS control plane | about $73 |
| 2 x t3.medium nodes | about $61 |
| NAT gateway | about $33 |
| Load balancer | about $17 |
| Public IPv4, disks, WAF, KMS, logs | about $25 |
| **Total** | **about $210** |

## Limits

- Inventory keeps stock in memory: it is a single replica and resets on restart.
- The load balancer serves plain HTTP until you set `ingress.certificateArn`.
- Jenkins has no persistent volume, so build history is lost when its pod restarts.
- The Jenkins pipeline and the AWS-specific parts have not run against a real EKS cluster.
