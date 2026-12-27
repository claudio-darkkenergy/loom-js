import { writeFile } from 'node:fs/promises';

/** Writes `value` as indented JSON. */
export const writeJson = (file: string, value: unknown) =>
    writeFile(file, `${JSON.stringify(value, null, 4)}\n`);
