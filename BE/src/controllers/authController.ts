// src/controllers/authController.ts
import { Request, Response } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

import { prisma } from "../../lib/prisma";
import { generateToken } from "../utils/jwt";
import { registerSchema, loginSchema } from "../validators/auth.validator";
import { UserRole, UserJabatan } from "../../lib/prisma";

// ============================================
// TYPES
// ============================================
interface RegisterData {
  name: string;
  username: string;
  email: string;
  password: string;
  role: UserRole;
  jabatan?: UserJabatan;
  phone?: string;
  nidn?: string;
  department?: string;
  position?: string;
  npm?: string;
  prodi?: string;
  angkatan?: number;
}

interface UserWithoutPassword {
  id: string;
  name: string;
  username: string;
  email: string;
  role: UserRole;
  jabatan: UserJabatan | null;
  phone: string | null;
  nidn: string | null;
  department: string | null;
  npm: string | null;
  prodi: string | null;
  angkatan: number | null;
  createdAt: Date;
  updatedAt: Date;
}

// ============================================
// HELPER FUNCTIONS
// ============================================
const excludePassword = (user: any): UserWithoutPassword => ({
  id: user.id,
  name: user.name,
  username: user.username,
  email: user.email,
  role: user.role,
  jabatan: user.jabatan,
  phone: user.phone,
  nidn: user.nidn,
  department: user.department,
  npm: user.npm,
  prodi: user.prodi,
  angkatan: user.angkatan,
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
});

// Helper untuk validasi jabatan per role
const getValidJabatanForRole = (role: UserRole): UserJabatan[] => {
  switch (role) {
    case UserRole.ADMIN:
      return [UserJabatan.ADMIN_IT];
    case UserRole.DOSEN:
      return [UserJabatan.DOSEN_KEPALA_LAB, UserJabatan.DOSEN_PENGAJAR];
    case UserRole.MAHASISWA:
      return [UserJabatan.MAHASISWA_REGULER, UserJabatan.MAHASISWA_WARGA_LAB];
    case UserRole.GUEST:
      return [UserJabatan.GUEST];
    default:
      return [];
  }
};

const getDefaultJabatanForRole = (role: UserRole): UserJabatan => {
  switch (role) {
    case UserRole.ADMIN:
      return UserJabatan.ADMIN_IT;
    case UserRole.DOSEN:
      return UserJabatan.DOSEN_PENGAJAR;
    case UserRole.MAHASISWA:
      return UserJabatan.MAHASISWA_REGULER;
    case UserRole.GUEST:
      return UserJabatan.GUEST;
    default:
      return UserJabatan.GUEST;
  }
};

const validateRoleSpecificFields = (
  role: UserRole,
  jabatan: UserJabatan | undefined,
  data: Partial<RegisterData>
): { isValid: boolean; message?: string; defaultJabatan?: UserJabatan } => {
  
  const validJabatan = getValidJabatanForRole(role);
  const defaultJabatan = getDefaultJabatanForRole(role);
  
  // Jika jabatan tidak diberikan, gunakan default
  if (!jabatan) {
    return { isValid: true, defaultJabatan };
  }
  
  // Validasi jabatan sesuai role
  if (!validJabatan.includes(jabatan)) {
    return { 
      isValid: false, 
      message: `Jabatan tidak valid untuk role ${role.toLowerCase()}` 
    };
  }
  
  // Validasi field khusus berdasarkan jabatan
  if (role === UserRole.DOSEN && jabatan === UserJabatan.DOSEN_KEPALA_LAB) {
    if (!data.nidn || !data.department) {
      return {
        isValid: false,
        message: "NIDN dan department diperlukan untuk jabatan kepala lab"
      };
    }
  }
  
  if (role === UserRole.MAHASISWA) {
    if (!data.npm || !data.prodi || !data.angkatan) {
      return {
        isValid: false,
        message: "NPM, prodi, dan angkatan diperlukan untuk role mahasiswa"
      };
    }
  }
  
  return { isValid: true };
};

