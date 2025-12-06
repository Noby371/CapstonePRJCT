import { Request, Response, NextFunction } from "express";
import { verifyToken } from "../utils/jwt";
import { prisma, UserRole, UserJabatan } from "../../lib/prisma";

export interface AuthRequest extends Request {
  user?: any;
}

export const protect = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    let token: string | undefined;

    if (
      req.headers.authorization &&
      req.headers.authorization.startsWith("Bearer")
    ) {
      token = req.headers.authorization.split(" ")[1];
    }

    if (!token) {
      res.status(401).json({
        success: false,
        message: "Not authorized, no token",
      });
      return;
    }

    // Check if token is blacklisted
    const blacklistedToken = await prisma.blacklistedToken.findUnique({
      where: { token },
    });

    if (blacklistedToken) {
      console.log("🚫 Blacklisted token attempted to access protected route");
      res.status(401).json({
        success: false,
        message: "Token has been invalidated. Please login again.",
      });
      return;
    }

    // Verify token
    const decoded = verifyToken(token);

    // Get user from database - PERBAIKI: include jabatan
    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        username: true,
        jabatan: true,
        phone: true,
        nidn: true,
        department: true,
        npm: true,
        prodi: true,
        angkatan: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!user) {
      res.status(401).json({
        success: false,
        message: "User not found",
      });
      return;
    }

    req.user = user;
    next();
  } catch (error) {
    console.error("Auth middleware error:", error);
    res.status(401).json({
      success: false,
      message: "Not authorized, token failed",
    });
  }
};

// Authorization middleware untuk role
export const authorize = (allowedRoles: UserRole[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    try {
      if (!req.user) {
        res.status(401).json({
          success: false,
          message: "Access denied. No user found.",
        });
        return;
      }

      const userRole = req.user.role;

      // Check if user's role is in the allowed roles
      if (!allowedRoles.includes(userRole)) {
        console.log(
          `🚫 Access denied for role: ${userRole}. Required: ${allowedRoles.join(
            ", "
          )}`
        );

        res.status(403).json({
          success: false,
          message: `Access denied. Your role (${userRole}) is not authorized to access this resource.`,
          error: "FORBIDDEN",
          userRole,
          requiredRoles: allowedRoles,
        });
        return;
      }

      console.log(`✅ Access granted for role: ${userRole}`);
      next();
    } catch (error) {
      console.error("Authorization error:", error);
      res.status(500).json({
        success: false,
        message: "Authorization check failed",
      });
    }
  };
};

// Authorization middleware untuk jabatan
export const authorizeJabatan = (allowedJabatan: UserJabatan[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    try {
      if (!req.user) {
        res.status(401).json({
          success: false,
          message: "Access denied. No user found.",
        });
        return;
      }

      const userJabatan = req.user.jabatan;

      // Check if user's jabatan is in the allowed jabatan
      if (!userJabatan || !allowedJabatan.includes(userJabatan)) {
        console.log(
          `🚫 Access denied for jabatan: ${userJabatan}. Required: ${allowedJabatan.join(
            ", "
          )}`
        );

        res.status(403).json({
          success: false,
          message: `Access denied. Your jabatan (${userJabatan}) is not authorized to access this resource.`,
          error: "FORBIDDEN",
          userJabatan,
          requiredJabatan: allowedJabatan,
        });
        return;
      }

      console.log(`✅ Access granted for jabatan: ${userJabatan}`);
      next();
    } catch (error) {
      console.error("Jabatan authorization error:", error);
      res.status(500).json({
        success: false,
        message: "Jabatan authorization check failed",
      });
    }
  };
};

// Combined authorization untuk role dan jabatan
export const authorizeRoleAndJabatan = (
  allowedRoles: UserRole[],
  allowedJabatan: UserJabatan[]
) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    try {
      if (!req.user) {
        res.status(401).json({
          success: false,
          message: "Access denied. No user found.",
        });
        return;
      }

      const userRole = req.user.role;
      const userJabatan = req.user.jabatan;

      // Check role
      if (!allowedRoles.includes(userRole)) {
        console.log(`🚫 Access denied for role: ${userRole}`);
        res.status(403).json({
          success: false,
          message: `Access denied. Your role (${userRole}) is not authorized.`,
        });
        return;
      }

      // Check jabatan
      if (!userJabatan || !allowedJabatan.includes(userJabatan)) {
        console.log(`🚫 Access denied for jabatan: ${userJabatan}`);
        res.status(403).json({
          success: false,
          message: `Access denied. Your jabatan (${userJabatan}) is not authorized.`,
        });
        return;
      }

      console.log(
        `✅ Access granted for role: ${userRole}, jabatan: ${userJabatan}`
      );
      next();
    } catch (error) {
      console.error("Combined authorization error:", error);
      res.status(500).json({
        success: false,
        message: "Authorization check failed",
      });
    }
  };
};

// Optional: Alias for compatibility
export const authenticate = protect;
