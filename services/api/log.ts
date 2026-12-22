import { S3Client } from '@aws-sdk/client-s3';
import { awsCredentialsProvider } from '@vercel/functions/oidc';

import { createLogHandler } from '../utils/log-handler.js';
import { createS3LogStore } from '../utils/s3-log-store.js';

const AWS_ROLE_ARN = process.env.AWS_ROLE_ARN || '';
const AWS_REGION = process.env.AWS_REGION || 'us-east-1';
const AWS_BUCKET_NAME =
    process.env.AWS_BUCKET_NAME || 'loom-js-docs-event-logs';
const AWS_BUCKET_PREFIX = process.env.AWS_BUCKET_PREFIX || 'app-event-logs';

export default createLogHandler({
    keyPrefix: AWS_BUCKET_PREFIX,
    now: () => new Date(),
    store: createS3LogStore({
        bucket: AWS_BUCKET_NAME,
        createClient: () =>
            new S3Client({
                credentials: awsCredentialsProvider({ roleArn: AWS_ROLE_ARN }),
                region: AWS_REGION
            })
    })
});
