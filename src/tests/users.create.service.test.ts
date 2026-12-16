import bcrypt from "bcrypt";
import { UserRole } from "@/app/generated/prisma/enums";
import { userRepo } from "@/repository/UserRepo";
import { userService } from "@/services/UserService";
import { DBException, ItemExists } from "@/utils/exceptions/RepoException";

jest.mock("@/repository/UserRepo", () => ({ userRepo: { createUser: jest.fn() } }));
jest.mock("@/utils/logger", () => ({
  __esModule: true,
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));

const mockedRepo = userRepo as jest.Mocked<typeof userRepo>;
const input = { username: "John Smith", email: "john@example.com", password: "Example123!" };

describe("UserService.createUser", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    mockedRepo.createUser.mockImplementation(async (data) => ({
      ...data,
      id: "user-1",
      is_active: true,
      last_login: null,
      refresh_token: "private-refresh",
      refresh_token_expires_at: null,
      reset_password_token: "private-reset",
      reset_password_expiresAt: null,
      created_at: new Date(),
      updated_at: new Date(),
    }));
  });

  afterEach(() => jest.restoreAllMocks());

  it("persists only the employee fields and a cost-10 bcrypt hash", async () => {
    await userService.createUser(input);
    expect(mockedRepo.createUser).toHaveBeenCalledTimes(1);
    const [data] = mockedRepo.createUser.mock.calls[0];
    expect(data).toStrictEqual({
      username: input.username, email: input.email, role: UserRole.EMPLOYEE,
      is_verified: false, pass_hash: expect.any(String),
    });
    expect(data.pass_hash).not.toBe(input.password);
    expect(bcrypt.getRounds(data.pass_hash)).toBe(10);
    expect(await bcrypt.compare(input.password, data.pass_hash)).toBe(true);
  });

  it("ignores privileged overrides and maps only public fields", async () => {
    const untrusted = { ...input, role: UserRole.ADMIN, is_verified: true };
    const result = await userService.createUser(untrusted);
    expect(mockedRepo.createUser.mock.calls[0][0]).toMatchObject({
      role: UserRole.EMPLOYEE, is_verified: false,
    });
    expect(result).toStrictEqual({
      id: "user-1", is_active: true,
      name: input.username, email: input.email, role: UserRole.EMPLOYEE, is_verified: false,
    });
  });

  it.each([new ItemExists(), new DBException("Insert failed", new Error())])(
    "propagates %s unchanged", async (error) => {
      mockedRepo.createUser.mockRejectedValueOnce(error);
      await expect(userService.createUser(input)).rejects.toBe(error);
    }
  );

  it("does not persist a user if hashing fails", async () => {
    const error = new Error("Hash failed");
    jest.spyOn(bcrypt, "hash").mockImplementationOnce(() => Promise.reject(error));
    await expect(userService.createUser(input)).rejects.toBe(error);
    expect(mockedRepo.createUser).not.toHaveBeenCalled();
  });
});
