import { Request, Response } from "express";
import { prisma, Hari, Shift, JadwalWargaStatus } from "../../lib/prisma";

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
type JadwalWargaLabInput = {
  userId: string;
  laboratorium: string;
  hari: Hari;
  waktuMulai: string;
  waktuSelesai: string;
  shift: Shift;
  status?: JadwalWargaStatus;
  keterangan?: string;
  tanggalMulai?: Date;
  tanggalSelesai?: Date;
};

// ---------------------------
// Helper Functions
// ---------------------------
const getUserId = (req: AuthRequest): string => {
  if (!req.user?.id) throw new Error("User not authenticated");
  return req.user.id;
};

const convertHariToEnum = (hari: string): Hari => {
  const map: Record<string, Hari> = {
    SENIN: Hari.SENIN,
    SELASA: Hari.SELASA,
    RABU: Hari.RABU,
    KAMIS: Hari.KAMIS,
    JUMAT: Hari.JUMAT,
    SABTU: Hari.SABTU,
    MINGGU: Hari.MINGGU,
  };
  const enumValue = map[hari.toUpperCase()];
  if (!enumValue) throw new Error(`Hari "${hari}" tidak valid`);
  return enumValue;
};

const convertShiftToEnum = (shift: string): Shift => {
  const map: Record<string, Shift> = {
    PAGI: Shift.PAGI,
    SIANG: Shift.SIANG,
    MALAM: Shift.MALAM,
    PENUH: Shift.PENUH,
  };
  const enumValue = map[shift.toUpperCase()];
  if (!enumValue) throw new Error(`Shift "${shift}" tidak valid`);
  return enumValue;
};

const convertStatusToEnum = (status: string): JadwalWargaStatus => {
  const map: Record<string, JadwalWargaStatus> = {
    AKTIF: JadwalWargaStatus.AKTIF,
    NONAKTIF: JadwalWargaStatus.NONAKTIF,
    LIBUR: JadwalWargaStatus.LIBUR,
    CUTI: JadwalWargaStatus.CUTI,
  };
  const enumValue = map[status.toUpperCase()];
  if (!enumValue) throw new Error(`Status "${status}" tidak valid`);
  return enumValue;
};

const formatJadwalResponse = (jadwal: any) => ({
  id: jadwal.id,
  userId: jadwal.userId,
  laboratorium: jadwal.laboratorium,
  hari: jadwal.hari,
  waktuMulai: jadwal.waktuMulai,
  waktuSelesai: jadwal.waktuSelesai,
  shift: jadwal.shift,
  status: jadwal.status,
  keterangan: jadwal.keterangan,
  tanggalMulai: jadwal.tanggalMulai,
  tanggalSelesai: jadwal.tanggalSelesai,
  createdAt: jadwal.createdAt,
  updatedAt: jadwal.updatedAt,
  user: jadwal.user
    ? {
        id: jadwal.user.id,
        name: jadwal.user.name,
        username: jadwal.user.username,
        role: jadwal.user.role,
      }
    : null,
  createdBy: jadwal.createdBy
    ? {
        id: jadwal.createdBy.id,
        name: jadwal.createdBy.name,
        username: jadwal.createdBy.username,
      }
    : null,
});

const validateWaktuFormat = (waktu: string): boolean => {
  const regex = /^([01]?[0-9]|2[0-3]):[0-5][0-9]$/;
  return regex.test(waktu);
};

// ---------------------------
// CRUD Operations
// ---------------------------

