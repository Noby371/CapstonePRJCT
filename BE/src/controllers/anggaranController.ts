import { Request, Response } from "express";
import {
  prisma,
  AnggaranType,
  AnggaranStatus,
  Semester,
  TransactionType,
  AuditAction,
  AuditEntity,
} from "../../lib/prisma";
import * as XLSX from "xlsx";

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
type AnggaranInput = {
  tahunAjaran: string;
  semester: Semester;
  namaAnggaran: string;
  description?: string;
  type: AnggaranType;
  jumlah: number;
  startDate?: Date;
  endDate?: Date;
  notes?: string;
};

// ---------------------------
// Helper Functions
// ---------------------------
const getUserId = (req: AuthRequest): string => {
  if (!req.user?.id) throw new Error("User not authenticated");
  return req.user.id;
};

const convertTypeToString = (type: AnggaranType): string => {
  return type === AnggaranType.MASUK ? "Masuk" : "Keluar";
};

const convertStringToType = (type: string): AnggaranType => {
  const map: Record<string, AnggaranType> = {
    masuk: AnggaranType.MASUK,
    MASUK: AnggaranType.MASUK,
    keluar: AnggaranType.KELUAR,
    KELUAR: AnggaranType.KELUAR,
  };
  const enumValue = map[type.toLowerCase()];
  if (!enumValue) throw new Error(`Type "${type}" tidak valid`);
  return enumValue;
};

const convertStatusToString = (status: AnggaranStatus): string => {
  const map: Record<AnggaranStatus, string> = {
    [AnggaranStatus.DRAFT]: "Draft",
    [AnggaranStatus.APPROVED]: "Disetujui",
    [AnggaranStatus.REALISASI]: "Realisasi",
    [AnggaranStatus.COMPLETED]: "Selesai",
    [AnggaranStatus.CANCELLED]: "Dibatalkan",
  };
  return map[status];
};

const convertStringToStatus = (status: string): AnggaranStatus => {
  const map: Record<string, AnggaranStatus> = {
    draft: AnggaranStatus.DRAFT,
    DRAFT: AnggaranStatus.DRAFT,
    disetujui: AnggaranStatus.APPROVED,
    APPROVED: AnggaranStatus.APPROVED,
    realisasi: AnggaranStatus.REALISASI,
    REALISASI: AnggaranStatus.REALISASI,
    selesai: AnggaranStatus.COMPLETED,
    COMPLETED: AnggaranStatus.COMPLETED,
    dibatalkan: AnggaranStatus.CANCELLED,
    CANCELLED: AnggaranStatus.CANCELLED,
  };
  const enumValue = map[status.toLowerCase()];
  if (!enumValue) throw new Error(`Status "${status}" tidak valid`);
  return enumValue;
};

const convertSemesterToString = (semester: Semester): string => {
  return semester === Semester.GANJIL ? "Ganjil" : "Genap";
};

const convertStringToSemester = (semester: string): Semester => {
  const map: Record<string, Semester> = {
    ganjil: Semester.GANJIL,
    GANJIL: Semester.GANJIL,
    genap: Semester.GENAP,
    GENAP: Semester.GENAP,
  };
  const enumValue = map[semester.toLowerCase()];
  if (!enumValue) throw new Error(`Semester "${semester}" tidak valid`);
  return enumValue;
};

const convertAnggaranTypeToTransactionType = (
  type: AnggaranType
): TransactionType => {
  const map: Record<AnggaranType, TransactionType> = {
    [AnggaranType.MASUK]: TransactionType.INCOME, // Asumsi TransactionType.INCOME untuk MASUK
    [AnggaranType.KELUAR]: TransactionType.EXPENSE, // Asumsi TransactionType.EXPENSE untuk KELUAR
  };
  return map[type];
};

// Format tahun ajaran: "2024/2025"
const validateTahunAjaran = (tahunAjaran: string): boolean => {
  const pattern = /^\d{4}\/\d{4}$/;
  if (!pattern.test(tahunAjaran)) return false;

  const [startYear, endYear] = tahunAjaran.split("/").map(Number);
  return endYear === startYear + 1;
};

// Format Rupiah helper
const formatRupiah = (angka: number): string => {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0,
  }).format(angka);
};

// Format response
const formatAnggaranResponse = (anggaran: any) => {
  const createdBy = anggaran.createdBy || null;
  const approvedBy = anggaran.approvedBy || null;

  return {
    id: anggaran.id,
    tahunAjaran: anggaran.tahunAjaran,
    semester: convertSemesterToString(anggaran.semester),
    namaAnggaran: anggaran.namaAnggaran,
    description: anggaran.description,
    type: convertTypeToString(anggaran.type),
    jenis: convertTypeToString(anggaran.type), // alias untuk kompatibilitas
    jumlah: anggaran.jumlah,
    realisasi: anggaran.realisasi,
    saldo: anggaran.saldo,
    status: convertStatusToString(anggaran.status),
    startDate: anggaran.startDate
      ? anggaran.startDate.toISOString().split("T")[0]
      : null,
    endDate: anggaran.endDate
      ? anggaran.endDate.toISOString().split("T")[0]
      : null,
    notes: anggaran.notes,
    approvedAt: anggaran.approvedAt ? anggaran.approvedAt.toISOString() : null,
    createdBy: createdBy
      ? {
          id: createdBy.id,
          name: createdBy.name,
          username: createdBy.username,
        }
      : null,
    approvedBy: approvedBy
      ? {
          id: approvedBy.id,
          name: approvedBy.name,
          username: approvedBy.username,
        }
      : null,
    createdAt: anggaran.createdAt.toISOString(),
    updatedAt: anggaran.updatedAt.toISOString(),
  };
};

// ---------------------------
// CRUD
// ---------------------------

