import { userRepo } from "@/repository/UserRepo";
import bcrypt from "bcrypt";
import logger from "@/utils/logger";
import { ItemNotFoundException } from "@/utils/exceptions/RepoException";
import { BadRequestException } from "@/utils/exceptions/http/BadRequestException";
import { AuthorizationException } from "@/utils/exceptions/http/AuthorizationException";
import { ConflictException } from "@/utils/exceptions/http/ConflictException";
import { User, UserRole } from "@/app/generated/prisma/browser";
import { CreateUserRequest, toUserListResponse, toUserResponse, UserListResponse, UserResponse } from "@/types/User";



export class UserService {
    private static  instance:UserService
   static getInstance():UserService{
      if(!UserService.instance){
         UserService.instance=new UserService();

      }
      return UserService.instance;
   }

   async createUser(data: CreateUserRequest): Promise<UserResponse> {
      const hashedPassword = await bcrypt.hash(data.password, 10);

      const createdUser = await userRepo.createUser({
         username: data.username,
         email: data.email,
         pass_hash: hashedPassword,
         role: UserRole.EMPLOYEE,
         is_verified: false,
      });

      return toUserResponse(createdUser);
   }

   activateEmployee(userId: string): Promise<void> {
      return this.changeEmployeeStatus(userId, true);
   }

   deactivateEmployee(userId: string): Promise<void> {
      return this.changeEmployeeStatus(userId, false);
   }

   private async changeEmployeeStatus(userId: string, active: boolean): Promise<void> {
      // The conditional write checks both role and prior state atomically.
      if (await userRepo.setEmployeeActive(userId, active)) return;

      // A missing user causes getUser to throw ItemNotFoundException.
      const user = await userRepo.getUser(userId);
      if (user.role !== UserRole.EMPLOYEE) {
         throw new AuthorizationException("Only employee accounts can be activated or deactivated");
      }
      if (user.is_active === active) {
         throw new ConflictException(active ? "Employee is already active" : "Employee is already inactive");
      }
      throw new ConflictException("Employee status changed. Refresh the user list and try again.");
   }

       async updateVerifiedUser(email:string):Promise<User>{
          const updatedUser=await userRepo.updateLoggedInUser(email);
          return updatedUser;
       }
  async validateUser(email:string,pass:string ):Promise<User>{
       const targetUser = await userRepo.getByEmail(email);

         if (!targetUser) {
      throw new ItemNotFoundException("User not found");
    }
    //compare pass
    if (!bcrypt.compareSync(pass, targetUser.pass_hash || "")) {
      logger.warn("Login attempt failed: Invalid credentials");
      throw new BadRequestException("Bad request: invalid email or password");
    }
    if (!targetUser.is_active) throw new AuthorizationException("Account is inactive");
    return targetUser;
}
   async getUserByEmail(email:string):Promise<User>{
      const user=await userRepo.getByEmail(email);
      if(!user){
         logger.error('User not found');
         throw new ItemNotFoundException('user not found');
      }
      return user;
   }
   async getAllUsers():Promise<UserListResponse>
   {
      const users=await userRepo.GetAllUsers();
      return toUserListResponse(users);
   }
   async updatePassword(email: string, pass: string, resetHash: string) {
      if (!await userRepo.updateUserPassword(email, pass, resetHash)) {
         throw new BadRequestException("Invalid Token");
      }
   }

  
}

export const userService=UserService.getInstance();
