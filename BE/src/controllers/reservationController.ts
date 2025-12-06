// controllers/reservationController.ts
import { Request, Response } from "express";
import { prisma, ReservationStatus, EquipmentStatus } from "../../lib/prisma";
import { Reservation } from "../../generated/prisma/client";

// ---------------------------
// Custom Request Interface
// ---------------------------
interface AuthRequest extends Request {
  user?: {
    id: string;
    name: string;
    email: string;
    role: string;
    username: string;
  };
}

// ---------------------------
// Types
// ---------------------------
type ReservationInput = {
  equipmentId: string;
  startTime: Date;
  endTime: Date;
  purpose: string;
};

type UpdateReservationInput = {
  status?: ReservationStatus;
  rejectionReason?: string;
};

// ---------------------------
// Helper Functions
// ---------------------------
const getUserId = (req: AuthRequest): string => {
  if (!req.user?.id) throw new Error("User not authenticated");
  return req.user.id;
};

// Helper untuk membuat audit log
const createAuditLog = async (
  req: AuthRequest,
  action: string,
  entityType: string,
  entityId: string,
  description: string,
  oldValue?: any,
  newValue?: any,
  metadata?: any
) => {
  try {
    await prisma.auditLog.create({
      data: {
        action,
        entityType,
        entityId,
        userId: req.user?.id || "unknown",
        userRole: req.user?.role || "unknown",
        userName: req.user?.name || "Unknown User",
        description,
        oldValue: oldValue ? oldValue : null,
        newValue: newValue ? newValue : null,
        ipAddress:
          req.ip ||
          req.headers["x-forwarded-for"]?.toString() ||
          req.socket.remoteAddress,
        userAgent: req.headers["user-agent"] || null,
        metadata: metadata ? metadata : null,
      },
    });
  } catch (error) {
    console.error("Failed to create audit log:", error);
    // Don't throw error, just log it
  }
};

const convertStatusToEnum = (status: string): ReservationStatus => {
  const map: Record<string, ReservationStatus> = {
    Pending: ReservationStatus.PENDING,
    PENDING: ReservationStatus.PENDING,
    Approved: ReservationStatus.APPROVED,
    APPROVED: ReservationStatus.APPROVED,
    Rejected: ReservationStatus.REJECTED,
    REJECTED: ReservationStatus.REJECTED,
    Completed: ReservationStatus.COMPLETED,
    COMPLETED: ReservationStatus.COMPLETED,
    Cancelled: ReservationStatus.CANCELLED,
    CANCELLED: ReservationStatus.CANCELLED,
  };
  const enumValue = map[status];
  if (!enumValue) throw new Error(`Status "${status}" tidak valid`);
  return enumValue;
};

const convertStatusToString = (status: ReservationStatus): string => {
  const map: Record<ReservationStatus, string> = {
    [ReservationStatus.PENDING]: "Pending",
    [ReservationStatus.APPROVED]: "Approved",
    [ReservationStatus.REJECTED]: "Rejected",
    [ReservationStatus.COMPLETED]: "Completed",
    [ReservationStatus.CANCELLED]: "Cancelled",
  };
  return map[status];
};

// Helper untuk mendapatkan informasi user yang approve/reject
const getUserInfo = async (userId: string | null) => {
  if (!userId) return null;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, username: true },
  });

  return user;
};

const formatReservationResponse = async (
  reservation: Reservation & {
    equipment: {
      id: string;
      name: string;
      category: string;
      location: string;
      availableQty: number;
    };
    user: { id: string; name: string; email: string; role: string };
  }
) => {
  // Get user info for approvedBy and rejectedBy
  const approvedByUser = reservation.approvedBy
    ? await getUserInfo(reservation.approvedBy)
    : null;
  const rejectedByUser = reservation.rejectedBy
    ? await getUserInfo(reservation.rejectedBy)
    : null;

  return {
    ...reservation,
    status: convertStatusToString(reservation.status),
    startTime: reservation.startTime.toISOString(),
    endTime: reservation.endTime.toISOString(),
    createdAt: reservation.createdAt.toISOString(),
    updatedAt: reservation.updatedAt.toISOString(),
    approvedAt: reservation.approvedAt?.toISOString() || null,
    rejectedAt: reservation.rejectedAt?.toISOString() || null,
    approvedByUser,
    rejectedByUser,
  };
};

