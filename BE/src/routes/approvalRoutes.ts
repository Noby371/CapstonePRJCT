import express from "express";
import {
  getPendingReservations,
  getReservationForApproval,
  approveReservation,
  rejectReservation,
  bulkApproveReservations,
  getApprovalStats,
  getUrgentApprovals,
  getUserApprovalHistory,
  getUserReservationHistory,
  getUserReservationStats,
  getApprovalAuditLogs,
  debugApprovalLogs,
} from "../controllers/approvalController";
import { UserRole, UserJabatan } from "../../lib/prisma";
import { authenticate, authorize, authorizeJabatan } from "../middleware/auth";

const router = express.Router();

// Middleware untuk semua route approval
router.use(authenticate);

// ==================== ROUTES UNTUK ADMIN/DOSEN (APPROVAL) ====================

// 1. GET /api/approvals/pending - Melihat reservasi pending
router.get(
  "/pending",
  authorize([UserRole.ADMIN, UserRole.DOSEN]),
  authorizeJabatan([
    UserJabatan.ADMIN_IT,
    UserJabatan.DOSEN_KEPALA_LAB,
    UserJabatan.DOSEN_PENGAJAR,
  ]),
  getPendingReservations
);

// 2. GET /api/approvals/urgent - Melihat reservasi urgent (dalam 24 jam)
router.get(
  "/urgent",
  authorize([UserRole.ADMIN, UserRole.DOSEN]),
  authorizeJabatan([
    UserJabatan.ADMIN_IT,
    UserJabatan.DOSEN_KEPALA_LAB,
    UserJabatan.DOSEN_PENGAJAR,
  ]),
  getUrgentApprovals
);

// 3. GET /api/approvals/stats - Statistik approval
router.get(
  "/stats",
  authorize([UserRole.ADMIN, UserRole.DOSEN]),
  authorizeJabatan([
    UserJabatan.ADMIN_IT,
    UserJabatan.DOSEN_KEPALA_LAB,
    UserJabatan.DOSEN_PENGAJAR,
  ]),
  getApprovalStats
);

// 4. GET /api/approvals/audit-logs - Audit logs untuk approval
router.get(
  "/audit-logs",
  authorize([UserRole.ADMIN, UserRole.DOSEN]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  getApprovalAuditLogs
);

// 5. GET /api/approvals/:id - Detail reservasi untuk approval
router.get(
  "/:id",
  authorize([UserRole.ADMIN, UserRole.DOSEN]),
  authorizeJabatan([
    UserJabatan.ADMIN_IT,
    UserJabatan.DOSEN_KEPALA_LAB,
    UserJabatan.DOSEN_PENGAJAR,
  ]),
  getReservationForApproval
);

// 6. PUT /api/approvals/:id/approve - Approve reservasi
router.put(
  "/:id/approve",
  authorize([UserRole.ADMIN, UserRole.DOSEN]),
  authorizeJabatan([
    UserJabatan.ADMIN_IT,
    UserJabatan.DOSEN_KEPALA_LAB,
    UserJabatan.DOSEN_PENGAJAR,
  ]),
  approveReservation
);

// 7. PUT /api/approvals/:id/reject - Reject reservasi
router.put(
  "/:id/reject",
  authorize([UserRole.ADMIN, UserRole.DOSEN]),
  authorizeJabatan([
    UserJabatan.ADMIN_IT,
    UserJabatan.DOSEN_KEPALA_LAB,
    UserJabatan.DOSEN_PENGAJAR,
  ]),
  rejectReservation
);

// 8. POST /api/approvals/bulk-approve - Bulk approve reservasi
router.post(
  "/bulk-approve",
  authorize([UserRole.ADMIN, UserRole.DOSEN]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  bulkApproveReservations
);

// ==================== ROUTES UNTUK ADMIN/DOSEN (RIWAYAT APPROVAL) ====================

// 9. GET /api/approvals/user/:userId/approval-history - Riwayat approval yang dilakukan oleh ADMIN/DOSEN
router.get(
  "/user/:userId/approval-history",
  authorize([UserRole.ADMIN, UserRole.DOSEN]),
  authorizeJabatan([
    UserJabatan.ADMIN_IT,
    UserJabatan.DOSEN_KEPALA_LAB,
    UserJabatan.DOSEN_PENGAJAR,
  ]),
  getUserApprovalHistory
);

// ==================== ROUTES UNTUK SEMUA USER (RIWAYAT PEMINJAMAN) ====================

// 10. GET /api/approvals/user/:userId/reservation-history - Riwayat peminjaman user
// Middleware khusus: user bisa melihat riwayat sendiri, ADMIN/DOSEN bisa melihat semua
router.get("/user/:userId/reservation-history", async (req, res, next) => {
  const { userId } = req.params;
  const currentUser = (req as any).user;

  // Jika user melihat riwayat sendiri, izinkan
  if (userId === currentUser?.id) {
    return getUserReservationHistory(req, res);
  }

  // Jika bukan riwayat sendiri, cek apakah ADMIN/DOSEN
  const isADMINOrDOSEN = [UserRole.ADMIN, UserRole.DOSEN].includes(
    currentUser?.role
  );
  const isAuthorizedJabatan = [
    UserJabatan.ADMIN_IT,
    UserJabatan.DOSEN_KEPALA_LAB,
    UserJabatan.DOSEN_PENGAJAR,
  ].includes(currentUser?.jabatan);

  if (isADMINOrDOSEN && isAuthorizedJabatan) {
    return getUserReservationHistory(req, res);
  }

  // Jika tidak authorized, tolak akses
  return res.status(403).json({
    success: false,
    message: "Anda hanya dapat melihat riwayat peminjaman sendiri",
  });
});

// 11. GET /api/approvals/user/:userId/stats - Statistik peminjaman user
// Middleware khusus: user bisa melihat statistik sendiri, ADMIN/DOSEN bisa melihat semua
router.get("/user/:userId/stats", async (req, res, next) => {
  const { userId } = req.params;
  const currentUser = (req as any).user;

  // Jika user melihat statistik sendiri, izinkan
  if (userId === currentUser?.id) {
    return getUserReservationStats(req, res);
  }

  // Jika bukan statistik sendiri, cek apakah ADMIN/DOSEN
  const isADMINOrDOSEN = [UserRole.ADMIN, UserRole.DOSEN].includes(
    currentUser?.role
  );
  const isAuthorizedJabatan = [
    UserJabatan.ADMIN_IT,
    UserJabatan.DOSEN_KEPALA_LAB,
    UserJabatan.DOSEN_PENGAJAR,
  ].includes(currentUser?.jabatan);

  if (isADMINOrDOSEN && isAuthorizedJabatan) {
    return getUserReservationStats(req, res);
  }

  // Jika tidak authorized, tolak akses
  return res.status(403).json({
    success: false,
    message: "Anda hanya dapat melihat statistik peminjaman sendiri",
  });
});

// ==================== ROUTES UNTUK DEVELOPMENT ONLY ====================

// 12. GET /api/approvals/debug/logs - Debug endpoint (hanya development)
if (process.env.NODE_ENV === "development") {
  router.get(
    "/debug/logs",
    authorize([UserRole.ADMIN]),
    authorizeJabatan([UserJabatan.ADMIN_IT]),
    debugApprovalLogs
  );
}

export default router;
