// src/controllers/jadwalController.ts
import { Request, Response } from "express";
// import prisma from "../config/database";
import * as XLSX from "xlsx";
import { prisma, JadwalStatus, Hari } from "../../lib/prisma";

// Define custom interface untuk Request dengan user
interface AuthRequest extends Request {
  user?: {
    id: string;
    name: string;
    email: string;
    role: string;
    username: string;
  };
}

// Helper function untuk get user ID dengan safety check
const getUserId = (req: AuthRequest): string => {
  if (!req.user?.id) {
    throw new Error("User not authenticated");
  }
  return req.user.id;
};

// Helper function untuk convert hari dari string ke enum
const convertHariToEnum = (hari: string): Hari => {
  const hariMap: { [key: string]: Hari } = {
    Senin: Hari.SENIN,
    SENIN: Hari.SENIN,
    Selasa: Hari.SELASA,
    SELASA: Hari.SELASA,
    Rabu: Hari.RABU,
    RABU: Hari.RABU,
    Kamis: Hari.KAMIS,
    KAMIS: Hari.KAMIS,
    Jumat: Hari.JUMAT,
    JUMAT: Hari.JUMAT,
    Sabtu: Hari.SABTU,
    SABTU: Hari.SABTU,
  };
  return hariMap[hari] || Hari.SENIN;
};

// Helper function untuk convert hari dari enum ke string
const convertHariToString = (hari: Hari): string => {
  const hariMap: { [key in Hari]: string } = {
    [Hari.SENIN]: "Senin",
    [Hari.SELASA]: "Selasa",
    [Hari.RABU]: "Rabu",
    [Hari.KAMIS]: "Kamis",
    [Hari.JUMAT]: "Jumat",
    [Hari.SABTU]: "Sabtu",
    [Hari.MINGGU]: "Minggu",
  };
  return hariMap[hari];
};

// Helper function untuk convert status dari string ke enum
const convertStatusToEnum = (status: string): JadwalStatus => {
  const statusMap: { [key: string]: JadwalStatus } = {
    Aktif: JadwalStatus.AKTIF,
    AKTIF: JadwalStatus.AKTIF,
    Nonaktif: JadwalStatus.NONAKTIF,
    NONAKTIF: JadwalStatus.NONAKTIF,
    Libur: JadwalStatus.LIBUR,
    LIBUR: JadwalStatus.LIBUR,
    Ditutup: JadwalStatus.DITUTUP,
    DITUTUP: JadwalStatus.DITUTUP,
  };
  return statusMap[status] || JadwalStatus.AKTIF;
};

// Helper function untuk convert status dari enum ke string (untuk response)
const convertStatusToString = (status: JadwalStatus): string => {
  const statusMap: { [key in JadwalStatus]: string } = {
    [JadwalStatus.AKTIF]: "Aktif",
    [JadwalStatus.NONAKTIF]: "Nonaktif",
    [JadwalStatus.LIBUR]: "Libur",
    [JadwalStatus.DITUTUP]: "Ditutup",
  };
  return statusMap[status];
};

// Format response jadwal untuk konsistensi
const formatJadwalResponse = (jadwal: any) => {
  return {
    id: jadwal.id,
    labId: jadwal.labId,
    lab: jadwal.lab, // Jika include lab
    hari: convertHariToString(jadwal.hari),
    waktuMulai: jadwal.waktuMulai,
    waktuSelesai: jadwal.waktuSelesai,
    mataKuliah: jadwal.mataKuliah,
    kodeMataKuliah: jadwal.kodeMataKuliah,
    sks: jadwal.sks,
    dosen: jadwal.dosen,
    nipDosen: jadwal.nipDosen,
    kelas: jadwal.kelas,
    prodi: jadwal.prodi,
    semester: jadwal.semester,
    tahunAjaran: jadwal.tahunAjaran,
    status: convertStatusToString(jadwal.status),
    keterangan: jadwal.keterangan,
    recurring: jadwal.recurring,
    startDate: jadwal.startDate,
    endDate: jadwal.endDate,
    createdAt: jadwal.createdAt,
    updatedAt: jadwal.updatedAt,
    createdBy: jadwal.createdBy,
  };
};

