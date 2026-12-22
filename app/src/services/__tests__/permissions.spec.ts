import { getPermissionsForRole, hasEventAdminRights } from "@/services/permissions";
import type { EventRole } from "@/services/types";

describe("services/permissions", () => {
  it.each([
    ["owner", true],
    ["admin", true],
    ["member", false],
    ["viewer", false],
    [null, false],
    ["unknown-role", false],
  ] as [EventRole | null, boolean][])("role %p has admin rights: %p", (role, expected) => {
    expect(hasEventAdminRights(role)).toBe(expected);
  });

  it("lets a global admin manage regardless of the event role", () => {
    expect(hasEventAdminRights("viewer", true)).toBe(true);
    expect(getPermissionsForRole("viewer", true)).toEqual(getPermissionsForRole("admin"));
  });

  it("reserves resetting event data for owners", () => {
    expect(getPermissionsForRole("owner").canResetEventData).toBe(true);
    expect(getPermissionsForRole("admin").canResetEventData).toBe(false);
    expect(getPermissionsForRole("owner", true).canResetEventData).toBe(true);
  });
});
