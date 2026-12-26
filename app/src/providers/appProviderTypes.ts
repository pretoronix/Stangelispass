import type {
  User,
  Event,
  EventRole,
  EventPermissions,
  EventMembership,
} from "@/services/supabase";
import type { OfflineMutation } from "@/hooks/useOfflineMutations";
import type { EventCreationOptions } from "@/utils/eventPresets";

export interface AppContextType {
  currentUser: User | null;
  isAdmin: boolean;
  setCurrentUser: (user: User | null) => void;
  users: User[];
  refreshUsers: () => Promise<void>;
  loading: boolean;
  activeEvent: Event | null;
  /** The round is not known yet; an empty `activeEvent` means nothing. */
  activeEventLoading: boolean;
  startEvent: (
    name: string,
    passType: Event["pass_type"],
    beerPrice?: number,
    userOverride?: User,
    options?: EventCreationOptions,
  ) => Promise<void>;
  closeEvent: () => Promise<void>;
  showRecap: boolean;
  setShowRecap: (show: boolean) => void;
  remoteAvailable: boolean;
  supabaseConfigured: boolean;
  currentEventRole: EventRole | null;
  eventPermissions: EventPermissions;
  eventMembers: EventMembership[];
  refreshEventMembers: () => Promise<void>;
  /** After joining or leaving: loads the round and its people. Never rejects. */
  refreshMemberships: () => Promise<void>;
  offlineQueue: OfflineMutation[];
  addOfflineMutation: (
    mutation: Omit<OfflineMutation, "id" | "timestamp">,
  ) => Promise<void>;
  offlineQueueProcessing: boolean;
}
