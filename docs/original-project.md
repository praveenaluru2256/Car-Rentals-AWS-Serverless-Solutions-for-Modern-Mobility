# The original project

"Car Rentals: AWS Serverless Solutions for Modern Mobility" was a three-person graduate project at the University of
Central Missouri in late 2023. My listed responsibilities were database management, documentation and the user
interface. The AWS screenshots below come from a teammate's account, with identifiers covered.

## What it included

- An Express API for cars, users and bookings, with MongoDB and Stripe
- An Amazon ECR repository for the Docker image
- An ECS Fargate cluster and task definition, an Application Load Balancer and a CloudWatch log group, all set up in
  the AWS console

The screenshots I still have show these resources, but not a running service.

![Original architecture diagram](images/original-architecture.png)

![Load balancer in the AWS console](images/original-load-balancer.png)

![Image repository in the AWS console](images/original-ecr-repository.png)

![Task definition in the AWS console](images/original-task-definition.png)

## What I found when I came back to it

I ran the original code before changing anything. As saved, it stopped at start-up because of an invalid database
address. With that corrected and Stripe replaced by a stub, I confirmed:

| Test | Result |
|---|---|
| 5 simultaneous bookings for one car and slot | 5 bookings and 5 charges |
| Login with `{"$ne": null}` as email and password | Logged in, and the reply included the password |
| Register with `"admin": true` | Admin account created |
| Add a car without logging in | Car added |
| Book with a price chosen by the client | Accepted |

The dependencies had 6 known vulnerabilities, 2 of them critical. There are none in the current `npm audit`.

The report also describes Amazon S3, RDS, Lambda, API Gateway, microservices and bcrypt. Our user guides show an S3
bucket, a MySQL database on RDS and a Lambda function being created in the AWS console, but the code we saved does not
use any of them, so this repository does not claim them. bcrypt is used now.

## What is new

Everything after the [first commit](https://github.com/praveenaluru2256/Car-Rentals-AWS-Serverless-Solutions-for-Modern-Mobility/commit/c3528e6c5c66631e0f6f7535113e40823ffdd700). The aim, the three resources, the API paths, the data fields and the
AWS design come from the original. The booking flow, authentication, validation, tests, container files, CI and
CloudFormation templates are new.
