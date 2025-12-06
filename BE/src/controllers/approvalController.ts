import { Request, Response } from "express";
import { prisma, ReservationStatus, EquipmentStatus } from "../../lib/prisma";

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
    jabatan?: string;
  };
}

// ---------------------------
// Helper Functions untuk Prisma 7
// ---------------------------
const getUserId = (req: AuthRequest): string => {
  if (!req.user?.id) throw new Error("User not authenticated");
  return req.user.id;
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

const convertStatusToEnum = (status: string): ReservationStatus | null => {
  const map: Record<string, ReservationStatus> = {
    pending: ReservationStatus.PENDING,
    approved: ReservationStatus.APPROVED,
    rejected: ReservationStatus.REJECTED,
    completed: ReservationStatus.COMPLETED,
    cancelled: ReservationStatus.CANCELLED,
  };
  return map[status.toLowerCase()] || null;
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
    const auditLogData: any = {
      action,
      entityType,
      entityId,
      userId: req.user?.id || "unknown",
      userRole: req.user?.role || "unknown",
      userName: req.user?.name || "Unknown User",
      description,
      ipAddress:
        req.ip ||
        (req.headers["x-forwarded-for"] as string)?.split(",")[0] ||
        req.socket.remoteAddress ||
        "unknown",
      userAgent: req.headers["user-agent"] || null,
    };

    if (oldValue !== undefined && oldValue !== null) {
      auditLogData.oldValue = oldValue;
    }

    if (newValue !== undefined && newValue !== null) {
      auditLogData.newValue = newValue;
    }

    if (metadata !== undefined && metadata !== null) {
      auditLogData.metadata = metadata;
    }

    await prisma.auditLog.create({
      data: auditLogData,
    });
  } catch (error) {
    console.error("Failed to create audit log:", error);
  }
};

// Helper untuk mendapatkan informasi user
const getUserInfo = async (userId: string | null) => {
  if (!userId) return null;

  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        username: true,
        email: true,
        role: true,
        jabatan: true,
        department: true,
        prodi: true,
      },
    });
    return user;
  } catch (error) {
    console.error("Failed to get user info:", error);
    return null;
  }
};

// Format response untuk reservation
const formatReservationResponse = async (reservation: any) => {
  try {
    const [approvedByUser, rejectedByUser, equipment, user] = await Promise.all(
      [
        reservation.approvedBy
          ? getUserInfo(reservation.approvedBy)
          : Promise.resolve(null),
        reservation.rejectedBy
          ? getUserInfo(reservation.rejectedBy)
          : Promise.resolve(null),
        prisma.equipment
          .findUnique({
            where: { id: reservation.equipmentId },
            select: {
              id: true,
              name: true,
              category: true,
              location: true,
              availableQty: true,
              quantity: true,
              status: true,
            },
          })
          .catch(() => null),
        prisma.user
          .findUnique({
            where: { id: reservation.userId },
            select: {
              id: true,
              name: true,
              email: true,
              role: true,
              jabatan: true,
              department: true,
              prodi: true,
              npm: true,
              nidn: true,
              phone: true,
            },
          })
          .catch(() => null),
      ]
    );

    return {
      id: reservation.id,
      equipmentId: reservation.equipmentId,
      userId: reservation.userId,
      purpose: reservation.purpose,
      title: reservation.title || "Reservasi",
      status: convertStatusToString(reservation.status),
      statusEnum: reservation.status,
      startTime: reservation.startTime?.toISOString(),
      endTime: reservation.endTime?.toISOString(),
      startDate:
        reservation.startDate?.toISOString() ||
        reservation.startTime?.toISOString(),
      endDate:
        reservation.endDate?.toISOString() ||
        reservation.endTime?.toISOString(),
      createdAt: reservation.createdAt?.toISOString(),
      updatedAt: reservation.updatedAt?.toISOString(),
      approvedAt: reservation.approvedAt?.toISOString() || null,
      rejectedAt: reservation.rejectedAt?.toISOString() || null,
      rejectionReason: reservation.rejectionReason || null,
      equipment: equipment || { id: reservation.equipmentId, name: "Unknown" },
      user: user || { id: reservation.userId, name: "Unknown" },
      approvedByUser,
      rejectedByUser,
    };
  } catch (error) {
    console.error("Error formatting reservation:", error);
    return {
      id: reservation.id,
      equipmentId: reservation.equipmentId,
      userId: reservation.userId,
      purpose: reservation.purpose,
      status: convertStatusToString(reservation.status),
      statusEnum: reservation.status,
      error: "Failed to format reservation details",
    };
  }
};

