import { NextRequest } from "next/server";
import { authGuard } from "@/lib/auth/guard";
import { hasPermission, PERMISSION, ROLE } from "@/types/Roles";
import { InsufficientPermissionsException } from "@/utils/exceptions/http/AuthorizationException";

jest.mock("@/utils/logger", () => ({
  __esModule: true,
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));

const permission = PERMISSION.CREATE_EMPLOYEE;

function guardRequest(role?: string) {
  const request = new NextRequest("http://localhost/api/users", { method: "POST" });
  if (role) {
    request.headers.set("x-user-id", "user-1");
    request.headers.set("x-user-role", role);
  }
  return authGuard(request, { requirePermission: permission });
}

describe("employee creation authorization", () => {
  it("grants administrators CREATE_EMPLOYEE", () => {
    expect(hasPermission(ROLE.ADMIN, permission)).toBe(true);
  });

  it("withholds CREATE_EMPLOYEE from employees", () => {
    expect(hasPermission(ROLE.EMPLOYEE, permission)).toBe(false);
  });

  it("allows an administrator through the guard", () => {
    expect(guardRequest(ROLE.ADMIN)).toBeNull();
  });

  it("rejects an employee with insufficient permissions", () => {
    expect(() => guardRequest(ROLE.EMPLOYEE)).toThrow(InsufficientPermissionsException);
  });

  it("returns 401 without identity headers", () => {
    expect(guardRequest()?.status).toBe(401);
  });

  it("returns 401 when the request helper cannot resolve the role", () => {
    expect(guardRequest("unknown")?.status).toBe(401);
  });
});
