import { activity } from '@loom-js/core';

import {
    NO_UPDATE,
    type UpdateNotice
} from '@/app/logic/content-update-notice';

/** The "page updated" notice: set by the version watcher, cleared by the visitor. */
export const contentUpdate = activity<UpdateNotice>(NO_UPDATE);
