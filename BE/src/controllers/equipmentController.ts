// controllers/equipmentController.ts
import { Request, Response } from "express";
import { prisma, EquipmentCategory, EquipmentStatus } from "../../lib/prisma";
import { Prisma } from "../../generated/prisma/client";
import { 
  broadcastEquipmentUpdate, 
  broadcastLabUpdate,
  broadcastUserNotification 
} from "../server/websocket";

interface AuthRequest extends Request {
  user?: {
    id: string;
    name: string;
    email: string;
    role: string;
    username: string;
  };
}
type EquipmentInput = {
  name: string;
  description: string;
  category: EquipmentCategory;
  status?: EquipmentStatus;
  quantity: number;
  availableQty: number;
  location: string;
  specifications?: Prisma.InputJsonValue;
  nextMaintenance?: Date;
};

const getUserId = (req: AuthRequest): string => {
  if (!req.user?.id) throw new Error("User not authenticated");
  return req.user.id;
};

const formatEquipmentResponse = (equipment: any) => ({
  id: equipment.id,
  name: equipment.name,
  description: equipment.description,
  category: equipment.category,
  status: equipment.status,
  quantity: equipment.quantity,
  availableQty: equipment.availableQty,
  location: equipment.location,
  specifications: equipment.specifications,
  lastMaintenance: equipment.lastMaintenance,
  nextMaintenance: equipment.nextMaintenance,
  createdAt: equipment.createdAt,
  updatedAt: equipment.updatedAt,
  createdBy: equipment.createdBy
    ? {
        id: equipment.createdBy.id,
        name: equipment.createdBy.name,
        username: equipment.createdBy.username,
      }
    : null,
  updatedBy: equipment.updatedBy
    ? {
        id: equipment.updatedBy.id,
        name: equipment.updatedBy.name,
        username: equipment.updatedBy.username,
      }
    : null,
});

const toPrismaJson = (data: any): Prisma.InputJsonValue => {
  if (data === null || data === undefined) {
    return Prisma.DbNull as any;
  }

  if (
    typeof data === "string" ||
    typeof data === "number" ||
    typeof data === "boolean"
  ) {
    return data;
  }

  if (Array.isArray(data)) {
    return data.map((item) => toPrismaJson(item)) as any[];
  }

  if (typeof data === "object") {
    const result: Record<string, Prisma.InputJsonValue> = {};
    for (const [key, value] of Object.entries(data)) {
      result[key] = toPrismaJson(value);
    }
    return result;
  }
  return Prisma.DbNull as any;
};

const parseSpecifications = (specs: any): Prisma.InputJsonValue => {
  if (specs === null || specs === undefined) {
    return Prisma.DbNull as any;
  }

  if (typeof specs === "string") {
    try {
      const parsed = JSON.parse(specs);
      return toPrismaJson(parsed);
    } catch {
      return toPrismaJson({ note: specs });
    }
  }

  return toPrismaJson(specs);
};

const updateSpecificationsWithRecord = (
  existingSpecs: Prisma.InputJsonValue | null,
  newRecord: any
): Prisma.InputJsonValue => {
  const existing =
    existingSpecs &&
    typeof existingSpecs === "object" &&
    !Array.isArray(existingSpecs)
      ? (existingSpecs as any)
      : {};

  const maintenanceRecords = Array.isArray(existing.maintenanceRecords)
    ? [...existing.maintenanceRecords, newRecord]
    : [newRecord];

  return toPrismaJson({
    ...existing,
    maintenanceRecords,
    lastMaintenanceRecord: new Date().toISOString(),
  });
};

// ---------------------------
// CRUD Operations
// ---------------------------