// Create anggaran
export const createAnggaran = async (req: AuthRequest, res: Response) => {
  try {
    const {
      tahunAjaran,
      semester,
      namaAnggaran,
      description,
      type,
      jumlah,
      startDate,
      endDate,
      notes,
    } = req.body;

    // Validasi required fields
    if (!tahunAjaran || !semester || !namaAnggaran || !type || !jumlah) {
      return res.status(400).json({
        success: false,
        message:
          "Tahun ajaran, semester, nama anggaran, jenis, dan jumlah wajib diisi",
      });
    }

    if (jumlah <= 0) {
      return res.status(400).json({
        success: false,
        message: "Jumlah harus lebih dari 0",
      });
    }

    if (!validateTahunAjaran(tahunAjaran)) {
      return res.status(400).json({
        success: false,
        message: "Format tahun ajaran tidak valid. Gunakan format: 2024/2025",
      });
    }

    const userId = getUserId(req);

    // Check duplicate: apakah sudah ada anggaran dengan nama yang sama untuk semester dan tahun ajaran ini
    const existingAnggaran = await prisma.anggaran.findFirst({
      where: {
        tahunAjaran,
        semester: convertStringToSemester(semester),
        namaAnggaran: {
          equals: namaAnggaran,
          mode: "insensitive",
        },
        type: convertStringToType(type),
      },
    });

    if (existingAnggaran) {
      return res.status(400).json({
        success: false,
        message:
          "Anggaran dengan nama ini sudah ada untuk semester dan tahun ajaran tersebut",
      });
    }

    const anggaran = await prisma.anggaran.create({
      data: {
        tahunAjaran,
        semester: convertStringToSemester(semester),
        namaAnggaran,
        description,
        type: convertStringToType(type),
        jumlah: parseFloat(jumlah),
        realisasi: 0,
        saldo: parseFloat(jumlah),
        status: AnggaranStatus.DRAFT,
        startDate: startDate ? new Date(startDate) : null,
        endDate: endDate ? new Date(endDate) : null,
        notes,
        createdById: userId,
      },
      include: {
        createdBy: { select: { id: true, name: true, username: true } },
      },
    });

    return res.status(201).json({
      success: true,
      message: "Anggaran berhasil dibuat",
      data: formatAnggaranResponse(anggaran),
    });
  } catch (err: any) {
    console.error("createAnggaran error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Get all anggaran with pagination & filters
export const getAllAnggaran = async (req: AuthRequest, res: Response) => {
  try {
    const {
      page = "1",
      limit = "10",
      search = "",
      type = "",
      status = "",
      tahunAjaran = "",
      semester = "",
    } = req.query;

    const pageNum = Math.max(1, parseInt(page as string));
    const limitNum = Math.max(1, parseInt(limit as string));
    const skip = (pageNum - 1) * limitNum;

    const where: any = {};

    // Filter pencarian
    if (search) {
      where.OR = [
        { namaAnggaran: { contains: search as string, mode: "insensitive" } },
        { description: { contains: search as string, mode: "insensitive" } },
        { tahunAjaran: { contains: search as string, mode: "insensitive" } },
        { notes: { contains: search as string, mode: "insensitive" } },
      ];
    }

    // Filter type (MASUK/KELUAR)
    if (type) {
      try {
        where.type = convertStringToType(type as string);
      } catch (error) {
        // Jika type tidak valid, abaikan filter
      }
    }

    // Filter status
    if (status) {
      try {
        where.status = convertStringToStatus(status as string);
      } catch (error) {
        // Jika status tidak valid, abaikan filter
      }
    }

    // Filter tahun ajaran
    if (tahunAjaran) where.tahunAjaran = tahunAjaran;

    // Filter semester
    if (semester) {
      try {
        where.semester = convertStringToSemester(semester as string);
      } catch (error) {
        // Jika semester tidak valid, abaikan filter
      }
    }

    const [anggaranList, total] = await Promise.all([
      prisma.anggaran.findMany({
        where,
        include: {
          createdBy: { select: { id: true, name: true, username: true } },
          approvedBy: { select: { id: true, name: true, username: true } },
        },
        orderBy: [
          { tahunAjaran: "desc" },
          { semester: "desc" },
          { createdAt: "desc" },
        ],
        skip,
        take: limitNum,
      }),
      prisma.anggaran.count({ where }),
    ]);

    // Get statistics for current filter
    const stats = await prisma.anggaran.aggregate({
      where,
      _sum: {
        jumlah: true,
        realisasi: true,
        saldo: true,
      },
      _count: true,
    });

    // Get available tahun ajaran for filter
    const tahunAjaranList = await prisma.anggaran.groupBy({
      by: ["tahunAjaran"],
      _count: true,
      orderBy: { tahunAjaran: "desc" },
    });

    return res.status(200).json({
      success: true,
      data: {
        anggaran: anggaranList.map(formatAnggaranResponse),
        statistics: {
          totalJumlah: stats._sum.jumlah || 0,
          totalRealisasi: stats._sum.realisasi || 0,
          totalSaldo: stats._sum.saldo || 0,
          totalCount: stats._count,
        },
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          pages: Math.ceil(total / limitNum),
        },
        filters: {
          tahunAjaran: tahunAjaranList.map((item) => item.tahunAjaran),
        },
      },
    });
  } catch (err: any) {
    console.error("getAllAnggaran error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Get anggaran by ID
export const getAnggaranById = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const anggaran = await prisma.anggaran.findFirst({
      where: { id },
      include: {
        createdBy: { select: { id: true, name: true, username: true } },
        approvedBy: { select: { id: true, name: true, username: true } },
        transactions: {
          orderBy: { transactionDate: "desc" },
          include: {
            createdBy: { select: { name: true } },
            approvedBy: { select: { name: true } },
          },
        },
      },
    });

    if (!anggaran) {
      return res.status(404).json({
        success: false,
        message: "Anggaran tidak ditemukan",
      });
    }

    return res.status(200).json({
      success: true,
      data: formatAnggaranResponse(anggaran),
    });
  } catch (err: any) {
    console.error("getAnggaranById error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Update anggaran
export const updateAnggaran = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const {
      tahunAjaran,
      semester,
      namaAnggaran,
      description,
      type,
      jumlah,
      startDate,
      endDate,
      notes,
    } = req.body;

    const existing = await prisma.anggaran.findFirst({ where: { id } });
    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "Anggaran tidak ditemukan",
      });
    }

    // Tidak bisa update anggaran yang sudah approved/kecuali oleh admin
    if (
      existing.status !== AnggaranStatus.DRAFT &&
      req.user?.role !== "ADMIN"
    ) {
      return res.status(400).json({
        success: false,
        message: "Anggaran yang sudah disetujui tidak dapat diubah",
      });
    }

    if (jumlah && jumlah <= 0) {
      return res.status(400).json({
        success: false,
        message: "Jumlah harus lebih dari 0",
      });
    }

    if (tahunAjaran && !validateTahunAjaran(tahunAjaran)) {
      return res.status(400).json({
        success: false,
        message: "Format tahun ajaran tidak valid. Gunakan format: 2024/2025",
      });
    }

    // Validasi duplikasi jika nama berubah
    if (namaAnggaran && namaAnggaran !== existing.namaAnggaran) {
      const duplicate = await prisma.anggaran.findFirst({
        where: {
          tahunAjaran: tahunAjaran || existing.tahunAjaran,
          semester: semester
            ? convertStringToSemester(semester)
            : existing.semester,
          namaAnggaran: {
            equals: namaAnggaran,
            mode: "insensitive",
          },
          type: type ? convertStringToType(type) : existing.type,
          NOT: { id },
        },
      });

      if (duplicate) {
        return res.status(400).json({
          success: false,
          message:
            "Anggaran dengan nama ini sudah ada untuk semester dan tahun ajaran tersebut",
        });
      }
    }

    const updateData: any = {};

    if (namaAnggaran !== undefined) updateData.namaAnggaran = namaAnggaran;
    if (description !== undefined) updateData.description = description;
    if (notes !== undefined) updateData.notes = notes;
    if (tahunAjaran) updateData.tahunAjaran = tahunAjaran;
    if (semester) updateData.semester = convertStringToSemester(semester);
    if (type) updateData.type = convertStringToType(type);
    if (startDate !== undefined)
      updateData.startDate = startDate ? new Date(startDate) : null;
    if (endDate !== undefined)
      updateData.endDate = endDate ? new Date(endDate) : null;

    if (jumlah !== undefined) {
      const jumlahNum = parseFloat(jumlah);
      updateData.jumlah = jumlahNum;
      // Recalculate saldo jika jumlah berubah
      updateData.saldo = jumlahNum - existing.realisasi;
    }

    const updated = await prisma.anggaran.update({
      where: { id },
      data: updateData,
      include: {
        createdBy: { select: { id: true, name: true, username: true } },
        approvedBy: { select: { id: true, name: true, username: true } },
      },
    });

    return res.status(200).json({
      success: true,
      message: "Anggaran berhasil diupdate",
      data: formatAnggaranResponse(updated),
    });
  } catch (err: any) {
    console.error("updateAnggaran error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Approve anggaran (hanya untuk admin)
export const approveAnggaran = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { notes } = req.body;

    if (req.user?.role !== "ADMIN") {
      return res.status(403).json({
        success: false,
        message: "Hanya admin yang dapat menyetujui anggaran",
      });
    }

    const existing = await prisma.anggaran.findFirst({ where: { id } });
    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "Anggaran tidak ditemukan",
      });
    }

    // Validasi status sebelum approve
    if (existing.status !== AnggaranStatus.DRAFT) {
      return res.status(400).json({
        success: false,
        message: `Anggaran sudah dalam status ${convertStatusToString(
          existing.status
        )}`,
      });
    }

    const approvedAnggaran = await prisma.anggaran.update({
      where: { id },
      data: {
        status: AnggaranStatus.APPROVED,
        approvedAt: new Date(),
        approvedById: req.user.id,
        notes: notes !== undefined ? notes : existing.notes,
      },
      include: {
        createdBy: { select: { id: true, name: true, username: true } },
        approvedBy: { select: { id: true, name: true, username: true } },
      },
    });

    return res.status(200).json({
      success: true,
      message: "Anggaran berhasil disetujui",
      data: formatAnggaranResponse(approvedAnggaran),
    });
  } catch (err: any) {
    console.error("approveAnggaran error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Update status anggaran
export const updateStatusAnggaran = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { status, notes } = req.body;

    if (!status) {
      return res.status(400).json({
        success: false,
        message: "Status wajib diisi",
      });
    }

    const existing = await prisma.anggaran.findFirst({ where: { id } });
    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "Anggaran tidak ditemukan",
      });
    }

    // Validasi permission
    const newStatus = convertStringToStatus(status);

    // Hanya admin yang bisa mengubah status ke APPROVED
    if (newStatus === AnggaranStatus.APPROVED && req.user?.role !== "ADMIN") {
      return res.status(403).json({
        success: false,
        message: "Hanya admin yang dapat menyetujui anggaran",
      });
    }

    const updateData: any = {
      status: newStatus,
    };

    if (notes !== undefined) {
      updateData.notes = notes;
    }

    // Jika status APPROVED, set approvedAt dan approvedById
    if (newStatus === AnggaranStatus.APPROVED) {
      updateData.approvedAt = new Date();
      updateData.approvedById = req.user?.id;
    }

    // Jika status COMPLETED untuk anggaran KELUAR, set realisasi = jumlah
    if (
      newStatus === AnggaranStatus.COMPLETED &&
      existing.type === AnggaranType.KELUAR
    ) {
      updateData.realisasi = existing.jumlah;
      updateData.saldo = 0;
    }

    const updated = await prisma.anggaran.update({
      where: { id },
      data: updateData,
      include: {
        createdBy: { select: { id: true, name: true, username: true } },
        approvedBy: { select: { id: true, name: true, username: true } },
      },
    });

    return res.status(200).json({
      success: true,
      message: `Status anggaran berhasil diubah menjadi ${convertStatusToString(
        newStatus
      )}`,
      data: formatAnggaranResponse(updated),
    });
  } catch (err: any) {
    console.error("updateStatusAnggaran error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Delete anggaran
export const deleteAnggaran = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const existing = await prisma.anggaran.findFirst({ where: { id } });
    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "Anggaran tidak ditemukan",
      });
    }

    // Hanya bisa delete anggaran dengan status DRAFT atau CANCELLED
    // Admin bisa delete semua status
    const isAdmin = req.user?.role === "ADMIN";
    const canDelete =
      isAdmin ||
      existing.status === AnggaranStatus.DRAFT ||
      existing.status === AnggaranStatus.CANCELLED;

    if (!canDelete) {
      return res.status(400).json({
        success: false,
        message: "Anggaran yang sudah disetujui tidak dapat dihapus",
      });
    }

    // Cek apakah ada transaksi terkait
    const relatedTransactions = await prisma.transaction.count({
      where: { anggaranId: id },
    });

    if (relatedTransactions > 0 && !isAdmin) {
      return res.status(400).json({
        success: false,
        message:
          "Anggaran tidak dapat dihapus karena sudah memiliki transaksi terkait",
      });
    }

    await prisma.anggaran.delete({ where: { id } });

    return res.status(200).json({
      success: true,
      message: "Anggaran berhasil dihapus",
    });
  } catch (err: any) {
    console.error("deleteAnggaran error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Get anggaran statistics
export const getAnggaranStats = async (req: AuthRequest, res: Response) => {
  try {
    const { tahunAjaran, semester } = req.query;

    const where: any = {};

    // Filter berdasarkan query params
    if (tahunAjaran) where.tahunAjaran = tahunAjaran;
    if (semester) {
      try {
        where.semester = convertStringToSemester(semester as string);
      } catch (error) {
        // Jika semester tidak valid, abaikan filter
      }
    }

    // Total statistics
    const totalAnggaran = await prisma.anggaran.count({ where });

    // Statistics by type
    const byType = await prisma.anggaran.groupBy({
      by: ["type"],
      where,
      _count: true,
      _sum: { jumlah: true, realisasi: true, saldo: true },
    });

    // Statistics by status
    const byStatus = await prisma.anggaran.groupBy({
      by: ["status"],
      where,
      _count: true,
      _sum: { jumlah: true, realisasi: true, saldo: true },
    });

    // Statistics by semester and tahun ajaran
    const bySemester = await prisma.anggaran.groupBy({
      by: ["tahunAjaran", "semester"],
      _count: true,
      _sum: {
        jumlah: true,
        realisasi: true,
        saldo: true,
      },
      orderBy: [{ tahunAjaran: "desc" }, { semester: "desc" }],
    });

    // Format responses
    const formattedByType = byType.map((item: any) => ({
      type: convertTypeToString(item.type),
      jenis: convertTypeToString(item.type), // alias
      count: item._count,
      totalJumlah: item._sum.jumlah || 0,
      totalRealisasi: item._sum.realisasi || 0,
      totalSaldo: item._sum.saldo || 0,
    }));

    const formattedByStatus = byStatus.map((item: any) => ({
      status: convertStatusToString(item.status),
      count: item._count,
      totalJumlah: item._sum.jumlah || 0,
      totalRealisasi: item._sum.realisasi || 0,
      totalSaldo: item._sum.saldo || 0,
    }));

    const formattedBySemester = bySemester.map((item: any) => ({
      tahunAjaran: item.tahunAjaran,
      semester: convertSemesterToString(item.semester),
      count: item._count,
      totalJumlah: item._sum.jumlah || 0,
      totalRealisasi: item._sum.realisasi || 0,
      totalSaldo: item._sum.saldo || 0,
    }));

    // Calculate totals
    const totalMasuk =
      formattedByType.find((item: any) => item.type === "Masuk")?.totalJumlah ||
      0;
    const totalKeluar =
      formattedByType.find((item: any) => item.type === "Keluar")
        ?.totalJumlah || 0;
    const saldo = totalMasuk - totalKeluar;

    // Current date for semester info
    const currentDate = new Date();
    const currentMonth = currentDate.getMonth() + 1;
    let currentSemester = "";

    if (currentMonth >= 8 || currentMonth <= 1) {
      currentSemester = "Ganjil";
    } else {
      currentSemester = "Genap";
    }

    const currentYear = currentDate.getFullYear();
    const currentTahunAjaran =
      currentMonth >= 8
        ? `${currentYear}/${currentYear + 1}`
        : `${currentYear - 1}/${currentYear}`;

    return res.status(200).json({
      success: true,
      data: {
        total: totalAnggaran,
        totalMasuk,
        totalKeluar,
        saldo,
        byType: formattedByType,
        byStatus: formattedByStatus,
        bySemester: formattedBySemester,
        currentSemester: {
          semester: currentSemester,
          tahunAjaran: currentTahunAjaran,
        },
        filters: {
          tahunAjaran: tahunAjaran || null,
          semester: semester
            ? convertSemesterToString(
                convertStringToSemester(semester as string)
              )
            : null,
        },
      },
    });
  } catch (err: any) {
    console.error("getAnggaranStats error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Import anggaran dari Excel
export const importAnggaran = async (req: AuthRequest, res: Response) => {
  try {
    console.log("Import request received");

    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "File Excel wajib diupload",
      });
    }

    console.log("File details:", {
      name: req.file.originalname,
      type: req.file.mimetype,
      size: req.file.size,
    });

    const workbook = XLSX.read(req.file.buffer, { type: "buffer" });
    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];

    const jsonData: any[] = XLSX.utils.sheet_to_json(sheet, {
      defval: "",
      raw: false,
    });

    console.log("Total rows in JSON data:", jsonData.length);

    if (!jsonData || jsonData.length === 0) {
      return res.status(400).json({
        success: false,
        message: "File Excel kosong",
      });
    }

    const validType = ["Masuk", "Keluar", "MASUK", "KELUAR"];
    const validationErrors: string[] = [];
    const validData: AnggaranInput[] = [];

    // Tentukan field mapping
    const firstRow = jsonData[0];
    const allFieldNames = Object.keys(firstRow);

    const fieldMapping = {
      tahunAjaran:
        allFieldNames.find(
          (f) =>
            f.toLowerCase().includes("tahun") &&
            f.toLowerCase().includes("ajaran")
        ) || "tahunAjaran",
      semester:
        allFieldNames.find((f) => f.toLowerCase().includes("semester")) ||
        "semester",
      namaAnggaran:
        allFieldNames.find(
          (f) =>
            f.toLowerCase().includes("nama") &&
            (f.toLowerCase().includes("anggaran") ||
              f.toLowerCase().includes("kegiatan"))
        ) || "namaAnggaran",
      description:
        allFieldNames.find(
          (f) =>
            f.toLowerCase().includes("description") ||
            f.toLowerCase().includes("deskripsi")
        ) || "description",
      type:
        allFieldNames.find(
          (f) =>
            f.toLowerCase().includes("type") ||
            f.toLowerCase().includes("jenis")
        ) || "type",
      jumlah:
        allFieldNames.find((f) => f.toLowerCase().includes("jumlah")) ||
        "jumlah",
      startDate:
        allFieldNames.find(
          (f) =>
            f.toLowerCase().includes("start") ||
            f.toLowerCase().includes("mulai")
        ) || "startDate",
      endDate:
        allFieldNames.find(
          (f) =>
            f.toLowerCase().includes("end") ||
            f.toLowerCase().includes("selesai")
        ) || "endDate",
    };

    console.log("Using field mapping:", fieldMapping);

    jsonData.forEach((row, i) => {
      const rowNumber = i + 2;
      console.log(`Processing row ${rowNumber}:`, row);

      const tahunAjaran = row[fieldMapping.tahunAjaran];
      const semester = row[fieldMapping.semester];
      const namaAnggaran = row[fieldMapping.namaAnggaran];
      const description = row[fieldMapping.description];
      const type = row[fieldMapping.type];
      const jumlah = row[fieldMapping.jumlah];
      const startDate = row[fieldMapping.startDate];
      const endDate = row[fieldMapping.endDate];

      // Check required fields
      const missingFields = [];
      if (!tahunAjaran || tahunAjaran.toString().trim() === "")
        missingFields.push(fieldMapping.tahunAjaran);
      if (!semester || semester.toString().trim() === "")
        missingFields.push(fieldMapping.semester);
      if (!namaAnggaran || namaAnggaran.toString().trim() === "")
        missingFields.push(fieldMapping.namaAnggaran);
      if (!type || type.toString().trim() === "")
        missingFields.push(fieldMapping.type);
      if (!jumlah || jumlah.toString().trim() === "")
        missingFields.push(fieldMapping.jumlah);

      if (missingFields.length > 0) {
        const errorMsg = `Baris ${rowNumber}: Field wajib kosong - ${missingFields.join(
          ", "
        )}`;
        validationErrors.push(errorMsg);
        return;
      }

      // Parse jumlah
      let jumlahNum: number;
      const jumlahStr = jumlah.toString().trim();
      const cleanJumlah = jumlahStr
        .replace(/^Rp\s*/i, "")
        .replace(/\./g, "")
        .replace(/,/g, ".")
        .replace(/[^\d.-]/g, "");

      jumlahNum = parseFloat(cleanJumlah);

      if (isNaN(jumlahNum)) {
        const errorMsg = `Baris ${rowNumber}: Jumlah "${jumlah}" tidak valid. Harus angka`;
        validationErrors.push(errorMsg);
        return;
      }

      if (jumlahNum <= 0) {
        const errorMsg = `Baris ${rowNumber}: Jumlah harus lebih dari 0`;
        validationErrors.push(errorMsg);
        return;
      }

      // Validasi type
      const typeStr = type.toString().trim();
      const typeUpper = typeStr.toUpperCase();

      if (!validType.map((t) => t.toUpperCase()).includes(typeUpper)) {
        const errorMsg = `Baris ${rowNumber}: Type "${type}" tidak valid. Harus "Masuk" atau "Keluar"`;
        validationErrors.push(errorMsg);
        return;
      }

      // Validasi tahun ajaran
      const tahunAjaranStr = tahunAjaran.toString().trim();
      if (!validateTahunAjaran(tahunAjaranStr)) {
        const errorMsg = `Baris ${rowNumber}: Tahun ajaran "${tahunAjaran}" tidak valid. Gunakan format: 2024/2025`;
        validationErrors.push(errorMsg);
        return;
      }

      // Validasi semester
      const semesterStr = semester.toString().trim();
      try {
        convertStringToSemester(semesterStr);
      } catch (error) {
        const errorMsg = `Baris ${rowNumber}: Semester "${semester}" tidak valid. Harus "Ganjil" atau "Genap"`;
        validationErrors.push(errorMsg);
        return;
      }

      // Validasi tanggal jika ada
      let startDateValue: Date | undefined = undefined;
      let endDateValue: Date | undefined = undefined;

      if (startDate && startDate.toString().trim() !== "") {
        let startDateObj: Date;
        if (typeof startDate === "number") {
          // Handle Excel date number
          const excelDate = startDate;
          const date = new Date(Math.round((excelDate - 25569) * 86400 * 1000));
          startDateObj = date;
        } else {
          startDateObj = new Date(startDate.toString().trim());
        }

        if (isNaN(startDateObj.getTime())) {
          const errorMsg = `Baris ${rowNumber}: Format startDate "${startDate}" tidak valid`;
          validationErrors.push(errorMsg);
          return;
        }
        startDateValue = startDateObj;
      }

      if (endDate && endDate.toString().trim() !== "") {
        let endDateObj: Date;
        if (typeof endDate === "number") {
          // Handle Excel date number
          const excelDate = endDate;
          const date = new Date(Math.round((excelDate - 25569) * 86400 * 1000));
          endDateObj = date;
        } else {
          endDateObj = new Date(endDate.toString().trim());
        }

        if (isNaN(endDateObj.getTime())) {
          const errorMsg = `Baris ${rowNumber}: Format endDate "${endDate}" tidak valid`;
          validationErrors.push(errorMsg);
          return;
        }
        endDateValue = endDateObj;
      }

      // Data valid
      validData.push({
        tahunAjaran: tahunAjaranStr,
        semester: convertStringToSemester(semesterStr),
        namaAnggaran: namaAnggaran.toString().trim(),
        description: description ? description.toString().trim() : undefined,
        type: convertStringToType(typeStr),
        jumlah: jumlahNum,
        startDate: startDateValue,
        endDate: endDateValue,
        notes: undefined,
      });

      console.log(`Row ${rowNumber} valid - ${namaAnggaran}: Rp ${jumlahNum}`);
    });

    console.log(
      `Validation results: ${validData.length} valid, ${validationErrors.length} errors`
    );

    if (validationErrors.length > 0) {
      console.log("Validation errors:", validationErrors);
      return res.status(400).json({
        success: false,
        message: "Validasi gagal",
        errors: validationErrors,
        totalRows: jsonData.length,
        validRows: validData.length,
        errorRows: validationErrors.length,
      });
    }

    // Simpan data ke database
    console.log("Saving valid data to database...");

    let savedCount = 0;
    const saveErrors: string[] = [];

    for (const data of validData) {
      try {
        // Cek duplikasi sebelum menyimpan
        const existing = await prisma.anggaran.findFirst({
          where: {
            tahunAjaran: data.tahunAjaran,
            semester: data.semester,
            namaAnggaran: {
              equals: data.namaAnggaran,
              mode: "insensitive",
            },
            type: data.type,
          },
        });

        if (existing) {
          saveErrors.push(
            `Data "${
              data.namaAnggaran
            }" sudah ada untuk semester ${convertSemesterToString(
              data.semester
            )} ${data.tahunAjaran}`
          );
          continue;
        }

        await prisma.anggaran.create({
          data: {
            tahunAjaran: data.tahunAjaran,
            semester: data.semester,
            namaAnggaran: data.namaAnggaran,
            description: data.description,
            type: data.type,
            jumlah: data.jumlah,
            realisasi: 0,
            saldo: data.jumlah,
            status: AnggaranStatus.DRAFT,
            startDate: data.startDate,
            endDate: data.endDate,
            notes: data.notes,
            createdById: req.user?.id || "",
          },
        });
        savedCount++;
        console.log(`Saved: ${data.namaAnggaran} - Rp ${data.jumlah}`);
      } catch (saveError: any) {
        console.error(`Error saving data:`, data, saveError);
        saveErrors.push(
          `Gagal menyimpan data: ${data.namaAnggaran} - ${saveError.message}`
        );
      }
    }

    if (saveErrors.length > 0) {
      return res.status(400).json({
        success: false,
        message: "Beberapa data gagal disimpan",
        errors: saveErrors,
        savedCount,
        totalValid: validData.length,
      });
    }

    console.log(`Successfully imported ${savedCount} records`);

    return res.status(200).json({
      success: true,
      message: `Berhasil mengimpor ${savedCount} data anggaran`,
      data: {
        totalRows: jsonData.length,
        validRows: validData.length,
        savedCount,
      },
    });
  } catch (err: any) {
    console.error("importAnggaran error:", err);
    return res.status(500).json({
      success: false,
      message: "Terjadi kesalahan server",
      error: err.message,
    });
  }
};

// Export anggaran ke Excel
export const exportAnggaran = async (req: AuthRequest, res: Response) => {
  try {
    const { type, status, tahunAjaran, semester } = req.query;
    const where: any = {};

    // Filter dasar
    if (type) {
      try {
        where.type = convertStringToType(type as string);
      } catch (error) {
        // Jika type tidak valid, abaikan filter
      }
    }

    if (status) {
      try {
        where.status = convertStringToStatus(status as string);
      } catch (error) {
        // Jika status tidak valid, abaikan filter
      }
    }

    if (tahunAjaran) where.tahunAjaran = tahunAjaran;

    if (semester) {
      try {
        where.semester = convertStringToSemester(semester as string);
      } catch (error) {
        // Jika semester tidak valid, abaikan filter
      }
    }

    // Ambil data dari database
    const anggaran = await prisma.anggaran.findMany({
      where,
      include: {
        createdBy: { select: { name: true, username: true } },
        approvedBy: { select: { name: true, username: true } },
      },
      orderBy: [
        { tahunAjaran: "desc" },
        { semester: "desc" },
        { createdAt: "desc" },
      ],
    });

    console.log("Jumlah data yang ditemukan:", anggaran.length);

    if (anggaran.length === 0) {
      console.log("Kirim response kosong");
      return res.status(404).json({
        success: false,
        message: "Tidak ada data anggaran untuk di-export",
      });
    }

    console.log("Kirim file Excel");

    // Siapin data untuk Excel
    const excelData = anggaran.map((item: any) => ({
      "Tahun Ajaran": item.tahunAjaran,
      Semester: convertSemesterToString(item.semester),
      "Nama Anggaran": item.namaAnggaran,
      Deskripsi: item.description || "-",
      Jenis: convertTypeToString(item.type),
      Jumlah: item.jumlah,
      Realisasi: item.realisasi,
      Saldo: item.saldo,
      Status: convertStatusToString(item.status),
      "Tanggal Mulai": item.startDate
        ? item.startDate.toISOString().split("T")[0]
        : "-",
      "Tanggal Selesai": item.endDate
        ? item.endDate.toISOString().split("T")[0]
        : "-",
      "Dibuat Oleh": item.createdBy?.name || "-",
      "Disetujui Oleh": item.approvedBy?.name || "-",
      Catatan: item.notes || "-",
      "Tanggal Dibuat": item.createdAt.toISOString().split("T")[0],
    }));

    // Buat file Excel
    const workbook = XLSX.utils.book_new();
    const worksheet = XLSX.utils.json_to_sheet(excelData);

    // Atur lebar kolom biar rapi
    const colWidths = [
      { wch: 12 }, // Tahun Ajaran
      { wch: 10 }, // Semester
      { wch: 30 }, // Nama Anggaran
      { wch: 40 }, // Deskripsi
      { wch: 10 }, // Jenis
      { wch: 15 }, // Jumlah
      { wch: 15 }, // Realisasi
      { wch: 15 }, // Saldo
      { wch: 12 }, // Status
      { wch: 12 }, // Tanggal Mulai
      { wch: 12 }, // Tanggal Selesai
      { wch: 20 }, // Dibuat Oleh
      { wch: 20 }, // Disetujui Oleh
      { wch: 30 }, // Catatan
      { wch: 12 }, // Tanggal Dibuat
    ];

    worksheet["!cols"] = colWidths;

    XLSX.utils.book_append_sheet(workbook, worksheet, "Anggaran Laboratorium");
    const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });

    // Set header untuk download file
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );

    // Buat nama file yang informatif
    let filename = "anggaran_export";
    if (tahunAjaran) filename += `_${tahunAjaran}`;
    if (semester) {
      try {
        const semStr = convertSemesterToString(
          convertStringToSemester(semester as string)
        );
        filename += `_${semStr.toLowerCase()}`;
      } catch (error) {
        // Jika semester tidak valid, abaikan
      }
    }
    if (type) {
      try {
        const typeStr = convertTypeToString(
          convertStringToType(type as string)
        );
        filename += `_${typeStr.toLowerCase()}`;
      } catch (error) {
        // Jika type tidak valid, abaikan
      }
    }
    filename += `_${new Date().toISOString().split("T")[0]}.xlsx`;

    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);

    console.log("Kirim file Excel, ukuran:", buffer.length);
    return res.send(buffer);
  } catch (err: any) {
    console.error("Error export anggaran:", err);
    return res.status(500).json({
      success: false,
      message: "Gagal mengexport data anggaran",
      error: err.message,
    });
  }
};