// ---------------------------
// 1. Get Pending Reservations
// ---------------------------
export const getPendingReservations = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const {
      page = "1",
      limit = "10",
      search = "",
      equipmentId = "",
      startDate = "",
      endDate = "",
    } = req.query;

    const pageNum = Math.max(1, parseInt(page as string));
    const limitNum = Math.max(1, parseInt(limit as string));
    const skip = (pageNum - 1) * limitNum;

    const where: any = {
      status: ReservationStatus.PENDING,
    };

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

    if (equipmentId) where.equipmentId = equipmentId;

    if (startDate || endDate) {
      where.AND = [];
      if (startDate) {
        where.AND.push({
          startTime: { gte: new Date(startDate as string) },
        });
      }
      if (endDate) {
        where.AND.push({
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
        orderBy: [{ startTime: "asc" }, { createdAt: "asc" }],
        skip,
        take: limitNum,
      }),
      prisma.reservation.count({ where }),
    ]);

    const formattedReservations = await Promise.all(
      reservations.map((reservation) => formatReservationResponse(reservation))
    );

    await createAuditLog(
      req,
      "VIEW",
      "RESERVATION",
      "multiple",
      `Melihat daftar reservasi pending (${reservations.length} items)`,
      undefined,
      undefined,
      { page: pageNum, limit: limitNum, filters: { search, equipmentId } }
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
    console.error("getPendingReservations error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// ---------------------------
// 2. Get Reservation Detail for Approval
// ---------------------------
export const getReservationForApproval = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const { id } = req.params;

    const reservation = await prisma.reservation.findUnique({
      where: { id },
      include: {
        equipment: {
          select: {
            id: true,
            name: true,
            description: true,
            category: true,
            location: true,
            availableQty: true,
            quantity: true,
            specifications: true,
            status: true,
          },
        },
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            jabatan: true,
            department: true,
            prodi: true,
            npm: true,
            nidn: true,
            phone: true,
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

    if (reservation.status !== ReservationStatus.PENDING) {
      return res.status(400).json({
        success: false,
        message: `Reservasi sudah dalam status ${convertStatusToString(
          reservation.status
        )}`,
      });
    }

    const overlappingReservations = await prisma.reservation.findMany({
      where: {
        equipmentId: reservation.equipmentId,
        id: { not: reservation.id },
        status: ReservationStatus.APPROVED,
        OR: [
          {
            startTime: { lte: reservation.endTime },
            endTime: { gte: reservation.startTime },
          },
        ],
      },
      include: {
        user: {
          select: {
            name: true,
            email: true,
          },
        },
      },
    });

    const equipment = await prisma.equipment.findUnique({
      where: { id: reservation.equipmentId },
    });

    const availableCount = equipment?.availableQty || 0;
    const canApprove =
      availableCount > 0 && overlappingReservations.length < availableCount;

    const formattedReservation = await formatReservationResponse(reservation);

    await createAuditLog(
      req,
      "VIEW",
      "RESERVATION",
      id,
      `Melihat detail reservasi untuk persetujuan`,
      undefined,
      undefined,
      { canApprove, availableCount, conflicts: overlappingReservations.length }
    );

    return res.status(200).json({
      success: true,
      data: {
        ...formattedReservation,
        approvalCheck: {
          canApprove,
          availableCount,
          overlappingReservations: overlappingReservations.map((r) => ({
            id: r.id,
            startTime: r.startTime,
            endTime: r.endTime,
            user: r.user,
          })),
          conflicts: overlappingReservations.length,
        },
      },
    });
  } catch (err: any) {
    console.error("getReservationForApproval error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// ---------------------------
// 3. Approve Reservation (DENGAN APPROVAL LOG)
// ---------------------------
export const approveReservation = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { notes } = req.body;
    const userId = getUserId(req);

    console.log(`🔄 Approving reservation ${id} by user ${userId}`);

    if (!["admin", "dosen"].includes(req.user?.role || "")) {
      return res.status(403).json({
        success: false,
        message: "Anda tidak memiliki izin untuk menyetujui reservasi",
      });
    }

    const existingReservation = await prisma.reservation.findUnique({
      where: { id },
      include: {
        equipment: true,
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    if (!existingReservation) {
      return res.status(404).json({
        success: false,
        message: "Reservasi tidak ditemukan",
      });
    }

    if (existingReservation.status !== ReservationStatus.PENDING) {
      return res.status(400).json({
        success: false,
        message: `Reservasi sudah dalam status ${convertStatusToString(
          existingReservation.status
        )}`,
      });
    }

    if (existingReservation.equipment.availableQty < 1) {
      return res.status(400).json({
        success: false,
        message: "Stok equipment tidak tersedia",
      });
    }

    const overlappingReservations = await prisma.reservation.findMany({
      where: {
        equipmentId: existingReservation.equipmentId,
        id: { not: existingReservation.id },
        status: ReservationStatus.APPROVED,
        OR: [
          {
            startTime: { lte: existingReservation.endTime },
            endTime: { gte: existingReservation.startTime },
          },
        ],
      },
    });

    const availableCount = existingReservation.equipment.availableQty;
    if (overlappingReservations.length >= availableCount) {
      return res.status(400).json({
        success: false,
        message: `Equipment sudah dipesan penuh pada waktu tersebut. Tersedia: ${availableCount}, Sudah dipesan: ${overlappingReservations.length}`,
        conflictingReservations: overlappingReservations.map((r) => ({
          id: r.id,
          startTime: r.startTime,
          endTime: r.endTime,
        })),
      });
    }

    const oldReservation = {
      status: existingReservation.status,
      approvedAt: existingReservation.approvedAt,
      approvedBy: existingReservation.approvedBy,
      equipmentQty: existingReservation.equipment.availableQty,
    };

    const [updatedReservation, updatedEquipment, approvalLog] =
      await prisma.$transaction([
        prisma.reservation.update({
          where: { id },
          data: {
            status: ReservationStatus.APPROVED,
            approvedAt: new Date(),
            approvedBy: userId,
            rejectedAt: null,
            rejectedBy: null,
            rejectionReason: null,
          },
          include: {
            equipment: true,
            user: true,
          },
        }),

        prisma.equipment.update({
          where: { id: existingReservation.equipmentId },
          data: {
            availableQty: {
              decrement: 1,
            },
          },
        }),

        prisma.approvalLog.create({
          data: {
            reservationId: id,
            approvedById: userId,
            action: "APPROVE",
            notes: notes || null,
          },
        }),
      ]);

    console.log(`✅ Approval log created: ${approvalLog.id}`);

    const newReservation = {
      status: updatedReservation.status,
      approvedAt: updatedReservation.approvedAt,
      approvedBy: updatedReservation.approvedBy,
      equipmentQty: updatedEquipment.availableQty,
    };

    await createAuditLog(
      req,
      "APPROVE",
      "RESERVATION",
      id,
      `Menyetujui reservasi untuk equipment "${existingReservation.equipment.name}"`,
      oldReservation,
      newReservation,
      {
        equipmentId: existingReservation.equipmentId,
        equipmentName: existingReservation.equipment.name,
        userId: existingReservation.userId,
        userName: existingReservation.user.name,
        purpose: existingReservation.purpose,
        notes: notes || null,
        overlappingReservations: overlappingReservations.length,
      }
    );

    const formattedReservation = await formatReservationResponse(
      updatedReservation
    );

    return res.status(200).json({
      success: true,
      message: "Reservasi berhasil disetujui",
      data: formattedReservation,
    });
  } catch (err: any) {
    console.error("approveReservation error:", err);
    return res.status(500).json({
      success: false,
      message: "Gagal menyetujui reservasi",
      error: process.env.NODE_ENV === "development" ? err.message : undefined,
    });
  }
};

// ---------------------------
// 4. Reject Reservation (DENGAN APPROVAL LOG)
// ---------------------------
export const rejectReservation = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { rejectionReason } = req.body;
    const userId = getUserId(req);

    console.log(`🔄 Rejecting reservation ${id} by user ${userId}`);

    if (!["admin", "dosen"].includes(req.user?.role || "")) {
      return res.status(403).json({
        success: false,
        message: "Anda tidak memiliki izin untuk menolak reservasi",
      });
    }

    if (!rejectionReason || rejectionReason.trim() === "") {
      return res.status(400).json({
        success: false,
        message: "Alasan penolakan wajib diisi",
      });
    }

    const existingReservation = await prisma.reservation.findUnique({
      where: { id },
      include: {
        equipment: true,
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    if (!existingReservation) {
      return res.status(404).json({
        success: false,
        message: "Reservasi tidak ditemukan",
      });
    }

    if (existingReservation.status !== ReservationStatus.PENDING) {
      return res.status(400).json({
        success: false,
        message: `Reservasi sudah dalam status ${convertStatusToString(
          existingReservation.status
        )}`,
      });
    }

    const oldReservation = {
      status: existingReservation.status,
      rejectionReason: existingReservation.rejectionReason,
      rejectedAt: existingReservation.rejectedAt,
      rejectedBy: existingReservation.rejectedBy,
    };

    const [updatedReservation, approvalLog] = await prisma.$transaction([
      prisma.reservation.update({
        where: { id },
        data: {
          status: ReservationStatus.REJECTED,
          rejectedAt: new Date(),
          rejectedBy: userId,
          rejectionReason: rejectionReason.trim(),
          approvedAt: null,
          approvedBy: null,
        },
        include: {
          equipment: true,
          user: true,
        },
      }),

      prisma.approvalLog.create({
        data: {
          reservationId: id,
          approvedById: userId,
          action: "REJECT",
          notes: rejectionReason.trim(),
        },
      }),
    ]);

    console.log(`✅ Approval log created: ${approvalLog.id}`);

    const newReservation = {
      status: updatedReservation.status,
      rejectionReason: updatedReservation.rejectionReason,
      rejectedAt: updatedReservation.rejectedAt,
      rejectedBy: updatedReservation.rejectedBy,
    };

    await createAuditLog(
      req,
      "REJECT",
      "RESERVATION",
      id,
      `Menolak reservasi untuk equipment "${existingReservation.equipment.name}"`,
      oldReservation,
      newReservation,
      {
        equipmentId: existingReservation.equipmentId,
        equipmentName: existingReservation.equipment.name,
        userId: existingReservation.userId,
        userName: existingReservation.user.name,
        purpose: existingReservation.purpose,
        rejectionReason: rejectionReason.trim(),
      }
    );

    const formattedReservation = await formatReservationResponse(
      updatedReservation
    );

    return res.status(200).json({
      success: true,
      message: "Reservasi berhasil ditolak",
      data: formattedReservation,
    });
  } catch (err: any) {
    console.error("rejectReservation error:", err);
    return res.status(500).json({
      success: false,
      message: "Gagal menolak reservasi",
      error: process.env.NODE_ENV === "development" ? err.message : undefined,
    });
  }
};

// ---------------------------
// 5. Bulk Approve Reservations (DENGAN APPROVAL LOG)
// ---------------------------
export const bulkApproveReservations = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const { reservationIds, notes } = req.body;
    const userId = getUserId(req);

    if (
      !reservationIds ||
      !Array.isArray(reservationIds) ||
      reservationIds.length === 0
    ) {
      return res.status(400).json({
        success: false,
        message: "List ID reservasi wajib diisi",
      });
    }

    if (!["admin", "dosen"].includes(req.user?.role || "")) {
      return res.status(403).json({
        success: false,
        message: "Anda tidak memiliki izin untuk menyetujui reservasi",
      });
    }

    const pendingReservations = await prisma.reservation.findMany({
      where: {
        id: { in: reservationIds },
        status: ReservationStatus.PENDING,
      },
      include: {
        equipment: true,
      },
    });

    if (pendingReservations.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Tidak ada reservasi pending yang ditemukan",
      });
    }

    const results = {
      approved: [] as Array<{
        id: string;
        equipmentName: string;
        approvalLogId: string;
      }>,
      failed: [] as Array<{
        id: string;
        equipmentName: string;
        reason: string;
      }>,
    };

    for (const reservation of pendingReservations) {
      try {
        if (reservation.equipment.availableQty < 1) {
          results.failed.push({
            id: reservation.id,
            equipmentName: reservation.equipment.name,
            reason: "Stok equipment tidak tersedia",
          });
          continue;
        }

        const overlappingReservations = await prisma.reservation.findMany({
          where: {
            equipmentId: reservation.equipmentId,
            id: { not: reservation.id },
            status: ReservationStatus.APPROVED,
            OR: [
              {
                startTime: { lte: reservation.endTime },
                endTime: { gte: reservation.startTime },
              },
            ],
          },
        });

        const availableCount = reservation.equipment.availableQty;
        if (overlappingReservations.length >= availableCount) {
          results.failed.push({
            id: reservation.id,
            equipmentName: reservation.equipment.name,
            reason: `Equipment sudah dipesan penuh pada waktu tersebut`,
          });
          continue;
        }

        const [updatedReservation, updatedEquipment, approvalLog] =
          await prisma.$transaction([
            prisma.reservation.update({
              where: { id: reservation.id },
              data: {
                status: ReservationStatus.APPROVED,
                approvedAt: new Date(),
                approvedBy: userId,
                rejectedAt: null,
                rejectedBy: null,
                rejectionReason: null,
              },
            }),

            prisma.equipment.update({
              where: { id: reservation.equipmentId },
              data: {
                availableQty: {
                  decrement: 1,
                },
              },
            }),

            prisma.approvalLog.create({
              data: {
                reservationId: reservation.id,
                approvedById: userId,
                action: "APPROVE",
                notes: notes || null,
              },
            }),
          ]);

        results.approved.push({
          id: reservation.id,
          equipmentName: reservation.equipment.name,
          approvalLogId: approvalLog.id,
        });

        await createAuditLog(
          req,
          "APPROVE",
          "RESERVATION",
          reservation.id,
          `Bulk approve: Menyetujui reservasi untuk "${reservation.equipment.name}"`,
          { status: "PENDING" },
          { status: "APPROVED", approvedBy: userId },
          {
            bulkOperation: true,
            equipmentId: reservation.equipmentId,
            notes: notes || null,
          }
        );
      } catch (error: any) {
        results.failed.push({
          id: reservation.id,
          equipmentName: reservation.equipment.name,
          reason: error.message || "Terjadi kesalahan",
        });
      }
    }

    await createAuditLog(
      req,
      "BULK_APPROVE",
      "RESERVATION",
      "multiple",
      `Bulk approve: ${results.approved.length} berhasil, ${results.failed.length} gagal dari total ${pendingReservations.length} reservasi`,
      undefined,
      undefined,
      {
        totalRequested: reservationIds.length,
        totalProcessed: pendingReservations.length,
        approved: results.approved.length,
        failed: results.failed.length,
        userId: userId,
      }
    );

    return res.status(200).json({
      success: true,
      message: `Berhasil menyetujui ${results.approved.length} dari ${pendingReservations.length} reservasi`,
      data: results,
    });
  } catch (err: any) {
    console.error("bulkApproveReservations error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// ---------------------------
// 6. Get Approval Statistics
// ---------------------------
export const getApprovalStats = async (req: AuthRequest, res: Response) => {
  try {
    const userId = getUserId(req);

    if (!["admin", "dosen"].includes(req.user?.role || "")) {
      return res.status(403).json({
        success: false,
        message: "Anda tidak memiliki izin untuk melihat statistik persetujuan",
      });
    }

    const pendingCount = await prisma.reservation.count({
      where: { status: ReservationStatus.PENDING },
    });

    const approvedByUserCount = await prisma.approvalLog.count({
      where: {
        approvedById: userId,
        action: "APPROVE",
      },
    });

    const rejectedByUserCount = await prisma.approvalLog.count({
      where: {
        approvedById: userId,
        action: "REJECT",
      },
    });

    const pendingByCategory = await prisma.reservation.groupBy({
      by: ["equipmentId"],
      where: { status: ReservationStatus.PENDING },
      _count: true,
    });

    const equipmentDetails = await prisma.equipment.findMany({
      where: {
        id: {
          in: pendingByCategory.map((item) => item.equipmentId),
        },
      },
      select: {
        id: true,
        name: true,
        category: true,
      },
    });

    const categoryStats = equipmentDetails.map((equipment) => {
      const count =
        pendingByCategory.find((item) => item.equipmentId === equipment.id)
          ?._count || 0;
      return {
        category: equipment.category,
        equipmentName: equipment.name,
        pendingCount: count,
      };
    });

    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    const pendingByDay = await prisma.reservation.groupBy({
      by: ["createdAt"],
      where: {
        status: ReservationStatus.PENDING,
        createdAt: {
          gte: sevenDaysAgo,
        },
      },
      _count: true,
    });

    const formattedByDay = pendingByDay.map((item: any) => ({
      date: item.createdAt.toISOString().split("T")[0],
      count: item._count,
    }));

    const approvalLogs = await prisma.approvalLog.findMany({
      where: {
        action: "APPROVE",
      },
      include: {
        reservation: {
          select: {
            createdAt: true,
          },
        },
      },
    });

    let totalApprovalTime = 0;
    let validLogs = 0;

    approvalLogs.forEach((log) => {
      if (log.createdAt && log.reservation?.createdAt) {
        const approvalTime =
          log.createdAt.getTime() - log.reservation.createdAt.getTime();
        if (approvalTime > 0) {
          totalApprovalTime += approvalTime;
          validLogs++;
        }
      }
    });

    const avgApprovalTime = validLogs > 0 ? totalApprovalTime / validLogs : 0;

    const userAuditLogs = await prisma.auditLog.groupBy({
      by: ["action"],
      where: {
        userId: userId,
        createdAt: {
          gte: new Date(new Date().setDate(new Date().getDate() - 30)),
        },
      },
      _count: true,
    });

    const auditStats = userAuditLogs.reduce((acc: any, log: any) => {
      acc[log.action] = log._count;
      return acc;
    }, {});

    const userApprovalLogs = await prisma.approvalLog.groupBy({
      by: ["action"],
      where: {
        approvedById: userId,
        createdAt: {
          gte: new Date(new Date().setDate(new Date().getDate() - 30)),
        },
      },
      _count: true,
    });

    const approvalStats = userApprovalLogs.reduce((acc: any, log: any) => {
      acc[log.action] = log._count;
      return acc;
    }, {});

    await createAuditLog(
      req,
      "VIEW",
      "STATISTICS",
      "approval",
      `Melihat statistik persetujuan reservasi`,
      undefined,
      undefined,
      { pendingCount, approvedByUserCount }
    );

    return res.status(200).json({
      success: true,
      data: {
        pendingCount,
        approvedByUserCount,
        rejectedByUserCount,
        totalActionsByUser: approvedByUserCount + rejectedByUserCount,
        pendingByCategory: categoryStats,
        pendingByDay: formattedByDay,
        averageApprovalTime: avgApprovalTime,
        averageApprovalTimeHours: (avgApprovalTime / (1000 * 60 * 60)).toFixed(
          2
        ),
        auditLogStats: auditStats,
        approvalLogStats: approvalStats,
      },
    });
  } catch (err: any) {
    console.error("getApprovalStats error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// ---------------------------
// 7. Get Urgent Approvals
// ---------------------------
export const getUrgentApprovals = async (req: AuthRequest, res: Response) => {
  try {
    const twentyFourHoursFromNow = new Date();
    twentyFourHoursFromNow.setHours(twentyFourHoursFromNow.getHours() + 24);

    const urgentReservations = await prisma.reservation.findMany({
      where: {
        status: ReservationStatus.PENDING,
        startTime: {
          lte: twentyFourHoursFromNow,
          gte: new Date(),
        },
      },
      include: {
        equipment: {
          select: {
            id: true,
            name: true,
            category: true,
            location: true,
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
      urgentReservations.map((reservation) =>
        formatReservationResponse(reservation)
      )
    );

    await createAuditLog(
      req,
      "VIEW",
      "RESERVATION",
      "urgent",
      `Melihat daftar reservasi urgent yang perlu persetujuan dalam 24 jam (${urgentReservations.length} items)`,
      undefined,
      undefined,
      { deadline: twentyFourHoursFromNow }
    );

    return res.status(200).json({
      success: true,
      data: {
        reservations: formattedReservations,
        total: urgentReservations.length,
        deadline: twentyFourHoursFromNow.toISOString(),
      },
    });
  } catch (err: any) {
    console.error("getUrgentApprovals error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// ---------------------------
// 8. Get User Approval History (DARI APPROVAL LOG) - untuk admin/dosen
// ---------------------------
export const getUserApprovalHistory = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const { userId } = req.params;
    const {
      page = "1",
      limit = "10",
      action = "", // "APPROVE" atau "REJECT"
      startDate = "",
      endDate = "",
    } = req.query;

    console.log("🔄 getUserApprovalHistory called for userId:", userId);

    const pageNum = Math.max(1, parseInt(page as string));
    const limitNum = Math.max(1, parseInt(limit as string));
    const skip = (pageNum - 1) * limitNum;

    // 1. Cek apakah user (approver) ada
    const approver = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, email: true, role: true, jabatan: true },
    });

    if (!approver) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    console.log("✅ Approver found:", approver.name);

    // 2. Build WHERE clause untuk approvalLog
    const where: any = {
      approvedById: userId, // User yang melakukan approval
    };

    // Filter by action
    if (action && (action === "APPROVE" || action === "REJECT")) {
      where.action = action;
    }

    // Filter by date
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) {
        where.createdAt.gte = new Date(startDate as string);
      }
      if (endDate) {
        where.createdAt.lte = new Date(endDate as string);
      }
    }

    console.log("📋 WHERE clause:", JSON.stringify(where, null, 2));

    // 3. Query approvalLog dengan pagination
    const [approvalLogs, total] = await Promise.all([
      prisma.approvalLog.findMany({
        where,
        include: {
          reservation: {
            include: {
              equipment: {
                select: {
                  id: true,
                  name: true,
                  category: true,
                  location: true,
                },
              },
              user: {
                select: {
                  id: true,
                  name: true,
                  email: true,
                  npm: true,
                  nidn: true,
                },
              },
            },
          },
          approvedBy: {
            select: {
              id: true,
              name: true,
              email: true,
              jabatan: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: limitNum,
      }),
      prisma.approvalLog.count({ where }),
    ]);

    console.log(
      `📊 Found ${approvalLogs.length} approval logs (total: ${total})`
    );

    // 4. Format response
    const history = await Promise.all(
      approvalLogs.map(async (log) => {
        const formattedReservation = await formatReservationResponse(
          log.reservation
        );

        return {
          id: log.id,
          action: log.action,
          notes: log.notes,
          createdAt: log.createdAt,

          // Reservation details
          reservation: formattedReservation,

          // Approver (user yang melakukan approval)
          approver: {
            id: log.approvedBy.id,
            name: log.approvedBy.name,
            email: log.approvedBy.email,
            jabatan: log.approvedBy.jabatan,
          },

          // Requester (user yang membuat reservasi)
          requester: {
            id: log.reservation.user.id,
            name: log.reservation.user.name,
            email: log.reservation.user.email,
            identifier:
              log.reservation.user.npm || log.reservation.user.nidn || "N/A",
          },
        };
      })
    );

    // 5. Log activity
    await createAuditLog(
      req,
      "VIEW",
      "APPROVAL_HISTORY",
      userId,
      `Melihat riwayat persetujuan untuk user ${approver.name}`,
      undefined,
      undefined,
      { page: pageNum, limit: limitNum, actionFilter: action }
    );

    // 6. Response
    return res.status(200).json({
      success: true,
      data: {
        approver: {
          id: approver.id,
          name: approver.name,
          email: approver.email,
          role: approver.role,
          jabatan: approver.jabatan,
        },
        history,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          pages: Math.ceil(total / limitNum),
        },
      },
    });
  } catch (err: any) {
    console.error("❌ Error in getUserApprovalHistory:", err);
    return res.status(500).json({
      success: false,
      message: "Failed to get approval history",
      error: process.env.NODE_ENV === "development" ? err.message : undefined,
    });
  }
};

// ---------------------------
// 9. Get User Reservation History (untuk user yang meminjam)
// ---------------------------
// ---------------------------
// 9. Get User Reservation History (untuk user yang meminjam) - VERSI DIPERBAIKI
// ---------------------------
export const getUserReservationHistory = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const { userId: targetUserId } = req.params; // ID user yang reservasinya ingin dilihat
    const requestingUserId = getUserId(req); // User yang sedang login
    const {
      page = "1",
      limit = "10",
      status = "",
      startDate = "",
      endDate = "",
      equipmentId = "",
      sortBy = "startTime",
      sortOrder = "desc",
    } = req.query;

    console.log(`🔄 Getting reservation history for user: ${targetUserId}`);

    // Cek authorization: user hanya bisa melihat history sendiri, kecuali admin/dosen
    const isAdminOrDosen = ["admin", "dosen"].includes(req.user?.role || "");
    const isOwnHistory = targetUserId === requestingUserId;

    if (!isOwnHistory && !isAdminOrDosen) {
      return res.status(403).json({
        success: false,
        message: "Anda hanya dapat melihat riwayat peminjaman sendiri",
      });
    }

    const pageNum = Math.max(1, parseInt(page as string));
    const limitNum = Math.max(1, parseInt(limit as string));
    const skip = (pageNum - 1) * limitNum;

    // Build WHERE clause
    const where: any = {
      userId: targetUserId, // Filter berdasarkan user yang melakukan reservasi
    };

    // Filter by status
    if (status) {
      const statusEnum = convertStatusToEnum(status as string);
      if (statusEnum) {
        where.status = statusEnum;
      }
    }

    // Filter by equipment
    if (equipmentId) {
      where.equipmentId = equipmentId;
    }

    // Filter by date range (createdAt atau startTime)
    if (startDate || endDate) {
      const dateField = startDate || endDate ? "startTime" : "createdAt";
      where[dateField] = {};
      
      if (startDate) {
        where[dateField].gte = new Date(startDate as string);
      }
      if (endDate) {
        where[dateField].lte = new Date(endDate as string);
      }
    }

    // Determine sort order
    const orderBy: any = {};
    const sortField = sortBy as string;
    const order = sortOrder === "asc" ? "asc" : "desc";
    
    if (sortField === "startTime" || sortField === "endTime" || sortField === "createdAt" || sortField === "status") {
      orderBy[sortField] = order;
    } else {
      orderBy.startTime = "desc"; // Default sort
    }

    // Query reservations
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
              status: true,
            },
          },
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              role: true,
              jabatan: true,
              department: true,
              prodi: true,
            },
          },
        },
        orderBy,
        skip,
        take: limitNum,
      }),
      prisma.reservation.count({ where }),
    ]);

    // Format response
    const formattedReservations = await Promise.all(
      reservations.map((reservation) => formatReservationResponse(reservation))
    );

    // Get user info
    const user = await prisma.user.findUnique({
      where: { id: targetUserId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        jabatan: true,
        department: true,
        prodi: true,
        npm: true,
        nidn: true,
        createdAt: true,
      },
    });

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User tidak ditemukan",
      });
    }

    // Get statistics for this user - PERBAIKAN: menggunakan findMany dan group manual
    const allUserReservations = await prisma.reservation.findMany({
      where: { userId: targetUserId },
      select: {
        status: true,
        equipmentId: true,
      },
    });

    // Group by status
    const statusStats: Record<string, number> = {};
    allUserReservations.forEach(reservation => {
      const statusKey = convertStatusToString(reservation.status);
      statusStats[statusKey] = (statusStats[statusKey] || 0) + 1;
    });

    // Group by equipment for top equipment
    const equipmentCountMap = new Map<string, number>();
    allUserReservations.forEach(reservation => {
      const count = equipmentCountMap.get(reservation.equipmentId) || 0;
      equipmentCountMap.set(reservation.equipmentId, count + 1);
    });

    // Get top 5 equipment
    const sortedEquipment = Array.from(equipmentCountMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);

    const equipmentDetails = await Promise.all(
      sortedEquipment.map(async ([equipmentId, count]) => {
        const equipment = await prisma.equipment.findUnique({
          where: { id: equipmentId },
          select: { id: true, name: true, category: true },
        });
        return equipment ? { ...equipment, borrowCount: count } : null;
      })
    );

    // Filter out null values
    const validEquipmentDetails = equipmentDetails.filter(e => e !== null);

    // Log activity
    await createAuditLog(
      req,
      "VIEW",
      "RESERVATION_HISTORY",
      targetUserId,
      `Melihat riwayat peminjaman untuk user ${user.name} (${reservations.length} items)`,
      undefined,
      undefined,
      {
        isOwnHistory,
        page: pageNum,
        limit: limitNum,
        statusFilter: status,
        totalReservations: total,
      }
    );

    return res.status(200).json({
      success: true,
      data: {
        userInfo: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          jabatan: user.jabatan,
          department: user.department,
          prodi: user.prodi,
          memberSince: user.createdAt,
        },
        reservations: formattedReservations,
        statistics: {
          totalReservations: total,
          byStatus: statusStats,
          topEquipment: validEquipmentDetails,
        },
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          pages: Math.ceil(total / limitNum),
        },
      },
    });
  } catch (err: any) {
    console.error("getUserReservationHistory error:", err);
    return res.status(500).json({
      success: false,
      message: "Gagal mengambil riwayat peminjaman",
      error: process.env.NODE_ENV === "development" ? err.message : undefined,
    });
  }
};

