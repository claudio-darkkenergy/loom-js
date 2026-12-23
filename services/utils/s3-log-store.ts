import {
    GetObjectCommand,
    PutObjectCommand,
    type S3Client
} from '@aws-sdk/client-s3';

import type { LogStore } from './log-store.js';

const MAX_ATTEMPTS = 5;
const MAX_PAUSE_MS = 100;

// S3 answers 412 when the file changed since it was read, and 409 when two
// conditional writes to the same key overlap.
const CHANGED_STATUS_CODES = [409, 412];

export interface S3LogStoreConfig {
    bucket: string;
    /** Called once, on the first append. */
    createClient: () => S3Client;
    /** Waits between attempts. Defaults to a short random delay. */
    pause?: () => Promise<void>;
}

const pauseRandomly = () =>
    new Promise<void>((resolve) => {
        setTimeout(resolve, Math.random() * MAX_PAUSE_MS);
    });

const isMissingFile = (error: unknown) =>
    error instanceof Error && error.name === 'NoSuchKey';

const isChangedFile = (error: unknown) => {
    const { $metadata } = (error ?? {}) as {
        $metadata?: { httpStatusCode?: number };
    };

    return CHANGED_STATUS_CODES.includes($metadata?.httpStatusCode ?? 0);
};

/** Keeps each log file as one S3 object, rewritten on every append. */
export const createS3LogStore = ({
    bucket,
    createClient,
    pause = pauseRandomly
}: S3LogStoreConfig): LogStore => {
    let client: S3Client | undefined;

    const getClient = () => (client ??= createClient());

    const readFile = async (key: string) => {
        try {
            const { Body, ETag } = await getClient().send(
                new GetObjectCommand({ Bucket: bucket, Key: key })
            );

            return {
                etag: ETag,
                text: (await Body?.transformToString()) ?? ''
            };
        } catch (error) {
            if (isMissingFile(error)) {
                return undefined;
            }

            throw error;
        }
    };

    // Rejects when the file changed between the read and the write.
    const appendOnce = async (key: string, entry: string) => {
        const file = await readFile(key);

        await getClient().send(
            new PutObjectCommand({
                Body: file?.text ? `${file.text}\n${entry}` : entry,
                Bucket: bucket,
                ContentType: 'application/x-ndjson',
                Key: key,
                ...(file ? { IfMatch: file.etag } : { IfNoneMatch: '*' })
            })
        );
    };

    return {
        async append(key, entry) {
            for (let attempt = 1; ; attempt++) {
                try {
                    return await appendOnce(key, entry);
                } catch (error) {
                    if (attempt === MAX_ATTEMPTS || !isChangedFile(error)) {
                        throw error;
                    }
                }

                await pause();
            }
        }
    };
};
