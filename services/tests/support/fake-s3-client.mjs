const s3Error = (name, httpStatusCode) =>
    Object.assign(new Error(name), { $metadata: { httpStatusCode }, name });

/**
 * An in-memory bucket behind the S3 client's `send`, honouring `IfMatch` and
 * `IfNoneMatch`. `failPuts` holds errors to answer the next writes with.
 */
export const createFakeS3Client = ({ failPuts = [], files = {} } = {}) => {
    const objects = new Map();
    const calls = [];
    let version = 0;

    const write = (key, body) =>
        objects.set(key, { body, etag: `"v${++version}"` });

    const get = ({ Key }) => {
        const object = objects.get(Key);

        if (!object) {
            throw s3Error('NoSuchKey', 404);
        }

        return {
            Body: { transformToString: async () => object.body },
            ETag: object.etag
        };
    };

    const put = ({ Body, IfMatch, IfNoneMatch, Key }) => {
        const failure = failPuts.shift();

        if (failure) {
            throw failure;
        }

        const etag = objects.get(Key)?.etag;

        if (
            (IfMatch && IfMatch !== etag) ||
            (IfNoneMatch === '*' && etag !== undefined)
        ) {
            throw s3Error('PreconditionFailed', 412);
        }

        write(Key, Body);

        return {};
    };

    for (const [key, body] of Object.entries(files)) {
        write(key, body);
    }

    return {
        calls,
        read: (key) => objects.get(key)?.body,
        async send({ constructor, input }) {
            calls.push({ command: constructor.name, input });

            return constructor.name.startsWith('GetObject')
                ? get(input)
                : put(input);
        }
    };
};

export const preconditionFailed = () => s3Error('PreconditionFailed', 412);

export const conditionalConflict = () =>
    s3Error('ConditionalRequestConflict', 409);

export const accessDenied = () => s3Error('AccessDenied', 403);