// POST import jadwal excel
export const importJadwal = async (req: AuthRequest, res: Response) => {
  try {
    console.log("Import jadwal started...");
    console.log("Request file:", req.file);

    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "File Excel wajib diupload",
      });
    }

    // Baca file Excel
    const workbook = XLSX.read(req.file.buffer, { type: "buffer" });
    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const rawData: any[] = XLSX.utils.sheet_to_json(sheet);

    console.log("Raw data from Excel:", rawData);

    if (!rawData || rawData.length === 0) {
      return res.status(400).json({
        success: false,
        message: "File Excel kosong",
      });
    }

    const validHari = [
      "Senin",
      "SENIN",
      "Selasa",
      "SELASA",
      "Rabu",
      "RABU",
      "Kamis",
      "KAMIS",
      "Jumat",
      "JUMAT",
      "Sabtu",
      "SABTU",
    ];

    // Validasi data sebelum processing
    const validationErrors: string[] = [];
    const validData: any[] = [];

    // Ambil semua lab untuk validasi
    const labs = await prisma.lab.findMany({
      where: { isActive: true },
      select: { id: true, code: true, name: true },
    });

    console.log("Available labs:", labs);

    for (let i = 0; i < rawData.length; i++) {
      const row = rawData[i];
      const rowNumber = i + 2;

      console.log(`Processing row ${rowNumber}:`, row);

      // Mapping field dari Excel
      const kodeLab = row["Kode Lab"] || row.kodeLab || row.kode_lab;
      const hari = row.Hari || row.hari;
      const waktuMulai =
        row["Waktu Mulai"] || row.waktuMulai || row.waktu_mulai;
      const waktuSelesai =
        row["Waktu Selesai"] || row.waktuSelesai || row.waktu_selesai;
      const mataKuliah =
        row["Mata Kuliah"] || row.mataKuliah || row.mata_kuliah;
      const kodeMataKuliah = row["Kode MK"] || row.kodeMK || row.kode_mk;
      const sks = row.SKS || row.sks;
      const dosen = row.Dosen || row.dosen;
      const nipDosen = row["NIP Dosen"] || row.nipDosen || row.nip_dosen;
      const kelas = row.Kelas || row.kelas;
      const prodi = row.Prodi || row.prodi;
      const semester = row.Semester || row.semester;
      const tahunAjaran =
        row["Tahun Ajaran"] || row.tahunAjaran || row.tahun_ajaran;
      const status = row.Status || row.status || "Aktif";
      const keterangan = row.Keterangan || row.keterangan || "";

      // Validasi kolom wajib
      if (
        !kodeLab ||
        !hari ||
        !waktuMulai ||
        !waktuSelesai ||
        !mataKuliah ||
        !dosen ||
        !kelas
      ) {
        validationErrors.push(
          `Baris ${rowNumber}: Data tidak lengkap. Field wajib: kodeLab, hari, waktuMulai, waktuSelesai, mataKuliah, dosen, kelas`
        );
        continue;
      }

      // Cek apakah lab ada di database
      const lab = labs.find((l) => l.code === kodeLab || l.name === kodeLab);
      if (!lab) {
        validationErrors.push(
          `Baris ${rowNumber}: Lab dengan kode/nama "${kodeLab}" tidak ditemukan di database`
        );
        continue;
      }

      // Validasi hari
      if (!validHari.includes(hari)) {
        validationErrors.push(
          `Baris ${rowNumber}: Hari "${hari}" tidak valid. Hari yang valid: ${validHari
            .slice(0, 12)
            .join(", ")}`
        );
        continue;
      }

      // Validasi format waktu
      const timeRegex = /^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/;
      if (!timeRegex.test(waktuMulai) || !timeRegex.test(waktuSelesai)) {
        validationErrors.push(
          `Baris ${rowNumber}: Format waktu tidak valid. Gunakan format HH:MM (24 jam)`
        );
        continue;
      }

      // Validasi waktu
      if (waktuSelesai <= waktuMulai) {
        validationErrors.push(
          `Baris ${rowNumber}: Waktu selesai (${waktuSelesai}) harus setelah waktu mulai (${waktuMulai})`
        );
        continue;
      }

      // Convert semester jika ada
      let semesterEnum = null;
      if (semester) {
        const sem = semester.toString().toUpperCase();
        if (sem === "GANJIL" || sem === "GENAP") {
          semesterEnum = sem;
        }
      }

      validData.push({
        labId: lab.id,
        hari: convertHariToEnum(hari),
        waktuMulai: waktuMulai.toString(),
        waktuSelesai: waktuSelesai.toString(),
        mataKuliah: mataKuliah.toString(),
        kodeMataKuliah: kodeMataKuliah?.toString(),
        sks: sks ? parseInt(sks) : null,
        dosen: dosen.toString(),
        nipDosen: nipDosen?.toString(),
        kelas: kelas.toString(),
        prodi: prodi?.toString(),
        semester: semesterEnum,
        tahunAjaran: tahunAjaran?.toString(),
        status: convertStatusToEnum(status),
        keterangan: keterangan.toString(),
        recurring: true, // Default untuk import
      });
    }

    if (validationErrors.length > 0) {
      console.log("❌ Validation errors:", validationErrors);
      return res.status(400).json({
        success: false,
        message: "Validasi gagal",
        errors: validationErrors,
      });
    }

    console.log("✅ Valid data count:", validData.length);

    // Ambil user yang membuat (dari token) dengan safety check
    let userId: string;
    try {
      userId = getUserId(req);
    } catch (error) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    // Cek bentrok jadwal dan insert data
    const insertedJadwal = [];
    const bentrokErrors: string[] = [];

    // Gunakan transaction untuk consistency
    await prisma.$transaction(async (tx) => {
      for (const data of validData) {
        // Cek jadwal bentrok di lab yang sama, hari yang sama, dan waktu yang overlapping
        const existingJadwal = await tx.jadwal.findFirst({
          where: {
            labId: data.labId,
            hari: data.hari,
            status: { not: JadwalStatus.NONAKTIF }, // Hanya cek jadwal aktif
            OR: [
              // Mulai di dalam jadwal yang ada
              {
                AND: [
                  { waktuMulai: { lte: data.waktuMulai } },
                  { waktuSelesai: { gt: data.waktuMulai } },
                ],
              },
              // Selesai di dalam jadwal yang ada
              {
                AND: [
                  { waktuMulai: { lt: data.waktuSelesai } },
                  { waktuSelesai: { gte: data.waktuSelesai } },
                ],
              },
              // Menutupi jadwal yang ada
              {
                AND: [
                  { waktuMulai: { gte: data.waktuMulai } },
                  { waktuSelesai: { lte: data.waktuSelesai } },
                ],
              },
            ],
          },
        });

        if (existingJadwal) {
          bentrokErrors.push(
            `Jadwal bentrok: ${data.mataKuliah} (${
              data.kelas
            }) pada ${convertHariToString(data.hari)} ${data.waktuMulai}-${
              data.waktuSelesai
            } bertabrakan dengan ${existingJadwal.mataKuliah} (${
              existingJadwal.kelas
            })`
          );
          continue;
        }

        // Create jadwal
        const jadwal = await tx.jadwal.create({
          data: {
            ...data,
            createdById: userId,
          },
        });

        insertedJadwal.push(jadwal);
      }
    });

    if (bentrokErrors.length > 0) {
      console.log("Schedule conflicts:", bentrokErrors);
      return res.status(400).json({
        success: false,
        message: "Terdapat jadwal yang bentrok",
        errors: bentrokErrors,
        data: {
          imported: insertedJadwal.length,
          skippedDueToConflict: bentrokErrors.length,
        },
      });
    }

    console.log("✅ Successfully inserted:", insertedJadwal.length);

    return res.status(201).json({
      success: true,
      message: `Berhasil mengimport ${insertedJadwal.length} jadwal`,
      data: {
        imported: insertedJadwal.length,
        totalInFile: rawData.length,
        skipped: rawData.length - insertedJadwal.length,
      },
    });
  } catch (err: any) {
    console.error("Import error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: process.env.NODE_ENV === "development" ? err.message : undefined,
    });
  }
};

