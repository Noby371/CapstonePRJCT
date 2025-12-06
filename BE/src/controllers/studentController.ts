import { Request, Response } from "express";  
import * as XLSX from "xlsx";
import bcrypt from "bcryptjs";
import { prisma, UserRole, UserJabatan } from "../../lib/prisma";

// POST import mahasiswa dari Excel
export const importStudents = async (req: Request, res: Response) => {
  try {
    console.log("Import students started...");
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

    console.log("📊 Raw data from Excel:", rawData);

    if (!rawData || rawData.length === 0) {
      return res.status(400).json({
        success: false,
        message: "File Excel kosong",
      });
    }

    const validProdi = [
      "Teknik Informatika",
      "Sistem Informasi",
      "Teknik Sipil",
    ];

    // Validasi data sebelum processing
    const validationErrors: string[] = [];
    const validData: any[] = [];

    for (let i = 0; i < rawData.length; i++) {
      const row = rawData[i];
      const rowNumber = i + 2;

      console.log(`🔢 Processing row ${rowNumber}:`, row);

      // Validasi kolom wajib
      if (!row.npm || !row.name || !row.prodi || !row.angkatan) {
        validationErrors.push(`Baris ${rowNumber}: Data tidak lengkap`);
        continue;
      }

      // Validasi prodi
      if (!validProdi.includes(row.prodi)) {
        validationErrors.push(
          `Baris ${rowNumber}: Prodi "${
            row.prodi
          }" tidak valid. Prodi yang valid: ${validProdi.join(", ")}`
        );
        continue;
      }

      // ✅ PERBAIKAN: Convert semua field ke string yang diperlukan
      validData.push({
        ...row,
        npm: row.npm.toString(),
        name: row.name.toString(),
        email: row.email ? row.email.toString() : "",
        phone: row.phone ? row.phone.toString() : "",
        prodi: row.prodi.toString(),
        angkatan: Number(row.angkatan),
      });
    }

    if (validationErrors.length > 0) {
      return res.status(400).json({
        success: false,
        message: "Validasi gagal",
        errors: validationErrors,
      });
    }

    console.log("✅ Valid data:", validData);

    // Ambil NPM yang sudah ada
    const existingNpms = new Set(
      (
        await prisma.user.findMany({
          where: { role: UserRole.mahasiswa },
          select: { npm: true },
        })
      ).map((s: any) => s.npm)
    );

    console.log("📋 Existing NPMs:", Array.from(existingNpms));

    // Filter data yang belum ada
    const studentsToInsert = [];
    for (const row of validData) {
      if (existingNpms.has(row.npm)) {
        console.log(`⏭️ Skipping existing NPM: ${row.npm}`);
        continue;
      }

      const password = await bcrypt.hash("npm123", 12);

      // ✅ PERBAIKAN: Tambahkan jabatan untuk mahasiswa
      const studentData = {
        npm: row.npm.toString(),
        username: row.npm.toString(),
        name: row.name.toString(),
        email: row.email || `${row.npm}@student.ac.id`,
        phone: row.phone ? row.phone.toString() : "",
        prodi: row.prodi.toString(),
        angkatan: Number(row.angkatan),
        role: UserRole.mahasiswa,
        jabatan: UserJabatan.MAHASISWA_BIASA, // Default jabatan untuk mahasiswa baru
        password,
      };

      console.log(`Preparing student:`, studentData);
      studentsToInsert.push(studentData);
    }

    console.log("🎯 Students to insert:", studentsToInsert);

    if (studentsToInsert.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Semua NPM di file sudah ada di database",
      });
    }

    // Insert menggunakan transaction (lebih aman)
    const insertedStudents = await prisma.$transaction(
      studentsToInsert.map((student) =>
        prisma.user.create({
          data: student,
        })
      )
    );

    console.log("🎉 Successfully inserted:", insertedStudents.length);

    return res.status(201).json({
      success: true,
      message: `Berhasil mengimport ${insertedStudents.length} mahasiswa`,
      data: {
        imported: insertedStudents.length,
        totalInFile: rawData.length,
      },
    });
  } catch (err: any) {
    console.error("💥 Import error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// GET semua mahasiswa dengan pagination dan filter
export const getAllStudents = async (req: Request, res: Response) => {
  try {
    const {
      page = "1",
      limit = "10",
      search = "",
      prodi = "",
      angkatan = "",
      jabatan = "",
    } = req.query;

    const pageNum = parseInt(page as string);
    const limitNum = parseInt(limit as string);
    const skip = (pageNum - 1) * limitNum;

    // Build where clause
    const where: any = {
      role: UserRole.mahasiswa,
    };

    if (search) {
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { npm: { contains: search, mode: "insensitive" } },
        { email: { contains: search, mode: "insensitive" } },
      ];
    }

    if (prodi) {
      where.prodi = prodi;
    }

    if (angkatan) {
      where.angkatan = parseInt(angkatan as string);
    }

    if (jabatan) {
      where.jabatan = jabatan;
    }

    // Get students dengan pagination
    const [students, total] = await Promise.all([
      prisma.user.findMany({
        where,
        select: {
          id: true,
          npm: true,
          name: true,
          email: true,
          phone: true,
          prodi: true,
          angkatan: true,
          jabatan: true,
          createdAt: true,
          updatedAt: true,
        } as any,
        orderBy: { createdAt: "desc" },
        skip,
        take: limitNum,
      }),
      prisma.user.count({ where }),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        students,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          pages: Math.ceil(total / limitNum),
        },
      },
    });
  } catch (err: any) {
    console.error(err);
    return res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};

