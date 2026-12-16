import { NextResponse, type NextRequest } from "next/server";
import { GET, POST } from "@/app/api/users/route";
import { UserRole } from "@/app/generated/prisma/enums";
import { authGuard } from "@/lib/auth/guard";
import { userService } from "@/services/UserService";
import { PERMISSION } from "@/types/Roles";
import { AuthenticationException } from "@/utils/exceptions/http/AuthenticationException";
import { InsufficientPermissionsException, InvalidRoleException } from "@/utils/exceptions/http/AuthorizationException";
import { BadRequestException } from "@/utils/exceptions/http/BadRequestException";
import { DBException, ItemExists } from "@/utils/exceptions/RepoException";

jest.mock("@/lib/auth/guard", () => ({ authGuard: jest.fn() }));
jest.mock("@/services/UserService", () => ({
  userService: { createUser: jest.fn(), getAllUsers: jest.fn() },
}));
jest.mock("@/utils/logger", () => ({
  __esModule: true,
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));

const mockedGuard = authGuard as jest.MockedFunction<typeof authGuard>;
const mockedUserService = userService as jest.Mocked<typeof userService>;

function makeRequest(body: unknown, { invalidJson = false } = {}): NextRequest {
  return {
    json: invalidJson
      ? jest.fn().mockRejectedValue(new SyntaxError("Unexpected token"))
      : jest.fn().mockResolvedValue(body),
  } as unknown as NextRequest;
}

const validBody = { username: "John Smith", email: "john@example.com", password: "Example123!" };
const createdUser = {
  id: "user-1",
  is_active: true,
  name: validBody.username,
  email: validBody.email,
  role: UserRole.EMPLOYEE,
  is_verified: false,
};

beforeEach(() => {
  jest.clearAllMocks();
  mockedGuard.mockReturnValue(null);
  mockedUserService.createUser.mockResolvedValue(createdUser);
});

describe("POST /api/users", () => {
  it("requires CREATE_EMPLOYEE and returns only the public employee data without cookies", async () => {
    const request = makeRequest(validBody);
    const response = await POST(request);
    expect(mockedGuard).toHaveBeenCalledWith(request, { requirePermission: PERMISSION.CREATE_EMPLOYEE });
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({
      success: true, message: "User created successfully", data: createdUser,
    });
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("passes only the trimmed fields to the service exactly once", async () => {
    const response = await POST(makeRequest({
      username: " John Smith ", email: " john@example.com ", password: " Example123! ",
    }));
    expect(response.status).toBe(201);
    expect(mockedUserService.createUser.mock.calls).toEqual([[validBody]]);
  });

  describe("authorization", () => {
    it("returns the guard response unchanged before reading JSON", async () => {
      const blocked = NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
      mockedGuard.mockReturnValueOnce(blocked);
      const request = makeRequest(validBody);
      expect(await POST(request)).toBe(blocked);
      expect(request.json).not.toHaveBeenCalled();
      expect(mockedUserService.createUser).not.toHaveBeenCalled();
    });

    it.each([
      [new AuthenticationException(), 401, "AuthenticationException", "Authentication failed. Please login again."],
      [new InvalidRoleException("Unknown role"), 403, "InvalidRoleException", "Invalid user role"],
      [new InsufficientPermissionsException(), 403, "InsufficientPermissionsException", "You do not have permission to create users"],
    ] as const)("handles %s before reading JSON", async (error, status, errorType, message) => {
      mockedGuard.mockImplementationOnce(() => { throw error; });
      const request = makeRequest(validBody);
      const response = await POST(request);
      expect(response.status).toBe(status);
      expect(await response.json()).toEqual({ success: false, message, errorType });
      expect(request.json).not.toHaveBeenCalled();
      expect(mockedUserService.createUser).not.toHaveBeenCalled();
    });
  });

  describe("request body validation", () => {
    async function expectInvalid(body: unknown) {
      const response = await POST(makeRequest(body));
      expect(response.status).toBe(400);
      const json = await response.json();
      expect(json).toMatchObject({
        success: false, errorType: "BadRequestException",
        message: "BadRequestException: Invalid user credentials",
      });
      expect(json.errors.length).toBeGreaterThan(0);
      expect(mockedUserService.createUser).not.toHaveBeenCalled();
      return json.errors;
    }

    it("rejects malformed JSON", async () => {
      const response = await POST(makeRequest(null, { invalidJson: true }));
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        success: false, errorType: "BadRequestException",
        message: "BadRequestException: Bad request: request body must be valid JSON",
      });
      expect(mockedUserService.createUser).not.toHaveBeenCalled();
    });

    it("reports every missing field for an empty object", async () => {
      const errors = await expectInvalid({});
      for (const field of Object.keys(validBody)) {
        expect(errors).toContainEqual({ path: [field], message: expect.any(String) });
      }
    });

    it.each(["username", "email", "password"])("rejects missing or non-string %s", async (field) => {
      const missing = Object.fromEntries(Object.entries(validBody).filter(([key]) => key !== field));
      for (const body of [missing, { ...validBody, [field]: 123 }]) {
        expect(await expectInvalid(body)).toContainEqual({ path: [field], message: expect.any(String) });
      }
    });

    it.each([
      ["username", "   ", "Username is required"],
      ["username", "J", "Username must be at least 2 characters"],
      ["username", "a".repeat(101), "Username is too long"],
      ["email", "invalid", "Invalid email format"],
      ["email", "a".repeat(250) + "@ex.com", "Email is too long"],
      ["password", "12345", "Password must be at least 6 characters"],
      ["password", "a".repeat(73), "Password must not exceed 72 bytes"],
      ["password", "é".repeat(37), "Password must not exceed 72 bytes"],
    ])("rejects invalid %s (case %#)", async (field, value, message) => {
      expect(await expectInvalid({ ...validBody, [field]: value })).toContainEqual({ path: [field], message });
    });

    it.each([
      ["username", "Jo"], ["username", "a".repeat(100)],
      ["password", "123456"], ["password", "a".repeat(72)], ["password", "é".repeat(36)],
    ])("accepts valid %s boundary (case %#)", async (field, value) => {
      const body = { ...validBody, [field]: value };
      expect((await POST(makeRequest(body))).status).toBe(201);
      expect(mockedUserService.createUser).toHaveBeenCalledWith(body);
    });

    it.each([
      "role", "is_verified", "is_active", "pass_hash", "refresh_token", "reset_password_token",
      "id", "created_at", "updated_at", "last_login", "confirmPassword",
    ])("rejects client-supplied %s", async (field) => {
      const value = field === "is_active" ? false : field === "role" ? "ADMIN" : field === "is_verified" ? true : "unexpected";
      await expectInvalid({ ...validBody, [field]: value });
    });
  });

  describe("service failures", () => {
    it.each([
      [new ItemExists(), 400, "ItemExists", "Email already exists"],
      [new BadRequestException("Invalid input"), 400, "BadRequestException", "BadRequestException: Invalid input"],
      [new DBException("Insert failed", new Error("private driver detail")), 500, "DBException", "Database error while processing POST /api/users"],
      [new Error("private internal detail"), 500, "UnknownError", "Internal server error"],
    ] as const)("maps %s to a public error response", async (error, status, errorType, message) => {
      mockedUserService.createUser.mockRejectedValueOnce(error);
      const response = await POST(makeRequest(validBody));
      expect(response.status).toBe(status);
      expect(await response.json()).toEqual({ success: false, message, errorType });
    });
  });
});

describe("GET /api/users", () => {
  it("preserves the list permission, user data and total", async () => {
    mockedUserService.getAllUsers.mockResolvedValueOnce({ users: [createdUser], total: 1 });
    const request = makeRequest(null);
    const response = await GET(request);
    expect(mockedGuard).toHaveBeenCalledWith(request, { requirePermission: PERMISSION.READ_ALL_EMPLOYEES });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, data: [createdUser], meta: { total: 1 } });
    expect(mockedUserService.createUser).not.toHaveBeenCalled();
  });
});
