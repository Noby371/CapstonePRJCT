// src/routes/lab.routes.ts
import express from "express";
import {
  getLabInfo,
  checkLabAvailability,
  updateLab,
  getLabStatus,
  getTodaySchedule,
  getLabEquipment,
  updateLabStatus,
  updateFacilities,
  updateRules,
  createLab,
} from "../controllers/labController";
import { protect, authorize, authorizeJabatan } from "../middleware/auth";
import { UserRole, UserJabatan } from "../../lib/prisma";

const router = express.Router();

// ============================================
// PUBLIC ROUTES (Tidak butuh login)
// ============================================

// GET lab info - bisa diakses publik
router.get("/", getLabInfo);

// GET lab status - bisa diakses publik
router.get("/status", getLabStatus);

// GET today's schedule - bisa diakses publik
router.get("/schedule/today", getTodaySchedule);

// GET lab equipment (filter bisa publik)
router.get("/equipment", getLabEquipment);

// Check availability - bisa diakses publik
router.get("/availability", checkLabAvailability);

// ============================================
// PROTECTED ROUTES (Butuh login)
// ============================================

// Semua route di bawah ini butuh authentication
router.use(protect);

// GET lab equipment dengan filter spesifik (protected)
router.get(
  "/equipment/advanced",
  authorize([UserRole.ADMIN, UserRole.DOSEN, UserRole.MAHASISWA]),
  getLabEquipment
);

// ============================================
// KEPALA LAB & ADMIN ONLY ROUTES
// ============================================


// PUT update lab info (hanya Kepala Lab & Admin)
router.put(
  "/",
  authorize([UserRole.ADMIN, UserRole.DOSEN]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  updateLab
);

// PUT update lab status (hanya Kepala Lab & Admin)
router.put(
  "/status",
  authorize([UserRole.ADMIN, UserRole.DOSEN]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  updateLabStatus
);

// POST update facilities (hanya Kepala Lab & Admin)
router.post(
  "/facilities",
  authorize([UserRole.ADMIN, UserRole.DOSEN]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  updateFacilities
);

// POST update rules (hanya Kepala Lab & Admin)
router.post(
  "/rules",
  authorize([UserRole.ADMIN, UserRole.DOSEN]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  updateRules
);

// ============================================
// REALTIME MONITORING ROUTES
// ============================================



// GET realtime websocket connection info
router.get(
  "/monitoring/connections",
  authorize([UserRole.ADMIN, UserRole.DOSEN]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  (req, res) => {
    const RealtimeService = require("../lib/realtime").default;
    res.json({
      success: true,
      data: {
        connectedUsers: RealtimeService.getConnectedUsers(),
        rooms: RealtimeService.getRoomsInfo(),
      },
    });
  }
);

router.post(
  "/",
  authorize([UserRole.ADMIN, UserRole.DOSEN]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  createLab
);

export default router;














// // Connect ke WebSocket
// const socket = io('http://localhost:3000', {
//   auth: { token: 'your-jwt-token' }
// });

// // Join lab room
// socket.emit('join-lab', 'lab-id');

// // Listen untuk updates
// socket.on('lab-updated', (data) => {
//   console.log('Lab updated:', data);
// });

// socket.on('lab-status-changed', (data) => {
//   console.log('Lab status changed:', data);
// });

// socket.on('equipment-status-update', (data) => {
//   console.log('Equipment updated:', data);
// });