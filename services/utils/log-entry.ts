const isEmptyObject = (value: unknown) =>
    typeof value === 'object' &&
    value !== null &&
    Object.keys(value).length === 0;

/**
 * Returns the event in a request body, which Vercel delivers parsed or as
 * text or bytes, depending on the content type. Throws when the body is
 * missing or isn't JSON.
 */
export const readLogData = (body: unknown): unknown => {
    const data =
        typeof body === 'string' || Buffer.isBuffer(body)
            ? JSON.parse(body.toString())
            : body;

    // Vercel hands over an empty JSON body as `{}`.
    if (data === undefined || data === null || isEmptyObject(data)) {
        throw new Error('The request has no event');
    }

    return data;
};

/** Builds the JSON line stored for an event. */
export const buildLogEntry = (data: unknown, date: Date): string =>
    JSON.stringify({ timestamp: date.toISOString(), data });

/** Names the JSON Lines file that holds a day's events. The day is in UTC. */
export const buildLogKey = (prefix: string, date: Date): string =>
    `${prefix}/${date.toISOString().slice(0, 10)}.jsonl`;
