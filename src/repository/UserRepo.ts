
import { AuthorizationException } from "@/utils/exceptions/http/AuthorizationException";
import { Prisma, User, UserRole } from "@/app/generated/prisma/client";
import { prisma } from "@/lib/db";
import logger from "@/utils/logger";
import { DBException, ItemExists, ItemNotFoundException } from "@/utils/exceptions/RepoException";

export  class UserRepo{
    private static instance:UserRepo;
    static getInstance():UserRepo{
        if(!UserRepo.instance){
            UserRepo.instance=new UserRepo();
        }
        return UserRepo.instance;
    }

    private isEmailUniqueViolation(error: Prisma.PrismaClientKnownRequestError): boolean {
        const target = error.meta?.target;
        if (Array.isArray(target)) {
            return target.length === 1 && target[0] === "email";
        }
        if (typeof target === "string") {
            return target === "email" || target === "User_email_key";
        }

        const adapterError = error.meta?.driverAdapterError as {
            cause?: { constraint?: { fields?: string[]; index?: string } };
        } | undefined;
        const constraint = adapterError?.cause?.constraint;
        const fields = constraint?.fields;
        return (fields?.length === 1 && fields[0] === "email") ||
            constraint?.index === "User_email_key";
    }

    async createUser(data: {
        username: string;
        email: string;
        pass_hash: string;
        role: UserRole;
        is_verified: boolean;
    }): Promise<User> {
        try {
            return await prisma.user.create({
                data: {
                    username: data.username,
                    email: data.email.trim().toLowerCase(),
                    pass_hash: data.pass_hash,
                    role: data.role,
                    is_verified: data.is_verified,
                },
            });
        } catch (error) {
            if (error instanceof ItemExists || error instanceof DBException ||
                error instanceof ItemNotFoundException) {
                throw error;
            }
            if (error instanceof Prisma.PrismaClientKnownRequestError &&
                error.code === "P2002" && this.isEmailUniqueViolation(error)) {
                throw new ItemExists();
            }

            // Raw Prisma errors may contain the submitted password hash.
            logger.error("Error occurred while creating user");
            throw new DBException("Error creating user", new Error("Database operation failed"));
        }
    }

       async getByEmail(email:string):Promise<User>{
        try{
            const targetUser = await prisma.user.findUnique({
                where: {
                    email: email.trim().toLowerCase(),
                }
            });

            if (!targetUser) {
                throw new ItemNotFoundException(`User with email ${email} not found`);
            }

            return targetUser;
        }
        catch(err){
            if (err instanceof ItemNotFoundException) {
                throw err; // Re-throw the ItemNotFoundException
            }
            throw new DBException("Error retrieving user by email", err as Error);
        }

    }
    async getSession(userId: string) {
        try {
            return await prisma.user.findUnique({
                where: { id: userId, is_active: true },
                select: { role: true, refresh_token: true, refresh_token_expires_at: true },
            });
        } catch (err) {
            throw new DBException("Error checking session", err as Error);
        }
    }

    async updateLoggedInUser(email: string): Promise<User> {
        try {
            return await prisma.user.update({
                where: { email: email.trim().toLowerCase(), is_active: true },
                data: { last_login: new Date(), is_verified: true },
            });
        } catch (err) {
            if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") {
                throw new AuthorizationException("Account is inactive");
            }
            throw new DBException("Error updating logged-in user", err as Error);
        }
    }

    async updateRefreshToken(userId: string, token: string, expiry: Date, previous?: string) {
        try {
            const result = await prisma.user.updateMany({
                where: {
                    id: userId, is_active: true,
                    ...(previous !== undefined && { refresh_token: previous }),
                },
                data: { refresh_token: token, refresh_token_expires_at: expiry },
            });
            return result.count === 1;
        } catch (err) {
            throw new DBException("Error saving session", err as Error);
        }
    }

    async updateResetToken(userId: string, token: string, expiry: Date) {
        try {
            const result = await prisma.user.updateMany({
                where: { id: userId, is_active: true },
                data: { reset_password_token: token, reset_password_expiresAt: expiry },
            });
            return result.count === 1;
        } catch (err) {
            throw new DBException("Error saving reset code", err as Error);
        }
    }

    // A false result means no employee matched the expected previous state.
    async setEmployeeActive(userId: string, active: boolean): Promise<boolean> {
        try {
            const result = await prisma.user.updateMany({
                where: {
                    id: userId,
                    role: UserRole.EMPLOYEE,
                    is_active: !active,
                },
                data: {
                    is_active: active,
                    // Neither transition should carry credentials into a new session.
                    refresh_token: null,
                    refresh_token_expires_at: null,
                    reset_password_token: null,
                    reset_password_expiresAt: null,
                },
            });
            return result.count === 1;
        } catch {
            throw new DBException("Error updating employee status", new Error("Database operation failed"));
        }
    }

    async getUser(userId:string):Promise<User>{
     try{
        const target=await prisma.user.findUnique({
            where:{
                id:userId
            }
        })
        if(!target){
            throw new ItemNotFoundException('user not found');
        }
        return target;
     }  catch(err){
        if(err instanceof ItemNotFoundException){
            throw err
        }
        throw new DBException('Failed in getting user',err as Error);

     }

    }
    async getadminUser():Promise<User[] | null>{
        const user=await prisma.user.findMany({
            where:{
                role:UserRole.ADMIN
            }
        });
        return user;
    }
     async updateUserPassword(email:string,pass:string,resetHash:string){
        try{
        const result = await prisma.user.updateMany({
            where:{
                email:email.trim().toLowerCase(),
                is_active: true,
                reset_password_token: resetHash,
                reset_password_expiresAt: { gt: new Date() }
            },
            data:{
                pass_hash: pass,
                reset_password_token: null,
                reset_password_expiresAt: null,
                refresh_token: null,
                refresh_token_expires_at: null,
                is_verified: false,
            }
        });
        return result.count === 1;
        }
        catch(err){
            throw new DBException("Error updating user password", err as Error);
        }

     }
 async updateNotVerifiedUser(userId:string){

        await prisma.user.update({
            where:{
                id:userId
            },
            data:{
                is_verified:false,
                refresh_token:null,
                refresh_token_expires_at:null
            }
        })
        }
    async GetAllUsers():Promise<User[]>{
        try{
            const users=await prisma.user.findMany();
            return users;
        }
        catch(err){
            throw new DBException("Error retrieving all users", err as Error);
        }
    }


}
export const userRepo=UserRepo.getInstance();