// ---------------------------
// CRUD Operations
// ---------------------------

// Create reservation
export const createReservation = async (req: AuthRequest, res: Response) => {
  try {
    const { equipmentId, startTime, endTime, purpose } = req.body;

    // Validation
    if (!equipmentId || !startTime || !endTime || !purpose) {
      return res.status(400).json({
        success: false,
        message:
          "Semua field wajib diisi (equipmentId, startTime, endTime, purpose)",
      });
    }

    const userId = getUserId(req);
    const startTimeObj = new Date(startTime);
    const endTimeObj = new Date(endTime);

    // Check if end time is after start time
    if (endTimeObj <= startTimeObj) {
      return res.status(400).json({
        success: false,
        message: "Waktu selesai harus setelah waktu mulai",
      });
    }

    // Check if equipment exists and is available
    const equipment = await prisma.equipment.findUnique({
      where: { id: equipmentId },
    });

    if (!equipment) {
      return res.status(404).json({
        success: false,
        message: "Equipment tidak ditemukan",
      });
    }

    if (equipment.status !== EquipmentStatus.AVAILABLE) {
      return res.status(400).json({
        success: false,
        message: `Equipment sedang ${equipment.status.toLowerCase()} dan tidak dapat dipinjam`,
      });
    }

    if (equipment.availableQty < 1) {
      return res.status(400).json({
        success: false,
        message: "Stok equipment tidak tersedia",
      });
    }

    // Check for overlapping reservations
    const overlappingReservations = await prisma.reservation.findMany({
      where: {
        equipmentId,
        status: {
          in: [ReservationStatus.PENDING, ReservationStatus.APPROVED],
        },
        OR: [
          {
            startTime: { lte: endTimeObj },
            endTime: { gte: startTimeObj },
          },
        ],
      },
    });

    if (overlappingReservations.length > 0) {
      return res.status(400).json({
        success: false,
        message: "Ada peminjaman yang bertabrakan dengan waktu ini",
      });
    }

    // Create reservation
    const reservation = await prisma.reservation.create({
      data: {
        equipmentId,
        userId,
        startTime: startTimeObj,
        endTime: endTimeObj,
        purpose,
        status: ReservationStatus.PENDING,
      },
      include: {
        equipment: {
          select: {
            id: true,
            name: true,
            category: true,
            location: true,
            availableQty: true,
          },
        },
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
          },
        },
      },
    });

    // AUDIT LOG: Create reservation
    await createAuditLog(
      req,
      "CREATE",
      "RESERVATION",
      reservation.id,
      `Membuat reservasi baru untuk equipment "${equipment.name}"`,
      null,
      {
        id: reservation.id,
        equipmentId: reservation.equipmentId,
        userId: reservation.userId,
        purpose: reservation.purpose,
        status: reservation.status,
        startTime: reservation.startTime,
        endTime: reservation.endTime,
      },
      {
        equipmentName: equipment.name,
        equipmentCategory: equipment.category,
        userEmail: req.user?.email,
        userRole: req.user?.role,
      }
    );

    const formattedReservation = await formatReservationResponse(reservation);

    return res.status(201).json({
      success: true,
      message: "Reservasi berhasil dibuat",
      data: formattedReservation,
    });
  } catch (err: any) {
    console.error("createReservation error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Get all reservations with pagination & filters
export const getAllReservations = async (req: AuthRequest, res: Response) => {
  try {
    const {
      page = "1",
      limit = "10",
      search = "",
      status = "",
      equipmentId = "",
      userId = "",
      startDate = "",
      endDate = "",
    } = req.query;

    const pageNum = Math.max(1, parseInt(page as string));
    const limitNum = Math.max(1, parseInt(limit as string));
    const skip = (pageNum - 1) * limitNum;

    const where: any = {};

    // Filter pencarian
    if (search) {
      where.OR = [
        { purpose: { contains: search as string, mode: "insensitive" } },
        {
          equipment: {
            name: { contains: search as string, mode: "insensitive" },
          },
        },
        {
          user: {
            name: { contains: search as string, mode: "insensitive" },
          },
        },
      ];
    }

    // Filter status
    if (status) where.status = convertStatusToEnum(status as string);

    // Filter equipment
    if (equipmentId) where.equipmentId = equipmentId;

    // Filter user
    if (userId) where.userId = userId;

    // Filter tanggal
    if (startDate || endDate) {
      where.OR = [];
      if (startDate) {
        where.OR.push({
          startTime: { gte: new Date(startDate as string) },
        });
      }
      if (endDate) {
        where.OR.push({
          endTime: { lte: new Date(endDate as string) },
        });
      }
    }

    const [reservations, total] = await Promise.all([
      prisma.reservation.findMany({
        where,
        include: {
          equipment: {
            select: {
              id: true,
              name: true,
              category: true,
              location: true,
              availableQty: true,
            },
          },
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              role: true,
            },
          },
        },
        orderBy: [{ createdAt: "desc" }],
        skip,
        take: limitNum,
      }),
      prisma.reservation.count({ where }),
    ]);

    // Format semua reservations
    const formattedReservations = await Promise.all(
      reservations.map((reservation) => formatReservationResponse(reservation))
    );

    // AUDIT LOG: View all reservations (opsional, bisa diaktifkan jika perlu)
    // await createAuditLog(
    //   req,
    //   "VIEW",
    //   "RESERVATION",
    //   "multiple",
    //   `Melihat daftar semua reservasi dengan filter`,
    //   null,
    //   null,
    //   {
    //     page: pageNum,
    //     limit: limitNum,
    //     filters: { search, status, equipmentId, userId, startDate, endDate }
    //   }
    // );

    return res.status(200).json({
      success: true,
      data: {
        reservations: formattedReservations,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          pages: Math.ceil(total / limitNum),
        },
      },
    });
  } catch (err: any) {
    console.error("getAllReservations error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Get reservation by ID
export const getReservationById = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;

    const reservation = await prisma.reservation.findFirst({
      where: { id },
      include: {
        equipment: {
          select: {
            id: true,
            name: true,
            category: true,
            location: true,
            availableQty: true,
            specifications: true,
          },
        },
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            phone: true,
            department: true,
          },
        },
      },
    });

    if (!reservation) {
      return res.status(404).json({
        success: false,
        message: "Reservasi tidak ditemukan",
      });
    }

    const formattedReservation = await formatReservationResponse(reservation);

    return res.status(200).json({
      success: true,
      data: formattedReservation,
    });
  } catch (err: any) {
    console.error("getReservationById error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Update reservation status (approve/reject)
export const updateReservationStatus = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const { id } = req.params;
    const { status, rejectionReason } = req.body;
    const userId = getUserId(req);

    if (!status) {
      return res.status(400).json({
        success: false,
        message: "Status wajib diisi",
      });
    }

    const existingReservation = await prisma.reservation.findFirst({
      where: { id },
      include: {
        equipment: true,
      },
    });

    if (!existingReservation) {
      return res.status(404).json({
        success: false,
        message: "Reservasi tidak ditemukan",
      });
    }

    // Check if user has permission to update status (admin/dosen only)
    if (!["admin", "dosen"].includes(req.user?.role || "")) {
      return res.status(403).json({
        success: false,
        message: "Anda tidak memiliki izin untuk mengubah status reservasi",
      });
    }

    let updateData: any = {
      status: convertStatusToEnum(status),
    };

    // Handle different status updates
    if (status === "APPROVED") {
      if (existingReservation.status !== ReservationStatus.PENDING) {
        return res.status(400).json({
          success: false,
          message:
            "Hanya reservasi dengan status PENDING yang dapat di-approve",
        });
      }

      // Check equipment availability again
      if (existingReservation.equipment.availableQty < 1) {
        return res.status(400).json({
          success: false,
          message: "Stok equipment tidak tersedia",
        });
      }

      updateData.approvedAt = new Date();
      updateData.approvedBy = userId;
      updateData.rejectedAt = null;
      updateData.rejectedBy = null;
      updateData.rejectionReason = null;

      // Decrease available quantity
      await prisma.equipment.update({
        where: { id: existingReservation.equipmentId },
        data: {
          availableQty: {
            decrement: 1,
          },
        },
      });
    } else if (status === "REJECTED") {
      if (existingReservation.status !== ReservationStatus.PENDING) {
        return res.status(400).json({
          success: false,
          message: "Hanya reservasi dengan status PENDING yang dapat di-reject",
        });
      }

      if (!rejectionReason) {
        return res.status(400).json({
          success: false,
          message: "Alasan penolakan wajib diisi",
        });
      }

      updateData.rejectedAt = new Date();
      updateData.rejectedBy = userId;
      updateData.rejectionReason = rejectionReason;
      updateData.approvedAt = null;
      updateData.approvedBy = null;
    } else if (status === "COMPLETED") {
      if (existingReservation.status !== ReservationStatus.APPROVED) {
        return res.status(400).json({
          success: false,
          message:
            "Hanya reservasi dengan status APPROVED yang dapat diselesaikan",
        });
      }

      // Increase available quantity when reservation is completed
      await prisma.equipment.update({
        where: { id: existingReservation.equipmentId },
        data: {
          availableQty: {
            increment: 1,
          },
        },
      });
    }

    const updatedReservation = await prisma.reservation.update({
      where: { id },
      data: updateData,
      include: {
        equipment: {
          select: {
            id: true,
            name: true,
            category: true,
            location: true,
            availableQty: true,
          },
        },
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
          },
        },
      },
    });

    // AUDIT LOG: Update reservation status
    if (status === "COMPLETED") {
      await createAuditLog(
        req,
        "COMPLETE",
        "RESERVATION",
        id,
        `Menyelesaikan reservasi untuk equipment "${existingReservation.equipment.name}"`,
        {
          status: existingReservation.status,
          equipmentQty: existingReservation.equipment.availableQty,
        },
        {
          status: updatedReservation.status,
          equipmentQty: existingReservation.equipment.availableQty + 1, // Karena sudah di-increment
        },
        {
          equipmentName: existingReservation.equipment.name,
          completedBy: req.user?.role,
          completedByUserId: userId,
        }
      );
    }

    const formattedReservation = await formatReservationResponse(
      updatedReservation
    );

    return res.status(200).json({
      success: true,
      message: `Reservasi berhasil diupdate menjadi ${convertStatusToString(
        updatedReservation.status
      )}`,
      data: formattedReservation,
    });
  } catch (err: any) {
    console.error("updateReservationStatus error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Cancel reservation (by user)
export const cancelReservation = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const userId = getUserId(req);

    const existingReservation = await prisma.reservation.findFirst({
      where: { id },
      include: {
        equipment: true,
      },
    });

    if (!existingReservation) {
      return res.status(404).json({
        success: false,
        message: "Reservasi tidak ditemukan",
      });
    }

    // Check if user owns the reservation or is admin/dosen
    if (
      existingReservation.userId !== userId &&
      !["admin", "dosen"].includes(req.user?.role || "")
    ) {
      return res.status(403).json({
        success: false,
        message: "Anda hanya dapat membatalkan reservasi Anda sendiri",
      });
    }

    // Check if reservation can be cancelled
    if (
      existingReservation.status !== ReservationStatus.PENDING &&
      existingReservation.status !== ReservationStatus.APPROVED
    ) {
      return res.status(400).json({
        success: false,
        message: "Reservasi tidak dapat dibatalkan dalam status saat ini",
      });
    }

    let updateData: any = {
      status: ReservationStatus.CANCELLED,
    };

    // If reservation was approved, increase available quantity
    if (existingReservation.status === ReservationStatus.APPROVED) {
      await prisma.equipment.update({
        where: { id: existingReservation.equipmentId },
        data: {
          availableQty: {
            increment: 1,
          },
        },
      });
    }

    const updatedReservation = await prisma.reservation.update({
      where: { id },
      data: updateData,
      include: {
        equipment: {
          select: {
            id: true,
            name: true,
            category: true,
            location: true,
            availableQty: true,
          },
        },
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
          },
        },
      },
    });

    // AUDIT LOG: Cancel reservation
    await createAuditLog(
      req,
      "CANCEL",
      "RESERVATION",
      id,
      `Membatalkan reservasi untuk equipment "${existingReservation.equipment.name}"`,
      {
        id: existingReservation.id,
        equipmentId: existingReservation.equipmentId,
        userId: existingReservation.userId,
        status: existingReservation.status,
        purpose: existingReservation.purpose,
        equipmentQty: existingReservation.equipment.availableQty,
      },
      {
        id: updatedReservation.id,
        equipmentId: updatedReservation.equipmentId,
        userId: updatedReservation.userId,
        status: updatedReservation.status,
        purpose: updatedReservation.purpose,
        equipmentQty:
          existingReservation.equipment.availableQty +
          (existingReservation.status === ReservationStatus.APPROVED ? 1 : 0),
      },
      {
        equipmentName: existingReservation.equipment.name,
        cancelledBy: req.user?.role,
        cancelledByUserId: userId,
        previousStatus: existingReservation.status,
        newStatus: updatedReservation.status,
        reason: "User cancelled reservation",
      }
    );

    const formattedReservation = await formatReservationResponse(
      updatedReservation
    );

    return res.status(200).json({
      success: true,
      message: "Reservasi berhasil dibatalkan",
      data: formattedReservation,
    });
  } catch (err: any) {
    console.error("cancelReservation error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Get reservation statistics
export const getReservationStats = async (req: AuthRequest, res: Response) => {
  try {
    // Total statistics
    const totalReservations = await prisma.reservation.count();

    // Statistics by status
    const byStatus = await prisma.reservation.groupBy({
      by: ["status"],
      _count: true,
    });

    // Statistics by equipment category
    const byCategory = await prisma.reservation.groupBy({
      by: ["equipmentId"],
      _count: true,
    });

    // Get equipment details for category stats
    const equipmentDetails = await prisma.equipment.findMany({
      where: {
        id: {
          in: byCategory.map((item) => item.equipmentId),
        },
      },
      select: {
        id: true,
        name: true,
        category: true,
      },
    });

    // Format category statistics
    const categoryStats = equipmentDetails.map((equipment) => {
      const count =
        byCategory.find((item) => item.equipmentId === equipment.id)?._count ||
        0;
      return {
        category: equipment.category,
        equipmentName: equipment.name,
        count,
      };
    });

    // Statistics by month (current year)
    const currentYear = new Date().getFullYear();
    const byMonth = await prisma.reservation.groupBy({
      by: ["createdAt"],
      where: {
        createdAt: {
          gte: new Date(`${currentYear}-01-01`),
          lte: new Date(`${currentYear}-12-31`),
        },
      },
      _count: true,
    });

    // Format responses
    const formattedByStatus = byStatus.map((item: any) => ({
      status: convertStatusToString(item.status),
      count: item._count,
    }));

    const formattedByMonth = byMonth.map((item: any) => ({
      month: item.createdAt.toISOString().slice(0, 7), // Format: YYYY-MM
      count: item._count,
    }));

    // Pending approvals count (for admin/dosen)
    const pendingCount = await prisma.reservation.count({
      where: { status: ReservationStatus.PENDING },
    });

    return res.status(200).json({
      success: true,
      data: {
        total: totalReservations,
        pendingCount,
        byStatus: formattedByStatus,
        byCategory: categoryStats,
        byMonth: formattedByMonth,
      },
    });
  } catch (err: any) {
    console.error("getReservationStats error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Get user's own reservations
export const getMyReservations = async (req: AuthRequest, res: Response) => {
  try {
    const { page = "1", limit = "10", status = "" } = req.query;

    const userId = getUserId(req);
    const pageNum = Math.max(1, parseInt(page as string));
    const limitNum = Math.max(1, parseInt(limit as string));
    const skip = (pageNum - 1) * limitNum;

    const where: any = {
      userId,
    };

    // Filter status
    if (status) where.status = convertStatusToEnum(status as string);

    const [reservations, total] = await Promise.all([
      prisma.reservation.findMany({
        where,
        include: {
          equipment: {
            select: {
              id: true,
              name: true,
              category: true,
              location: true,
              availableQty: true,
            },
          },
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              role: true,
            },
          },
        },
        orderBy: [{ createdAt: "desc" }],
        skip,
        take: limitNum,
      }),
      prisma.reservation.count({ where }),
    ]);

    // Format semua reservations
    const formattedReservations = await Promise.all(
      reservations.map((reservation) => formatReservationResponse(reservation))
    );

    return res.status(200).json({
      success: true,
      data: {
        reservations: formattedReservations,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          pages: Math.ceil(total / limitNum),
        },
      },
    });
  } catch (err: any) {
    console.error("getMyReservations error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

export const getReservationsToday = async (req: AuthRequest, res: Response) => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const reservations = await prisma.reservation.findMany({
      where: {
        startTime: {
          gte: today,
          lt: tomorrow,
        },
      },
      include: {
        equipment: {
          select: {
            id: true,
            name: true,
            category: true,
            location: true,
            availableQty: true,
          },
        },
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            phone: true,
            department: true,
          },
        },
      },
      orderBy: [{ startTime: "asc" }],
    });

    const formattedReservations = await Promise.all(
      reservations.map((reservation) => formatReservationResponse(reservation))
    );

    return res.status(200).json({
      success: true,
      data: formattedReservations,
    });
  } catch (err: any) {
    console.error("getReservationsToday error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Get available equipment for a time period
export const getAvailableEquipment = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const { startTime, endTime } = req.query;

    if (!startTime || !endTime) {
      return res.status(400).json({
        success: false,
        message: "startTime dan endTime wajib diisi",
      });
    }

    const startTimeObj = new Date(startTime as string);
    const endTimeObj = new Date(endTime as string);

    // Get all equipment
    const allEquipment = await prisma.equipment.findMany({
      where: {
        status: EquipmentStatus.AVAILABLE,
        quantity: { gt: 0 },
      },
      select: {
        id: true,
        name: true,
        description: true,
        category: true,
        status: true,
        quantity: true,
        availableQty: true,
        location: true,
        specifications: true,
        lastMaintenance: true,
        nextMaintenance: true,
      },
    });

    // Get overlapping reservations for the time period
    const overlappingReservations = await prisma.reservation.findMany({
      where: {
        startTime: { lte: endTimeObj },
        endTime: { gte: startTimeObj },
        status: {
          in: [ReservationStatus.PENDING, ReservationStatus.APPROVED],
        },
      },
      select: {
        equipmentId: true,
        equipment: {
          select: {
            name: true,
          },
        },
      },
    });

    // Count reservations per equipment
    const reservedCount: Record<string, number> = {};
    overlappingReservations.forEach((reservation) => {
      reservedCount[reservation.equipmentId] =
        (reservedCount[reservation.equipmentId] || 0) + 1;
    });

    // Calculate available quantity for each equipment
    const availableEquipment = allEquipment.map((equipment) => {
      const reserved = reservedCount[equipment.id] || 0;
      const actuallyAvailable = Math.max(0, equipment.availableQty - reserved);

      return {
        ...equipment,
        actuallyAvailable,
        isAvailable: actuallyAvailable > 0,
      };
    });

    return res.status(200).json({
      success: true,
      data: {
        availableEquipment,
        total: availableEquipment.length,
        startTime: startTimeObj.toISOString(),
        endTime: endTimeObj.toISOString(),
      },
    });
  } catch (err: any) {
    console.error("getAvailableEquipment error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Get all available equipment (without time filter)
export const getAllAvailableEquipment = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const equipment = await prisma.equipment.findMany({
      where: {
        status: EquipmentStatus.AVAILABLE,
        availableQty: { gt: 0 },
      },
      select: {
        id: true,
        name: true,
        description: true,
        category: true,
        status: true,
        quantity: true,
        availableQty: true,
        location: true,
        specifications: true,
        lastMaintenance: true,
        nextMaintenance: true,
      },
      orderBy: { name: "asc" },
    });

    return res.status(200).json({
      success: true,
      data: equipment,
    });
  } catch (err: any) {
    console.error("getAllAvailableEquipment error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Create multiple equipment reservations (for lab computer scenario)
export const createLabReservation = async (req: AuthRequest, res: Response) => {
  try {
    const {
      startTime,
      endTime,
      purpose,
      equipmentItems = [], // Array of { equipmentId, quantity }
    } = req.body;

    // Validation
    if (!startTime || !endTime || !purpose) {
      return res.status(400).json({
        success: false,
        message: "startTime, endTime, dan purpose wajib diisi",
      });
    }

    const userId = getUserId(req);
    const startTimeObj = new Date(startTime);
    const endTimeObj = new Date(endTime);

    // Check if end time is after start time
    if (endTimeObj <= startTimeObj) {
      return res.status(400).json({
        success: false,
        message: "Waktu selesai harus setelah waktu mulai",
      });
    }

    // Handle equipment reservations if any
    const reservations = [];

    if (equipmentItems && equipmentItems.length > 0) {
      for (const item of equipmentItems) {
        const { equipmentId, quantity = 1 } = item;

        // Check equipment availability
        const equipment = await prisma.equipment.findUnique({
          where: { id: equipmentId },
        });

        if (!equipment) {
          return res.status(404).json({
            success: false,
            message: `Equipment dengan ID ${equipmentId} tidak ditemukan`,
          });
        }

        if (equipment.availableQty < quantity) {
          return res.status(400).json({
            success: false,
            message: `Stok tidak cukup untuk ${equipment.name}. Tersedia: ${equipment.availableQty}, Dibutuhkan: ${quantity}`,
          });
        }

        // Check for overlapping reservations for each equipment
        const overlappingReservations = await prisma.reservation.findMany({
          where: {
            equipmentId,
            status: {
              in: [ReservationStatus.PENDING, ReservationStatus.APPROVED],
            },
            OR: [
              {
                startTime: { lte: endTimeObj },
                endTime: { gte: startTimeObj },
              },
            ],
          },
        });

        // Check if there's enough available quantity considering overlapping reservations
        const reservedDuringPeriod = overlappingReservations.length;
        const actuallyAvailable = Math.max(
          0,
          equipment.availableQty - reservedDuringPeriod
        );

        if (actuallyAvailable < quantity) {
          return res.status(400).json({
            success: false,
            message: `${equipment.name} tidak cukup tersedia pada waktu tersebut. Tersedia: ${actuallyAvailable}, Dibutuhkan: ${quantity}`,
          });
        }
      }

      // Create reservations for each equipment item
      for (const item of equipmentItems) {
        const { equipmentId, quantity = 1 } = item;

        // Create reservation (one reservation per equipment)
        const reservation = await prisma.reservation.create({
          data: {
            equipmentId,
            userId,
            startTime: startTimeObj,
            endTime: endTimeObj,
            purpose,
            status: ReservationStatus.PENDING,
          },
          include: {
            equipment: {
              select: {
                id: true,
                name: true,
                category: true,
                location: true,
                availableQty: true,
              },
            },
            user: {
              select: {
                id: true,
                name: true,
                email: true,
                role: true,
              },
            },
          },
        });

        reservations.push(reservation);

        // AUDIT LOG: Create lab reservation
        await createAuditLog(
          req,
          "CREATE",
          "RESERVATION",
          reservation.id,
          `Membuat reservasi lab untuk equipment "${equipmentId}"`,
          null,
          {
            id: reservation.id,
            equipmentId: reservation.equipmentId,
            userId: reservation.userId,
            purpose: reservation.purpose,
            status: reservation.status,
            startTime: reservation.startTime,
            endTime: reservation.endTime,
          },
          {
            labReservation: true,
            equipmentItemsCount: equipmentItems.length,
            userEmail: req.user?.email,
            userRole: req.user?.role,
          }
        );
      }
    }

    // Format response
    const formattedReservations = await Promise.all(
      reservations.map((reservation) => formatReservationResponse(reservation))
    );

    return res.status(201).json({
      success: true,
      message: `Reservasi berhasil dibuat${
        equipmentItems.length > 0 ? ` untuk ${equipmentItems.length} alat` : ""
      }`,
      data: {
        reservations: formattedReservations,
        totalItems: equipmentItems.length,
      },
    });
  } catch (err: any) {
    console.error("createLabReservation error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Get reservations for a specific equipment
export const getEquipmentReservations = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const { equipmentId } = req.params;
    const { startDate, endDate, status } = req.query;

    const where: any = { equipmentId };

    // Filter status
    if (status) where.status = convertStatusToEnum(status as string);

    // Filter date range
    if (startDate || endDate) {
      where.OR = [];
      if (startDate) {
        where.OR.push({
          startTime: { gte: new Date(startDate as string) },
        });
      }
      if (endDate) {
        where.OR.push({
          endTime: { lte: new Date(endDate as string) },
        });
      }
    }

    const reservations = await prisma.reservation.findMany({
      where,
      include: {
        equipment: {
          select: {
            id: true,
            name: true,
            category: true,
            location: true,
            availableQty: true,
          },
        },
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            department: true,
            phone: true,
          },
        },
      },
      orderBy: [{ startTime: "asc" }],
    });

    const formattedReservations = await Promise.all(
      reservations.map((reservation) => formatReservationResponse(reservation))
    );

    return res.status(200).json({
      success: true,
      data: formattedReservations,
    });
  } catch (err: any) {
    console.error("getEquipmentReservations error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Check availability for specific equipment
export const checkEquipmentAvailability = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const { equipmentId, startTime, endTime } = req.query;

    if (!equipmentId || !startTime || !endTime) {
      return res.status(400).json({
        success: false,
        message: "equipmentId, startTime, dan endTime wajib diisi",
      });
    }

    const startTimeObj = new Date(startTime as string);
    const endTimeObj = new Date(endTime as string);

    // Check equipment
    const equipment = await prisma.equipment.findUnique({
      where: { id: equipmentId as string },
    });

    if (!equipment) {
      return res.status(404).json({
        success: false,
        message: "Equipment tidak ditemukan",
      });
    }

    // Get overlapping reservations
    const overlappingReservations = await prisma.reservation.findMany({
      where: {
        equipmentId: equipmentId as string,
        status: {
          in: [ReservationStatus.PENDING, ReservationStatus.APPROVED],
        },
        OR: [
          {
            startTime: { lte: endTimeObj },
            endTime: { gte: startTimeObj },
          },
        ],
      },
    });

    const reservedCount = overlappingReservations.length;
    const actuallyAvailable = Math.max(
      0,
      equipment.availableQty - reservedCount
    );

    return res.status(200).json({
      success: true,
      data: {
        equipment: {
          id: equipment.id,
          name: equipment.name,
          totalQty: equipment.quantity,
          availableQty: equipment.availableQty,
        },
        requestedTime: {
          startTime: startTimeObj.toISOString(),
          endTime: endTimeObj.toISOString(),
        },
        availability: {
          isAvailable: actuallyAvailable > 0,
          availableCount: actuallyAvailable,
          reservedCount,
          overlappingReservations: overlappingReservations.map((r) => ({
            id: r.id,
            startTime: r.startTime.toISOString(),
            endTime: r.endTime.toISOString(),
            status: convertStatusToString(r.status),
          })),
        },
      },
    });
  } catch (err: any) {
    console.error("checkEquipmentAvailability error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Get upcoming reservations
export const getUpcomingReservations = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const { days = 7 } = req.query;
    const daysNum = parseInt(days as string) || 7;

    const startDate = new Date();
    const endDate = new Date();
    endDate.setDate(endDate.getDate() + daysNum);

    const reservations = await prisma.reservation.findMany({
      where: {
        startTime: {
          gte: startDate,
          lte: endDate,
        },
        status: {
          in: [ReservationStatus.PENDING, ReservationStatus.APPROVED],
        },
      },
      include: {
        equipment: {
          select: {
            id: true,
            name: true,
            category: true,
            location: true,
            availableQty: true,
          },
        },
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            department: true,
          },
        },
      },
      orderBy: [{ startTime: "asc" }],
    });

    const formattedReservations = await Promise.all(
      reservations.map((reservation) => formatReservationResponse(reservation))
    );

    return res.status(200).json({
      success: true,
      data: {
        reservations: formattedReservations,
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
        total: reservations.length,
      },
    });
  } catch (err: any) {
    console.error("getUpcomingReservations error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};
