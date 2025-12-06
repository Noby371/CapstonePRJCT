import { z } from "zod";

export const registerSchema = z.object({
  name: z.string().min(1),
  username: z.string().min(1),
  email: z.string().email(),
  password: z.string().min(6),
  role: z.enum(["ADMIN", "DOSEN", "MAHASISWA", "GUEST"]),
  jabatan: z
    .enum([
      "ADMIN_IT",
      "DOSEN_KEPALA_LAB",
      "DOSEN_PENGAJAR",
      "MAHASISWA_REGULER",
      "MAHASISWA_WARGA_LAB",
      "GUEST"
    ])
    .optional(),
  phone: z.string().optional(),

  // Kepala Lab
  nidn: z.string().optional(),
  department: z.string().optional(),
  position: z.string().optional(),

  // Mahasiswa
  npm: z.string().optional(),
  prodi: z.string().optional(),
  angkatan: z.number().optional(),
});

export const loginSchema = z.object({
  identifier: z.string().min(1), // email / nidn / npm
  password: z.string().min(1),
});
