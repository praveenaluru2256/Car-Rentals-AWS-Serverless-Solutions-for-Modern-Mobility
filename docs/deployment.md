# Deploy to AWS

> **Cost:** the NAT gateway, load balancer and Fargate tasks are billed for every hour they exist, even with no
> traffic. Set an AWS budget alert first, and follow the teardown steps when you finish.

The templates pass `cfn-lint`. This version has not been deployed yet, so treat the first run as a trial.

## Before you start

- AWS CLI signed in, and Docker running
- A MongoDB database that AWS can reach, such as MongoDB Atlas (the templates do not create one)
- A domain with an ACM certificate in the same region
- A Stripe secret key; use a test-mode key for a demo

## Steps

1. Create the image registry:

   ```bash
   aws cloudformation deploy --stack-name car-rental-ecr --template-file infra/ecr.yml
   ```

2. Build and push the image:

   ```bash
   REPO=$(aws cloudformation describe-stacks --stack-name car-rental-ecr \
     --query "Stacks[0].Outputs[?OutputKey=='RepositoryUri'].OutputValue" --output text)
   TAG=$(git rev-parse --short HEAD)
   aws ecr get-login-password | docker login --username AWS --password-stdin "${REPO%%/*}"
   docker build --platform linux/amd64 -t "$REPO:$TAG" .
   docker push "$REPO:$TAG"
   ```

3. In Secrets Manager, create a secret with the keys `MONGODB_URI`, `JWT_SECRET` and `STRIPE_SECRET_KEY`. Using the
   console keeps the values out of your shell history.

4. Create the network and the service:

   ```bash
   aws cloudformation deploy --stack-name car-rental-app --template-file infra/app.yml \
     --capabilities CAPABILITY_IAM \
     --parameter-overrides ImageUri="$REPO:$TAG" AppSecretArn=<secret-arn> \
       CertificateArn=<certificate-arn> CorsOrigins=https://app.example.com
   ```

   The tasks become healthy only once they can reach the database. While the stack is being created, add the NAT
   gateway's public address (the `NatAddress` resource) to the database allow-list.

5. Point your API domain at the `LoadBalancerDns` output, then open `https://<your-domain>/health/ready`.

To release a new version, repeat steps 2 and 4. If the new tasks fail their health checks, ECS rolls back by itself.

## Teardown

1. `aws cloudformation delete-stack --stack-name car-rental-app`
2. Delete the images in the `car-rental-app` repository, then
   `aws cloudformation delete-stack --stack-name car-rental-ecr`
3. Delete the secret, and the database if you created it for this.
