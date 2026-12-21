import type { VercelRequest, VercelResponse } from '@vercel/node';

import { buildLogEntry, buildLogKey, readLogData } from './log-entry.js';
import type { LogStore } from './log-store.js';

const ALLOWED_METHODS = 'POST, OPTIONS';

export interface LogHandlerConfig {
    /** The folder the daily files are stored in. */
    keyPrefix: string;
    now: () => Date;
    store: LogStore;
}

// Reading `body` parses it, and throws when it is invalid JSON.
const readEvent = (req: VercelRequest) => {
    try {
        return { data: readLogData(req.body) };
    } catch {
        return undefined;
    }
};

/** Creates the `/api/log` handler, which stores each posted JSON event. */
export const createLogHandler =
    ({ keyPrefix, now, store }: LogHandlerConfig) =>
    async (req: VercelRequest, res: VercelResponse): Promise<void> => {
        res.setHeader('Access-Control-Allow-Origin', '*');

        if (req.method === 'OPTIONS') {
            res.setHeader('Access-Control-Allow-Methods', ALLOWED_METHODS);
            res.setHeader('Access-Control-Allow-Headers', 'content-type');
            res.status(204).end();
            return;
        }

        if (req.method !== 'POST') {
            res.setHeader('Allow', ALLOWED_METHODS);
            res.status(405).json({ error: 'Method not allowed' });
            return;
        }

        const event = readEvent(req);

        if (!event) {
            res.status(400).json({ error: 'The body must be a JSON event' });
            return;
        }

        const date = now();

        try {
            await store.append(
                buildLogKey(keyPrefix, date),
                buildLogEntry(event.data, date)
            );
            res.status(200).json({ message: 'Log sent to S3 successfully' });
        } catch (error) {
            console.error('Error sending log to S3:', error);
            res.status(500).json({ error: 'Error sending log to S3' });
        }
    };
