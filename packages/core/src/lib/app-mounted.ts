// Per-window waiters for the next app mount. `hydrate` notifies after its
// swap, so an island page upgrading to the app knows when the app took over.
const waiters = new WeakMap<object, (() => void)[]>();

/** Resolves once the next `hydrate` on `win` has mounted the app. */
export const nextAppMount = (win: object) =>
    new Promise<void>((resolve) => {
        waiters.set(win, [...(waiters.get(win) ?? []), resolve]);
    });

/** Resolves every waiter on `win`. */
export const notifyAppMounted = (win: object) => {
    const pending = waiters.get(win);

    waiters.delete(win);
    pending?.forEach((resolve) => resolve());
};
