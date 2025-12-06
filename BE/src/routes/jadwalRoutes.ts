import express from "express";
import {
  importJadwal,
  getAllJadwal,
  getJadwalById,
  createJadwal,
  updateJadwal,
  deleteJadwal,
  exportJadwal,
  getJadwalStats,
  downloadTemplate,
} from "../controllers/jadwalController";
import { protect, authorize, authorizeJabatan } from "../middleware/auth";
import upload from "../middleware/uploadMiddleware";
import { UserRole, UserJabatan } from "../../lib/prisma";

const router = express.Router();

// Semua route membutuhkan autentikasi
router.use(protect);

// === ROUTES PUBLIK (UNTUK SEMUA USER TERAUTENTIKASI) ===
router.get("/", getAllJadwal);
router.get("/stats", getJadwalStats);
router.get("/:id", getJadwalById);

// === ROUTES TERPROTEKSI (ADMIN IT & DOSEN KEPALA LAB SAJA) ===
const adminRoutes = express.Router();

// Apply middleware untuk semua route admin
adminRoutes.use(
  authorize([UserRole.ADMIN, UserRole.DOSEN]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB])
);

// Template routes
adminRoutes.get("/template", downloadTemplate);

// Import/Export routes
adminRoutes.post("/import", upload.single("file"), importJadwal);
adminRoutes.get("/export", exportJadwal);

// CRUD routes
adminRoutes.post("/", createJadwal);
adminRoutes.put("/:id", updateJadwal);
adminRoutes.delete("/:id", deleteJadwal);

// Mount admin routes
router.use("/admin", adminRoutes);

export default router;
