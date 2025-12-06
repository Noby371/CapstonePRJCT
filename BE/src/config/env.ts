// src/config/env.ts (Perbaikan Menggunakan Zod)

import "dotenv/config"; // ✅ Pastikan ini ada di baris teratas untuk memuat .env
import { z } from "zod";

// --- 1. Definisikan Schema Validasi ---
const envSchema = z.object({
  // URL & SECRET: Wajib ada, divalidasi sebagai string
  DATABASE_URL: z
    .string()
    .url({ message: "DATABASE_URL harus berupa URL yang valid." }),
  JWT_SECRET: z.string().min(1, { message: "JWT_SECRET wajib diisi." }),

  // ✅ FIX: JWT_EXPIRE: Memastikan string dan memberikan nilai default jika hilang.
  //   Jika hilang, nilainya akan menjadi '1d' (valid timespan).
  JWT_EXPIRE: z
    .string()
    .min(1, { message: "JWT_EXPIRE wajib diisi." })
    .default("1d"),

  // PORT: Menggunakan z.coerce.number() untuk mengubah string menjadi number
  PORT: z.coerce.number().default(3000),

  // NODE_ENV: Default 'development'
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),

  // CORS: Default ke localhost jika tidak diset
  CORS_ORIGIN: z.string().default("http://localhost:3000"),
});

// --- 2. Validasi, Type Infer, dan Export ---

// Tentukan tipe yang dihasilkan oleh Zod untuk penggunaan type-safe
type EnvType = z.infer<typeof envSchema>;

let env: EnvType;

try {
  // Parsing process.env. Ini akan melempar error jika ada yang tidak valid.
  // Zod secara otomatis mengisi nilai default (seperti PORT, NODE_ENV, JWT_EXPIRE)
  env = envSchema.parse(process.env);
} catch (error) {
  // Tangkap error validasi Zod dan hentikan aplikasi
  console.error("❌ Invalid environment variables:");

  if (error instanceof z.ZodError) {
    console.error(
      error.issues
        .map(
          (issue) =>
            // ✅ Solusi: Bungkus issue.path[0] dengan String()
            `[${String(issue.path[0])}]: ${issue.message}`
        )
        .join("\n")
    );
  } else {
    console.error(error);
  }

  process.exit(1);
}

// ✅ 3. EXPORT DI TOP LEVEL
export { env };
