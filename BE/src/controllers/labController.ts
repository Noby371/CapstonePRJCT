// src/controllers/labController.ts
import { Request, Response } from "express";
import { AuthRequest } from "../middleware/auth";
import {
  prisma,
  LabStatus,
  UserRole,
  UserJabatan,
  Hari,
  JadwalStatus,
  EquipmentStatus,
  EquipmentCategory,
} from "../../lib/prisma";
import socketService from "../lib/socketService";

// ============================================
// TYPES
// ============================================
interface LabUpdateData {
  name?: string;
  description?: string;
  location?: string;
  building?: string;
  roomNumber?: string;
  capacity?: number;
  facilities?: any;
  rules?: any;
  status?: LabStatus;
  imageUrl?: string;
  notes?: string;
}

// ============================================
// HELPER FUNCTIONS
// ============================================
const getSingleLab = async () => {
  const lab = await prisma.lab.findFirst({
    include: {
      equipment: {
        where: { isActive: true },
        select: {
          id: true,
          code: true,
          name: true,
          category: true,
          status: true,
          quantity: true,
          availableQuantity: true,
          location: true,
        },
      },
      jadwal: {
        where: { status: JadwalStatus.AKTIF },
        select: {
          id: true,
          hari: true,
          waktuMulai: true,
          waktuSelesai: true,
          mataKuliah: true,
          dosen: true,
          kelas: true,
          prodi: true,
        },
        orderBy: [{ hari: "asc" }, { waktuMulai: "asc" }],
      },
      jadwalWargaLab: {
        where: { status: "AKTIF" },
        include: {
          user: {
            select: {
              id: true,
              name: true,
              username: true,
              jabatan: true,
            },
          },
        },
        orderBy: [{ hari: "asc" }, { waktuMulai: "asc" }],
      },
      _count: {
        select: {
          equipment: true,
          reservations: {
            where: {
              OR: [{ status: "APPROVED" }, { status: "ONGOING" }],
            },
          },
        },
      },
    },
  });

  return lab;
};

const convertToHariEnum = (dayName: string): Hari | null => {
  const dayMap: Record<string, Hari> = {
    SENIN: Hari.SENIN,
    SELASA: Hari.SELASA,
    RABU: Hari.RABU,
    KAMIS: Hari.KAMIS,
    JUMAT: Hari.JUMAT,
    SABTU: Hari.SABTU,
    MINGGU: Hari.MINGGU,
  };

  const upperDayName = dayName.toUpperCase();
  return dayMap[upperDayName] || null;
};