// GET mahasiswa by ID
export const getStudentById = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const student = await prisma.user.findFirst({
      where: {
        id,
        role: UserRole.mahasiswa,
      },
      select: {
        id: true,
        npm: true,
        username: true,
        name: true,
        email: true,
        phone: true,
        prodi: true,
        angkatan: true,
        jabatan: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!student) {
      return res.status(404).json({
        success: false,
        message: "Mahasiswa tidak ditemukan",
      });
    }

    return res.status(200).json({
      success: true,
      data: student,
    });
  } catch (err: any) {
    console.error(err);
    return res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};

// POST create mahasiswa manual
export const createStudent = async (req: Request, res: Response) => {
  try {
    const { npm, name, email, phone, prodi, angkatan, jabatan } = req.body;

    console.log("Create student request body:", req.body);

    // Validasi input
    if (!npm || !name || !prodi || !angkatan || !jabatan) {
      return res.status(400).json({
        success: false,
        message: "NPM, nama, prodi, angkatan, dan jabatan wajib diisi",
      });
    }

    // Validasi prodi
    const validProdi = [
      "Teknik Informatika",
      "Sistem Informasi",
      "Teknik Sipil",
    ];
    if (!validProdi.includes(prodi)) {
      return res.status(400).json({
        success: false,
        message: `Prodi "${prodi}" tidak valid. Prodi yang valid: ${validProdi.join(
          ", "
        )}`,
      });
    }

    // Validasi jabatan untuk mahasiswa
    const validJabatanMahasiswa = [
      UserJabatan.MAHASISWA_BIASA,
      UserJabatan.MAHASISWA_WARGA_LAB,
    ];
    if (!validJabatanMahasiswa.includes(jabatan)) {
      return res.status(400).json({
        success: false,
        message: `Jabatan "${jabatan}" tidak valid untuk mahasiswa. Jabatan yang valid: ${validJabatanMahasiswa.join(
          ", "
        )}`,
      });
    }

    // Cek jika NPM sudah ada
    const existingStudent = await prisma.user.findFirst({
      where: {
        npm,
        role: UserRole.mahasiswa,
      },
    });

    if (existingStudent) {
      return res.status(400).json({
        success: false,
        message: "NPM sudah terdaftar",
      });
    }

    // Hash password default
    const password = await bcrypt.hash("npm123", 12);

    const student = await prisma.user.create({
      data: {
        npm,
        username: npm,
        name,
        email: email || `${npm}@student.ac.id`,
        phone: phone || "",
        prodi,
        angkatan: parseInt(angkatan),
        jabatan,
        role: UserRole.mahasiswa,
        password,
      } as any,
      select: {
        id: true,
        npm: true,
        name: true,
        email: true,
        phone: true,
        prodi: true,
        angkatan: true,
        jabatan: true,
        createdAt: true,
      } as any,
    });

    return res.status(201).json({
      success: true,
      message: "Mahasiswa berhasil dibuat",
      data: student,
    });
  } catch (err: any) {
    console.error("Create student error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};

// PUT update mahasiswa
export const updateStudent = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { name, email, phone, prodi, angkatan, jabatan } = req.body;

    // Cek jika mahasiswa exists
    const existingStudent = await prisma.user.findFirst({
      where: {
        id,
        role: UserRole.mahasiswa,
      },
    });

    if (!existingStudent) {
      return res.status(404).json({
        success: false,
        message: "Mahasiswa tidak ditemukan",
      });
    }

    // Validasi prodi jika diupdate
    if (prodi) {
      const validProdi = [
        "Teknik Informatika",
        "Sistem Informasi",
        "Teknik Sipil",
      ];
      if (!validProdi.includes(prodi)) {
        return res.status(400).json({
          success: false,
          message: `Prodi "${prodi}" tidak valid`,
        });
      }
    }

    // Validasi jabatan jika diupdate
    if (jabatan) {
      const validJabatanMahasiswa = [
        UserJabatan.MAHASISWA_BIASA,
        UserJabatan.MAHASISWA_WARGA_LAB,
      ];
      if (!validJabatanMahasiswa.includes(jabatan)) {
        return res.status(400).json({
          success: false,
          message: `Jabatan "${jabatan}" tidak valid untuk mahasiswa`,
        });
      }
    }

    const updatedStudent = await prisma.user.update({
      where: { id },
      data: {
        name,
        email,
        phone,
        prodi,
        angkatan: angkatan ? parseInt(angkatan) : undefined,
        jabatan,
      } as any,
      select: {
        id: true,
        npm: true,
        name: true,
        email: true,
        phone: true,
        prodi: true,
        angkatan: true,
        jabatan: true,
        updatedAt: true,
      } as any,
    });

    return res.status(200).json({
      success: true,
      message: "Mahasiswa berhasil diupdate",
      data: updatedStudent,
    });
  } catch (err: any) {
    console.error(err);
    return res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};

// DELETE mahasiswa
export const deleteStudent = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    // Cek jika mahasiswa exists
    const existingStudent = await prisma.user.findFirst({
      where: {
        id,
        role: UserRole.mahasiswa,
      },
    });

    if (!existingStudent) {
      return res.status(404).json({
        success: false,
        message: "Mahasiswa tidak ditemukan",
      });
    }

    await prisma.user.delete({
      where: { id },
    });

    return res.status(200).json({
      success: true,
      message: "Mahasiswa berhasil dihapus",
    });
  } catch (err: any) {
    console.error(err);
    return res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};

// GET export mahasiswa ke Excel
export const exportStudents = async (req: Request, res: Response) => {
  try {
    const students = await prisma.user.findMany({
      where: { role: UserRole.mahasiswa },
      select: {
        npm: true,
        name: true,
        email: true,
        phone: true,
        prodi: true,
        angkatan: true,
        jabatan: true,
        createdAt: true,
      } as any,
      orderBy: { prodi: "asc" },
    });

    if (students.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Tidak ada data mahasiswa untuk di-export",
      });
    }

    // Format data untuk Excel
    const excelData = students.map((student: any) => ({
      NPM: student.npm,
      Nama: student.name,
      Email: student.email,
      Telepon: student.phone,
      Prodi: student.prodi,
      Angkatan: student.angkatan,
      Jabatan: student.jabatan,
      "Tanggal Daftar": student.createdAt.toISOString().split("T")[0],
    }));

    // Buat workbook
    const workbook = XLSX.utils.book_new();
    const worksheet = XLSX.utils.json_to_sheet(excelData);

    // Set column widths
    const colWidths = [
      { wch: 15 }, // NPM
      { wch: 25 }, // Nama
      { wch: 30 }, // Email
      { wch: 15 }, // Telepon
      { wch: 20 }, // Prodi
      { wch: 10 }, // Angkatan
      { wch: 20 }, // Jabatan
      { wch: 15 }, // Tanggal Daftar
    ];
    worksheet["!cols"] = colWidths;

    XLSX.utils.book_append_sheet(workbook, worksheet, "Mahasiswa");

    // Generate buffer
    const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });

    // Set headers untuk download
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    res.setHeader("Content-Disposition", "attachment; filename=mahasiswa.xlsx");

    return res.send(buffer);
  } catch (err: any) {
    console.error(err);
    return res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};

