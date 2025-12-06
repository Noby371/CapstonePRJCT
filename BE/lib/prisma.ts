import "dotenv/config";
import {
  PrismaClient,
  AnggaranStatus,
  AnggaranType,
  UserRole,
  UserJabatan,
  EquipmentStatus,
  ReservationStatus,
  JadwalStatus,
  EquipmentCategory,
  Hari,
  JadwalWargaStatus,
  Shift,
  Semester,
  LabStatus,
  PolicyCategory,
  TransactionType,
  AuditAction,
  AuditEntity
  // Reservation
} from "../generated/prisma/client";

import { PrismaPg } from "@prisma/adapter-pg";
import bcrypt from "bcryptjs";

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL,
});
const prisma = new PrismaClient({ adapter });

export { prisma };
export { PrismaClient };
export {
  AnggaranStatus,
  AnggaranType,
  UserRole,
  UserJabatan,
  EquipmentStatus,
  ReservationStatus,
  JadwalStatus,
  EquipmentCategory,
  Hari,
  JadwalWargaStatus,
  Shift,
  LabStatus,
  TransactionType,
  AuditAction,
  AuditEntity,
  PolicyCategory,
  // Reservation, 
  Semester
};
