import { Request, Response } from "express";
import { prisma, UserRole } from "../../lib/prisma";

// GET semua users dengan filter role
export const getAllUsers = async (req: Request, res: Response) => {
  try {
    const {
      page = "1",
      limit = "10",
      search = "",
      role = "",
      prodi = "",
      department = "",
    } = req.query;

    const pageNum = Math.max(1, parseInt(page as string));
    const limitNum = Math.max(1, parseInt(limit as string));
    const skip = (pageNum - 1) * limitNum;

    // Build where clause
    const where: any = {};

    // Filter by role (bisa multiple roles dipisah koma)
    if (role) {
      const roles = (role as string).split(",").map((r) => r.trim());
      where.role = { in: roles };
    }

    // Search filter
    if (search) {
      where.OR = [
        { name: { contains: search as string, mode: "insensitive" } },
        { username: { contains: search as string, mode: "insensitive" } },
        { email: { contains: search as string, mode: "insensitive" } },
        { npm: { contains: search as string, mode: "insensitive" } },
        { nidn: { contains: search as string, mode: "insensitive" } },
      ];
    }

    if (prodi) where.prodi = prodi;
    if (department) where.department = department;

    // Get users dengan pagination
    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        select: {
          id: true,
          name: true,
          username: true,
          email: true,
          role: true,
          phone: true,
          nidn: true,
          department: true,
          jabatan: true,
          npm: true,
          prodi: true,
          angkatan: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: { name: "asc" },
        skip,
        take: limitNum,
      }),
      prisma.user.count({ where }),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        users,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          pages: Math.ceil(total / limitNum),
        },
      },
    });
  } catch (err: any) {
    console.error("getAllUsers error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// GET users khusus petugas lab
export const getLabStaff = async (req: Request, res: Response) => {
  try {
    const staff = await prisma.user.findMany({
      where: {
        role: {
          in: [UserRole.mahasiswa, UserRole.admin, UserRole.dosen],
        },
      },
      select: {
        id: true,
        name: true,
        username: true,
        email: true,
        role: true,
        phone: true,
        department: true,
        jabatan: true,
        nidn: true,
      },
      orderBy: { name: "asc" },
    });

    return res.status(200).json({
      success: true,
      data: staff,
    });
  } catch (err: any) {
    console.error("getLabStaff error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// GET user by ID
export const getUserById = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const user = await prisma.user.findFirst({
      where: { id },
      select: {
        id: true,
        name: true,
        username: true,
        email: true,
        role: true,
        phone: true,
        nidn: true,
        department: true,
        jabatan: true,
        npm: true,
        prodi: true,
        angkatan: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User tidak ditemukan",
      });
    }

    return res.status(200).json({
      success: true,
      data: user,
    });
  } catch (err: any) {
    console.error("getUserById error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};
