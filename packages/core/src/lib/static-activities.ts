// Activities that can't change on an island page without a document load:
// the router's location, route and page activities, and lazy imports. A
// subscription to one isn't an interactivity signal.
const browserStatic = new WeakSet<object>();

/**
 * Marks an activity as one that never changes on an island page.
 * @param activityHandle The activity.
 * @returns The same activity.
 */
export const markBrowserStatic = <Handle extends object>(
    activityHandle: Handle
) => {
    browserStatic.add(activityHandle);

    return activityHandle;
};

/** Whether `markBrowserStatic` marked the activity. */
export const isBrowserStatic = (activityHandle: object) =>
    browserStatic.has(activityHandle);
