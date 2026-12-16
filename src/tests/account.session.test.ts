import bcrypt from "bcrypt";
import { NextRequest, NextResponse } from "next/server";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as verifyReset } from "@/app/api/auth/verify-reset/route";
import { prisma } from "@/lib/db";
import { proxy } from "@/proxy";
import { AuthService } from "@/services/AuthService";
import { userService } from "@/services/UserService";
import { ROLE } from "@/types/Roles";
import { InvalidTokenException, StaleRefreshException } from "@/utils/exceptions/http/AuthenticationException";

jest.mock("@/lib/db", () => ({
  prisma: { user: { findUnique: jest.fn(), updateMany: jest.fn(), update: jest.fn() } },
}));
jest.mock("@/app/generated/prisma/client", () => ({ UserRole: { EMPLOYEE: "EMPLOYEE" } }));
jest.mock("@/utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));
jest.mock("@/lib/config", () => ({
  auth: { jwtSecret: "test-access", refreshSecret: "test-refresh", expiration: "15m", refreshExpiration: "7d" },
}));

const auth = AuthService.getInstance();
const identity = { userId: "employee", userRole: ROLE.EMPLOYEE };
const account = {
  id: identity.userId, role: "EMPLOYEE", email: "employee@example.com",
  pass_hash: bcrypt.hashSync("test-password", 4), is_active: true, is_verified: false,
  refresh_token: null, refresh_token_expires_at: null,
  reset_password_token: null, reset_password_expiresAt: null,
};
const row: Record<string, unknown> = {};
const matches = (where: Record<string, unknown>) =>
  Object.entries(where).every(([key, value]) => {
    if (key === "reset_password_expiresAt" && value && typeof value === "object" &&
        "gt" in value && value.gt instanceof Date) {
      const expiry = row[key];
      return expiry instanceof Date && expiry > value.gt;
    }
    return row[key] === value;
  });

beforeEach(() => {
  jest.resetAllMocks();
  Object.assign(row, account);
  (prisma.user.findUnique as jest.Mock).mockImplementation(({ where }) => matches(where) ? { ...row } : null);
  (prisma.user.updateMany as jest.Mock).mockImplementation(({ where, data }) => {
    if (!matches(where)) return { count: 0 };
    Object.assign(row, data);
    return { count: 1 };
  });
});

async function issue() {
  const response = new NextResponse();
  await auth.persistAuth(response, identity);
  return {
    access: response.cookies.get("auth_token")!.value,
    refresh: response.cookies.get("refresh_token")!.value,
  };
}

it.each([true, false])("resets the password and revokes any session (logged in: %s)", async loggedIn => {
  const tokens = loggedIn ? await issue() : null;
  row.is_verified = loggedIn;
  row.reset_password_token = bcrypt.hashSync("123456", 4);
  row.reset_password_expiresAt = new Date(Date.now() + 60000);
  const response = await verifyReset(new NextRequest("http://localhost/api/auth/verify-reset", {
    method: "POST",
    body: JSON.stringify({ email: account.email, token: "123456", password: "new-password" }),
  }));
  expect(response.status).toBe(200);
  expect(await bcrypt.compare("new-password", String(row.pass_hash))).toBe(true);
  expect(row).toMatchObject({
    reset_password_token: null, reset_password_expiresAt: null,
    refresh_token: null, refresh_token_expires_at: null, is_verified: false, is_active: true,
  });
  if (tokens) {
    await expect(auth.validateAccessToken(tokens.access)).rejects.toThrow(InvalidTokenException);
    await expect(auth.refresh(tokens.refresh)).rejects.toThrow(InvalidTokenException);
  }
});

it("leaves the session intact if the reset code expired before the write", async () => {
  const tokens = await issue();
  row.reset_password_token = "stored-hash";
  row.reset_password_expiresAt = new Date(Date.now() - 1000);
  await expect(userService.updatePassword(account.email, "new-hash", "stored-hash")).rejects.toThrow();
  expect(row.pass_hash).toBe(account.pass_hash);
  await expect(auth.validateAccessToken(tokens.access)).resolves.toEqual(identity);
});

it("rejects inactive login before updating verification or issuing cookies", async () => {
  row.is_active = false;
  const response = await login(new NextRequest("http://localhost/api/auth/login", {
    method: "POST", body: JSON.stringify({ email: account.email, password: "test-password" }),
  }));
  expect(response.status).toBe(403);
  expect(response.headers.get("set-cookie")).toBeNull();
  expect(prisma.user.update).not.toHaveBeenCalled();
  expect(prisma.user.updateMany).not.toHaveBeenCalled();
});

it("blocks both tokens immediately and keeps them invalid after reactivation and fresh login", async () => {
  const old = await issue();
  await expect(auth.validateAccessToken(old.access)).resolves.toEqual(identity);
  await userService.deactivateEmployee(account.id);
  for (const [path, status] of [["/api/users", 401], ["/products", 307]] as const) {
    const request = new NextRequest("http://localhost" + path);
    request.cookies.set("auth_token", old.access);
    request.cookies.set("refresh_token", old.refresh);
    expect((await proxy(request)).status).toBe(status);
  }
  await userService.activateEmployee(account.id);
  await expect(auth.validateAccessToken(old.access)).rejects.toThrow(InvalidTokenException);
  const fresh = await issue();
  await expect(auth.validateAccessToken(old.access)).rejects.toThrow(InvalidTokenException);
  await expect(auth.refresh(old.refresh)).rejects.toThrow(InvalidTokenException);
  await expect(auth.validateAccessToken(fresh.access)).resolves.toEqual(identity);
});

it("rotates refresh tokens once and refuses to interchange token types", async () => {
  const tokens = await issue();
  await expect(auth.validateAccessToken(tokens.refresh)).rejects.toThrow(InvalidTokenException);
  const next = await auth.refresh(tokens.refresh);
  await expect(auth.refresh(tokens.refresh)).rejects.toThrow(InvalidTokenException);
  await expect(auth.validateAccessToken(next.newAccessToken)).resolves.toEqual(identity);
  await expect(auth.refresh(next.newRefreshToken)).resolves.toBeDefined();
});

it("shares one rotation across concurrent requests and rejects later reuse", async () => {
  const { refresh } = await issue();
  const results = await Promise.all([auth.refresh(refresh), auth.refresh(refresh), auth.refresh(refresh)]);
  expect(results[1]).toEqual(results[0]);
  expect(results[2]).toEqual(results[0]);
  expect(prisma.user.updateMany).toHaveBeenCalledTimes(2); // login and one rotation
  await expect(auth.refresh(refresh)).rejects.toThrow(StaleRefreshException);
  await expect(auth.validateAccessToken(results[0].newAccessToken)).resolves.toEqual(identity);
});

it("does not retain a failed in-flight refresh", async () => {
  const { refresh } = await issue();
  (prisma.user.findUnique as jest.Mock).mockRejectedValueOnce(new Error("offline"));
  await expect(auth.refresh(refresh)).rejects.toMatchObject({ name: "DBException" });
  await expect(auth.refresh(refresh)).resolves.toMatchObject({ payload: identity });
});

it("only one worker can rotate the same stored token", async () => {
  const { refresh } = await issue();
  const results = await Promise.allSettled([auth.refresh(refresh), new AuthService().refresh(refresh)]);
  expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
  expect(results.find(r => r.status === "rejected")?.reason).toBeInstanceOf(StaleRefreshException);
});

it("rejects an inactive account even when stored credentials remain", async () => {
  const tokens = await issue();
  row.is_active = false;
  row.reset_password_token = bcrypt.hashSync("123456", 4);
  row.reset_password_expiresAt = new Date(Date.now() + 60000);
  await expect(auth.verifyResetToken(account.email, "123456")).resolves.toBe(false);
  await expect(auth.validateAccessToken(tokens.access)).rejects.toThrow(InvalidTokenException);
  await expect(auth.refresh(tokens.refresh)).rejects.toThrow(InvalidTokenException);
  await expect(issue()).rejects.toThrow(InvalidTokenException);
});
