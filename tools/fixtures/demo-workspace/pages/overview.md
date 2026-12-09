# Overview

The sample workspace of the demo is an example **serverless web application on AWS**: a web user reaches the site through Amazon CloudFront, which serves the static files from Amazon S3 and forwards API calls to Amazon API Gateway. The gateway invokes an AWS Lambda function (packaged as `orders-api.zip`), which reads and writes application data in Amazon DynamoDB.

The model is an example only: names and addresses are fictional and no real account, region or resource identifier appears. See [[index]] and the element [[el:api-gateway]]. The data flow view is ![[serverless-web-app:default]].
