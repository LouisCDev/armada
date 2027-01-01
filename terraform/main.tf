terraform {
  required_version = ">= 1.10"
  required_providers {
    aws     = { source = "hashicorp/aws", version = "~> 6.28" }
    archive = { source = "hashicorp/archive", version = "~> 2.7" }
    http    = { source = "hashicorp/http", version = "~> 3.5" }
  }
  backend "s3" {
    use_lockfile = true
  }
}

provider "aws" {
  region = var.region
  default_tags { tags = { Project = var.name, ManagedBy = "terraform" } }
}

variable "name" {
  type    = string
  default = "armada"
}

variable "region" {
  type    = string
  default = "us-east-2"
}

variable "kubernetes_version" {
  type    = string
  default = "1.37"
}

variable "api_allowed_cidrs" {
  description = "Addresses allowed to reach the cluster API. Use your own address, for example [\"203.0.113.4/32\"]."
  type        = list(string)
}

variable "node_instance_type" {
  type    = string
  default = "t3.medium"
}

data "aws_caller_identity" "current" {}
data "aws_availability_zones" "available" { state = "available" }

locals {
  account = data.aws_caller_identity.current.account_id
  azs     = slice(data.aws_availability_zones.available.names, 0, 2)
}
