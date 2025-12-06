// src/utils/tokenCleanup.ts
import prisma from "../config/database";

export const cleanupExpiredTokens = async (): Promise<void> => {
  try {
    console.log("🔄 Cleaning up expired tokens...");

    // Pastikan DATABASE_URL ada dan valid
    if (
      !process.env.DATABASE_URL ||
      typeof process.env.DATABASE_URL !== "string"
    ) {
      console.error("❌ DATABASE_URL is missing or invalid");
      return;
    }

    // Test connection dulu
    await prisma.$connect();

    const result = await prisma.blacklistedToken.deleteMany({
      where: {
        expiresAt: {
          lt: new Date(),
        },
      },
    });

    if (result.count > 0) {
      console.log(`✅ Cleaned up ${result.count} expired tokens`);
    } else {
      console.log("✅ No expired tokens to clean up");
    }
  } catch (error) {
    console.error(
      "❌ Token cleanup error:",
      error instanceof Error ? error.message : "Unknown error"
    );
  } finally {
    await prisma.$disconnect();
  }
};
