import { Router } from "express";
import {
  createJadwalWargaLab,
  getAllJadwalWargaLab,
  getJadwalWargaLabById,
  updateJadwalWargaLab,
  deleteJadwalWargaLab,
  getJadwalByUserId,
  getJadwalByLaboratorium,
  getJadwalHariIni,
  getJadwalStats,
  bulkCreateJadwal,
} from "../controllers/jadwalWargaLabController";
import { authenticate, authorize, authorizeJabatan } from "../middleware/auth";
import { UserRole, UserJabatan } from "../../lib/prisma";

const router = Router();

// Public routes
router.get("/hari-ini", getJadwalHariIni);
router.get("/laboratorium/:laboratorium", getJadwalByLaboratorium);

// Protected routes
router.use(authenticate);

router.get("/", getAllJadwalWargaLab);
router.get("/stats", getJadwalStats);
router.get("/user/:userId", getJadwalByUserId);
router.get("/:id", getJadwalWargaLabById);

// Admin only routes
router.post(
  "/",
  authorize([UserRole.admin, UserRole.dosen]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  createJadwalWargaLab
);
router.post(
  "/bulk",
  authorize([UserRole.admin, UserRole.dosen]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  bulkCreateJadwal
);
router.put(
  "/:id",
  authorize([UserRole.admin, UserRole.dosen]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  updateJadwalWargaLab
);
router.delete(
  "/:id",
  authorize([UserRole.admin, UserRole.dosen]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  deleteJadwalWargaLab
);

export default router;