// ---------------------------
// 10. Get User Reservation Statistics
// ---------------------------
// ---------------------------
// 10. Get User Reservation Statistics - VERSI DIPERBAIKI
// ---------------------------
export const getUserReservationStats = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const { userId: targetUserId } = req.params;
    const requestingUserId = getUserId(req);

    // Cek authorization
    const isAdminOrDosen = ["admin", "dosen"].includes(req.user?.role || "");
    const isOwnHistory = targetUserId === requestingUserId;

    if (!isOwnHistory && !isAdminOrDosen) {
      return res.status(403).json({
        success: false,
        message: "Anda hanya dapat melihat statistik peminjaman sendiri",
      });
    }

    // Current date untuk filter
    const now = new Date();
    const oneMonthAgo = new Date();
    oneMonthAgo.setMonth(now.getMonth() - 1);
    const threeMonthsAgo = new Date();
    threeMonthsAgo.setMonth(now.getMonth() - 3);

    // Get user info
    const user = await prisma.user.findUnique({
      where: { id: targetUserId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        jabatan: true,
        department: true,
        prodi: true,
        createdAt: true,
      },
    });

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User tidak ditemukan",
      });
    }

    // Total reservations by status - PERBAIKAN: menggunakan findMany dan count manual
    const allReservations = await prisma.reservation.findMany({
      where: { userId: targetUserId },
      select: {
        status: true,
        startTime: true,
        endTime: true,
      },
    });

    const totalReservations = allReservations.length;
    const activeReservations = allReservations.filter(r => 
      r.status === ReservationStatus.APPROVED && 
      r.endTime && 
      r.endTime >= now
    ).length;
    
    const completedReservations = allReservations.filter(r => 
      r.status === ReservationStatus.COMPLETED
    ).length;
    
    const pendingReservations = allReservations.filter(r => 
      r.status === ReservationStatus.PENDING
    ).length;

    // Recent activity (last 30 days)
    const recentReservations = await prisma.reservation.findMany({
      where: {
        userId: targetUserId,
        createdAt: { gte: oneMonthAgo },
      },
      select: {
        id: true,
        status: true,
        createdAt: true,
        startTime: true,
        equipment: {
          select: { name: true, category: true },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 10,
    });

    // Monthly statistics (last 3 months) - PERBAIKAN: menggunakan findMany dan group manual
    const monthlyStats = [];
    for (let i = 2; i >= 0; i--) {
      const startDate = new Date();
      startDate.setMonth(now.getMonth() - i, 1);
      startDate.setHours(0, 0, 0, 0);

      const endDate = new Date();
      endDate.setMonth(now.getMonth() - i + 1, 0);
      endDate.setHours(23, 59, 59, 999);

      const reservationsThisMonth = await prisma.reservation.findMany({
        where: {
          userId: targetUserId,
          createdAt: {
            gte: startDate,
            lte: endDate,
          },
        },
        select: {
          id: true,
        },
      });

      monthlyStats.push({
        month: startDate.toLocaleString("id-ID", { month: "long", year: "numeric" }),
        count: reservationsThisMonth.length,
      });
    }

    // Equipment category breakdown - PERBAIKAN: menggunakan findMany dengan join
    const reservationsWithEquipment = await prisma.reservation.findMany({
      where: { userId: targetUserId },
      select: {
        equipment: {
          select: {
            category: true,
          },
        },
      },
    });

    const categoryStats: Record<string, number> = {};
    reservationsWithEquipment.forEach(reservation => {
      const category = reservation.equipment?.category || 'Unknown';
      categoryStats[category] = (categoryStats[category] || 0) + 1;
    });

    // Approval rate - PERBAIKAN: menggunakan filter manual
    const statusCounts: Record<string, number> = {};
    allReservations.forEach(reservation => {
      const status = convertStatusToString(reservation.status);
      statusCounts[status] = (statusCounts[status] || 0) + 1;
    });

    const approvedCount = statusCounts['Approved'] || 0;
    const rejectedCount = statusCounts['Rejected'] || 0;
    const totalProcessed = approvedCount + rejectedCount;
    
    const approvalRate = totalProcessed > 0
      ? (approvedCount / totalProcessed) * 100
      : 0;

    // Get equipment usage - PERBAIKAN: menggunakan findMany dan group manual
    const equipmentReservations = await prisma.reservation.findMany({
      where: { userId: targetUserId },
      select: {
        equipmentId: true,
        equipment: {
          select: {
            id: true,
            name: true,
            category: true,
          },
        },
      },
    });

    const equipmentUsageMap = new Map<string, { count: number; equipment: any }>();
    equipmentReservations.forEach(reservation => {
      if (reservation.equipment) {
        const existing = equipmentUsageMap.get(reservation.equipmentId);
        if (existing) {
          existing.count += 1;
        } else {
          equipmentUsageMap.set(reservation.equipmentId, {
            count: 1,
            equipment: reservation.equipment,
          });
        }
      }
    });

    const equipmentDetails = Array.from(equipmentUsageMap.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 5)
      .map(item => ({
        ...item.equipment,
        usageCount: item.count,
      }));

    // Log activity
    await createAuditLog(
      req,
      "VIEW",
      "USER_STATS",
      targetUserId,
      `Melihat statistik peminjaman untuk user ${user.name}`,
      undefined,
      undefined,
      {
        totalReservations,
        activeReservations,
        completedReservations,
        pendingReservations,
        approvalRate: `${approvalRate.toFixed(1)}%`,
      }
    );

    return res.status(200).json({
      success: true,
      data: {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          jabatan: user.jabatan,
          department: user.department,
          prodi: user.prodi,
          memberSince: user.createdAt,
        },
        summary: {
          totalReservations,
          activeReservations,
          completedReservations,
          pendingReservations,
          approvedCount,
          rejectedCount,
          approvalRate: `${approvalRate.toFixed(1)}%`,
        },
        trends: {
          monthlyStats,
          recentActivity: recentReservations.map(r => ({
            id: r.id,
            status: convertStatusToString(r.status),
            date: r.createdAt,
            equipment: r.equipment.name,
            category: r.equipment.category,
          })),
        },
        equipmentAnalysis: {
          mostUsed: equipmentDetails,
          categoryBreakdown: Object.entries(categoryStats).map(([category, count]) => ({
            category,
            count,
          })),
        },
        statusBreakdown: statusCounts,
      },
    });
  } catch (err: any) {
    console.error("getUserReservationStats error:", err);
    return res.status(500).json({
      success: false,
      message: "Gagal mengambil statistik peminjaman",
      error: process.env.NODE_ENV === "development" ? err.message : undefined,
    });
  }
};

