import crypto from 'node:crypto';
import dotenv from 'dotenv';

dotenv.config();

// Ephemeral fallback secret in memory if SIPENA_SESSION_SECRET is not set
const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

export const ENV = {
  PORT: Number(process.env.PORT || 3000),
  NODE_ENV: process.env.NODE_ENV || 'development',
  GEMINI_API_KEY: process.env.GEMINI_API_KEY || '',
  SESSION_SECRET: process.env.SIPENA_SESSION_SECRET || EPHEMERAL_SESSION_SECRET,
  ADMIN_PASSCODE: process.env.SIPENA_ADMIN_PASSCODE || '',
  SCHOOL_SERVER_HOST: process.env.SCHOOL_SERVER_HOST || 'http://IP-SERVER-SEKOLAH',
};