// Export template import Excel
export const exportTemplateImport = async (req: AuthRequest, res: Response) => {
  try {
    console.log("Generating import template...");

    const templateData = [
      {
        TahunAjaran: "2024/2025",
        Semester: "GANJIL",
        NamaAnggaran: "Dana Operasional Semester Ganjil",
        Description: "Dana untuk operasional lab semester ganjil",
        Type: "MASUK",
        Jumlah: 50000000,
        StartDate: "2024-08-01",
        EndDate: "2025-01-31",
      },
      {
        TahunAjaran: "2024/2025",
        Semester: "GANJIL",
        NamaAnggaran: "Pembelian Alat Lab",
        Description: "Pembelian mikroskop dan alat praktikum",
        Type: "KELUAR",
        Jumlah: 25000000,
        StartDate: "2024-09-01",
        EndDate: "2024-09-30",
      },
      {
        TahunAjaran: "2024/2025",
        Semester: "GENAP",
        NamaAnggaran: "Biaya Listrik dan Internet",
        Description: "Pembayaran listrik dan internet semester genap",
        Type: "KELUAR",
        Jumlah: 15000000,
        StartDate: "2025-02-01",
        EndDate: "2025-07-31",
      },
    ];

    const workbook = XLSX.utils.book_new();
    const worksheet = XLSX.utils.json_to_sheet(templateData);

    // Tambahkan catatan
    const notes = [
      ["CATATAN PENTING:"],
      ["- Tahun Ajaran: Gunakan format YYYY/YYYY (Contoh: 2024/2025)"],
      ["- Semester: GANJIL (Agustus - Januari) atau GENAP (Februari - Juli)"],
      ["- Type: MASUK (Pemasukan) atau KELUAR (Pengeluaran)"],
      ["- Jumlah: Angka tanpa titik (Contoh: 50000000)"],
      ["- Format Tanggal: YYYY-MM-DD (Contoh: 2024-08-01)"],
      ["- Field required: TahunAjaran, Semester, NamaAnggaran, Type, Jumlah"],
      ["- Field optional: Description, StartDate, EndDate"],
    ];

    XLSX.utils.sheet_add_aoa(worksheet, notes, { origin: -1 });

    const colWidths = [
      { wch: 12 }, // Tahun Ajaran
      { wch: 10 }, // Semester
      { wch: 30 }, // Nama Anggaran
      { wch: 40 }, // Description
      { wch: 10 }, // Type
      { wch: 15 }, // Jumlah
      { wch: 12 }, // StartDate
      { wch: 12 }, // EndDate
    ];
    worksheet["!cols"] = colWidths;

    XLSX.utils.book_append_sheet(workbook, worksheet, "Template Anggaran");
    const buffer = XLSX.write(workbook, {
      type: "buffer",
      bookType: "xlsx",
    });

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    res.setHeader(
      "Content-Disposition",
      "attachment; filename=template_import_anggaran.xlsx"
    );
    res.setHeader("Content-Length", buffer.length);

    console.log("Template generated successfully");
    return res.send(buffer);
  } catch (err: any) {
    console.error("exportTemplateImport error:", err);
    return res.status(500).json({
      success: false,
      message: "Gagal generate template import",
      error: err.message,
    });
  }
};