// POST create jadwal manual
export const createJadwal = async (req: AuthRequest, res: Response) => {
  try {
    const {
      labId,
      hari,
      waktuMulai,
      waktuSelesai,
      mataKuliah,
      kodeMataKuliah,
      sks,
      dosen,
      nipDosen,
      kelas,
      prodi,
      semester,
      tahunAjaran,
      status,
      keterangan,
      recurring,
      startDate,
      endDate,
    } = req.body;

    console.log("Create jadwal request body:", req.body);

    // Validasi input
    if (
      !labId ||
      !hari ||
      !waktuMulai ||
      !waktuSelesai ||
      !mataKuliah ||
      !dosen ||
      !kelas
    ) {
      return res.status(400).json({
        success: false,
        message:
          "labId, hari, waktuMulai, waktuSelesai, mataKuliah, dosen, dan kelas wajib diisi",
      });
    }

    // Validasi hari
    const validHari = ["SENIN", "SELASA", "RABU", "KAMIS", "JUMAT", "SABTU"];
    if (!validHari.includes(hari.toUpperCase())) {
      return res.status(400).json({
        success: false,
        message: `Hari "${hari}" tidak valid. Hari yang valid: ${validHari.join(
          ", "
        )}`,
      });
    }

    // Validasi format waktu
    const timeRegex = /^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/;
    if (!timeRegex.test(waktuMulai) || !timeRegex.test(waktuSelesai)) {
      return res.status(400).json({
        success: false,
        message: "Format waktu tidak valid. Gunakan format HH:MM (24 jam)",
      });
    }

    // Validasi waktu
    if (waktuSelesai <= waktuMulai) {
      return res.status(400).json({
        success: false,
        message: "Waktu selesai harus setelah waktu mulai",
      });
    }

    // Cek apakah lab exists
    const lab = await prisma.lab.findUnique({
      where: { id: labId },
    });

    if (!lab) {
      return res.status(404).json({
        success: false,
        message: "Lab tidak ditemukan",
      });
    }

    // Cek bentrok jadwal
    const existingJadwal = await prisma.jadwal.findFirst({
      where: {
        labId,
        hari: convertHariToEnum(hari),
        status: { not: JadwalStatus.NONAKTIF },
        OR: [
          {
            AND: [
              { waktuMulai: { lte: waktuMulai } },
              { waktuSelesai: { gt: waktuMulai } },
            ],
          },
          {
            AND: [
              { waktuMulai: { lt: waktuSelesai } },
              { waktuSelesai: { gte: waktuSelesai } },
            ],
          },
          {
            AND: [
              { waktuMulai: { gte: waktuMulai } },
              { waktuSelesai: { lte: waktuSelesai } },
            ],
          },
        ],
      },
    });

    if (existingJadwal) {
      return res.status(400).json({
        success: false,
        message: `Jadwal bentrok dengan ${existingJadwal.mataKuliah} (${existingJadwal.kelas}) pada ${existingJadwal.waktuMulai}-${existingJadwal.waktuSelesai}`,
      });
    }

    // Ambil user dari token dengan safety check
    let userId: string;
    try {
      userId = getUserId(req);
    } catch (error) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    const jadwal = await prisma.jadwal.create({
      data: {
        labId,
        hari: convertHariToEnum(hari),
        waktuMulai,
        waktuSelesai,
        mataKuliah,
        kodeMataKuliah,
        sks: sks ? parseInt(sks) : null,
        dosen,
        nipDosen,
        kelas,
        prodi,
        semester: semester || null,
        tahunAjaran,
        status: status ? convertStatusToEnum(status) : JadwalStatus.AKTIF,
        keterangan: keterangan || "",
        recurring: recurring !== undefined ? recurring : true,
        startDate: startDate || null,
        endDate: endDate || null,
        createdById: userId,
      },
      include: {
        lab: {
          select: {
            id: true,
            code: true,
            name: true,
          },
        },
        createdBy: {
          select: {
            id: true,
            name: true,
            username: true,
          },
        },
      },
    });

    return res.status(201).json({
      success: true,
      message: "Jadwal berhasil dibuat",
      data: formatJadwalResponse(jadwal),
    });
  } catch (err: any) {
    console.error("Create jadwal error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: process.env.NODE_ENV === "development" ? err.message : undefined,
    });
  }
};

