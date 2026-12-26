import { Alert } from "react-native";

/**
 * Organizers may add, log for and issue stamps for people they can see: their
 * own profiles and people from a shared round. The server refuses the others.
 */
export const isRefusedByServer = (error: unknown): boolean =>
  (error as { code?: unknown } | null)?.code === "42501";

/** Explains the refusal and how the person gets into the round. */
export const showJoinFirst = (name = "this person") =>
  Alert.alert(
    "Not Authorized",
    `The server did not allow this for ${name}. People who are not in the round yet have to join first: let them scan the invite QR code of the round.`,
  );
