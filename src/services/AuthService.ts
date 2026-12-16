
import crypto from 'crypto';
import bcrypt from "bcrypt"
import config from '@/lib/config';
import { UserPayload } from '@/types/TokenPayload';
import { InvalidTokenException, StaleRefreshException } from '@/utils/exceptions/http/AuthenticationException';
import { toRole } from '@/types/Roles';

import logger from '@/utils/logger';
import jwt from 'jsonwebtoken';
import ms from 'ms';
import { NextResponse } from 'next/server';
import { userRepo } from "@/repository/UserRepo";

type Session = UserPayload & { sid: string };
type RefreshResult = { newAccessToken: string; newRefreshToken: string; payload: UserPayload };

// The session ID survives rotation. Only the latest signed refresh token matches the digest.
function sessionRecord(sid: string, token: string) {
    return sid + ":" + crypto.createHash("sha256").update(token).digest("hex");
}


export class AuthService{
    private readonly pendingRefreshes = new Map<string, Promise<RefreshResult>>();
    private static instance:AuthService;
    constructor(
        private accessSecret=config.auth.jwtSecret,
        private expiration=config.auth.expiration,
        private refreshSecret=config.auth.refreshSecret,
        private refreshExpiration=config.auth.refreshExpiration,
        private resetExpiration=config.auth.resetExpiration

    ){}
    static getInstance():AuthService{
        if(!AuthService.instance){
            AuthService.instance=new AuthService();
        }
        return AuthService.instance;
    }

    private signTokens(session: Session) {
        const access = jwt.sign(session, this.accessSecret, {
            audience: "access", expiresIn: this.expiration,
        });
        const refresh = jwt.sign(session, this.refreshSecret, {
            audience: "refresh", jwtid: crypto.randomUUID(), expiresIn: this.refreshExpiration,
        });
        return { newAccessToken: access, newRefreshToken: refresh };
    }

    private decode(token: string, kind: "access" | "refresh"): Session {
        try {
            const secret = kind === "access" ? this.accessSecret : this.refreshSecret;
            const claims = jwt.verify(token, secret, { audience: kind, algorithms: ["HS256"] });
            if (typeof claims === "string" || typeof claims.sid !== "string" ||
                typeof claims.userId !== "string" || !claims.sid || !claims.userId) {
                throw new InvalidTokenException();
            }
            return { userId: claims.userId, userRole: claims.userRole, sid: claims.sid };
        } catch {
            throw new InvalidTokenException();
        }
    }

    async validateAccessToken(token: string): Promise<UserPayload> {
        const { userId, sid } = this.decode(token, "access");
        const session = await userRepo.getSession(userId);
        if (!session?.refresh_token?.startsWith(sid + ":") ||
            !session.refresh_token_expires_at || session.refresh_token_expires_at <= new Date()) {
            throw new InvalidTokenException();
        }
        return { userId, userRole: toRole(session.role) };
    }

    generateResetToken():{code:string,expiresAt:Date}{
          // Generate 6-digit code
    const min = 100000;
    const max = 999999;
    const code = crypto.randomInt(min, max + 1).toString();

    // Calculate expiration date (e.g., 15 minutes from now)
    const expiresAt = new Date(Date.now() + ms(this.resetExpiration));

    return { code, expiresAt };

    }
  
    setAccessCookie(res:NextResponse,token:string){
        res.cookies.set(
            'auth_token',token,{
                httpOnly:true,
                secure:config.isProduction,
                  sameSite: config.isProduction ? 'none' : 'lax',
            maxAge: Math.floor(ms(this.expiration) / 1000)
            }
        )
    }
    setRefreshCookie(res:NextResponse,token:string){
        res.cookies.set(
            'refresh_token',
            token,
            {
                httpOnly:true,
                secure:config.isProduction,
                  sameSite: config.isProduction ? 'none' : 'lax',
            maxAge: Math.floor(ms(this.refreshExpiration) / 1000)
            }

        )
    }

    private async saveSession(session: Session, previous?: string) {
        const tokens = this.signTokens(session);
        const saved = await userRepo.updateRefreshToken(
            session.userId,
            sessionRecord(session.sid, tokens.newRefreshToken),
            new Date(Date.now() + ms(this.refreshExpiration)),
            previous,
        );
        if (!saved && previous) throw new StaleRefreshException();
        if (!saved) throw new InvalidTokenException();
        return tokens;
    }

    async persistAuth(res: NextResponse, payload: UserPayload) {
        const tokens = await this.saveSession({ ...payload, sid: crypto.randomUUID() });
        this.setAccessCookie(res, tokens.newAccessToken);
        this.setRefreshCookie(res, tokens.newRefreshToken);
    }

    async persistReset(res:NextResponse,payload:UserPayload){
        //genrate token
        const {code,expiresAt}=this.generateResetToken()
        //hash the code to store in db
        const hashed=await bcrypt.hash(code,10);
        //store it in db
        if (!await userRepo.updateResetToken(payload.userId,hashed,expiresAt)) return null;
        return code;

    }
    async verifyResetToken(email: string, providedToken: string): Promise<string | false> {
        const resetData=await userRepo.getByEmail(email);
        if(!resetData.is_active || resetData.reset_password_token==null){
        logger.error('no reset token');
        return false


        }
        //check expired date
        if(!resetData.reset_password_expiresAt ||new Date()>resetData.reset_password_expiresAt) {
            logger.error('expired token');

            return false

        }

        const isMatch=await bcrypt.compare(providedToken,resetData.reset_password_token);
        if(!isMatch){
            logger.error('wrong code')

            return false


        }
        return resetData.reset_password_token;
    }

    async refresh(refreshToken: string): Promise<RefreshResult> {
        const { userId, sid } = this.decode(refreshToken, "refresh");
        const record = sessionRecord(sid, refreshToken);
        const pending = this.pendingRefreshes.get(record);
        if (pending) return pending;

        const rotation = this.rotateSession(userId, sid, record);
        this.pendingRefreshes.set(record, rotation);
        try {
            return await rotation;
        } finally {
            this.pendingRefreshes.delete(record);
        }
    }

    private async rotateSession(userId: string, sid: string, record: string): Promise<RefreshResult> {
        const session = await userRepo.getSession(userId);
        if (!session?.refresh_token?.startsWith(sid + ":") ||
            !session.refresh_token_expires_at || session.refresh_token_expires_at <= new Date()) {
            throw new InvalidTokenException();
        }
        if (session.refresh_token !== record) throw new StaleRefreshException();
        const payload = { userId, userRole: toRole(session.role) };
        const tokens = await this.saveSession({ ...payload, sid }, record);
        return { ...tokens, payload };
    }

    async logout(id:string){

        await userRepo.updateNotVerifiedUser(id);

    }

    clearAuthCookies(response: NextResponse): void {
        // ✅ Delete auth_token by setting maxAge: 0
        response.cookies.set('auth_token', '', {
            httpOnly: true,
            secure: config.isProduction,
            sameSite: config.isProduction ? 'none' : 'lax',
            maxAge: 0,  // ← Delete immediately
            path: '/',
        });

        // ✅ Delete refresh_token by setting maxAge: 0
        response.cookies.set('refresh_token', '', {
            httpOnly: true,
            secure: config.isProduction,
            sameSite: config.isProduction ? 'none' : 'lax',
            maxAge: 0,  // ← Delete immediately
            path: '/',
        });
    }
}


export const authService=AuthService.getInstance();
