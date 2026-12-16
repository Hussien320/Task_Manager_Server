import { StringValue } from "ms";
import dotenv from "dotenv";
dotenv.config();

function requiredSecret(name: "JWT_SECRET" | "JWT_REFRESH_SECRET"): string {
  const value = process.env[name];
  if (!value?.trim()) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

const config = {
  NODE_ENV: process.env.NODE_ENV || "production",
  isProduction: process.env.NODE_ENV === "production",
  auth: {
    jwtSecret: requiredSecret("JWT_SECRET"),
    expiration: (process.env.JWT_EXPIRATION || "15m") as StringValue,
    refreshSecret: requiredSecret("JWT_REFRESH_SECRET"),
    refreshExpiration: (process.env.JWT_REFRESH_EXPIRATION || "7d") as StringValue,
    resetExpiration: (process.env.JWT_RESET_EXPIRATION || "15m") as StringValue,
  },
};

export default config;
