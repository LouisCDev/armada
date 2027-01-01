// Test, build a rootless image, push to ECR and release with Helm.
pipeline {
  agent {
    kubernetes {
      yaml '''
apiVersion: v1
kind: Pod
spec:
  serviceAccountName: builder
  containers:
    - { name: node, image: "node:24-alpine", command: [sleep], args: [infinity] }
    - { name: aws, image: "amazon/aws-cli:2.31.0", command: [sleep], args: [infinity] }
    - { name: helm, image: "alpine/helm:3.19.0", command: [sleep], args: [infinity] }
    - name: buildkit
      image: moby/buildkit:v0.25.0-rootless
      command: [sleep]
      args: [infinity]
      env: [{ name: BUILDKITD_FLAGS, value: --oci-worker-no-process-sandbox }]
      securityContext: { runAsUser: 1000, runAsGroup: 1000, seccompProfile: { type: Unconfined }, appArmorProfile: { type: Unconfined } }
'''
    }
  }
  // Change this if the platform is deployed to another region
  environment { AWS_REGION = 'us-east-2' }
  options { disableConcurrentBuilds(); timeout(time: 30, unit: 'MINUTES') }
  stages {
    stage('Test') {
      steps { container('node') { sh 'cd services && npm ci && npm test' } }
    }
    stage('Registry sign-in') {
      steps {
        container('aws') {
          // The account and repository come from the cluster's pod identity
          sh '''
            ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
            REGISTRY="$ACCOUNT.dkr.ecr.$AWS_REGION.amazonaws.com"
            echo "$REGISTRY/armada" > repository.txt
            mkdir -p .docker
            TOKEN=$(printf 'AWS:%s' "$(aws ecr get-login-password)" | base64 -w0)
            printf '{"auths":{"%s":{"auth":"%s"}}}' "$REGISTRY" "$TOKEN" > .docker/config.json
          '''
        }
      }
    }
    stage('Build and push') {
      steps {
        container('buildkit') {
          sh '''
            DOCKER_CONFIG="$PWD/.docker" buildctl-daemonless.sh build --frontend dockerfile.v0 \
              --local context=services --local dockerfile=services \
              --output type=image,name="$(cat repository.txt):$GIT_COMMIT",push=true
          '''
        }
      }
    }
    stage('Release') {
      steps {
        input message: 'Release to the cluster?'
        container('helm') {
          sh 'helm upgrade armada chart/armada -n armada --reuse-values --set image.tag="$GIT_COMMIT" --atomic --timeout 5m'
        }
      }
    }
  }
}
