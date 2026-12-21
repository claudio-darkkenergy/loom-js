/** Stores log entries in named files, one entry per line. */
export interface LogStore {
    /**
     * Adds an entry at the end of a file, creating the file if needed.
     * Entries appended at the same time are all kept.
     */
    append(key: string, entry: string): Promise<void>;
}