// Create jadwal warga lab
export const createJadwalWargaLab = async (req: AuthRequest, res: Response) => {
  try {
    const {
      userId,
      laboratorium,
      hari,
      waktuMulai,
      waktuSelesai,
      shift,
      status,
      keterangan,
      tanggalMulai,
      tanggalSelesai,
    } = req.body;

    // Validation
    if (
      !userId ||
      !laboratorium ||
      !hari ||
      !waktuMulai ||
      !waktuSelesai ||
      !shift
    ) {
      return res.status(400).json({
        success: false,
        message:
          "UserId, laboratorium, hari, waktuMulai, waktuSelesai, dan shift wajib diisi",
      });
    }

    // Validate waktu format
    if (
      !validateWaktuFormat(waktuMulai) ||
      !validateWaktuFormat(waktuSelesai)
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Format waktu tidak valid. Gunakan format HH:MM (contoh: 08:00)",
      });
    }

    // Check if user exists and has appropriate role
    const user = await prisma.user.findFirst({
      where: {
        id: userId,
        role: {
          in: ["mahasiswa", "admin", "dosen"],
        },
      },
    });

    if (!user) {
      return res.status(400).json({
        success: false,
        message: "User tidak ditemukan atau tidak memiliki role yang sesuai",
      });
    }

    // Check for schedule conflict
    const conflictingSchedule = await prisma.jadwalWargaLab.findFirst({
      where: {
        userId,
        hari: convertHariToEnum(hari),
        OR: [
          {
            AND: [
              { waktuMulai: { lte: waktuSelesai } },
              { waktuSelesai: { gte: waktuMulai } },
            ],
          },
        ],
        status: {
          in: ["AKTIF", "LIBUR"],
        },
      },
    });

    if (conflictingSchedule) {
      return res.status(400).json({
        success: false,
        message: "Jadwal bertabrakan dengan jadwal yang sudah ada",
      });
    }

    const createdById = getUserId(req);

    const jadwal = await prisma.jadwalWargaLab.create({
      data: {
        userId,
        laboratorium,
        hari: convertHariToEnum(hari),
        waktuMulai,
        waktuSelesai,
        shift: convertShiftToEnum(shift),
        status: status ? convertStatusToEnum(status) : JadwalWargaStatus.AKTIF,
        keterangan: keterangan || null,
        tanggalMulai: tanggalMulai ? new Date(tanggalMulai) : null,
        tanggalSelesai: tanggalSelesai ? new Date(tanggalSelesai) : null,
        createdById,
      },
      include: {
        user: {
          select: { id: true, name: true, username: true, role: true },
        },
        createdBy: {
          select: { id: true, name: true, username: true },
        },
      },
    });

    return res.status(201).json({
      success: true,
      message: "Jadwal warga lab berhasil dibuat",
      data: formatJadwalResponse(jadwal),
    });
  } catch (err: any) {
    console.error("createJadwalWargaLab error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Get all jadwal warga lab with pagination & filters
export const getAllJadwalWargaLab = async (req: AuthRequest, res: Response) => {
  try {
    const {
      page = "1",
      limit = "10",
      search = "",
      laboratorium = "",
      hari = "",
      shift = "",
      status = "",
      userId = "",
    } = req.query;

    const pageNum = Math.max(1, parseInt(page as string));
    const limitNum = Math.max(1, parseInt(limit as string));
    const skip = (pageNum - 1) * limitNum;

    const where: any = {};

    if (search) {
      where.OR = [
        { laboratorium: { contains: search as string, mode: "insensitive" } },
        { user: { name: { contains: search as string, mode: "insensitive" } } },
        {
          user: {
            username: { contains: search as string, mode: "insensitive" },
          },
        },
        { keterangan: { contains: search as string, mode: "insensitive" } },
      ];
    }

    if (laboratorium) where.laboratorium = laboratorium;
    if (hari) where.hari = hari;
    if (shift) where.shift = shift;
    if (status) where.status = status;
    if (userId) where.userId = userId;

    const [jadwalList, total] = await Promise.all([
      prisma.jadwalWargaLab.findMany({
        where,
        include: {
          user: {
            select: { id: true, name: true, username: true, role: true },
          },
          createdBy: {
            select: { id: true, name: true, username: true },
          },
        },
        orderBy: [{ hari: "asc" }, { waktuMulai: "asc" }],
        skip,
        take: limitNum,
      }),
      prisma.jadwalWargaLab.count({ where }),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        jadwal: jadwalList.map(formatJadwalResponse),
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          pages: Math.ceil(total / limitNum),
        },
      },
    });
  } catch (err: any) {
    console.error("getAllJadwalWargaLab error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Get jadwal by ID
export const getJadwalWargaLabById = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const { id } = req.params;

    const jadwal = await prisma.jadwalWargaLab.findFirst({
      where: { id },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            username: true,
            role: true,
            email: true,
            phone: true,
          },
        },
        createdBy: {
          select: { id: true, name: true, username: true },
        },
      },
    });

    if (!jadwal) {
      return res.status(404).json({
        success: false,
        message: "Jadwal warga lab tidak ditemukan",
      });
    }

    return res.status(200).json({
      success: true,
      data: formatJadwalResponse(jadwal),
    });
  } catch (err: any) {
    console.error("getJadwalWargaLabById error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Alternatif: Gunakan unchecked input
export const updateJadwalWargaLab = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const updateData = req.body;

    const existing = await prisma.jadwalWargaLab.findFirst({
      where: { id },
      include: { user: true }
    });

    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "Jadwal warga lab tidak ditemukan"
      });
    }

    // Prepare update data
    const data: any = {};

    // Handle regular fields
    if (updateData.laboratorium) data.laboratorium = updateData.laboratorium;
    if (updateData.waktuMulai) {
      if (!validateWaktuFormat(updateData.waktuMulai)) {
        return res.status(400).json({
          success: false,
          message: "Format waktuMulai tidak valid. Gunakan format HH:MM"
        });
      }
      data.waktuMulai = updateData.waktuMulai;
    }
    if (updateData.waktuSelesai) {
      if (!validateWaktuFormat(updateData.waktuSelesai)) {
        return res.status(400).json({
          success: false,
          message: "Format waktuSelesai tidak valid. Gunakan format HH:MM"
        });
      }
      data.waktuSelesai = updateData.waktuSelesai;
    }
    if (updateData.keterangan !== undefined) data.keterangan = updateData.keterangan;
    if (updateData.tanggalMulai !== undefined) {
      data.tanggalMulai = updateData.tanggalMulai ? new Date(updateData.tanggalMulai) : null;
    }
    if (updateData.tanggalSelesai !== undefined) {
      data.tanggalSelesai = updateData.tanggalSelesai ? new Date(updateData.tanggalSelesai) : null;
    }

    // Handle enum fields
    if (updateData.hari) data.hari = convertHariToEnum(updateData.hari);
    if (updateData.shift) data.shift = convertShiftToEnum(updateData.shift);
    if (updateData.status) data.status = convertStatusToEnum(updateData.status);

    // Check for schedule conflict jika ada perubahan waktu/hari
    if ((updateData.hari || updateData.waktuMulai || updateData.waktuSelesai) && existing.userId) {
      const finalHari = updateData.hari ? convertHariToEnum(updateData.hari) : existing.hari;
      const finalWaktuMulai = updateData.waktuMulai || existing.waktuMulai;
      const finalWaktuSelesai = updateData.waktuSelesai || existing.waktuSelesai;

      const conflictingSchedule = await prisma.jadwalWargaLab.findFirst({
        where: {
          userId: existing.userId,
          hari: finalHari,
          id: { not: id },
          OR: [
            {
              AND: [
                { waktuMulai: { lte: finalWaktuSelesai } },
                { waktuSelesai: { gte: finalWaktuMulai } }
              ]
            }
          ],
          status: {
            in: ['AKTIF', 'LIBUR']
          }
        }
      });

      if (conflictingSchedule) {
        return res.status(400).json({
          success: false,
          message: "Jadwal bertabrakan dengan jadwal yang sudah ada"
        });
      }
    }

    const updated = await prisma.jadwalWargaLab.update({
      where: { id },
      data,
      include: {
        user: {
          select: { id: true, name: true, username: true, role: true }
        },
        createdBy: {
          select: { id: true, name: true, username: true }
        }
      }
    });

    return res.status(200).json({
      success: true,
      message: "Jadwal warga lab berhasil diupdate",
      data: formatJadwalResponse(updated)
    });

  } catch (err: any) {
    console.error("updateJadwalWargaLab error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message
    });
  }
};