const buildUserData = (data: RegisterData, hashedPassword: string) => {
  const baseData = {
    name: data.name,
    username: data.username,
    email: data.email,
    password: hashedPassword,
    role: data.role,
    jabatan: data.jabatan!,
    phone: data.phone || null,
  };

  // Role-specific fields
  if (data.role === UserRole.DOSEN) {
    return {
      ...baseData,
      nidn: data.nidn || null,
      department: data.department || null,
    };
  }

  if (data.role === UserRole.MAHASISWA) {
    return {
      ...baseData,
      npm: data.npm,
      prodi: data.prodi,
      angkatan: data.angkatan,
    };
  }

  return baseData;
};

// ============================================
// CONTROLLER FUNCTIONS
// ============================================
export const register = async (req: Request, res: Response): Promise<void> => {
  try {
    // 1. Validation
    const validate = registerSchema.safeParse(req.body);
    if (!validate.success) {
      res.status(400).json({
        message: "Validation error",
        errors: validate.error.flatten(),
      });
      return;
    }

    const data = validate.data;

    // 2. Check if user exists
    const existingUser = await prisma.user.findFirst({
      where: {
        OR: [{ email: data.email }, { username: data.username }],
      },
    });

    if (existingUser) {
      res.status(400).json({
        message: "User with this email or username already exists",
      });
      return;
    }

    // 3. Validate role-specific fields
    const roleValidation = validateRoleSpecificFields(
      data.role,
      data.jabatan,
      data
    );
    if (!roleValidation.isValid) {
      res.status(400).json({ message: roleValidation.message });
      return;
    }

    // 4. Set default jabatan if not provided
    const finalJabatan = data.jabatan || roleValidation.defaultJabatan;

    // 5. Hash password
    const hashedPassword = await bcrypt.hash(data.password, 12);

    // 6. Create user
    const userData = buildUserData(
      { ...data, jabatan: finalJabatan! },
      hashedPassword
    );

    const user = await prisma.user.create({
      data: userData,
      select: {
        id: true,
        name: true,
        username: true,
        email: true,
        role: true,
        jabatan: true,
        phone: true,
        nidn: true,
        department: true,
        npm: true,
        prodi: true,
        angkatan: true,
        createdAt: true,
      },
    });

    // 7. Generate token
    const token = generateToken({ userId: user.id });

    // 8. Response
    res.status(201).json({
      success: true,
      message: "User registered successfully",
      token,
      user,
    });
  } catch (error: any) {
    console.error("Register error:", error);

    // Handle unique constraint errors
    if (error.code === "P2002") {
      const field = error.meta?.target?.[0];
      const messages: Record<string, string> = {
        email: "Email already exists",
        username: "Username already exists",
        nidn: "NIDN already exists",
        npm: "NPM already exists",
      };

      res.status(400).json({
        success: false,
        message: messages[field] || "User already exists",
      });
      return;
    }

    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

export const login = async (req: Request, res: Response): Promise<void> => {
  try {
    // 1. Validation
    const validate = loginSchema.safeParse(req.body);
    if (!validate.success) {
      res.status(400).json({
        success: false,
        message: "Validation error",
        errors: validate.error.flatten(),
      });
      return;
    }

    const { identifier, password } = validate.data;

    // 2. Find user
    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { email: identifier },
          { username: identifier },
          { nidn: identifier },
          { npm: identifier },
        ],
      },
    });

    if (!user) {
      res.status(401).json({
        success: false,
        message: "Invalid credentials",
      });
      return;
    }

    // 3. Validate password
    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      res.status(401).json({
        success: false,
        message: "Invalid credentials",
      });
      return;
    }

    // 4. Generate token
    const token = generateToken({ userId: user.id });

    // 5. Prepare response
    const userWithoutPassword = excludePassword(user);

    // 6. Response
    res.json({
      success: true,
      message: "Login successful",
      token,
      user: userWithoutPassword,
    });
  } catch (error) {
    console.error("Login error:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

export const getMe = async (req: Request, res: Response): Promise<void> => {
  try {
    const user = (req as any).user;
    const userWithoutPassword = excludePassword(user);

    res.json({
      success: true,
      user: userWithoutPassword,
    });
  } catch (error) {
    console.error("Get me error:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

export const logout = async (req: Request, res: Response): Promise<void> => {
  try {
    // 1. Extract token
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith("Bearer ")) {
      res.status(400).json({
        success: false,
        message: "No token provided",
      });
      return;
    }

    const token = authHeader.split(" ")[1];

    // 2. Decode token to get expiration
    const decoded = jwt.decode(token) as any;
    const expiresAt = decoded?.exp
      ? new Date(decoded.exp * 1000)
      : new Date(Date.now() + 86400000); // Default 24 hours

    // 3. Blacklist token
    try {
      await prisma.blacklistedToken.create({
        data: {
          token,
          type: "ACCESS",
          expiresAt,
        },
      });
    } catch (error: any) {
      // Token already blacklisted is okay
      if (error.code !== "P2002") throw error;
    }

    // 4. Response
    res.json({
      success: true,
      message: "Logged out successfully",
    });
  } catch (error: any) {
    console.error("Logout error:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error during logout",
    });
  }
};

export const updateProfile = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const userId = (req as any).user.id;
    const { name, phone, department } = req.body;

    // 1. Validation
    if (!name?.trim()) {
      res.status(400).json({
        success: false,
        message: "Name is required",
      });
      return;
    }

    // 2. Update user
    const updatedUser = await prisma.user.update({
      where: { id: userId },
      data: {
        name: name.trim(),
        phone: phone || null,
        department: department || null,
      },
      select: {
        id: true,
        name: true,
        username: true,
        email: true,
        role: true,
        jabatan: true,
        phone: true,
        nidn: true,
        department: true,
        npm: true,
        prodi: true,
        angkatan: true,
        updatedAt: true,
      },
    });

    // 3. Response
    res.json({
      success: true,
      message: "Profile updated successfully",
      user: updatedUser,
    });
  } catch (error: any) {
    console.error("Update profile error:", error);

    if (error.code === "P2025") {
      res.status(404).json({
        success: false,
        message: "User not found",
      });
      return;
    }

    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

export const changePassword = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const userId = (req as any).user.id;
    const { currentPassword, newPassword } = req.body;

    // 1. Validation
    if (!currentPassword || !newPassword) {
      res.status(400).json({
        success: false,
        message: "Current password and new password are required",
      });
      return;
    }

    if (newPassword.length < 6) {
      res.status(400).json({
        success: false,
        message: "New password must be at least 6 characters",
      });
      return;
    }

    // 2. Get user and verify current password
    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      res.status(404).json({
        success: false,
        message: "User not found",
      });
      return;
    }

    const isCurrentPasswordValid = await bcrypt.compare(
      currentPassword,
      user.password
    );
    if (!isCurrentPasswordValid) {
      res.status(400).json({
        success: false,
        message: "Current password is incorrect",
      });
      return;
    }

    // 3. Hash and update new password
    const hashedNewPassword = await bcrypt.hash(newPassword, 12);
    await prisma.user.update({
      where: { id: userId },
      data: { password: hashedNewPassword },
    });

    // 4. Response
    res.json({
      success: true,
      message: "Password changed successfully",
    });
  } catch (error: any) {
    console.error("Change password error:", error);

    if (error.code === "P2025") {
      res.status(404).json({
        success: false,
        message: "User not found",
      });
      return;
    }

    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

// Optional: Refresh token
export const refreshToken = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const userId = (req as any).user.id;

    // Generate new token
    const token = generateToken({ userId });

    res.json({
      success: true,
      token,
    });
  } catch (error) {
    console.error("Refresh token error:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};
