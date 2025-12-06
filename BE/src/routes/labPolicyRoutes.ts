import express from "express";
import {
  getAllLabPolicies,
  getLabPolicyById,
  getLabPolicyByName,
  getPoliciesByCategory,
  createLabPolicy,
  updateLabPolicy,
  deleteLabPolicy,
  bulkUpdatePolicies,
  getLabPolicyStats,
} from "../controllers/labPolicyController";
import { authenticate, authorize, authorizeJabatan } from "../middleware/auth";
import { UserRole, UserJabatan } from "../../lib/prisma";

const router = express.Router();
router.use(authenticate);

router.post(
  "/",
  authorize([UserRole.admin, UserRole.dosen]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  createLabPolicy
);

router.post(
  "/bulk",
  authorize([UserRole.admin, UserRole.dosen]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  bulkUpdatePolicies
);

router.get("/", getAllLabPolicies);
router.get("/stats", getLabPolicyStats);
router.get("/category/:category", getPoliciesByCategory);
router.get("/name/:name", getLabPolicyByName);
router.get("/:id", getLabPolicyById);
router.put(
  "/:id",
  authorize([UserRole.admin, UserRole.dosen]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  updateLabPolicy
);
router.delete(
  "/:id",
  authorize([UserRole.admin, UserRole.dosen]),
  authorizeJabatan([UserJabatan.ADMIN_IT, UserJabatan.DOSEN_KEPALA_LAB]),
  deleteLabPolicy
);

export default router;
