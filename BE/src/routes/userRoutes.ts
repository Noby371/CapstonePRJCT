import { Router } from "express";
import {
  getAllUsers,
  getUserById,
  getLabStaff,
} from "../controllers/userController";
import { authenticate, authorize } from "../middleware/auth";

const router = Router();

// Protected routes
router.use(authenticate);

// Get all users dengan filter
router.get("/", getAllUsers);

// Get user by ID
router.get("/:id", getUserById);

// Get lab staff khusus
router.get("/lab-staff", getLabStaff);

export default router;