// GET semua jadwal dengan pagination dan filter
export const getAllJadwal = async (req: AuthRequest, res: Response) => {
  try {
    console.log("🔍 getAllJadwal started...");
    console.log("📋 Query params:", req.query);

    const {
      page = "1",
      limit = "10",
      search = "",
      hari = "",
      status = "",
      labId = "",
      prodi = "",
      semester = "",
      tahunAjaran = "",
    } = req.query;

    const pageNum = parseInt(page as string);
    const limitNum = parseInt(limit as string);
    const skip = (pageNum - 1) * limitNum;

    console.log("🔢 Parsed pagination:", { pageNum, limitNum, skip });

    // Build where clause
    const where: any = {};

    if (search) {
      where.OR = [
        { mataKuliah: { contains: search, mode: "insensitive" } },
        { dosen: { contains: search, mode: "insensitive" } },
        { kelas: { contains: search, mode: "insensitive" } },
        { kodeMataKuliah: { contains: search, mode: "insensitive" } },
      ];
    }

    if (hari) {
      try {
        where.hari = convertHariToEnum(hari as string);
      } catch (error) {
        console.error("❌ Hari conversion error:", error);
      }
    }

    if (status) {
      try {
        where.status = convertStatusToEnum(status as string);
      } catch (error) {
        console.error("❌ Status conversion error:", error);
      }
    }

    if (labId) {
      where.labId = labId as string;
    }

    if (prodi) {
      where.prodi = prodi as string;
    }

    if (semester) {
      where.semester = semester as string;
    }

    if (tahunAjaran) {
      where.tahunAjaran = tahunAjaran as string;
    }

    console.log("🎯 Final where clause:", JSON.stringify(where, null, 2));

    // Get data dengan pagination
    const [jadwal, total] = await Promise.all([
      prisma.jadwal.findMany({
        where,
        include: {
          lab: {
            select: {
              id: true,
              code: true,
              name: true,
              location: true,
            },
          },
          createdBy: {
            select: {
              id: true,
              name: true,
              username: true,
            },
          },
        },
        orderBy: [
          { hari: "asc" },
          { waktuMulai: "asc" },
          { mataKuliah: "asc" },
        ],
        skip,
        take: limitNum,
      }),
      prisma.jadwal.count({ where }),
    ]);

    console.log("✅ Found", jadwal.length, "records out of", total);

    // Format response
    const formattedJadwal = jadwal.map(formatJadwalResponse);

    return res.status(200).json({
      success: true,
      data: {
        jadwal: formattedJadwal,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          pages: Math.ceil(total / limitNum),
        },
      },
    });
  } catch (err: any) {
    console.error("Detailed getAllJadwal error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error in getAllJadwal",
      error: process.env.NODE_ENV === "development" ? err.message : undefined,
    });
  }
};

