// What the "page updated" notice shows. Imports nothing, so its tests run it
// directly.

/** A newer version of the page at `path`, and the last version dismissed. */
export interface UpdateNotice {
    dismissed?: string;
    path?: string;
    version?: string;
}

/** Nothing to show. */
export const NO_UPDATE: UpdateNotice = {};

/** Shows `version` for `path`, unless the visitor dismissed that version. */
export const announceUpdate = (
    notice: UpdateNotice,
    { path, version }: { path: string; version: string }
): UpdateNotice =>
    version === notice.dismissed ? notice : { ...notice, path, version };

/** Hides the notice until a newer version is announced. */
export const dismissUpdate = ({ version }: UpdateNotice): UpdateNotice => ({
    dismissed: version
});

/** Hides the notice once the visitor is on another page. */
export const leavePage = (notice: UpdateNotice, path: string): UpdateNotice =>
    notice.version && notice.path !== path
        ? { dismissed: notice.dismissed }
        : notice;
