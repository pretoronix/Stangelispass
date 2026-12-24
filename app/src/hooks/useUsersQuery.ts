import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { getUsers, addUser, updateUser, User } from "@/services/users";

/**
 * React Query hooks for user operations
 */

export const QUERY_KEYS = {
  users: ["users"] as const,
};

export function useUsers() {
  return useQuery({
    queryKey: QUERY_KEYS.users,
    queryFn: getUsers,
    staleTime: 30 * 1000, // Consider data fresh for 30s
  });
}

export function useAddUser() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ name }: { name: string }) => addUser(name),
    onSuccess: () => {
      // Invalidate and refetch users
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.users });
    },
  });
}

export function useUpdateUser() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      userId,
      updates,
    }: {
      userId: string;
      updates: Partial<User>;
    }) => updateUser(userId, updates),
    onSuccess: () => {
      // The list and, as its key starts the same, every single user
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.users });
    },
  });
}
