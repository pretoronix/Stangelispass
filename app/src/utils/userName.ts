export const MAX_NAME_LENGTH = 40;

/** A rejected profile name; `message` is written for the user. */
export class UserNameError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserNameError";
  }
}

export const getNameErrorMessage = (error: unknown): string | null =>
  error instanceof UserNameError ? error.message : null;

/** Escapes the wildcards of SQL LIKE, so that a name only matches itself. */
export const escapeLikePattern = (value: string): string =>
  value.replace(/[\\%_]/g, (c) => `\\${c}`);
