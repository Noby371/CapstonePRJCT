import { Router } from "express";
import {
  importStudents,
  getAllStudents,
  getStudentById,
  updateStudent,
  deleteStudent,
  createStudent,
  exportStudents,
  getStudentStats,
} from "../controllers/studentController";
import { protect, authorize, authorizeJabatan } from "../middleware/auth";
import { UserRole, UserJabatan } from "../../lib/prisma";
import upload from "../middleware/uploadMiddleware";

const router = Router();

// ==========================
// HANYA Admin IT & Kepala Lab
// ==========================
router.post(
  "/import",
  protect,
  authorize([UserRole.admin, UserRole.dosen]),
    authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]), 
  upload.single("file"),
  importStudents
);

router.get(
  "/export",
  protect,
  authorize([UserRole.admin, UserRole.dosen]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  exportStudents
);

router.post(
  "/",
  protect,
  authorize([UserRole.admin, UserRole.dosen]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  createStudent
);

router.delete(
  "/:id",
  protect,
  authorize([UserRole.admin, UserRole.dosen]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  deleteStudent
);

// ==========================
// Admin IT, Kepala Lab, Dosen
// ==========================
router.get(
  "/stats",
  protect,
  authorize([UserRole.admin, UserRole.dosen]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  getStudentStats
);

// ==========================
// Semua Role yang Login
// ==========================
router.get(
  "/",
  protect,
  authorize([UserRole.admin, UserRole.dosen, UserRole.mahasiswa]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB, UserJabatan.MAHASISWA_BIASA, UserJabatan.MAHASISWA_WARGA_LAB]),
  getAllStudents
);

router.get(
  "/:id",
  protect,
  authorize([UserRole.admin, UserRole.dosen, UserRole.mahasiswa]),
  authorizeJabatan([
    UserJabatan.ADMIN_IT,
    UserJabatan.DOSEN_KEPALA_LAB,
    UserJabatan.MAHASISWA_BIASA,
    UserJabatan.MAHASISWA_WARGA_LAB,
  ]),
  getStudentById
);

// ==========================
// Admin IT, Kepala Lab, Mahasiswa (untuk update data sendiri)
// ==========================
router.put(
  "/:id",
  protect,
  authorize([UserRole.admin, UserRole.dosen, UserRole.mahasiswa]),
  authorizeJabatan([
    UserJabatan.ADMIN_IT,
    UserJabatan.DOSEN_KEPALA_LAB,
    UserJabatan.MAHASISWA_BIASA,
    UserJabatan.MAHASISWA_WARGA_LAB,
  ]),

  updateStudent
);

export default router;