const checkLabAvailabilityLogic = async (
  startTime: string,
  endTime: string,
  date: string,
  labId: string
) => {
  const requestedDate = new Date(date);
  const dayName = requestedDate
    .toLocaleDateString("id-ID", { weekday: "long" })
    .toUpperCase();

  const hari = convertToHariEnum(dayName);
  if (!hari) {
    return {
      success: false,
      message: "Hari tidak valid",
      available: false,
    };
  }

  const lab = await prisma.lab.findUnique({
    where: { id: labId },
    select: {
      id: true,
      name: true,
      status: true,
      capacity: true,
    },
  });

  if (!lab) {
    return {
      success: false,
      message: "Lab tidak ditemukan",
      available: false,
    };
  }

  if (lab.status !== LabStatus.OPERATIONAL) {
    return {
      success: true,
      available: false,
      reason: `Lab sedang ${lab.status.toLowerCase()}`,
      labStatus: lab.status,
    };
  }

  const jadwalConflict = await prisma.jadwal.findFirst({
    where: {
      labId,
      hari: hari,
      status: JadwalStatus.AKTIF,
      OR: [
        {
          waktuMulai: { lte: endTime },
          waktuSelesai: { gte: startTime },
        },
      ],
    },
  });

  if (jadwalConflict) {
    return {
      success: true,
      available: false,
      reason: `Terjadwal untuk ${jadwalConflict.mataKuliah}`,
      conflict: {
        type: "JADWAL_KULIAH",
        mataKuliah: jadwalConflict.mataKuliah,
        dosen: jadwalConflict.dosen,
        waktu: `${jadwalConflict.waktuMulai} - ${jadwalConflict.waktuSelesai}`,
      },
    };
  }

  const startDateTime = new Date(`${date}T${startTime}:00`);
  const endDateTime = new Date(`${date}T${endTime}:00`);

  const reservationConflict = await prisma.reservation.findFirst({
    where: {
      labId,
      status: { in: ["APPROVED", "ONGOING"] },
      OR: [
        {
          startTime: { lt: endDateTime },
          endTime: { gt: startDateTime },
        },
      ],
    },
  });

  if (reservationConflict) {
    return {
      success: true,
      available: false,
      reason: "Sudah dipesan untuk waktu tersebut",
      conflict: {
        type: "RESERVASI",
        title: reservationConflict.title,
        waktu: `${reservationConflict.startTime} - ${reservationConflict.endTime}`,
      },
    };
  }

  const wargaLabConflict = await prisma.jadwalWargaLab.findFirst({
    where: {
      labId,
      hari: hari,
      status: "AKTIF",
      OR: [
        {
          waktuMulai: { lte: endTime },
          waktuSelesai: { gte: startTime },
        },
      ],
    },
  });

  if (wargaLabConflict) {
    return {
      success: true,
      available: false,
      reason: "Petugas lab sedang bertugas",
      conflict: {
        type: "JADWAL_WARGA_LAB",
        shift: wargaLabConflict.shift,
        waktu: `${wargaLabConflict.waktuMulai} - ${wargaLabConflict.waktuSelesai}`,
      },
    };
  }

  return {
    success: true,
    available: true,
    lab: {
      id: lab.id,
      name: lab.name,
      capacity: lab.capacity,
      status: lab.status,
    },
    requestedTime: {
      date,
      startTime,
      endTime,
      hari: hari.toString(),
    },
  };
};

const convertToEquipmentStatus = (
  statusStr: string
): EquipmentStatus | null => {
  const statusMap: Record<string, EquipmentStatus> = {
    AVAILABLE: EquipmentStatus.AVAILABLE,
    IN_USE: EquipmentStatus.IN_USE,
    MAINTENANCE: EquipmentStatus.MAINTENANCE,
    RESERVED: EquipmentStatus.RESERVED,
    OUT_OF_SERVICE: EquipmentStatus.OUT_OF_SERVICE,
    LOST: EquipmentStatus.LOST,
  };

  const upperStatus = statusStr.toUpperCase();
  return statusMap[upperStatus] || null;
};

const convertToEquipmentCategory = (
  categoryStr: string
): EquipmentCategory | null => {
  const categoryMap: Record<string, EquipmentCategory> = {
    MONITOR: EquipmentCategory.MONITOR,
    CPU: EquipmentCategory.CPU,
    LAPTOP: EquipmentCategory.LAPTOP,
    PRINTER: EquipmentCategory.PRINTER,
    SCANNER: EquipmentCategory.SCANNER,
    PROJECTOR: EquipmentCategory.PROJECTOR,
    KEYBOARD: EquipmentCategory.KEYBOARD,
    MOUSE: EquipmentCategory.MOUSE,
    SPEAKER: EquipmentCategory.SPEAKER,
    HEADSET: EquipmentCategory.HEADSET,
    ROUTER: EquipmentCategory.ROUTER,
    SWITCH: EquipmentCategory.SWITCH,
    ACCESS_POINT: EquipmentCategory.ACCESS_POINT,
    MODEM: EquipmentCategory.MODEM,
    NETWORK_CABLE: EquipmentCategory.NETWORK_CABLE,
    SERVER: EquipmentCategory.SERVER,
    NAS: EquipmentCategory.NAS,
    STORAGE_DEVICE: EquipmentCategory.STORAGE_DEVICE,
    UPS: EquipmentCategory.UPS,
    MICROSCOPE: EquipmentCategory.MICROSCOPE,
    CENTRIFUGE: EquipmentCategory.CENTRIFUGE,
    AUTOCLAVE: EquipmentCategory.AUTOCLAVE,
    INCUBATOR: EquipmentCategory.INCUBATOR,
    WATER_BATH: EquipmentCategory.WATER_BATH,
    HOTPLATE: EquipmentCategory.HOTPLATE,
    BALANCE: EquipmentCategory.BALANCE,
    MULTIMETER: EquipmentCategory.MULTIMETER,
    OSCILLOSCOPE: EquipmentCategory.OSCILLOSCOPE,
    FUNCTION_GENERATOR: EquipmentCategory.FUNCTION_GENERATOR,
    POWER_SUPPLY: EquipmentCategory.POWER_SUPPLY,
    MEJA: EquipmentCategory.MEJA,
    KURSI: EquipmentCategory.KURSI,
    RAK: EquipmentCategory.RAK,
    LEMARI: EquipmentCategory.LEMARI,
    SOFTWARE: EquipmentCategory.SOFTWARE,
    KIT: EquipmentCategory.KIT,
    TOOL: EquipmentCategory.TOOL,
    CONSUMABLE: EquipmentCategory.CONSUMABLE,
    SAFETY: EquipmentCategory.SAFETY,
    OTHER: EquipmentCategory.OTHER,
  };

  const upperCategory = categoryStr.toUpperCase();
  return categoryMap[upperCategory] || null;
};

