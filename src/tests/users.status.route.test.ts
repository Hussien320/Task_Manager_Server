import { NextRequest } from "next/server";
import { PATCH as activate } from "@/app/api/users/[id]/activate/route";
import { PATCH as deactivate } from "@/app/api/users/[id]/deactivate/route";
import { userService } from "@/services/UserService";
import { ROLE } from "@/types/Roles";
import { DBException, ItemNotFoundException } from "@/utils/exceptions/RepoException";
import { AuthorizationException } from "@/utils/exceptions/http/AuthorizationException";
import { ConflictException } from "@/utils/exceptions/http/ConflictException";

jest.mock("@/services/UserService", () => ({
  userService: { activateEmployee: jest.fn(), deactivateEmployee: jest.fn() },
}));
jest.mock("@/utils/logger", () => ({ warn: jest.fn(), error: jest.fn(), info: jest.fn() }));

const employeeId = "29775566-e491-41e7-b708-3645103dcdd3";

describe.each([
  { action: "activate", patch: activate, method: userService.activateEmployee },
  { action: "deactivate", patch: deactivate, method: userService.deactivateEmployee },
])("PATCH /api/users/[id]/$action", ({ action, patch, method }) => {
  beforeEach(() => { jest.resetAllMocks(); });

  function send(role: ROLE | null, id = employeeId) {
    const request = new NextRequest(`http://localhost/api/users/${id}/${action}`, { method: "PATCH" });
    if (role) {
      request.headers.set("x-user-id", "caller");
      request.headers.set("x-user-role", role);
    }
    return patch(request, { params: Promise.resolve({ id }) });
  }

  it("allows admins to update the employee without a request body", async () => {
    const response = await send(ROLE.ADMIN);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, message: `Employee ${action}d successfully` });
    expect(method).toHaveBeenCalledWith(employeeId);
    expect(method).toHaveBeenCalledTimes(1);
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it.each([
    { role: null, status: 401 },
    { role: ROLE.EMPLOYEE, status: 403 },
    { role: ROLE.ADMIN, status: 400 },
  ])("checks authorization before UUID validation for $role", async ({ role, status }) => {
    expect((await send(role, "invalid")).status).toBe(status);
    expect(userService.activateEmployee).not.toHaveBeenCalled();
    expect(userService.deactivateEmployee).not.toHaveBeenCalled();
  });

  it.each([
    [new AuthorizationException("Administrator target"), 403],
    [new ItemNotFoundException("Missing"), 404],
    [new ConflictException("Already in requested state"), 409],
    [new DBException("Failed", new Error("private detail")), 500],
  ] as const)("maps service errors to HTTP responses (%s)", async (error, status) => {
    jest.mocked(method).mockRejectedValueOnce(error);
    const response = await send(ROLE.ADMIN);
    expect(response.status).toBe(status);
    const body = await response.json();
    expect(body.success).toBe(false);
    expect(body.message).not.toContain("private detail");
  });
});
