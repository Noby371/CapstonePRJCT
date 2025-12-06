// src/utils/jwt.ts (Perbaikan)

import jwt from "jsonwebtoken";
// Pastikan path ke file env Anda benar
import { env } from "../config/env";
import { SignOptions } from "jsonwebtoken";

export interface JwtPayload {
  userId: string;
}

export const generateToken = (payload: JwtPayload): string => {
  // ✅ Hapus 'as jwt.SignOptions' yang tidak perlu
  // Pastikan bahwa env.JWT_SECRET dan env.JWT_EXPIRE terdefinisi di env.ts
  return jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRE,
  } as SignOptions); // Menggunakan type assertion yang lebih spesifik jika diperlukan
};

export const verifyToken = (token: string): JwtPayload => {
  // ✅ Menggunakan non-null assertion (!) hanya jika Anda yakin rahasia selalu ada,
  //    tapi ini lebih aman daripada menggunakan type assertion di 'sign'.
  return jwt.verify(token, env.JWT_SECRET) as JwtPayload;
};