// ============================================
// CONTROLLER FUNCTIONS
// ============================================

// GET /api/lab - Get single lab information
export const getLabInfo = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const lab = await getSingleLab();

    if (!lab) {
      res.status(404).json({
        success: false,
        message: "Laboratorium tidak ditemukan",
      });
      return;
    }

    socketService.broadcastLabInfo(lab);

    res.json({
      success: true,
      data: lab,
      realtime: true,
      socketEvent: "lab-info-update",
    });
  } catch (error) {
    console.error("Get lab info error:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

// GET /api/lab/availability - Check lab availability
export const checkLabAvailability = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { startTime, endTime, date } = req.query;

    if (!startTime || !endTime || !date) {
      res.status(400).json({
        success: false,
        message: "Start time, end time, and date are required",
      });
      return;
    }

    const lab = await prisma.lab.findFirst();
    if (!lab) {
      res.status(404).json({
        success: false,
        message: "Laboratorium tidak ditemukan",
      });
      return;
    }

    const result = await checkLabAvailabilityLogic(
      startTime as string,
      endTime as string,
      date as string,
      lab.id
    );

    if (!result.success) {
      res.status(400).json(result);
      return;
    }

    socketService.broadcastAvailabilityCheck({
      labId: lab.id,
      labName: lab.name,
      date: date as string,
      startTime: startTime as string,
      endTime: endTime as string,
      available: result.available,
      timestamp: new Date(),
    });

    res.json({
      ...result,
      realtime: true,
      socketEvent: "availability-checked",
    });
  } catch (error) {
    console.error("Check lab availability error:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

// PUT /api/lab - Update lab information (Kepala Lab only)
export const updateLab = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const user = req.user;
    const updateData: LabUpdateData = req.body;

    if (
      user.role !== UserRole.DOSEN ||
      user.jabatan !== UserJabatan.DOSEN_KEPALA_LAB
    ) {
      res.status(403).json({
        success: false,
        message: "Hanya Kepala Lab yang dapat mengupdate informasi lab",
      });
      return;
    }

    const lab = await prisma.lab.findFirst({
      include: {
        equipment: {
          where: { isActive: true },
          select: {
            id: true,
            code: true,
            name: true,
            category: true,
            status: true,
          },
        },
      },
    });

    if (!lab) {
      res.status(404).json({
        success: false,
        message: "Laboratorium tidak ditemukan",
      });
      return;
    }

    if (updateData.status) {
      const validStatuses = Object.values(LabStatus);
      if (!validStatuses.includes(updateData.status)) {
        res.status(400).json({
          success: false,
          message: "Status lab tidak valid",
        });
        return;
      }
    }

    if (updateData.capacity && updateData.capacity < 1) {
      res.status(400).json({
        success: false,
        message: "Kapasitas harus lebih dari 0",
      });
      return;
    }

    if (updateData.facilities && typeof updateData.facilities === "string") {
      try {
        updateData.facilities = JSON.parse(updateData.facilities);
      } catch (error) {
        res.status(400).json({
          success: false,
          message: "Format facilities tidak valid (harus JSON)",
        });
        return;
      }
    }

    if (updateData.rules && typeof updateData.rules === "string") {
      try {
        updateData.rules = JSON.parse(updateData.rules);
      } catch (error) {
        res.status(400).json({
          success: false,
          message: "Format rules tidak valid (harus JSON)",
        });
        return;
      }
    }

    const updatedLab = await prisma.lab.update({
      where: { id: lab.id },
      data: updateData,
      include: {
        equipment: {
          where: { isActive: true },
          select: {
            id: true,
            code: true,
            name: true,
            category: true,
            status: true,
          },
        },
      },
    });

    const oldValue = {
      name: lab.name,
      status: lab.status,
      capacity: lab.capacity,
      location: lab.location,
    };

    const newValue = {
      name: updatedLab.name,
      status: updatedLab.status,
      capacity: updatedLab.capacity,
      location: updatedLab.location,
    };

    await prisma.auditLog.create({
      data: {
        action: "UPDATE",
        entityType: "LAB",
        entityId: lab.id,
        userId: user.id,
        userRole: user.role,
        userName: user.name,
        description: `Mengupdate informasi lab ${lab.name}`,
        oldValue: oldValue,
        newValue: newValue,
        ipAddress: req.ip,
        userAgent: req.get("user-agent") || undefined,
      },
    });

    socketService.broadcastLabUpdate(lab.id, {
      id: lab.id,
      name: updatedLab.name,
      status: updatedLab.status,
      capacity: updatedLab.capacity,
      location: updatedLab.location,
      equipmentCount: updatedLab.equipment.length,
      updatedBy: {
        id: user.id,
        name: user.name,
        role: user.role,
      },
      updatedAt: new Date(),
    });

    socketService.sendUserNotification(user.id, {
      title: `Informasi Lab Diperbarui`,
      message: `Informasi lab ${lab.name} telah diperbarui`,
      type: "INFO",
      actionUrl: `/lab`,
    });

    res.json({
      success: true,
      message: "Informasi lab berhasil diupdate",
      data: updatedLab,
      realtime: true,
      socketEvent: "lab-updated",
    });
  } catch (error: any) {
    console.error("Update lab error:", error);

    if (error.code === "P2025") {
      res.status(404).json({
        success: false,
        message: "Laboratorium tidak ditemukan",
      });
      return;
    }

    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

// GET /api/lab/status - Get current lab status
export const getLabStatus = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const currentDayName = new Date()
      .toLocaleDateString("id-ID", { weekday: "long" })
      .toUpperCase();
    const currentHari = convertToHariEnum(currentDayName);

    const lab = await prisma.lab.findFirst({
      select: {
        id: true,
        name: true,
        status: true,
        capacity: true,
        _count: {
          select: {
            equipment: {
              where: { isActive: true, status: EquipmentStatus.AVAILABLE },
            },
            jadwal: {
              where: {
                status: JadwalStatus.AKTIF,
                ...(currentHari && { hari: currentHari }),
              },
            },
            reservations: {
              where: {
                status: { in: ["APPROVED", "ONGOING"] },
                startTime: { lte: new Date() },
                endTime: { gte: new Date() },
              },
            },
          },
        },
      },
    });

    if (!lab) {
      res.status(404).json({
        success: false,
        message: "Laboratorium tidak ditemukan",
      });
      return;
    }

    const currentTime = new Date();
    const currentHour = currentTime.getHours().toString().padStart(2, "0");
    const currentMinute = currentTime.getMinutes().toString().padStart(2, "0");
    const currentTimeString = `${currentHour}:${currentMinute}`;

    const currentJadwal = currentHari
      ? await prisma.jadwal.findFirst({
          where: {
            labId: lab.id,
            hari: currentHari,
            status: JadwalStatus.AKTIF,
            waktuMulai: { lte: currentTimeString },
            waktuSelesai: { gte: currentTimeString },
          },
        })
      : null;

    const isInUse = currentJadwal !== null || lab._count.reservations > 0;

    const statusData = {
      lab: {
        id: lab.id,
        name: lab.name,
        status: lab.status,
        capacity: lab.capacity,
      },
      stats: {
        availableEquipment: lab._count.equipment,
        activeClassesToday: lab._count.jadwal,
        currentReservations: lab._count.reservations,
        isCurrentlyInUse: isInUse,
        currentActivity: currentJadwal
          ? {
              type: "KELAS",
              mataKuliah: currentJadwal.mataKuliah,
              dosen: currentJadwal.dosen,
              waktu: `${currentJadwal.waktuMulai} - ${currentJadwal.waktuSelesai}`,
            }
          : null,
      },
    };

    socketService.broadcastCurrentStatus(lab.id, statusData);

    res.json({
      success: true,
      data: statusData,
      realtime: true,
      socketEvent: "current-status-update",
    });
  } catch (error) {
    console.error("Get lab status error:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

// PUT /api/lab/status - Change lab status (Kepala Lab only)
export const updateLabStatus = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const user = req.user;
    const { status, reason } = req.body;

    if (
      user.role !== UserRole.DOSEN ||
      user.jabatan !== UserJabatan.DOSEN_KEPALA_LAB
    ) {
      res.status(403).json({
        success: false,
        message: "Hanya Kepala Lab yang dapat mengubah status lab",
      });
      return;
    }

    if (!status) {
      res.status(400).json({
        success: false,
        message: "Status is required",
      });
      return;
    }

    const validStatuses = Object.values(LabStatus);
    if (!validStatuses.includes(status)) {
      res.status(400).json({
        success: false,
        message: "Status tidak valid",
      });
      return;
    }

    const lab = await prisma.lab.findFirst();
    if (!lab) {
      res.status(404).json({
        success: false,
        message: "Laboratorium tidak ditemukan",
      });
      return;
    }

    const oldStatus = lab.status;
    const updatedLab = await prisma.lab.update({
      where: { id: lab.id },
      data: {
        status,
        notes: reason || `Status diubah menjadi ${status} oleh ${user.name}`,
      },
    });

    await prisma.auditLog.create({
      data: {
        action: "UPDATE",
        entityType: "LAB",
        entityId: lab.id,
        userId: user.id,
        userRole: user.role,
        userName: user.name,
        description: `Mengubah status lab dari ${oldStatus} menjadi ${status}`,
        oldValue: { status: oldStatus },
        newValue: { status },
        ipAddress: req.ip,
        userAgent: req.get("user-agent") || undefined,
        metadata: reason ? { reason } : undefined,
      },
    });

    socketService.broadcastLabStatusUpdate(
      lab.id,
      oldStatus,
      status,
      {
        id: user.id,
        name: user.name,
        role: user.role,
      },
      reason
    );

    socketService.broadcastToLab(lab.id, "lab-status-notification", {
      title: `Status Lab Diubah`,
      message: `Lab ${lab.name} berubah status dari ${oldStatus} menjadi ${status}`,
      type: "WARNING",
      actionUrl: `/lab/status`,
    });

    res.json({
      success: true,
      message: `Status lab berhasil diubah menjadi ${status}`,
      data: updatedLab,
      realtime: true,
      socketEvent: "lab-status-changed",
    });
  } catch (error: any) {
    console.error("Update lab status error:", error);

    if (error.code === "P2025") {
      res.status(404).json({
        success: false,
        message: "Laboratorium tidak ditemukan",
      });
      return;
    }

    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

// GET /api/lab/schedule/today - Get today's schedule
export const getTodaySchedule = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const today = new Date();
    const dayName = today
      .toLocaleDateString("id-ID", { weekday: "long" })
      .toUpperCase();

    const hari = convertToHariEnum(dayName);
    if (!hari) {
      res.status(400).json({
        success: false,
        message: "Hari tidak valid",
      });
      return;
    }

    const lab = await prisma.lab.findFirst({
      include: {
        jadwal: {
          where: {
            hari: hari,
            status: JadwalStatus.AKTIF,
          },
          orderBy: { waktuMulai: "asc" },
          select: {
            id: true,
            hari: true,
            waktuMulai: true,
            waktuSelesai: true,
            mataKuliah: true,
            kodeMataKuliah: true,
            dosen: true,
            kelas: true,
            prodi: true,
          },
        },
        jadwalWargaLab: {
          where: {
            hari: hari,
            status: "AKTIF",
          },
          include: {
            user: {
              select: {
                id: true,
                name: true,
                jabatan: true,
              },
            },
          },
          orderBy: { waktuMulai: "asc" },
        },
        reservations: {
          where: {
            status: { in: ["APPROVED", "ONGOING"] },
            startTime: {
              gte: new Date(today.setHours(0, 0, 0, 0)),
              lt: new Date(today.setHours(23, 59, 59, 999)),
            },
          },
          orderBy: { startTime: "asc" },
          select: {
            id: true,
            title: true,
            startTime: true,
            endTime: true,
            purpose: true,
            user: {
              select: {
                id: true,
                name: true,
                role: true,
              },
            },
          },
        },
      },
    });

    if (!lab) {
      res.status(404).json({
        success: false,
        message: "Laboratorium tidak ditemukan",
      });
      return;
    }

    const scheduleData = {
      hari: hari.toString(),
      date: today.toISOString().split("T")[0],
      jadwalKuliah: lab.jadwal,
      jadwalWargaLab: lab.jadwalWargaLab,
      reservations: lab.reservations,
    };

    socketService.broadcastTodaySchedule(lab.id, scheduleData);

    res.json({
      success: true,
      data: scheduleData,
      realtime: true,
      socketEvent: "today-schedule-update",
    });
  } catch (error) {
    console.error("Get today schedule error:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

// GET /api/lab/equipment - Get all equipment in lab
export const getLabEquipment = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { status, category } = req.query;

    const where: any = {
      isActive: true,
    };

    if (status) {
      const statusEnum = convertToEquipmentStatus(status as string);
      if (statusEnum) {
        where.status = statusEnum;
      } else {
        res.status(400).json({
          success: false,
          message: `Status '${status}' tidak valid. Status yang valid: ${Object.values(
            EquipmentStatus
          ).join(", ")}`,
        });
        return;
      }
    }

    if (category) {
      const categoryEnum = convertToEquipmentCategory(category as string);
      if (categoryEnum) {
        where.category = categoryEnum;
      } else {
        res.status(400).json({
          success: false,
          message: `Kategori '${category}' tidak valid. Kategori yang valid: ${Object.values(
            EquipmentCategory
          ).join(", ")}`,
        });
        return;
      }
    }

    const lab = await prisma.lab.findFirst({
      include: {
        equipment: {
          where: where,
          orderBy: { name: "asc" },
          select: {
            id: true,
            code: true,
            name: true,
            description: true,
            brand: true,
            model: true,
            category: true,
            status: true,
            quantity: true,
            availableQuantity: true,
            location: true,
            specifications: true,
            lastMaintenance: true,
            nextMaintenance: true,
            notes: true,
          },
        },
      },
    });

    if (!lab) {
      res.status(404).json({
        success: false,
        message: "Laboratorium tidak ditemukan",
      });
      return;
    }

    const byCategory = lab.equipment.reduce((acc, item) => {
      const category = item.category;
      acc[category] = (acc[category] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    const byStatus = lab.equipment.reduce((acc, item) => {
      const status = item.status;
      acc[status] = (acc[status] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    const equipmentData = {
      lab: {
        id: lab.id,
        name: lab.name,
      },
      equipment: lab.equipment,
      stats: {
        total: lab.equipment.length,
        byCategory,
        byStatus,
      },
    };

    socketService.broadcastEquipmentStatus(lab.id, {
      equipmentCount: lab.equipment.length,
      byStatus,
      timestamp: new Date(),
    });

    res.json({
      success: true,
      data: equipmentData,
      realtime: true,
      socketEvent: "equipment-status-update",
    });
  } catch (error) {
    console.error("Get lab equipment error:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

// POST /api/lab/facilities - Update lab facilities (Kepala Lab only)
export const updateFacilities = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const user = req.user;
    const { facilities } = req.body;

    if (
      user.role !== UserRole.DOSEN ||
      user.jabatan !== UserJabatan.DOSEN_KEPALA_LAB
    ) {
      res.status(403).json({
        success: false,
        message: "Hanya Kepala Lab yang dapat mengupdate fasilitas lab",
      });
      return;
    }

    if (!facilities) {
      res.status(400).json({
        success: false,
        message: "Fasilitas harus diisi",
      });
      return;
    }

    const lab = await prisma.lab.findFirst();
    if (!lab) {
      res.status(404).json({
        success: false,
        message: "Laboratorium tidak ditemukan",
      });
      return;
    }

    let parsedFacilities;
    try {
      parsedFacilities =
        typeof facilities === "string" ? JSON.parse(facilities) : facilities;
    } catch (error) {
      res.status(400).json({
        success: false,
        message: "Format fasilitas tidak valid (harus JSON array)",
      });
      return;
    }

    const updatedLab = await prisma.lab.update({
      where: { id: lab.id },
      data: { facilities: parsedFacilities },
    });

    socketService.broadcastFacilitiesUpdate(lab.id, parsedFacilities, {
      id: user.id,
      name: user.name,
      role: user.role,
    });

    socketService.sendUserNotification(user.id, {
      title: `Fasilitas Lab Diperbarui`,
      message: `Fasilitas lab ${lab.name} telah diperbarui`,
      type: "INFO",
      actionUrl: `/lab`,
    });

    res.json({
      success: true,
      message: "Fasilitas lab berhasil diupdate",
      data: updatedLab,
      realtime: true,
      socketEvent: "facilities-updated",
    });
  } catch (error: any) {
    console.error("Update facilities error:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

// POST /api/lab/rules - Update lab rules (Kepala Lab only)
export const updateRules = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const user = req.user;
    const { rules } = req.body;

    if (
      user.role !== UserRole.DOSEN ||
      user.jabatan !== UserJabatan.DOSEN_KEPALA_LAB
    ) {
      res.status(403).json({
        success: false,
        message: "Hanya Kepala Lab yang dapat mengupdate aturan lab",
      });
      return;
    }

    if (!rules) {
      res.status(400).json({
        success: false,
        message: "Aturan harus diisi",
      });
      return;
    }

    const lab = await prisma.lab.findFirst();
    if (!lab) {
      res.status(404).json({
        success: false,
        message: "Laboratorium tidak ditemukan",
      });
      return;
    }

    let parsedRules;
    try {
      parsedRules = typeof rules === "string" ? JSON.parse(rules) : rules;
    } catch (error) {
      res.status(400).json({
        success: false,
        message: "Format aturan tidak valid (harus JSON array)",
      });
      return;
    }

    const updatedLab = await prisma.lab.update({
      where: { id: lab.id },
      data: { rules: parsedRules },
    });

    socketService.broadcastRulesUpdate(lab.id, parsedRules, {
      id: user.id,
      name: user.name,
      role: user.role,
    });

    socketService.sendUserNotification(user.id, {
      title: `Aturan Lab Diperbarui`,
      message: `Aturan lab ${lab.name} telah diperbarui`,
      type: "INFO",
      actionUrl: `/lab/rules`,
    });

    res.json({
      success: true,
      message: "Aturan lab berhasil diupdate",
      data: updatedLab,
      realtime: true,
      socketEvent: "rules-updated",
    });
  } catch (error: any) {
    console.error("Update rules error:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

// GET /api/lab/realtime-events - Get realtime events history
export const getRealtimeEvents = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { limit = 50 } = req.query;

    const events = await prisma.auditLog.findMany({
      where: {
        entityType: "LAB",
        OR: [
          { description: { contains: "status" } },
          { description: { contains: "update" } },
          { description: { contains: "ubah" } },
        ],
      },
      take: parseInt(limit as string),
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        action: true,
        description: true,
        createdAt: true,
        user: {
          select: {
            id: true,
            name: true,
            role: true,
          },
        },
        oldValue: true,
        newValue: true,
      },
    });

    res.json({
      success: true,
      data: events,
      realtime: true,
    });
  } catch (error) {
    console.error("Get realtime events error:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

// CREATE /api/lab - Create new lab (Admin/Kepala Lab)
export const createLab = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const user = req.user;
    const labData = req.body;

    if (![UserRole.ADMIN, UserRole.DOSEN].includes(user.role)) {
      res.status(403).json({
        success: false,
        message: "Hanya Admin dan Dosen yang dapat membuat lab baru",
      });
      return;
    }

    if (!labData.code || !labData.name || !labData.location) {
      res.status(400).json({
        success: false,
        message: "Code, name, dan location harus diisi",
      });
      return;
    }

    const existingLab = await prisma.lab.findUnique({
      where: { code: labData.code },
    });

    if (existingLab) {
      res.status(409).json({
        success: false,
        message: "Lab dengan kode tersebut sudah ada",
      });
      return;
    }

    const lab = await prisma.lab.create({
      data: {
        code: labData.code,
        name: labData.name,
        description: labData.description,
        location: labData.location,
        building: labData.building,
        roomNumber: labData.roomNumber,
        capacity: labData.capacity || 20,
        facilities: labData.facilities || [],
        rules: labData.rules || [],
        status: labData.status || LabStatus.OPERATIONAL,
        imageUrl: labData.imageUrl,
        notes: labData.notes,
      },
    });

    await prisma.auditLog.create({
      data: {
        action: "CREATE",
        entityType: "LAB",
        entityId: lab.id,
        userId: user.id,
        userRole: user.role,
        userName: user.name,
        description: `Membuat lab baru: ${lab.name}`,
        newValue: lab,
        ipAddress: req.ip,
        userAgent: req.get("user-agent") || undefined,
      },
    });

    socketService.broadcastLabUpdate(lab.id, lab, {
      id: user.id,
      name: user.name,
      role: user.role,
    });

    socketService.broadcastToAllLabs("new-lab-created", {
      labId: lab.id,
      labName: lab.name,
      createdBy: {
        id: user.id,
        name: user.name,
        role: user.role,
      },
    });

    res.status(201).json({
      success: true,
      message: "Lab berhasil dibuat",
      data: lab,
      realtime: true,
      socketEvent: "new-lab-created",
    });
  } catch (error) {
    console.error("Create lab error:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

// GET /api/lab/active-users - Get active WebSocket users in lab
export const getActiveUsers = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const lab = await prisma.lab.findFirst();
    if (!lab) {
      res.status(404).json({
        success: false,
        message: "Laboratorium tidak ditemukan",
      });
      return;
    }

    // Informasi realtime connection
    const roomName = `lab:${lab.id}`;
    const sockets = socketService.getRoomSockets(roomName);

    res.json({
      success: true,
      data: {
        labId: lab.id,
        labName: lab.name,
        activeConnections: sockets.length,
        socketRoom: roomName,
        realtimeEnabled: true,
      },
    });
  } catch (error) {
    console.error("Get active users error:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

// REALTIME ENDPOINT: Trigger manual update
export const triggerRealtimeUpdate = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const user = req.user;
    const { labId, eventType, data } = req.body;

    if (!labId || !eventType) {
      res.status(400).json({
        success: false,
        message: "labId and eventType are required",
      });
      return;
    }

    socketService.broadcastToLab(labId, eventType, {
      ...data,
      triggeredBy: {
        id: user.id,
        name: user.name,
        role: user.role,
      },
      manualTrigger: true,
    });

    res.json({
      success: true,
      message: `Realtime event '${eventType}' triggered for lab ${labId}`,
      eventType,
      labId,
      triggeredBy: user.name,
      timestamp: new Date(),
    });
  } catch (error) {
    console.error("Trigger realtime update error:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};