// ---------------------------
// 11. Get Approval Audit Logs
// ---------------------------
export const getApprovalAuditLogs = async (req: AuthRequest, res: Response) => {
  try {
    const {
      page = "1",
      limit = "20",
      action = "",
      entityType = "",
      startDate = "",
      endDate = "",
      userId = "",
    } = req.query;

    const pageNum = Math.max(1, parseInt(page as string));
    const limitNum = Math.max(1, parseInt(limit as string));
    const skip = (pageNum - 1) * limitNum;

    const where: any = {
      OR: [
        { entityType: "RESERVATION" },
        {
          action: {
            in: ["APPROVE", "REJECT", "BULK_APPROVE", "CANCEL", "COMPLETE"],
          },
        },
      ],
    };

    // Filter action
    if (action) where.action = action;

    // Filter entity type
    if (entityType) where.entityType = entityType;

    // Filter user
    if (userId) where.userId = userId;

    // Filter tanggal
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate as string);
      if (endDate) where.createdAt.lte = new Date(endDate as string);
    }

    const [auditLogs, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        include: {
          user: {
            select: {
              id: true,
              name: true,
              username: true,
              role: true,
            },
          },
        },
        orderBy: [{ createdAt: "desc" }],
        skip,
        take: limitNum,
      }),
      prisma.auditLog.count({ where }),
    ]);

    // Log activity
    await createAuditLog(
      req,
      "VIEW",
      "AUDIT_LOG",
      "approval",
      `Melihat audit log persetujuan (${auditLogs.length} items)`,
      undefined,
      undefined,
      { page: pageNum, limit: limitNum, filters: { action, entityType } }
    );

    return res.status(200).json({
      success: true,
      data: {
        auditLogs,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          pages: Math.ceil(total / limitNum),
        },
      },
    });
  } catch (err: any) {
    console.error("getApprovalAuditLogs error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// ---------------------------
// 12. Debug Endpoint untuk Testing
// ---------------------------
export const debugApprovalLogs = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.id;

    // Cek semua approval logs di database
    const allApprovalLogs = await prisma.approvalLog.findMany({
      take: 10,
      include: {
        approvedBy: {
          select: { id: true, name: true, email: true },
        },
        reservation: {
          select: {
            id: true,
            purpose: true,
            user: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    // Cek apakah ada logs untuk user ini
    const userApprovalLogs = await prisma.approvalLog.findMany({
      where: { approvedById: userId },
      take: 5,
    });

    return res.status(200).json({
      success: true,
      data: {
        currentUserId: userId,
        totalApprovalLogsInDB: await prisma.approvalLog.count(),
        approvalLogsForCurrentUser: userApprovalLogs.length,
        sampleLogs: allApprovalLogs,
        userLogs: userApprovalLogs,
        message: "Debug information for approval logs",
      },
    });
  } catch (error: any) {
    console.error("debugApprovalLogs error:", error);
    return res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};