// Delete jadwal warga lab
export const deleteJadwalWargaLab = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;

    const existing = await prisma.jadwalWargaLab.findFirst({
      where: { id },
    });

    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "Jadwal warga lab tidak ditemukan",
      });
    }

    await prisma.jadwalWargaLab.delete({
      where: { id },
    });

    return res.status(200).json({
      success: true,
      message: "Jadwal warga lab berhasil dihapus",
    });
  } catch (err: any) {
    console.error("deleteJadwalWargaLab error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Get jadwal by user ID
export const getJadwalByUserId = async (req: AuthRequest, res: Response) => {
  try {
    const { userId } = req.params;
    const { status = "AKTIF" } = req.query;

    const jadwal = await prisma.jadwalWargaLab.findMany({
      where: {
        userId,
        status: status as JadwalWargaStatus,
      },
      include: {
        user: {
          select: { id: true, name: true, username: true, role: true },
        },
        createdBy: {
          select: { id: true, name: true, username: true },
        },
      },
      orderBy: [{ hari: "asc" }, { waktuMulai: "asc" }],
    });

    return res.status(200).json({
      success: true,
      data: jadwal.map(formatJadwalResponse),
    });
  } catch (err: any) {
    console.error("getJadwalByUserId error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Get jadwal by laboratorium
export const getJadwalByLaboratorium = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const { laboratorium } = req.params;
    const { hari, status = "AKTIF" } = req.query;

    const where: any = {
      laboratorium,
      status: status as JadwalWargaStatus,
    };

    if (hari) where.hari = hari;

    const jadwal = await prisma.jadwalWargaLab.findMany({
      where,
      include: {
        user: {
          select: {
            id: true,
            name: true,
            username: true,
            role: true,
            email: true,
            phone: true,
          },
        },
        createdBy: {
          select: { id: true, name: true, username: true },
        },
      },
      orderBy: [{ hari: "asc" }, { waktuMulai: "asc" }],
    });

    return res.status(200).json({
      success: true,
      data: jadwal.map(formatJadwalResponse),
    });
  } catch (err: any) {
    console.error("getJadwalByLaboratorium error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Get jadwal hari ini
export const getJadwalHariIni = async (req: AuthRequest, res: Response) => {
  try {
    const { laboratorium } = req.query;

    const hariIni = new Date()
      .toLocaleString("id-ID", { weekday: "long" })
      .toUpperCase();
    const hariMap: Record<string, Hari> = {
      SENIN: Hari.SENIN,
      SELASA: Hari.SELASA,
      RABU: Hari.RABU,
      KAMIS: Hari.KAMIS,
      JUMAT: Hari.JUMAT,
      SABTU: Hari.SABTU,
      MINGGU: Hari.MINGGU,
    };

    const hari = hariMap[hariIni];

    const where: any = {
      hari,
      status: "AKTIF",
    };

    if (laboratorium) where.laboratorium = laboratorium;

    const jadwal = await prisma.jadwalWargaLab.findMany({
      where,
      include: {
        user: {
          select: {
            id: true,
            name: true,
            username: true,
            role: true,
            email: true,
            phone: true,
          },
        },
      },
      orderBy: { waktuMulai: "asc" },
    });

    return res.status(200).json({
      success: true,
      data: {
        hari: hariIni,
        jadwal: jadwal.map(formatJadwalResponse),
      },
    });
  } catch (err: any) {
    console.error("getJadwalHariIni error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Get jadwal statistics
export const getJadwalStats = async (req: AuthRequest, res: Response) => {
  try {
    const [
      totalJadwal,
      aktifJadwal,
      byHari,
      byShift,
      byLaboratorium,
      byStatus,
    ] = await Promise.all([
      prisma.jadwalWargaLab.count(),
      prisma.jadwalWargaLab.count({ where: { status: "AKTIF" } }),
      prisma.jadwalWargaLab.groupBy({
        by: ["hari"],
        _count: true,
        where: { status: "AKTIF" },
      }),
      prisma.jadwalWargaLab.groupBy({
        by: ["shift"],
        _count: true,
        where: { status: "AKTIF" },
      }),
      prisma.jadwalWargaLab.groupBy({
        by: ["laboratorium"],
        _count: true,
        where: { status: "AKTIF" },
      }),
      prisma.jadwalWargaLab.groupBy({
        by: ["status"],
        _count: true,
      }),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        summary: {
          total: totalJadwal,
          aktif: aktifJadwal,
          nonAktif: totalJadwal - aktifJadwal,
        },
        byHari: byHari.map((item) => ({
          hari: item.hari,
          count: item._count,
        })),
        byShift: byShift.map((item) => ({
          shift: item.shift,
          count: item._count,
        })),
        byLaboratorium: byLaboratorium.map((item) => ({
          laboratorium: item.laboratorium,
          count: item._count,
        })),
        byStatus: byStatus.map((item) => ({
          status: item.status,
          count: item._count,
        })),
      },
    });
  } catch (err: any) {
    console.error("getJadwalStats error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Bulk create jadwal (for multiple days/shifts)
export const bulkCreateJadwal = async (req: AuthRequest, res: Response) => {
  try {
    const { jadwalList } = req.body;

    if (!Array.isArray(jadwalList) || jadwalList.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Data jadwal harus berupa array dan tidak boleh kosong",
      });
    }

    const createdById = getUserId(req);
    const results = [];
    const errors = [];

    for (const jadwalData of jadwalList) {
      try {
        const {
          userId,
          laboratorium,
          hari,
          waktuMulai,
          waktuSelesai,
          shift,
          status,
          keterangan,
        } = jadwalData;

        // Validation
        if (
          !userId ||
          !laboratorium ||
          !hari ||
          !waktuMulai ||
          !waktuSelesai ||
          !shift
        ) {
          errors.push(`Data tidak lengkap: ${JSON.stringify(jadwalData)}`);
          continue;
        }

        // Check if user exists
        const user = await prisma.user.findFirst({
          where: {
            id: userId,
            role: {
              in: ["mahasiswa", "dosen", "admin"],
            },
          },
        });

        if (!user) {
          errors.push(
            `User dengan ID ${userId} tidak ditemukan atau tidak memiliki role yang sesuai`
          );
          continue;
        }

        const jadwal = await prisma.jadwalWargaLab.create({
          data: {
            userId,
            laboratorium,
            hari: convertHariToEnum(hari),
            waktuMulai,
            waktuSelesai,
            shift: convertShiftToEnum(shift),
            status: status
              ? convertStatusToEnum(status)
              : JadwalWargaStatus.AKTIF,
            keterangan: keterangan || null,
            createdById,
          },
          include: {
            user: {
              select: { id: true, name: true, username: true, role: true },
            },
          },
        });

        results.push(formatJadwalResponse(jadwal));
      } catch (error: any) {
        errors.push(`Gagal membuat jadwal: ${error.message}`);
      }
    }

    if (errors.length > 0) {
      return res.status(207).json({
        success: false,
        message: "Beberapa jadwal gagal dibuat",
        data: {
          successCount: results.length,
          errorCount: errors.length,
          results,
          errors,
        },
      });
    }

    return res.status(201).json({
      success: true,
      message: `Berhasil membuat ${results.length} jadwal`,
      data: results,
    });
  } catch (err: any) {
    console.error("bulkCreateJadwal error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};
