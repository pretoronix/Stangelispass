type SystemMessage = { extension?: string; status?: string };

/**
 * Listener for the `system` messages of a channel. The server sends one when it
 * starts to report database changes, also after a reconnect. What changed since
 * the data was loaded is not reported, so it has to be loaded again then.
 */
export const catchUpWhenLive =
  (refresh: () => unknown) =>
  ({ extension, status }: SystemMessage) => {
    if (extension === "postgres_changes" && status === "ok") void refresh();
  };
