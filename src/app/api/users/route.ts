import { authGuard } from "@/lib/auth/guard";
import { createUserSchema } from "@/schemaValidations/schema";
import { userService } from "@/services/UserService";
import { PERMISSION } from "@/types/Roles";
import { BadRequestException } from "@/utils/exceptions/http/BadRequestException";
import handleRouteError from "@/utils/handleRouteError";
import { NextRequest, NextResponse } from "next/server";

export async  function GET(request:NextRequest){
    try{
        const autherror=authGuard(request,{requirePermission:PERMISSION.READ_ALL_EMPLOYEES});
        if(autherror) return autherror;
        const mappedResult=await userService.getAllUsers();
      return NextResponse.json({
        success:true,
        data:mappedResult.users,
        meta:{
            total:mappedResult.total
        }
      },{status:200})
    }
    catch(error){
        return handleRouteError(error, {
            operation: 'GET /api/users',
            permissionMessage: 'You do not have permission to view users',
            itemNotFoundMessage: 'No users found',
        });
    }
    
}

export async function POST(request: NextRequest) {
    try {
        const authError = authGuard(request, {
            requirePermission: PERMISSION.CREATE_EMPLOYEE
        });
        if (authError) return authError;

        let body;
        try {
            body = await request.json();
        } catch {
            throw new BadRequestException("Bad request: request body must be valid JSON");
        }

        const parsed = createUserSchema.safeParse(body);
        if (!parsed.success) {
            throw new BadRequestException("Invalid user credentials", {
                errors: parsed.error.issues.map((issue) => ({
                    path: issue.path,
                    message: issue.message,
                })),
            });
        }

        const mappedResult = await userService.createUser(parsed.data);
        return NextResponse.json({
            success: true,
            message: "User created successfully",
            data: mappedResult
        }, { status: 201 });
    } catch (error) {
        return handleRouteError(error, {
            operation: "POST /api/users",
            permissionMessage: "You do not have permission to create users",
            itemExistsMessage: "Email already exists"
        });
    }
}