// GET jadwal by ID
export const getJadwalById = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;

    const jadwal = await prisma.jadwal.findUnique({
      where: { id },
      include: {
        lab: {
          select: {
            id: true,
            code: true,
            name: true,
            location: true,
            capacity: true,
          },
        },
        createdBy: {
          select: {
            id: true,
            name: true,
            username: true,
            email: true,
          },
        },
      },
    });

    if (!jadwal) {
      return res.status(404).json({
        success: false,
        message: "Jadwal tidak ditemukan",
      });
    }

    return res.status(200).json({
      success: true,
      data: formatJadwalResponse(jadwal),
    });
  } catch (err: any) {
    console.error(err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: process.env.NODE_ENV === "development" ? err.message : undefined,
    });
  }
};

// PUT update jadwal
export const updateJadwal = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const {
      labId,
      hari,
      waktuMulai,
      waktuSelesai,
      mataKuliah,
      kodeMataKuliah,
      sks,
      dosen,
      nipDosen,
      kelas,
      prodi,
      semester,
      tahunAjaran,
      status,
      keterangan,
      recurring,
      startDate,
      endDate,
    } = req.body;

    // Cek jika jadwal exists
    const existingJadwal = await prisma.jadwal.findUnique({
      where: { id },
    });

    if (!existingJadwal) {
      return res.status(404).json({
        success: false,
        message: "Jadwal tidak ditemukan",
      });
    }

    // Validasi hari jika diupdate
    if (hari) {
      const validHari = ["SENIN", "SELASA", "RABU", "KAMIS", "JUMAT", "SABTU"];
      if (!validHari.includes(hari.toUpperCase())) {
        return res.status(400).json({
          success: false,
          message: `Hari "${hari}" tidak valid`,
        });
      }
    }

    // Validasi waktu jika diupdate
    if (waktuMulai && waktuSelesai) {
      const timeRegex = /^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/;
      if (!timeRegex.test(waktuMulai) || !timeRegex.test(waktuSelesai)) {
        return res.status(400).json({
          success: false,
          message: "Format waktu tidak valid. Gunakan format HH:MM (24 jam)",
        });
      }

      if (waktuSelesai <= waktuMulai) {
        return res.status(400).json({
          success: false,
          message: "Waktu selesai harus setelah waktu mulai",
        });
      }
    }

    // Cek lab jika diupdate
    let labIdToUse = labId || existingJadwal.labId;
    if (labId && labId !== existingJadwal.labId) {
      const lab = await prisma.lab.findUnique({
        where: { id: labId },
      });
      if (!lab) {
        return res.status(404).json({
          success: false,
          message: "Lab tidak ditemukan",
        });
      }
    }

    // Cek bentrok jadwal (kecuali dengan dirinya sendiri)
    const hariToUse = hari ? convertHariToEnum(hari) : existingJadwal.hari;
    const waktuMulaiToUse = waktuMulai || existingJadwal.waktuMulai;
    const waktuSelesaiToUse = waktuSelesai || existingJadwal.waktuSelesai;

    const bentrokJadwal = await prisma.jadwal.findFirst({
      where: {
        id: { not: id },
        labId: labIdToUse,
        hari: hariToUse,
        status: { not: JadwalStatus.NONAKTIF },
        OR: [
          {
            AND: [
              { waktuMulai: { lte: waktuMulaiToUse } },
              { waktuSelesai: { gt: waktuMulaiToUse } },
            ],
          },
          {
            AND: [
              { waktuMulai: { lt: waktuSelesaiToUse } },
              { waktuSelesai: { gte: waktuSelesaiToUse } },
            ],
          },
          {
            AND: [
              { waktuMulai: { gte: waktuMulaiToUse } },
              { waktuSelesai: { lte: waktuSelesaiToUse } },
            ],
          },
        ],
      },
    });

    if (bentrokJadwal) {
      return res.status(400).json({
        success: false,
        message: `Jadwal bentrok dengan ${bentrokJadwal.mataKuliah} (${bentrokJadwal.kelas}) pada ${bentrokJadwal.waktuMulai}-${bentrokJadwal.waktuSelesai}`,
      });
    }

    const updatedJadwal = await prisma.jadwal.update({
      where: { id },
      data: {
        labId: labId || undefined,
        hari: hari ? convertHariToEnum(hari) : undefined,
        waktuMulai: waktuMulai || undefined,
        waktuSelesai: waktuSelesai || undefined,
        mataKuliah: mataKuliah || undefined,
        kodeMataKuliah:
          kodeMataKuliah !== undefined ? kodeMataKuliah : undefined,
        sks: sks !== undefined ? parseInt(sks) : undefined,
        dosen: dosen || undefined,
        nipDosen: nipDosen !== undefined ? nipDosen : undefined,
        kelas: kelas || undefined,
        prodi: prodi || undefined,
        semester: semester || undefined,
        tahunAjaran: tahunAjaran || undefined,
        status: status ? convertStatusToEnum(status) : undefined,
        keterangan: keterangan !== undefined ? keterangan : undefined,
        recurring: recurring !== undefined ? recurring : undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      },
      include: {
        lab: {
          select: {
            id: true,
            code: true,
            name: true,
          },
        },
        createdBy: {
          select: {
            id: true,
            name: true,
            username: true,
          },
        },
      },
    });

    return res.status(200).json({
      success: true,
      message: "Jadwal berhasil diupdate",
      data: formatJadwalResponse(updatedJadwal),
    });
  } catch (err: any) {
    console.error(err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: process.env.NODE_ENV === "development" ? err.message : undefined,
    });
  }
};

