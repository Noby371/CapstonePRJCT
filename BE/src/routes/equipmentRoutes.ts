// routes/equipmentRoutes.ts
import { Router } from "express";
import {
  createEquipment,
  getAllEquipment,
  getEquipmentById,
  updateEquipment,
  deleteEquipment,
  updateEquipmentStatus,
  recordMaintenance,
  getEquipmentStats,
  getAvailableEquipmentForTimePeriod,
  markEquipmentDamaged,
  bulkUpdateToMaintenance,
  bulkUpdateToAvailable,
  getEligibleForMaintenance,
  getAllAvailableEquipmentForReservation,
} from "../controllers/equipmentController";
import { authenticate, authorize, authorizeJabatan } from "../middleware/auth";
import { UserRole, UserJabatan } from "../../lib/prisma";

const router = Router();

// Semua route membutuhkan autentikasi
router.use(authenticate);

// ============================================
// PUBLIC ROUTES (untuk semua user yang terautentikasi)
// ============================================

// 1. Cek ketersediaan equipment untuk periode tertentu
router.get(
  "/availability/check",
  authorize([UserRole.admin, UserRole.dosen, UserRole.mahasiswa]),
  authorizeJabatan([
    UserJabatan.ADMIN_IT,
    UserJabatan.DOSEN_BIASA,
    UserJabatan.DOSEN_KEPALA_LAB,
    UserJabatan.MAHASISWA_BIASA,
    UserJabatan.MAHASISWA_WARGA_LAB,
  ]),
  getAvailableEquipmentForTimePeriod
);

// 2. Daftar semua equipment yang tersedia untuk peminjaman (tanpa filter waktu)
router.get(
  "/availability/list",
  authorize([UserRole.admin, UserRole.dosen, UserRole.mahasiswa]),
  authorizeJabatan([
    UserJabatan.ADMIN_IT,
    UserJabatan.DOSEN_BIASA,
    UserJabatan.DOSEN_KEPALA_LAB,
    UserJabatan.MAHASISWA_BIASA,
    UserJabatan.MAHASISWA_WARGA_LAB,
  ]),
  getAllAvailableEquipmentForReservation
);

// 3. Statistik equipment (bisa dilihat oleh semua user untuk transparansi)
router.get(
  "/stats",
  authorize([UserRole.admin, UserRole.dosen, UserRole.mahasiswa]),
  authorizeJabatan([
    UserJabatan.ADMIN_IT,
    UserJabatan.DOSEN_BIASA,
    UserJabatan.DOSEN_KEPALA_LAB,
    UserJabatan.MAHASISWA_BIASA,
    UserJabatan.MAHASISWA_WARGA_LAB,
  ]),
  getEquipmentStats
);

// 4. Detail equipment spesifik (bisa dilihat oleh semua user)
router.get(
  "/:id",
  authorize([UserRole.admin, UserRole.dosen, UserRole.mahasiswa]),
  authorizeJabatan([
    UserJabatan.ADMIN_IT,
    UserJabatan.DOSEN_BIASA,
    UserJabatan.DOSEN_KEPALA_LAB,
    UserJabatan.MAHASISWA_BIASA,
    UserJabatan.MAHASISWA_WARGA_LAB,
  ]),
  getEquipmentById
);

// ============================================
// READ-ONLY ROUTES (untuk admin, dosen, dan mahasiswa)
// ============================================

// 5. List semua equipment dengan filter & pagination
router.get(
  "/",
  authorize([UserRole.admin, UserRole.dosen, UserRole.mahasiswa]),
  authorizeJabatan([
    UserJabatan.ADMIN_IT,
    UserJabatan.DOSEN_BIASA,
    UserJabatan.DOSEN_KEPALA_LAB,
    UserJabatan.MAHASISWA_BIASA,
    UserJabatan.MAHASISWA_WARGA_LAB,
  ]),
  getAllEquipment
);

// ============================================
// ADMIN/MANAGEMENT ROUTES (hanya admin dan dosen kepala lab)
// ============================================

// 6. Create equipment
router.post(
  "/",
  authorize([UserRole.admin, UserRole.dosen]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  createEquipment
);

// 7. Update equipment
router.put(
  "/:id",
  authorize([UserRole.admin, UserRole.dosen]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  updateEquipment
);

// 8. Delete equipment
router.delete(
  "/:id",
  authorize([UserRole.admin, UserRole.dosen]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  deleteEquipment
);

// 9. Update equipment status
router.patch(
  "/:id/status",
  authorize([UserRole.admin, UserRole.dosen]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  updateEquipmentStatus
);

// 10. Record maintenance
router.post(
  "/:id/maintenance",
  authorize([UserRole.admin, UserRole.dosen]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  recordMaintenance
);

// 11. Mark equipment as damaged
router.post(
  "/:id/damage",
  authorize([UserRole.admin, UserRole.dosen]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  markEquipmentDamaged
);

// ============================================
// BULK OPERATIONS (hanya admin)
// ============================================

// 12. Bulk update to maintenance
router.post(
  "/bulk/maintenance",
  authorize([UserRole.admin, UserRole.dosen]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  bulkUpdateToMaintenance
);

// 13. Bulk update to available
router.post(
  "/bulk/available",
  authorize([UserRole.admin, UserRole.dosen]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  bulkUpdateToAvailable
);

// 14. Get eligible for maintenance
router.get(
  "/eligibility/maintenance",
  authorize([UserRole.admin, UserRole.dosen]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  getEligibleForMaintenance
);

export default router;
