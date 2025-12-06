// controllers/labPolicyController.ts
import { Request, Response } from "express";
import { prisma } from "../../lib/prisma";
import { Prisma } from "../../generated/prisma/client";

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
type LabPolicyInput = {
  name: string;
  policyValue: any;
  description?: string;
  category: string;
  isActive?: boolean;
};

// ---------------------------
// Helper Functions
// ---------------------------
const getUserId = (req: AuthRequest): string => {
  if (!req.user?.id) throw new Error("User not authenticated");
  return req.user.id;
};

// Function untuk mengkonversi ke Prisma JsonValue
const ensurePrismaJsonValue = (value: any): Prisma.JsonValue => {
  if (value === null || value === undefined) {
    return null;
  }

  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => ensurePrismaJsonValue(item));
  }

  if (typeof value === "object" && !Array.isArray(value)) {
    const result: { [key: string]: Prisma.JsonValue } = {};
    for (const key in value) {
      if (value.hasOwnProperty(key)) {
        result[key] = ensurePrismaJsonValue(value[key]);
      }
    }
    return result;
  }

  return String(value);
};

// Function untuk mengkonversi JSON string ke Prisma JsonValue
const parseJsonValue = (value: any): Prisma.JsonValue => {
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return ensurePrismaJsonValue(parsed);
    } catch (error) {
      // Jika parsing gagal, kembalikan sebagai string
      return value;
    }
  }
  return ensurePrismaJsonValue(value);
};

// Format response yang konsisten
const formatLabPolicyResponse = (policy: any) => ({
  id: policy.id,
  name: policy.name,
  policyValue: policy.policyValue,
  description: policy.description,
  category: policy.category,
  isActive: policy.isActive,
  createdAt: policy.createdAt,
  updatedAt: policy.updatedAt,
  createdBy: policy.createdBy,
});

// Helper untuk menentukan category
const determineCategory = (policyName: string): string => {
  if (policyName.includes("jam") || policyName.includes("operasional"))
    return "operasional";
  else if (policyName.includes("kapasitas")) return "kapasitas";
  else if (policyName.includes("approval")) return "approval";
  else if (policyName.includes("notifikasi")) return "notifikasi";
  else if (policyName.includes("sanksi")) return "sanksi";
  else if (policyName.includes("catatan")) return "catatan";
  return "lainnya";
};

// ---------------------------
// CRUD Operations
// ---------------------------