// DELETE jadwal (hard delete)
export const deleteJadwal = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;

    // Cek jika jadwal exists
    const existingJadwal = await prisma.jadwal.findUnique({
      where: { id },
    });

    if (!existingJadwal) {
      return res.status(404).json({
        success: false,
        message: "Jadwal tidak ditemukan",
      });
    }

    // Hapus permanen
    await prisma.jadwal.delete({
      where: { id },
    });

    return res.status(200).json({
      success: true,
      message: "Jadwal berhasil dihapus",
    });
  } catch (err: any) {
    console.error(err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: process.env.NODE_ENV === "development" ? err.message : undefined,
    });
  }
};

// GET export jadwal ke Excel
export const exportJadwal = async (req: AuthRequest, res: Response) => {
  try {
    const { labId, hari, status, prodi, semester, tahunAjaran } = req.query;

    const where: any = {};
    if (labId) where.labId = labId as string;
    if (hari) where.hari = convertHariToEnum(hari as string);
    if (status) where.status = convertStatusToEnum(status as string);
    if (prodi) where.prodi = prodi as string;
    if (semester) where.semester = semester as string;
    if (tahunAjaran) where.tahunAjaran = tahunAjaran as string;

    // Hanya ambil jadwal aktif
    where.status = where.status || { not: JadwalStatus.NONAKTIF };

    const jadwal = await prisma.jadwal.findMany({
      where,
      include: {
        lab: {
          select: {
            code: true,
            name: true,
          },
        },
      },
      orderBy: [
        { lab: { code: "asc" } },
        { hari: "asc" },
        { waktuMulai: "asc" },
      ],
    });

    if (jadwal.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Tidak ada data jadwal untuk di-export",
      });
    }

    // Format data untuk Excel
    const excelData = jadwal.map((jadwal: any) => ({
      "Kode Lab": jadwal.lab.code,
      "Nama Lab": jadwal.lab.name,
      Hari: convertHariToString(jadwal.hari),
      "Waktu Mulai": jadwal.waktuMulai,
      "Waktu Selesai": jadwal.waktuSelesai,
      "Mata Kuliah": jadwal.mataKuliah,
      "Kode MK": jadwal.kodeMataKuliah || "",
      SKS: jadwal.sks || "",
      Dosen: jadwal.dosen,
      "NIP Dosen": jadwal.nipDosen || "",
      Kelas: jadwal.kelas,
      "Program Studi": jadwal.prodi || "",
      Semester: jadwal.semester || "",
      "Tahun Ajaran": jadwal.tahunAjaran || "",
      Status: convertStatusToString(jadwal.status),
      Keterangan: jadwal.keterangan || "",
      Berulang: jadwal.recurring ? "Ya" : "Tidak",
      "Tanggal Mulai": jadwal.startDate
        ? jadwal.startDate.toISOString().split("T")[0]
        : "",
      "Tanggal Selesai": jadwal.endDate
        ? jadwal.endDate.toISOString().split("T")[0]
        : "",
    }));

    // Buat workbook
    const workbook = XLSX.utils.book_new();
    const worksheet = XLSX.utils.json_to_sheet(excelData);

    // Set column widths
    const colWidths = [
      { wch: 10 }, // Kode Lab
      { wch: 20 }, // Nama Lab
      { wch: 10 }, // Hari
      { wch: 12 }, // Waktu Mulai
      { wch: 12 }, // Waktu Selesai
      { wch: 25 }, // Mata Kuliah
      { wch: 10 }, // Kode MK
      { wch: 5 }, // SKS
      { wch: 25 }, // Dosen
      { wch: 15 }, // NIP Dosen
      { wch: 10 }, // Kelas
      { wch: 15 }, // Program Studi
      { wch: 10 }, // Semester
      { wch: 15 }, // Tahun Ajaran
      { wch: 10 }, // Status
      { wch: 30 }, // Keterangan
      { wch: 8 }, // Berulang
      { wch: 15 }, // Tanggal Mulai
      { wch: 15 }, // Tanggal Selesai
    ];
    worksheet["!cols"] = colWidths;

    XLSX.utils.book_append_sheet(workbook, worksheet, "Jadwal Laboratorium");

    // Generate buffer
    const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });

    // Set headers untuk download
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    res.setHeader(
      "Content-Disposition",
      "attachment; filename=jadwal_laboratorium.xlsx"
    );

    return res.send(buffer);
  } catch (err: any) {
    console.error(err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: process.env.NODE_ENV === "development" ? err.message : undefined,
    });
  }
};

