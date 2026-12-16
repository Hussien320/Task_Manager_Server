import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authGuard } from "@/lib/auth/guard";
import { userService } from "@/services/UserService";
import { PERMISSION, ROLE } from "@/types/Roles";
import { BadRequestException } from "@/utils/exceptions/http/BadRequestException";
import handleRouteError from "@/utils/handleRouteError";

const employeeId = z.uuid();

export function employeeStatusHandler(action: "activate" | "deactivate") {
  return async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    try {
      const denied = authGuard(request, {
        requireRole: ROLE.ADMIN,
        requirePermission: action === "activate" ? PERMISSION.UPDATE_EMPLOYEE : PERMISSION.DELETE_EMPLOYEE,
      });
      if (denied) return denied;

      const { id } = await params;
      if (!employeeId.safeParse(id).success) {
        throw new BadRequestException("Employee ID must be a valid UUID");
      }

      if (action === "activate") await userService.activateEmployee(id);
      else await userService.deactivateEmployee(id);

      return NextResponse.json({
        success: true,
        message: action === "activate" ? "Employee activated successfully" : "Employee deactivated successfully",
      });
    } catch (error) {
      return handleRouteError(error, {
        operation: `PATCH /api/users/[id]/${action}`,
        permissionMessage: `You do not have permission to ${action} employees`,
        itemNotFoundMessage: "Employee not found",
      });
    }
  };
}
