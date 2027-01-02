import { useSyncExternalStore } from "react";

/**
 * Invite link the app was opened with. It can arrive before the age question is
 * answered and the profile is loaded, so it waits here for the Home screen.
 */
let pending: string | null = null;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const getPending = () => pending;

export const setPendingInvite = (link: string | null) => {
  pending = link;
  listeners.forEach((listener) => listener());
};

export const usePendingInvite = (): string | null =>
  useSyncExternalStore(subscribe, getPending, getPending);
