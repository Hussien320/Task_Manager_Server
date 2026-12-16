import { userRepo } from "@/repository/UserRepo";
import { userService } from "@/services/UserService";
import { DBException, ItemNotFoundException } from "@/utils/exceptions/RepoException";
import handleRouteError from "@/utils/handleRouteError";

jest.mock("@/repository/UserRepo", () => ({
  userRepo: { setEmployeeActive: jest.fn(), getUser: jest.fn(), GetAllUsers: jest.fn() },
}));
jest.mock("@/utils/logger", () => ({ warn: jest.fn(), error: jest.fn() }));

const update = jest.mocked(userRepo.setEmployeeActive);
const lookup = userRepo.getUser as jest.Mock;

it("returns an empty collection when there are no users", async () => {
  jest.mocked(userRepo.GetAllUsers).mockResolvedValue([]);
  await expect(userService.getAllUsers()).resolves.toEqual({ users: [], total: 0 });
});

describe.each([true, false])("employee status requested: %s", active => {
  const change = () => active
    ? userService.activateEmployee("employee-id")
    : userService.deactivateEmployee("employee-id");

  beforeEach(() => {
    jest.resetAllMocks();
    update.mockResolvedValue(false);
  });

  it("uses one conditional write on success", async () => {
    update.mockResolvedValue(true);
    await expect(change()).resolves.toBeUndefined();
    expect(update).toHaveBeenCalledWith("employee-id", active);
    expect(lookup).not.toHaveBeenCalled();
  });

  it("preserves missing user errors", async () => {
    lookup.mockRejectedValue(new ItemNotFoundException("User not found"));
    await expect(change()).rejects.toBeInstanceOf(ItemNotFoundException);
  });

  it("rejects administrator targets before reporting status conflicts", async () => {
    lookup.mockResolvedValue({ role: "ADMIN", is_active: active });
    const response = await change().catch(error => handleRouteError(error));
    expect(response).toMatchObject({ status: 403 });
  });

  it.each([true, false])("returns 409 when the subsequent read shows active=%s", async current => {
    lookup.mockResolvedValue({ role: "EMPLOYEE", is_active: current });
    const response = await change().catch(error => handleRouteError(error));
    expect(response).toMatchObject({ status: 409 });
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("propagates database failures without retrying", async () => {
    update.mockRejectedValue(new DBException("Update failed", new Error()));
    await expect(change()).rejects.toBeInstanceOf(DBException);
    expect(lookup).not.toHaveBeenCalled();
  });
});