// Create lab policy
export const createLabPolicy = async (req: AuthRequest, res: Response) => {
  try {
    const { name, policyValue, description, category, isActive } = req.body;

    if (!name || policyValue === undefined || !category) {
      return res.status(400).json({
        success: false,
        message: "Name, policyValue, dan category wajib diisi",
      });
    }

    const userId = getUserId(req);

    // Check if policy with same name already exists
    const existingPolicy = await prisma.labPolicy.findFirst({
      where: { name },
    });

    if (existingPolicy) {
      return res.status(400).json({
        success: false,
        message: `Policy dengan name "${name}" sudah ada`,
      });
    }

    const jsonValue = parseJsonValue(policyValue);

    const policy = await prisma.labPolicy.create({
      data: {
        name,
        policyValue: jsonValue as Prisma.InputJsonValue,
        description: description || null,
        category,
        isActive: isActive !== undefined ? isActive : true,
        createdById: userId,
      },
      include: {
        createdBy: { select: { id: true, name: true, username: true } },
      },
    });

    return res.status(201).json({
      success: true,
      message: "Lab policy berhasil dibuat",
      data: formatLabPolicyResponse(policy),
    });
  } catch (err: any) {
    console.error("createLabPolicy error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Get all lab policies with pagination & filters
export const getAllLabPolicies = async (req: AuthRequest, res: Response) => {
  try {
    const {
      page = "1",
      limit = "10",
      search = "",
      category = "",
      isActive = "",
    } = req.query;

    const pageNum = Math.max(1, parseInt(page as string));
    const limitNum = Math.max(1, parseInt(limit as string));
    const skip = (pageNum - 1) * limitNum;

    const where: any = {};

    if (search) {
      where.OR = [
        { name: { contains: search as string, mode: "insensitive" } },
        { description: { contains: search as string, mode: "insensitive" } },
        { category: { contains: search as string, mode: "insensitive" } },
      ];
    }

    if (category) where.category = category;
    if (isActive !== "") where.isActive = isActive === "true";

    const [policies, total] = await Promise.all([
      prisma.labPolicy.findMany({
        where,
        include: {
          createdBy: { select: { id: true, name: true, username: true } },
        },
        orderBy: { name: "asc" },
        skip,
        take: limitNum,
      }),
      prisma.labPolicy.count({ where }),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        policies: policies.map(formatLabPolicyResponse),
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          pages: Math.ceil(total / limitNum),
        },
      },
    });
  } catch (err: any) {
    console.error("getAllLabPolicies error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Get lab policy by ID
export const getLabPolicyById = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const policy = await prisma.labPolicy.findFirst({
      where: { id },
      include: {
        createdBy: { select: { id: true, name: true, username: true } },
      },
    });

    if (!policy) {
      return res.status(404).json({
        success: false,
        message: "Lab policy tidak ditemukan",
      });
    }

    return res.status(200).json({
      success: true,
      data: formatLabPolicyResponse(policy),
    });
  } catch (err: any) {
    console.error("getLabPolicyById error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Get lab policy by name
export const getLabPolicyByName = async (req: AuthRequest, res: Response) => {
  try {
    const { name } = req.params;
    const policy = await prisma.labPolicy.findFirst({
      where: { name },
      include: {
        createdBy: { select: { id: true, name: true, username: true } },
      },
    });

    if (!policy) {
      return res.status(404).json({
        success: false,
        message: `Lab policy "${name}" tidak ditemukan`,
      });
    }

    return res.status(200).json({
      success: true,
      data: formatLabPolicyResponse(policy),
    });
  } catch (err: any) {
    console.error("getLabPolicyByName error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Get policies by category
export const getPoliciesByCategory = async (
  req: AuthRequest,
  res: Response
) => {
  try {
    const { category } = req.params;

    const policies = await prisma.labPolicy.findMany({
      where: {
        category,
        isActive: true,
      },
      include: {
        createdBy: { select: { id: true, name: true, username: true } },
      },
      orderBy: { name: "asc" },
    });

    // Format untuk frontend Vue.js
    const formattedPolicies = policies.reduce((acc: any, policy) => {
      acc[policy.name] = policy.policyValue;
      return acc;
    }, {});

    return res.status(200).json({
      success: true,
      data: formattedPolicies,
    });
  } catch (err: any) {
    console.error("getPoliciesByCategory error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Update lab policy
export const updateLabPolicy = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { name, policyValue, description, category, isActive } = req.body;

    const existing = await prisma.labPolicy.findFirst({
      where: { id },
    });

    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "Lab policy tidak ditemukan",
      });
    }

    // Check if name is being changed and conflicts with existing policy
    if (name && name !== existing.name) {
      const nameConflict = await prisma.labPolicy.findFirst({
        where: { name, id: { not: id } },
      });

      if (nameConflict) {
        return res.status(400).json({
          success: false,
          message: `Policy dengan name "${name}" sudah ada`,
        });
      }
    }

    const jsonValue =
      policyValue !== undefined ? parseJsonValue(policyValue) : undefined;

    const updated = await prisma.labPolicy.update({
      where: { id },
      data: {
        name: name || existing.name,
        policyValue: (jsonValue !== undefined
          ? jsonValue
          : existing.policyValue) as Prisma.InputJsonValue,
        description:
          description !== undefined ? description : existing.description,
        category: category || existing.category,
        isActive: isActive !== undefined ? isActive : existing.isActive,
        updatedAt: new Date(),
      },
      include: {
        createdBy: { select: { id: true, name: true, username: true } },
      },
    });

    return res.status(200).json({
      success: true,
      message: "Lab policy berhasil diupdate",
      data: formatLabPolicyResponse(updated),
    });
  } catch (err: any) {
    console.error("updateLabPolicy error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Delete lab policy
export const deleteLabPolicy = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const existing = await prisma.labPolicy.findFirst({
      where: { id },
    });

    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "Lab policy tidak ditemukan",
      });
    }

    await prisma.labPolicy.delete({
      where: { id },
    });

    return res.status(200).json({
      success: true,
      message: "Lab policy berhasil dihapus",
    });
  } catch (err: any) {
    console.error("deleteLabPolicy error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Bulk update policies (untuk Vue.js frontend)
export const bulkUpdatePolicies = async (req: AuthRequest, res: Response) => {
  try {
    const policiesData = req.body;
    const userId = getUserId(req);

    console.log("📦 Bulk update request received:", Object.keys(policiesData));

    const results = [];
    const errors = [];

    for (const [policyName, policyValue] of Object.entries(policiesData)) {
      try {
        const existing = await prisma.labPolicy.findFirst({
          where: { name: policyName },
        });

        const jsonValue = parseJsonValue(policyValue);

        let result;
        if (existing) {
          result = await prisma.labPolicy.update({
            where: { id: existing.id },
            data: {
              policyValue: jsonValue as Prisma.InputJsonValue,
              updatedAt: new Date(),
            },
          });
          results.push({ name: policyName, action: "updated", id: result.id });
          console.log(`✅ Updated policy: ${policyName}`);
        } else {
          const category = determineCategory(policyName);

          result = await prisma.labPolicy.create({
            data: {
              name: policyName,
              policyValue: jsonValue as Prisma.InputJsonValue,
              category,
              isActive: true,
              createdById: userId,
            },
          });
          results.push({ name: policyName, action: "created", id: result.id });
          console.log(`✅ Created policy: ${policyName}`);
        }
      } catch (error: any) {
        const errorMsg = `${policyName}: ${error.message}`;
        console.error(`❌ Error: ${errorMsg}`);
        errors.push(errorMsg);
      }
    }

    if (errors.length > 0) {
      return res.status(207).json({
        success: false,
        message: "Beberapa policy gagal disimpan",
        errors: errors,
        data: { results, errors },
      });
    }

    console.log(
      `✅ Bulk update completed: ${results.length} policies processed`
    );

    return res.status(200).json({
      success: true,
      message: "Semua policy berhasil disimpan",
      data: results,
    });
  } catch (err: any) {
    console.error("❌ bulkUpdatePolicies error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};

// Get lab policy statistics
export const getLabPolicyStats = async (req: AuthRequest, res: Response) => {
  try {
    const totalPolicies = await prisma.labPolicy.count();
    const activePolicies = await prisma.labPolicy.count({
      where: { isActive: true },
    });
    const inactivePolicies = await prisma.labPolicy.count({
      where: { isActive: false },
    });

    const byCategory = await prisma.labPolicy.groupBy({
      by: ["category"],
      _count: true,
    });

    const byStatus = await prisma.labPolicy.groupBy({
      by: ["isActive"],
      _count: true,
    });

    const recentUpdates = await prisma.labPolicy.findMany({
      orderBy: { updatedAt: "desc" },
      take: 5,
      include: {
        createdBy: { select: { name: true } },
      },
    });

    return res.status(200).json({
      success: true,
      data: {
        total: totalPolicies,
        active: activePolicies,
        inactive: inactivePolicies,
        byCategory,
        byStatus: byStatus.map((item: any) => ({
          status: item.isActive ? "Active" : "Inactive",
          count: item._count,
        })),
        recentUpdates: recentUpdates.map((policy) => ({
          name: policy.name,
          category: policy.category,
          updatedAt: policy.updatedAt,
          updatedBy: policy.createdBy?.name || "System",
        })),
      },
    });
  } catch (err: any) {
    console.error("getLabPolicyStats error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};