// GET statistics jadwal
export const getJadwalStats = async (req: AuthRequest, res: Response) => {
  try {
    const [
      totalJadwal,
      jadwalByHari,
      jadwalByStatus,
      jadwalByLab,
      jadwalByProdi,
    ] = await Promise.all([
      prisma.jadwal.count(),
      prisma.jadwal.groupBy({
        by: ["hari"],
        _count: true,
        orderBy: {
          hari: "asc",
        },
      }),
      prisma.jadwal.groupBy({
        by: ["status"],
        _count: true,
      }),
      prisma.jadwal.groupBy({
        by: ["labId"],
        _count: true,
      }),
      prisma.jadwal.groupBy({
        by: ["prodi"],
        _count: true,
        orderBy: {
          prodi: "asc",
        },
      }),
    ]);

    // Get lab details untuk jadwalByLab
    const labDetails = await Promise.all(
      jadwalByLab.map(async (item) => {
        const lab = await prisma.lab.findUnique({
          where: { id: item.labId },
          select: { code: true, name: true },
        });
        return {
          labId: item.labId,
          labCode: lab?.code || "Unknown",
          labName: lab?.name || "Unknown",
          count: item._count,
        };
      })
    );

    // Format response
    const formattedJadwalByHari = jadwalByHari.map((item: any) => ({
      hari: convertHariToString(item.hari),
      count: item._count,
    }));

    const formattedJadwalByStatus = jadwalByStatus.map((item: any) => ({
      status: convertStatusToString(item.status),
      count: item._count,
    }));

    return res.status(200).json({
      success: true,
      data: {
        total: totalJadwal,
        byHari: formattedJadwalByHari,
        byStatus: formattedJadwalByStatus,
        byLab: labDetails,
        byProdi: jadwalByProdi,
      },
    });
  } catch (err: any) {
    console.error(err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: process.env.NODE_ENV === "development" ? err.message : undefined,
    });
  }
};