// Update realisasi anggaran
export const updateRealisasiAnggaran = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const { id } = req.params;
    const { jumlah, bukti, keterangan } = req.body;

    // Validasi input
    if (!jumlah || jumlah <= 0) {
      return res.status(400).json({
        success: false,
        message: "Jumlah realisasi harus lebih dari 0",
      });
    }

    const existing = await prisma.anggaran.findFirst({
      where: { id },
      include: {
        createdBy: { select: { name: true } },
      },
    });

    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "Anggaran tidak ditemukan",
      });
    }

    // Hanya anggaran KELUAR yang bisa diupdate realisasi
    if (existing.type !== AnggaranType.KELUAR) {
      return res.status(400).json({
        success: false,
        message:
          "Hanya anggaran pengeluaran (KELUAR) yang bisa diupdate realisasi",
      });
    }

    // Hanya anggaran dengan status APPROVED yang bisa diupdate realisasi
    if (existing.status !== AnggaranStatus.APPROVED) {
      return res.status(400).json({
        success: false,
        message: `Anggaran harus dalam status DISETUJUI. Status saat ini: ${convertStatusToString(
          existing.status
        )}`,
      });
    }

    const jumlahRealisasi = parseFloat(jumlah);

    // Validasi jumlah realisasi tidak melebihi anggaran
    if (jumlahRealisasi > existing.jumlah) {
      return res.status(400).json({
        success: false,
        message: `Realisasi (Rp ${formatRupiah(
          jumlahRealisasi
        )}) tidak boleh melebihi anggaran (Rp ${formatRupiah(
          existing.jumlah
        )})`,
      });
    }

    // Validasi total realisasi tidak melebihi anggaran
    const realisasiBaru = existing.realisasi + jumlahRealisasi;
    if (realisasiBaru > existing.jumlah) {
      return res.status(400).json({
        success: false,
        message: `Total realisasi (Rp ${formatRupiah(
          realisasiBaru
        )}) tidak boleh melebihi anggaran (Rp ${formatRupiah(
          existing.jumlah
        )})`,
      });
    }

    // Tentukan status baru berdasarkan realisasi
    // Gunakan string literal untuk menghindari masalah tipe
    let statusBaru: AnggaranStatus;
    
    if (realisasiBaru >= existing.jumlah) {
      statusBaru = AnggaranStatus.COMPLETED;
    } else if (realisasiBaru > 0) {
      statusBaru = AnggaranStatus.REALISASI;
    } else {
      statusBaru = AnggaranStatus.APPROVED; // Tetap APPROVED jika realisasi masih 0
    }

    // Update anggaran
    const updated = await prisma.anggaran.update({
      where: { id },
      data: {
        realisasi: realisasiBaru,
        saldo: existing.jumlah - realisasiBaru,
        status: statusBaru,
        notes: keterangan
          ? `${existing.notes || ""}\n[${
              new Date().toISOString().split("T")[0]
            }] Realisasi: ${keterangan}${
              bukti ? ` (Bukti: ${bukti})` : ""
            }`.trim()
          : existing.notes,
      },
      include: {
        createdBy: { select: { id: true, name: true, username: true } },
        approvedBy: { select: { id: true, name: true, username: true } },
      },
    });

    // Catat transaksi jika diperlukan
    try {
      // Konversi AnggaranType ke TransactionType
      const transactionType = convertAnggaranTypeToTransactionType(
        existing.type
      );

      // Buat data transaksi tanpa field status
      const transactionData = {
        anggaranId: id,
        transactionDate: new Date(),
        type: transactionType,
        description: `Realisasi anggaran: ${existing.namaAnggaran}`,
        amount: jumlahRealisasi,
        referenceNumber: bukti || `REAL-${Date.now()}`,
        recipient: keterangan || "Tidak disebutkan",
        notes: `Realisasi anggaran ${existing.namaAnggaran}`,
        createdById: req.user?.id || "",
      };

      // Tambahkan approvedAt dan approvedById jika ada user
      if (req.user?.id) {
        await prisma.transaction.create({
          data: {
            ...transactionData,
            approvedAt: new Date(),
            approvedById: req.user.id,
          },
        });
      } else {
        await prisma.transaction.create({
          data: transactionData,
        });
      }
    } catch (transactionError) {
      console.error("Error creating transaction:", transactionError);
    }

    // Log audit jika diperlukan
    try {
      await prisma.auditLog.create({
        data: {
          action: AuditAction.UPDATE,
          entityType: AuditEntity.ANGGARAN,
          entityId: id,
          userId: req.user?.id || "",
          userRole: req.user?.role || "",
          userName: req.user?.name || "",
          description: `Update realisasi anggaran ${
            existing.namaAnggaran
          } sebesar Rp ${formatRupiah(jumlahRealisasi)}`,
          oldValue: JSON.stringify({
            realisasi: existing.realisasi,
            saldo: existing.saldo,
            status: existing.status,
          }),
          newValue: JSON.stringify({
            realisasi: realisasiBaru,
            saldo: existing.jumlah - realisasiBaru,
            status: statusBaru,
          }),
          ipAddress:
            req.ip || req.headers["x-forwarded-for"]?.toString() || "unknown",
          userAgent: req.headers["user-agent"] || "unknown",
        },
      });
    } catch (auditError) {
      console.error("Error creating audit log:", auditError);
      // Lanjutkan tanpa mengganggu proses utama
    }

    return res.status(200).json({
      success: true,
      message: `Realisasi berhasil diupdate. Status: ${convertStatusToString(
        statusBaru
      )}`,
      data: formatAnggaranResponse(updated),
    });
  } catch (err: any) {
    console.error("updateRealisasiAnggaran error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};
