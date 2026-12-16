import { prisma } from "@/lib/db";
import { userRepo } from "@/repository/UserRepo";
import { DBException } from "@/utils/exceptions/RepoException";

jest.mock("@/lib/db", () => ({ prisma: { user: { updateMany: jest.fn() } } }));
jest.mock("@/utils/logger", () => ({}));
jest.mock("@/app/generated/prisma/client", () => ({
  UserRole: { EMPLOYEE: "EMPLOYEE" },
}));

const update = jest.mocked(prisma.user.updateMany);

describe("UserRepo.setEmployeeActive", () => {
  beforeEach(() => { update.mockReset(); });

  it.each([true, false])("sets active to %s only for employees in the opposite state", async active => {
    update.mockResolvedValueOnce({ count: 1 });
    await expect(userRepo.setEmployeeActive("user-1", active)).resolves.toBe(true);
    expect(update).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith({
      where: { id: "user-1", role: "EMPLOYEE", is_active: !active },
      data: {
        is_active: active,
        refresh_token: null,
        refresh_token_expires_at: null,
        reset_password_token: null,
        reset_password_expiresAt: null,
      },
    });
  });

  it("reports when no row matched", async () => {
    update.mockResolvedValueOnce({ count: 0 });
    await expect(userRepo.setEmployeeActive("user-1", false)).resolves.toBe(false);
  });

  it("wraps database failures", async () => {
    update.mockRejectedValueOnce(new Error("driver failure"));
    await expect(userRepo.setEmployeeActive("user-1", false)).rejects.toBeInstanceOf(DBException);
  });
});
