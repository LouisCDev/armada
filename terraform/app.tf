resource "aws_ecr_repository" "app" {
  name                 = var.name
  image_tag_mutability = "IMMUTABLE"
  force_delete         = true
  image_scanning_configuration { scan_on_push = true }
}

resource "aws_dynamodb_table" "orders" {
  name         = "${var.name}-orders"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "id"
  attribute {
    name = "id"
    type = "S"
  }
  point_in_time_recovery { enabled = true }
}

resource "aws_sqs_queue" "dead" {
  name                    = "${var.name}-orders-dead"
  sqs_managed_sse_enabled = true
}

resource "aws_sqs_queue" "orders" {
  name                       = "${var.name}-orders"
  visibility_timeout_seconds = 60
  sqs_managed_sse_enabled    = true
  redrive_policy             = jsonencode({ deadLetterTargetArn = aws_sqs_queue.dead.arn, maxReceiveCount = 5 })
}

data "archive_file" "fulfil" {
  type        = "zip"
  source_file = "${path.module}/../functions/fulfil.mjs"
  output_path = "${path.module}/../.build/fulfil.zip"
}

resource "aws_cloudwatch_log_group" "fulfil" {
  name              = "/aws/lambda/${var.name}-fulfil"
  retention_in_days = 14
}

resource "aws_iam_role" "fulfil" {
  name               = "${var.name}-fulfil"
  assume_role_policy = data.aws_iam_policy_document.assume["lambda"].json
}

resource "aws_iam_role_policy" "fulfil" {
  name = "work"
  role = aws_iam_role.fulfil.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = "dynamodb:UpdateItem", Resource = aws_dynamodb_table.orders.arn },
      { Effect = "Allow", Action = ["sqs:ReceiveMessage", "sqs:DeleteMessage", "sqs:GetQueueAttributes"], Resource = aws_sqs_queue.orders.arn },
      { Effect = "Allow", Action = ["logs:CreateLogStream", "logs:PutLogEvents"], Resource = "${aws_cloudwatch_log_group.fulfil.arn}:*" },
    ]
  })
}

resource "aws_lambda_function" "fulfil" {
  function_name    = "${var.name}-fulfil"
  role             = aws_iam_role.fulfil.arn
  runtime          = "nodejs24.x"
  architectures    = ["arm64"]
  handler          = "fulfil.handler"
  filename         = data.archive_file.fulfil.output_path
  source_code_hash = data.archive_file.fulfil.output_base64sha256
  environment {
    variables = { TABLE = aws_dynamodb_table.orders.name }
  }
  depends_on = [aws_cloudwatch_log_group.fulfil, aws_iam_role_policy.fulfil]
}

resource "aws_lambda_event_source_mapping" "orders" {
  event_source_arn        = aws_sqs_queue.orders.arn
  function_name           = aws_lambda_function.fulfil.arn
  function_response_types = ["ReportBatchItemFailures"]
}

resource "aws_wafv2_web_acl" "main" {
  name  = var.name
  scope = "REGIONAL"
  default_action {
    allow {}
  }
  rule {
    name     = "rate-limit"
    priority = 1
    action {
      block {}
    }
    statement {
      rate_based_statement {
        limit              = 1000
        aggregate_key_type = "IP"
      }
    }
    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "rate-limit"
      sampled_requests_enabled   = true
    }
  }
  rule {
    name     = "common"
    priority = 2
    override_action {
      none {}
    }
    statement {
      managed_rule_group_statement {
        vendor_name = "AWS"
        name        = "AWSManagedRulesCommonRuleSet"
      }
    }
    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "common"
      sampled_requests_enabled   = true
    }
  }
  visibility_config {
    cloudwatch_metrics_enabled = true
    metric_name                = var.name
    sampled_requests_enabled   = true
  }
}