// Create equipment
export const createEquipment = async (req: AuthRequest, res: Response) => {
  try {
    const {
      name,
      description,
      category,
      status,
      quantity,
      availableQty,
      location,
      specifications,
      nextMaintenance,
    } = req.body;

    if (
      !name ||
      !description ||
      !category ||
      !location ||
      quantity === undefined
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Name, description, category, quantity, dan location wajib diisi",
      });
    }

    if (quantity < 0) {
      return res.status(400).json({
        success: false,
        message: "Quantity tidak boleh negatif",
      });
    }

    const finalAvailableQty =
      availableQty !== undefined ? availableQty : quantity;
    if (finalAvailableQty < 0 || finalAvailableQty > quantity) {
      return res.status(400).json({
        success: false,
        message: "Available quantity tidak valid",
      });
    }

    if (!Object.values(EquipmentCategory).includes(category)) {
      return res.status(400).json({
        success: false,
        message: `Kategori tidak valid. Pilihan: ${Object.values(
          EquipmentCategory
        ).join(", ")}`,
      });
    }

    const userId = getUserId(req);
    const specs = parseSpecifications(specifications);

    const equipment = await prisma.equipment.create({
      data: {
        name,
        description,
        category,
        status: status || EquipmentStatus.AVAILABLE,
        quantity: parseInt(quantity),
        availableQty: parseInt(finalAvailableQty),
        location,
        specifications: specs,
        nextMaintenance: nextMaintenance ? new Date(nextMaintenance) : null,
        createdById: userId,
      },
      include: {
        createdBy: {
          select: { id: true, name: true, username: true },
        },
      },
    });

    // WebSocket: Broadcast new equipment
    broadcastEquipmentUpdate("lab-komputer-ti", {
      equipmentId: equipment.id,
      name: equipment.name,
      status: equipment.status,
      availableQty: equipment.availableQty,
      quantity: equipment.quantity,
      location: equipment.location,
      category: equipment.category,
      createdBy: req.user?.name,
      action: "CREATE",
      timestamp: new Date().toISOString(),
    });

    broadcastLabUpdate("lab-komputer-ti", "EQUIPMENT_CREATED", {
      equipmentId: equipment.id,
      equipmentName: equipment.name,
      category: equipment.category,
      createdBy: req.user?.name,
    });

    return res.status(201).json({
      success: true,
      message: "Equipment berhasil dibuat",
      data: formatEquipmentResponse(equipment),
    });
  } catch (err: any) {
    console.error("createEquipment error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Get all equipment with pagination & filters
export const getAllEquipment = async (req: AuthRequest, res: Response) => {
  try {
    const {
      page = "1",
      limit = "10",
      search = "",
      category = "",
      status = "",
      location = "",
    } = req.query;

    const pageNum = Math.max(1, parseInt(page as string));
    const limitNum = Math.max(1, parseInt(limit as string));
    const skip = (pageNum - 1) * limitNum;

    const where: any = {};

    if (search) {
      where.OR = [
        { name: { contains: search as string, mode: "insensitive" } },
        { description: { contains: search as string, mode: "insensitive" } },
        { location: { contains: search as string, mode: "insensitive" } },
      ];
    }

    if (category) where.category = category;
    if (status) where.status = status;
    if (location)
      where.location = { contains: location as string, mode: "insensitive" };

    const [equipment, total] = await Promise.all([
      prisma.equipment.findMany({
        where,
        include: {
          createdBy: {
            select: { id: true, name: true, username: true },
          },
          reservations: {
            where: {
              status: {
                in: ["PENDING", "APPROVED"],
              },
            },
            select: {
              id: true,
              startTime: true,
              endTime: true,
              status: true,
              user: {
                select: { name: true },
              },
            },
          },
        },
        orderBy: { name: "asc" },
        skip,
        take: limitNum,
      }),
      prisma.equipment.count({ where }),
    ]);

    const equipmentWithReservationStatus = equipment.map((item) => ({
      ...formatEquipmentResponse(item),
      upcomingReservations: item.reservations,
      hasUpcomingReservations: item.reservations.length > 0,
      isAvailable:
        item.availableQty > 0 && item.status === EquipmentStatus.AVAILABLE,
      usagePercentage:
        item.quantity > 0
          ? ((item.quantity - item.availableQty) / item.quantity) * 100
          : 0,
    }));

    return res.status(200).json({
      success: true,
      data: {
        equipment: equipmentWithReservationStatus,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          pages: Math.ceil(total / limitNum),
        },
      },
    });
  } catch (err: any) {
    console.error("getAllEquipment error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Get equipment by ID
export const getEquipmentById = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;

    const equipment = await prisma.equipment.findFirst({
      where: { id },
      include: {
        createdBy: {
          select: { id: true, name: true, username: true },
        },
        reservations: {
          include: {
            user: {
              select: { name: true, username: true, email: true },
            },
          },
          orderBy: { startTime: "desc" },
          take: 10,
        },
      },
    });

    if (!equipment) {
      return res.status(404).json({
        success: false,
        message: "Equipment tidak ditemukan",
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        ...formatEquipmentResponse(equipment),
        reservations: equipment.reservations,
        isAvailable:
          equipment.availableQty > 0 &&
          equipment.status === EquipmentStatus.AVAILABLE,
        usagePercentage:
          equipment.quantity > 0
            ? ((equipment.quantity - equipment.availableQty) /
                equipment.quantity) *
              100
            : 0,
      },
    });
  } catch (err: any) {
    console.error("getEquipmentById error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Update equipment
export const updateEquipment = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const {
      name,
      description,
      category,
      status,
      quantity,
      availableQty,
      location,
      specifications,
      nextMaintenance,
    } = req.body;

    const existing = await prisma.equipment.findFirst({ where: { id } });

    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "Equipment tidak ditemukan",
      });
    }

    if (category && !Object.values(EquipmentCategory).includes(category)) {
      return res.status(400).json({
        success: false,
        message: `Kategori tidak valid. Pilihan: ${Object.values(
          EquipmentCategory
        ).join(", ")}`,
      });
    }

    if (quantity !== undefined && quantity < 0) {
      return res.status(400).json({
        success: false,
        message: "Quantity tidak boleh negatif",
      });
    }

    let finalAvailableQty = availableQty;
    if (availableQty !== undefined) {
      const finalQuantity =
        quantity !== undefined ? quantity : existing.quantity;
      if (availableQty < 0 || availableQty > finalQuantity) {
        return res.status(400).json({
          success: false,
          message: "Available quantity tidak valid",
        });
      }
      finalAvailableQty = parseInt(availableQty);
    }

    const updateData: any = {
      name: name || existing.name,
      description: description || existing.description,
      category: category || existing.category,
      status: status || existing.status,
      quantity: quantity !== undefined ? parseInt(quantity) : existing.quantity,
      availableQty:
        finalAvailableQty !== undefined
          ? finalAvailableQty
          : existing.availableQty,
      location: location || existing.location,
      nextMaintenance:
        nextMaintenance !== undefined
          ? nextMaintenance
            ? new Date(nextMaintenance)
            : null
          : existing.nextMaintenance,
      updatedAt: new Date(),
    };

    const updated = await prisma.equipment.update({
      where: { id },
      data: updateData,
      include: {
        createdBy: {
          select: { id: true, name: true, username: true },
        },
      },
    });

    // WebSocket: Broadcast update
    broadcastEquipmentUpdate("lab-komputer-ti", {
      equipmentId: updated.id,
      name: updated.name,
      status: updated.status,
      availableQty: updated.availableQty,
      quantity: updated.quantity,
      location: updated.location,
      updatedBy: req.user?.name,
      action: "UPDATE",
      timestamp: new Date().toISOString(),
    });

    broadcastLabUpdate("lab-komputer-ti", "EQUIPMENT_UPDATED", {
      equipmentId: updated.id,
      equipmentName: updated.name,
      updatedBy: req.user?.name,
      changes: {
        name: name !== existing.name,
        quantity: quantity !== existing.quantity,
        status: status !== existing.status,
        location: location !== existing.location,
      },
    });

    return res.status(200).json({
      success: true,
      message: "Equipment berhasil diupdate",
      data: formatEquipmentResponse(updated),
    });
  } catch (err: any) {
    console.error("updateEquipment error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Delete equipment
export const deleteEquipment = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;

    const existing = await prisma.equipment.findFirst({
      where: { id },
      include: {
        reservations: {
          where: {
            status: {
              in: ["PENDING", "APPROVED"],
            },
            OR: [
              {
                startTime: { lte: new Date() },
                endTime: { gte: new Date() },
              },
              {
                startTime: { gte: new Date() },
              },
            ],
          },
        },
      },
    });

    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "Equipment tidak ditemukan",
      });
    }

    // Check for active reservations
    if (existing.reservations.length > 0) {
      return res.status(400).json({
        success: false,
        message:
          "Tidak dapat menghapus equipment yang memiliki reservasi aktif atau yang akan datang",
        data: {
          activeReservations: existing.reservations,
        },
      });
    }

    await prisma.equipment.delete({
      where: { id },
    });

    return res.status(200).json({
      success: true,
      message: "Equipment berhasil dihapus",
    });
  } catch (err: any) {
    console.error("deleteEquipment error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

export const updateEquipmentStatus = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!status || !Object.values(EquipmentStatus).includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Status tidak valid. Pilihan: ${Object.values(
          EquipmentStatus
        ).join(", ")}`,
      });
    }

    const existing = await prisma.equipment.findFirst({
      where: { id },
      include: {
        reservations: {
          where: {
            status: { in: ["PENDING", "APPROVED"] },
            OR: [
              { startTime: { lte: new Date() }, endTime: { gte: new Date() } },
              { startTime: { gte: new Date() } },
            ],
          },
          select: {
            id: true,
            startTime: true,
            endTime: true,
            status: true,
            user: { select: { name: true, id: true } },
          },
        },
      },
    });

    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "Equipment tidak ditemukan",
      });
    }

    if (
      (status === EquipmentStatus.MAINTENANCE ||
        status === EquipmentStatus.OUT_OF_SERVICE) &&
      existing.reservations.length > 0
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Tidak dapat mengubah status equipment ke maintenance/out of service karena memiliki reservasi aktif",
        data: { activeReservations: existing.reservations },
      });
    }

    let availableQtyUpdate = {};
    if (
      status === EquipmentStatus.MAINTENANCE ||
      status === EquipmentStatus.OUT_OF_SERVICE
    ) {
      availableQtyUpdate = { availableQty: 0 };
    } else if (status === EquipmentStatus.AVAILABLE) {
      availableQtyUpdate = { availableQty: existing.quantity };
    }

    const updated = await prisma.equipment.update({
      where: { id },
      data: {
        status,
        ...availableQtyUpdate,
        updatedAt: new Date(),
      },
      include: {
        createdBy: {
          select: { id: true, name: true, username: true },
        },
      },
    });

    // WebSocket: Broadcast update
    broadcastEquipmentUpdate("lab-komputer-ti", {
      equipmentId: updated.id,
      name: updated.name,
      status: updated.status,
      availableQty: updated.availableQty,
      quantity: updated.quantity,
      updatedBy: req.user?.name,
      action: "STATUS_UPDATE",
      timestamp: new Date().toISOString(),
    });

    existing.reservations.forEach((reservation) => {
      if (reservation.user?.id) {
        broadcastUserNotification(reservation.user.id, {
          title: "Equipment Status Diubah",
          message: `Equipment ${existing.name} diubah status menjadi ${status}`,
          type: "equipment_status_update",
          equipmentId: existing.id,
          equipmentName: existing.name,
          newStatus: status,
        });
      }
    });

    broadcastLabUpdate("lab-komputer-ti", "EQUIPMENT_STATUS_CHANGED", {
      equipmentId: updated.id,
      equipmentName: updated.name,
      oldStatus: existing.status,
      newStatus: status,
      updatedBy: req.user?.name,
    });

    return res.status(200).json({
      success: true,
      message: `Status equipment berhasil diubah menjadi ${status}`,
      data: formatEquipmentResponse(updated),
    });
  } catch (err: any) {
    console.error("updateEquipmentStatus error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Record maintenance
export const recordMaintenance = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { nextMaintenance, notes, repairedQuantity } = req.body;

    const existing = await prisma.equipment.findFirst({
      where: { id },
    });

    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "Equipment tidak ditemukan",
      });
    }

    // Jika ada repairedQuantity, tambahkan ke availableQty
    let availableQtyUpdate = {};
    if (repairedQuantity && repairedQuantity > 0) {
      const newAvailableQty =
        existing.availableQty + parseInt(repairedQuantity);
      availableQtyUpdate = {
        availableQty: Math.min(newAvailableQty, existing.quantity),
      };
    } else {
      // Jika tidak ada repairedQuantity, set availableQty kembali ke quantity total
      availableQtyUpdate = { availableQty: existing.quantity };
    }

    const maintenanceRecord = {
      date: new Date().toISOString(),
      type: "MAINTENANCE",
      notes: notes,
      repairedQuantity: repairedQuantity || 0,
      maintainedBy: req.user?.name || "System",
      nextMaintenance: nextMaintenance,
    };

    const updatedSpecifications = updateSpecificationsWithRecord(
      existing.specifications,
      maintenanceRecord
    );

    const updated = await prisma.equipment.update({
      where: { id },
      data: {
        lastMaintenance: new Date(),
        nextMaintenance: nextMaintenance ? new Date(nextMaintenance) : null,
        status: EquipmentStatus.AVAILABLE,
        ...availableQtyUpdate,
        specifications: updatedSpecifications,
        updatedAt: new Date(),
      },
      include: {
        createdBy: {
          select: { id: true, name: true, username: true },
        },
      },
    });

    return res.status(200).json({
      success: true,
      message: "Maintenance berhasil dicatat",
      data: formatEquipmentResponse(updated),
    });
  } catch (err: any) {
    console.error("recordMaintenance error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Get equipment statistics
export const getEquipmentStats = async (req: AuthRequest, res: Response) => {
  try {
    const [
      totalEquipment,
      availableEquipment,
      maintenanceEquipment,
      outOfServiceEquipment,
      byCategory,
      upcomingMaintenance,
      totalQuantity,
      availableQuantity,
    ] = await Promise.all([
      prisma.equipment.count(),
      prisma.equipment.count({ where: { status: EquipmentStatus.AVAILABLE } }),
      prisma.equipment.count({
        where: { status: EquipmentStatus.MAINTENANCE },
      }),
      prisma.equipment.count({
        where: { status: EquipmentStatus.OUT_OF_SERVICE },
      }),
      prisma.equipment.groupBy({
        by: ["category"],
        _count: true,
        _sum: {
          quantity: true,
          availableQty: true,
        },
      }),
      prisma.equipment.findMany({
        where: {
          nextMaintenance: {
            lte: new Date(new Date().setDate(new Date().getDate() + 30)),
          },
        },
        orderBy: { nextMaintenance: "asc" },
        take: 10,
        include: {
          createdBy: {
            select: { name: true },
          },
        },
      }),
      prisma.equipment.aggregate({
        _sum: {
          quantity: true,
        },
      }),
      prisma.equipment.aggregate({
        _sum: {
          availableQty: true,
        },
      }),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        summary: {
          total: totalEquipment,
          available: availableEquipment,
          maintenance: maintenanceEquipment,
          outOfService: outOfServiceEquipment,
          totalQuantity: totalQuantity._sum.quantity || 0,
          availableQuantity: availableQuantity._sum.availableQty || 0,
          usagePercentage: totalQuantity._sum.quantity
            ? ((totalQuantity._sum.quantity -
                (availableQuantity._sum.availableQty || 0)) /
                totalQuantity._sum.quantity) *
              100
            : 0,
        },
        byCategory: byCategory.map((item) => ({
          category: item.category,
          count: item._count,
          totalQuantity: item._sum.quantity || 0,
          availableQuantity: item._sum.availableQty || 0,
        })),
        upcomingMaintenance: upcomingMaintenance.map((item) => ({
          id: item.id,
          name: item.name,
          category: item.category,
          nextMaintenance: item.nextMaintenance,
          lastMaintenance: item.lastMaintenance,
          location: item.location,
        })),
      },
    });
  } catch (err: any) {
    console.error("getEquipmentStats error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Get available equipment for time period
export const getAvailableEquipmentForTimePeriod = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const { startTime, endTime, category } = req.query;

    if (!startTime || !endTime) {
      return res.status(400).json({
        success: false,
        message: "Start time dan end time wajib diisi",
      });
    }

    const start = new Date(startTime as string);
    const end = new Date(endTime as string);

    const availableEquipment = await prisma.equipment.findMany({
      where: {
        status: EquipmentStatus.AVAILABLE,
        availableQty: { gt: 0 },
        ...(category && { category: category as EquipmentCategory }),
        NOT: {
          reservations: {
            some: {
              AND: [
                { status: { in: ["PENDING", "APPROVED"] } },
                {
                  OR: [
                    {
                      AND: [
                        { startTime: { lte: end } },
                        { endTime: { gte: start } },
                      ],
                    },
                  ],
                },
              ],
            },
          },
        },
      },
      include: {
        createdBy: {
          select: { id: true, name: true, username: true },
        },
      },
      orderBy: { name: "asc" },
    });

    return res.status(200).json({
      success: true,
      data: {
        availableEquipment: availableEquipment.map(formatEquipmentResponse),
        total: availableEquipment.length,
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

// Get all available equipment (for reservation form)
export const getAllAvailableEquipmentForReservation = async (
  req: Request,
  res: Response
) => {
  try {
    console.log("🔍 Fetching all available equipment for reservation...");

    const availableEquipment = await prisma.equipment.findMany({
      where: {
        status: EquipmentStatus.AVAILABLE,
        availableQty: { gt: 0 },
      },
      select: {
        id: true,
        name: true,
        category: true,
        location: true,
        availableQty: true,
        quantity: true,
        specifications: true,
        status: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { name: "asc" },
    });

    console.log(`✅ Found ${availableEquipment.length} available equipment`);

    return res.status(200).json({
      success: true,
      data: availableEquipment,
    });
  } catch (err: any) {
    console.error("getAllAvailableEquipmentForReservation error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Mark equipment as damaged
export const markEquipmentDamaged = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { damagedQuantity, reason, notes } = req.body;

    if (!damagedQuantity || damagedQuantity <= 0) {
      return res.status(400).json({
        success: false,
        message: "Jumlah equipment yang rusak harus diisi",
      });
    }

    const existing = await prisma.equipment.findFirst({ where: { id } });

    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "Equipment tidak ditemukan",
      });
    }

    if (damagedQuantity > existing.availableQty) {
      return res.status(400).json({
        success: false,
        message: `Jumlah rusak (${damagedQuantity}) melebihi available quantity (${existing.availableQty})`,
      });
    }

    const newAvailableQty = existing.availableQty - damagedQuantity;
    const newQuantity = existing.quantity - damagedQuantity;

    const damageRecord = {
      date: new Date().toISOString(),
      type: "DAMAGE_REPORT",
      damagedQuantity: damagedQuantity,
      reason: reason || "Tidak disebutkan",
      notes: notes,
      previousQuantity: existing.quantity,
      newQuantity: newQuantity,
      previousAvailableQty: existing.availableQty,
      newAvailableQty: newAvailableQty,
      reportedBy: req.user?.name || "System",
    };

    const updatedSpecifications = updateSpecificationsWithRecord(
      existing.specifications,
      damageRecord
    );

    const updated = await prisma.equipment.update({
      where: { id },
      data: {
        quantity: newQuantity,
        availableQty: newAvailableQty,
        specifications: updatedSpecifications,
        status:
          newAvailableQty === 0
            ? EquipmentStatus.MAINTENANCE
            : EquipmentStatus.AVAILABLE,
        updatedAt: new Date(),
      },
      include: {
        createdBy: {
          select: { id: true, name: true, username: true },
        },
      },
    });

    // WebSocket: Broadcast damage report
    broadcastEquipmentUpdate("lab-komputer-ti", {
      equipmentId: updated.id,
      name: updated.name,
      status: updated.status,
      availableQty: updated.availableQty,
      quantity: updated.quantity,
      damagedQuantity: damagedQuantity,
      reportedBy: req.user?.name,
      reason: reason,
      action: "DAMAGE_REPORT",
      timestamp: new Date().toISOString(),
    });

    broadcastLabUpdate("lab-komputer-ti", "EQUIPMENT_DAMAGED", {
      equipmentId: updated.id,
      equipmentName: updated.name,
      damagedQuantity,
      reportedBy: req.user?.name,
      reason,
    });

    return res.status(200).json({
      success: true,
      message: `Berhasil menandai ${damagedQuantity} unit ${existing.name} sebagai rusak`,
      data: {
        ...formatEquipmentResponse(updated),
        damageRecord: damageRecord,
      },
    });
  } catch (err: any) {
    console.error("markEquipmentDamaged error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};


// Bulk update to maintenance
export const bulkUpdateToMaintenance = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const { reason, category, location } = req.body;

    const where: any = {
      status: EquipmentStatus.AVAILABLE,
      availableQty: { equals: prisma.equipment.fields.quantity },
    };

    if (category) where.category = category;
    if (location) where.location = { contains: location, mode: "insensitive" };

    // Get equipment that will be updated with reservation check
    const equipmentToUpdate = await prisma.equipment.findMany({
      where,
      include: {
        reservations: {
          where: {
            status: {
              in: ["PENDING", "APPROVED"],
            },
            OR: [
              {
                startTime: { lte: new Date() },
                endTime: { gte: new Date() },
              },
            ],
          },
          select: {
            id: true,
            startTime: true,
            endTime: true,
            status: true,
            user: {
              select: { name: true },
            },
          },
        },
      },
    });

    if (equipmentToUpdate.length === 0) {
      return res.status(404).json({
        success: false,
        message:
          "Tidak ada equipment yang memenuhi kriteria (availableQty harus sama dengan quantity dan tidak ada reservasi aktif)",
      });
    }

    // Filter equipment yang tidak memiliki reservasi aktif
    const equipmentWithoutActiveReservations = equipmentToUpdate.filter(
      (eq) => eq.reservations.length === 0
    );

    // Equipment yang memiliki reservasi aktif
    const equipmentWithActiveReservations = equipmentToUpdate.filter(
      (eq) => eq.reservations.length > 0
    );

    if (equipmentWithoutActiveReservations.length === 0) {
      return res.status(400).json({
        success: false,
        message:
          "Semua equipment yang memenuhi kriteria memiliki reservasi aktif",
        data: {
          equipmentWithReservations: equipmentWithActiveReservations.map(
            (eq) => ({
              id: eq.id,
              name: eq.name,
              quantity: eq.quantity,
              availableQty: eq.availableQty,
              activeReservations: eq.reservations,
            })
          ),
        },
      });
    }

    // Prepare bulk maintenance data
    const bulkData: any = {
      bulkMaintenanceDate: new Date().toISOString(),
      bulkMaintenanceBy: req.user?.name || "System",
    };

    if (reason) {
      bulkData.bulkMaintenanceReason = reason;
    }

    // Update only equipment without active reservations
    const equipmentIdsToUpdate = equipmentWithoutActiveReservations.map(
      (eq) => eq.id
    );

    const result = await prisma.equipment.updateMany({
      where: {
        id: { in: equipmentIdsToUpdate },
      },
      data: {
        status: EquipmentStatus.MAINTENANCE,
        availableQty: 0,
        specifications: toPrismaJson(bulkData),
        updatedAt: new Date(),
      },
    });

    return res.status(200).json({
      success: true,
      message: `Berhasil mengubah ${result.count} equipment ke status maintenance`,
      data: {
        updatedCount: result.count,
        reason: reason,
        updatedEquipment: equipmentWithoutActiveReservations.map((eq) => ({
          id: eq.id,
          name: eq.name,
          previousQuantity: eq.quantity,
          previousAvailableQty: eq.availableQty,
          condition: "availableQty sama dengan quantity",
        })),
        skippedEquipment:
          equipmentWithActiveReservations.length > 0
            ? {
                count: equipmentWithActiveReservations.length,
                items: equipmentWithActiveReservations.map((eq) => ({
                  id: eq.id,
                  name: eq.name,
                  quantity: eq.quantity,
                  availableQty: eq.availableQty,
                  reason: "Memiliki reservasi aktif",
                  activeReservations: eq.reservations,
                })),
              }
            : null,
        criteriaInfo: {
          requirement: "availableQty harus sama dengan quantity",
          explanation:
            "Hanya equipment yang semua unitnya tersedia (tidak sedang dipinjam) yang dapat di-bulk update ke maintenance",
        },
      },
    });
  } catch (err: any) {
    console.error("bulkUpdateToMaintenance error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Get eligible for maintenance
export const getEligibleForMaintenance = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const { category, location } = req.query;

    const where: any = {
      status: EquipmentStatus.AVAILABLE,
      availableQty: { equals: prisma.equipment.fields.quantity },
    };

    if (category) where.category = category;
    if (location)
      where.location = { contains: location as string, mode: "insensitive" };

    const eligibleEquipment = await prisma.equipment.findMany({
      where,
      include: {
        reservations: {
          where: {
            status: {
              in: ["PENDING", "APPROVED"],
            },
            OR: [
              {
                startTime: { lte: new Date() },
                endTime: { gte: new Date() },
              },
            ],
          },
          select: {
            id: true,
            startTime: true,
            endTime: true,
            status: true,
          },
        },
      },
      orderBy: { name: "asc" },
    });

    // Kategorikan equipment
    const fullyEligible = eligibleEquipment.filter(
      (eq) => eq.reservations.length === 0
    );
    const withReservations = eligibleEquipment.filter(
      (eq) => eq.reservations.length > 0
    );

    return res.status(200).json({
      success: true,
      data: {
        fullyEligible: fullyEligible.map((eq) => ({
          id: eq.id,
          name: eq.name,
          category: eq.category,
          location: eq.location,
          quantity: eq.quantity,
          availableQty: eq.availableQty,
          condition: "Siap untuk maintenance",
        })),
        withReservations: withReservations.map((eq) => ({
          id: eq.id,
          name: eq.name,
          category: eq.category,
          location: eq.location,
          quantity: eq.quantity,
          availableQty: eq.availableQty,
          condition: "Memiliki reservasi aktif",
          activeReservations: eq.reservations,
        })),
        summary: {
          totalEligible: eligibleEquipment.length,
          fullyEligible: fullyEligible.length,
          withReservations: withReservations.length,
          criteria: "availableQty = quantity dan status = AVAILABLE",
        },
      },
    });
  } catch (err: any) {
    console.error("getEligibleForMaintenance error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Bulk update to available
export const bulkUpdateToAvailable = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const { reason, category, location } = req.body;

    const where: any = {
      status: {
        in: [
          EquipmentStatus.AVAILABLE,
          EquipmentStatus.MAINTENANCE,
          EquipmentStatus.OUT_OF_SERVICE,
        ],
      },
    };

    if (category) where.category = category;
    if (location) where.location = { contains: location, mode: "insensitive" };

    // Get equipment that will be updated
    const equipmentToUpdate = await prisma.equipment.findMany({
      where,
      select: {
        id: true,
        name: true,
        quantity: true,
        availableQty: true,
        status: true,
      },
    });

    if (equipmentToUpdate.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Tidak ada equipment yang memenuhi kriteria",
      });
    }

    // Prepare bulk available data
    const bulkData: any = {
      bulkAvailableDate: new Date().toISOString(),
      bulkAvailableBy: req.user?.name || "System",
    };

    if (reason) {
      bulkData.bulkAvailableReason = reason;
    }

    const updatedBulk = await Promise.all(
      equipmentToUpdate.map((eq) =>
        prisma.equipment.update({
          where: { id: eq.id },
          data: {
            status: EquipmentStatus.AVAILABLE,
            availableQty: eq.quantity,
            specifications: toPrismaJson(bulkData),
            updatedAt: new Date(),
          },
        })
      )
    );

    const result = { count: updatedBulk.length };

    return res.status(200).json({
      success: true,
      message: `Berhasil mengubah ${result.count} equipment ke status tersedia`,
      data: {
        updatedCount: result.count,
        reason: reason,
        updatedEquipment: equipmentToUpdate.map((eq) => ({
          id: eq.id,
          name: eq.name,
          previousStatus: eq.status,
          previousQuantity: eq.quantity,
          previousAvailableQty: eq.availableQty,
          newAvailableQty: eq.quantity,
        })),
      },
    });
  } catch (err: any) {
    console.error("bulkUpdateToAvailable error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};
