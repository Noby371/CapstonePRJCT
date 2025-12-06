import express from "express";
import {
  importAnggaran,
  getAllAnggaran,
  getAnggaranById,
  createAnggaran,
  updateAnggaran,
  deleteAnggaran,
  exportAnggaran,
  getAnggaranStats,
  exportTemplateImport,
  approveAnggaran,
  updateStatusAnggaran,
  updateRealisasiAnggaran,
} from "../controllers/anggaranController";
import { authenticate, authorize, authorizeJabatan } from "../middleware/auth";
import { UserRole, UserJabatan } from "../../lib/prisma";
import upload from "../middleware/uploadMiddleware";

const router = express.Router();

// Semua route membutuhkan autentikasi
router.use(authenticate);

// ============================================
// ROUTES UNTUK SEMUA USER YANG TERAUTENTIKASI
// ============================================

// Get semua anggaran (dengan pagination & filter)
router.get("/", getAllAnggaran);

// Get statistik anggaran
router.get("/stats", getAnggaranStats);

// Get anggaran by ID
router.get("/:id", getAnggaranById);

// Export template import (semua user bisa download template)
router.get("/export/template", exportTemplateImport);

// ============================================
// ROUTES KHUSUS ADMIN & DOSEN KEPALA LAB
// ============================================

// Import anggaran dari Excel
router.post(
  "/import",
  authorize([UserRole.ADMIN, UserRole.DOSEN]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  upload.single("file"),
  importAnggaran
);

// Create anggaran baru
router.post(
  "/",
  authorize([UserRole.ADMIN, UserRole.DOSEN]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  createAnggaran
);

// Export anggaran ke Excel
router.get(
  "/export/data",
  authorize([UserRole.ADMIN, UserRole.DOSEN]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  exportAnggaran
);

// Update anggaran
router.put(
  "/:id",
  authorize([UserRole.ADMIN, UserRole.DOSEN]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  updateAnggaran
);

// Delete anggaran
router.delete(
  "/:id",
  authorize([UserRole.ADMIN, UserRole.DOSEN]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  deleteAnggaran
);

// ============================================
// ROUTES KHUSUS ADMIN UNTUK APPROVAL
// ============================================

// Approve anggaran (hanya admin)
router.post(
  "/:id/approve",
  authorize([UserRole.ADMIN]), // Hanya ADMIN
  approveAnggaran
);

// routes/anggaranRoutes.ts
router.post(
  "/:id/realisasi",
  authenticate,
  authorize([UserRole.ADMIN, UserRole.DOSEN]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  updateRealisasiAnggaran
);

// Update status anggaran (hanya admin untuk status tertentu)
router.put(
  "/:id/status",
  authorize([UserRole.ADMIN]), // Hanya ADMIN
  updateStatusAnggaran
);

export default router;
