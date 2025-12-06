import express from "express";
import {
  createReservation,
  getAllReservations,
  getReservationById,
  updateReservationStatus,
  cancelReservation,
  getReservationStats,
  getMyReservations,
  getReservationsToday,
  // New functions
  createLabReservation,
  getUpcomingReservations,
  getAvailableEquipment,
  getAllAvailableEquipment,
  getEquipmentReservations,
  checkEquipmentAvailability,
} from "../controllers/reservationController";
import { authenticate, authorize, authorizeJabatan } from "../middleware/auth";
import { UserJabatan, UserRole } from "../../lib/prisma";

const router = express.Router();

// Semua route membutuhkan autentikasi
router.use(authenticate);

// ---------------------------
// RESERVATION ROUTES
// ---------------------------

// ROUTE UNTUK SEMUA USER
// ---------------------------

// Buat reservasi baru (standar)
router.post(
  "/",
  authorize([UserRole.admin, UserRole.dosen, UserRole.mahasiswa]),
  authorizeJabatan([
    UserJabatan.ADMIN_IT,
    UserJabatan.DOSEN_BIASA,
    UserJabatan.DOSEN_KEPALA_LAB,
    UserJabatan.MAHASISWA_BIASA,
    UserJabatan.MAHASISWA_WARGA_LAB,
  ]),
  createReservation
);

// Buat reservasi lab dengan multiple equipment
router.post(
  "/lab",
  authorize([UserRole.admin, UserRole.dosen, UserRole.mahasiswa]),
  authorizeJabatan([
    UserJabatan.ADMIN_IT,
    UserJabatan.DOSEN_BIASA,
    UserJabatan.DOSEN_KEPALA_LAB,
    UserJabatan.MAHASISWA_BIASA,
    UserJabatan.MAHASISWA_WARGA_LAB,
  ]),
  createLabReservation
);

// Cek ketersediaan equipment untuk periode waktu tertentu
router.get(
  "/available",
  authorize([UserRole.admin, UserRole.dosen, UserRole.mahasiswa]),
  authorizeJabatan([
    UserJabatan.ADMIN_IT,
    UserJabatan.DOSEN_BIASA,
    UserJabatan.DOSEN_KEPALA_LAB,
    UserJabatan.MAHASISWA_BIASA,
    UserJabatan.MAHASISWA_WARGA_LAB,
  ]),
  getAvailableEquipment
);

// Dapatkan semua equipment yang tersedia
router.get(
  "/equipment/all-available",
  authorize([UserRole.admin, UserRole.dosen, UserRole.mahasiswa]),
  authorizeJabatan([
    UserJabatan.ADMIN_IT,
    UserJabatan.DOSEN_BIASA,
    UserJabatan.DOSEN_KEPALA_LAB,
    UserJabatan.MAHASISWA_BIASA,
    UserJabatan.MAHASISWA_WARGA_LAB,
  ]),
  getAllAvailableEquipment
);

// Cek ketersediaan spesifik untuk suatu equipment
router.get(
  "/equipment/:equipmentId/availability",
  authorize([UserRole.admin, UserRole.dosen, UserRole.mahasiswa]),
  authorizeJabatan([
    UserJabatan.ADMIN_IT,
    UserJabatan.DOSEN_BIASA,
    UserJabatan.DOSEN_KEPALA_LAB,
    UserJabatan.MAHASISWA_BIASA,
    UserJabatan.MAHASISWA_WARGA_LAB,
  ]),
  checkEquipmentAvailability
);

// Reservasi hari ini
router.get(
  "/today",
  authorize([UserRole.admin, UserRole.dosen, UserRole.mahasiswa]),
  authorizeJabatan([
    UserJabatan.ADMIN_IT,
    UserJabatan.DOSEN_BIASA,
    UserJabatan.DOSEN_KEPALA_LAB,
    UserJabatan.MAHASISWA_BIASA,
    UserJabatan.MAHASISWA_WARGA_LAB,
  ]),
  getReservationsToday
);

// Reservasi yang akan datang
router.get(
  "/upcoming",
  authorize([UserRole.admin, UserRole.dosen, UserRole.mahasiswa]),
  authorizeJabatan([
    UserJabatan.ADMIN_IT,
    UserJabatan.DOSEN_BIASA,
    UserJabatan.DOSEN_KEPALA_LAB,
    UserJabatan.MAHASISWA_BIASA,
    UserJabatan.MAHASISWA_WARGA_LAB,
  ]),
  getUpcomingReservations
);

// Dapatkan reservasi untuk equipment tertentu
router.get(
  "/equipment/:equipmentId",
  authorize([UserRole.admin, UserRole.dosen, UserRole.mahasiswa]),
  authorizeJabatan([
    UserJabatan.ADMIN_IT,
    UserJabatan.DOSEN_BIASA,
    UserJabatan.DOSEN_KEPALA_LAB,
    UserJabatan.MAHASISWA_BIASA,
    UserJabatan.MAHASISWA_WARGA_LAB,
  ]),
  getEquipmentReservations
);

// ROUTE DINAMIS BERDASARKAN ROLE
// ---------------------------

// Route GET "/" - berbeda berdasarkan role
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
  (req, res) => {
    const userRole = req.user?.role;

    // Admin dan dosen melihat semua reservasi
    if (userRole === UserRole.admin || userRole === UserRole.dosen) {
      return getAllReservations(req, res);
    }
    // Mahasiswa hanya melihat reservasi sendiri
    else {
      return getMyReservations(req, res);
    }
  }
);

// Dapatkan reservasi milik sendiri (alternatif endpoint)
router.get(
  "/my-reservations",
  authorize([UserRole.admin, UserRole.dosen, UserRole.mahasiswa]),
  authorizeJabatan([
    UserJabatan.ADMIN_IT,
    UserJabatan.DOSEN_BIASA,
    UserJabatan.DOSEN_KEPALA_LAB,
    UserJabatan.MAHASISWA_BIASA,
    UserJabatan.MAHASISWA_WARGA_LAB,
  ]),
  getMyReservations
);

// OPERASI CRUD SPESIFIK
// ---------------------------

// Lihat detail reservasi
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
  getReservationById
);

// Batalkan reservasi
router.patch(
  "/:id/cancel",
  authorize([UserRole.admin, UserRole.dosen, UserRole.mahasiswa]),
  authorizeJabatan([
    UserJabatan.ADMIN_IT,
    UserJabatan.DOSEN_BIASA,
    UserJabatan.DOSEN_KEPALA_LAB,
    UserJabatan.MAHASISWA_BIASA,
    UserJabatan.MAHASISWA_WARGA_LAB,
  ]),
  cancelReservation
);

// ---------------------------
// ADMIN & DOSEN ONLY ROUTES
// ---------------------------

// Dapatkan semua reservasi (admin/dosen only) - endpoint khusus
router.get(
  "/admin/all",
  authorize([UserRole.admin, UserRole.dosen]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  getAllReservations
);

// Statistik reservasi
router.get(
  "/admin/stats",
  authorize([UserRole.admin, UserRole.dosen]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  getReservationStats
);

// Update status reservasi (approve/reject/complete)
router.patch(
  "/admin/:id/status",
  authorize([UserRole.admin, UserRole.dosen]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  updateReservationStatus
);

export default router;