// src/controllers/jadwalController.ts - fungsi downloadTemplate
export const downloadTemplate = async (req: AuthRequest, res: Response) => {
  try {
    console.log("Download template request received");

    // Ambil lab yang tersedia
    const labs = await prisma.lab.findMany({
      where: { isActive: true },
      select: { id: true, code: true, name: true }
    });

    if (labs.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Tidak ada laboratorium tersedia"
      });
    }

    // Gunakan lab pertama sebagai default
    const defaultLab = labs[0];

    // Data contoh untuk template
    const templateData = [
      {
        "Kode Lab": defaultLab.code,
        "Nama Lab": defaultLab.name,
        "Hari": "SENIN",
        "Waktu Mulai": "08:00",
        "Waktu Selesai": "10:00", 
        "Mata Kuliah": "Pemrograman Web",
        "Kode MK": "TI101",
        "SKS": "3",
        "Dosen": "Dr. Ahmad, M.Kom",
        "NIP Dosen": "198012012001011002",
        "Kelas": "TI-3A",
        "Program Studi": "Teknik Informatika",
        "Semester": "GANJIL",
        "Tahun Ajaran": "2024/2025",
        "Status": "Aktif",
        "Keterangan": "Praktikum"
      },
      {
        "Kode Lab": defaultLab.code, // Gunakan kode lab yang sama
        "Nama Lab": defaultLab.name,
        "Hari": "SELASA",
        "Waktu Mulai": "13:00",
        "Waktu Selesai": "15:00",
        "Mata Kuliah": "Basis Data",
        "Kode MK": "TI102",
        "SKS": "3",
        "Dosen": "Dr. Siti, M.T.I",
        "NIP Dosen": "197511022003012001",
        "Kelas": "TI-3B", 
        "Program Studi": "Teknik Informatika",
        "Semester": "GANJIL",
        "Tahun Ajaran": "2024/2025",
        "Status": "Aktif",
        "Keterangan": "Teori"
      }
    ];

    // Buat workbook
    const workbook = XLSX.utils.book_new();
    const worksheet = XLSX.utils.json_to_sheet(templateData);
    
    // Set lebar kolom
    const colWidths = [
      { wch: 10 }, // Kode Lab
      { wch: 20 }, // Nama Lab
      { wch: 10 }, // Hari
      { wch: 12 }, // Waktu Mulai
      { wch: 12 }, // Waktu Selesai
      { wch: 25 }, // Mata Kuliah
      { wch: 10 }, // Kode MK
      { wch: 5 },  // SKS
      { wch: 25 }, // Dosen
      { wch: 20 }, // NIP Dosen
      { wch: 10 }, // Kelas
      { wch: 20 }, // Program Studi
      { wch: 10 }, // Semester
      { wch: 15 }, // Tahun Ajaran
      { wch: 10 }, // Status
      { wch: 30 }, // Keterangan
    ];
    worksheet["!cols"] = colWidths;

    // Tambahkan worksheet ke workbook
    XLSX.utils.book_append_sheet(workbook, worksheet, "Template Jadwal");

    // Buat sheet untuk daftar lab yang tersedia
    const labSheetData = labs.map(lab => ({
      "Kode Lab": lab.code,
      "Nama Lab": lab.name,
      "Status": "Tersedia"
    }));
    
    const labWorksheet = XLSX.utils.json_to_sheet(labSheetData);
    XLSX.utils.book_append_sheet(workbook, labWorksheet, "Daftar Lab Tersedia");

    console.log("Template Excel berhasil dibuat");

    // Generate buffer
    const buffer = XLSX.write(workbook, { 
      type: "buffer", 
      bookType: "xlsx" 
    });

    // Set headers untuk download
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename=template_jadwal_${defaultLab.code}.xlsx`
    );
    res.setHeader("Content-Length", buffer.length);

    return res.send(buffer);

  } catch (err: any) {
    console.error("Error creating template:", err);
    return res.status(500).json({
      success: false,
      message: "Gagal membuat template Excel",
      error: process.env.NODE_ENV === "development" ? err.message : undefined,
    });
  }
};