// GET statistics mahasiswa
export const getStudentStats = async (req: Request, res: Response) => {
  try {
    const totalStudents = await prisma.user.count({
      where: { role: UserRole.mahasiswa },
    });

    const studentsByProdi = await prisma.user.groupBy({
      by: ["prodi"],
      where: { role: UserRole.mahasiswa },
      _count: true,
    });
    
    const studentsByAngkatan = await prisma.user.groupBy({
      by: ["angkatan"],
      where: { role: UserRole.mahasiswa },
      _count: true,
      orderBy: { angkatan: "desc" },
    });

    const studentsByJabatan = await prisma.user.groupBy({
      by: ["jabatan"] as any,
      where: { role: UserRole.mahasiswa },
      _count: true,
    });

    return res.status(200).json({
      success: true,
      data: {
        total: totalStudents,
        byProdi: studentsByProdi,
        byAngkatan: studentsByAngkatan,
        byJabatan: studentsByJabatan,
      },
    });
  } catch (err: any) {
    console.error(err);
    return res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};

// PATCH update jabatan mahasiswa
export const updateStudentJabatan = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { jabatan } = req.body;

    if (!jabatan) {
      return res.status(400).json({
        success: false,
        message: "Jabatan wajib diisi",
      });
    }

    // Validasi jabatan untuk mahasiswa
    const validJabatanMahasiswa = [
      UserJabatan.MAHASISWA_BIASA,
      UserJabatan.MAHASISWA_WARGA_LAB,
    ];
    if (!validJabatanMahasiswa.includes(jabatan)) {
      return res.status(400).json({
        success: false,
        message: `Jabatan "${jabatan}" tidak valid untuk mahasiswa`,
      });
    }

    // Cek jika mahasiswa exists
    const existingStudent = await prisma.user.findFirst({
      where: {
        id,
        role: UserRole.mahasiswa,
      },
    });

    if (!existingStudent) {
      return res.status(404).json({
        success: false,
        message: "Mahasiswa tidak ditemukan",
      });
    }

    const updatedStudent = await prisma.user.update({
      where: { id },
      data: { jabatan } as any,
      select: {
        id: true,
        npm: true,
        name: true,
        jabatan: true,
        updatedAt: true,
      } as any,
    });

    return res.status(200).json({
      success: true,
      message: "Jabatan mahasiswa berhasil diupdate",
      data: updatedStudent,
    });
  } catch (err: any) {
    console.error(err);
    return res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};
