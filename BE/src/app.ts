import dotenv from "dotenv";
import "dotenv/config";

import { httpServer, app } from "./server/websocket";
import prisma, { testConnection } from "./config/database";
import { cleanupExpiredTokens } from "./utils/tokenCleanup";

// Import routes
import authRoutes from "./routes/authRoutes";
import studentRoutes from "./routes/studentRoutes";
import userRoutes from "./routes/userRoutes";
import jadwalRoutes from "./routes/jadwalRoutes";
import anggaranRoutes from "./routes/anggaranRoutes";
import labPolicyRoutes from "./routes/labPolicyRoutes";
import equipmentRoutes from "./routes/equipmentRoutes";
import jadwalWargaLabRoutes from "./routes/jadwalWargaLabRoutes";
import reservationRoutes from "./routes/reservationRoutes";
import approvalRoutes from "./routes/approvalRoutes";
import labRoutes from "./routes/labRoutes";

// Import middleware
import { errorHandler } from "./middleware/errorHandler";
import { notFound } from "./middleware/notFound";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import express from "express";

// Load environment variables
dotenv.config();

// === Middleware Setup ===
// Security middleware
app.use(helmet());

// CORS configuration
app.use(
  cors({
    origin: [
      "http://localhost:3000",
      "http://localhost:3001",
      "http://localhost:5173",
    ],
    credentials: true,
  })
);

// Logging middleware
app.use(morgan("combined"));

// Body parsing middleware
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));

// === Routes ===
app.use("/api/auth", authRoutes);
app.use("/api/students", studentRoutes);
app.use("/api/users", userRoutes);
app.use("/api/jadwal", jadwalRoutes);
app.use("/api/anggaran", anggaranRoutes);
app.use("/api/lab-policies", labPolicyRoutes);
app.use("/api/equipment", equipmentRoutes);
app.use("/api/jadwal-warga-lab", jadwalWargaLabRoutes);
app.use("/api/reservations", reservationRoutes);
app.use("/api/approvals", approvalRoutes);
app.use("/api/labs", labRoutes);

// === Health Check Endpoint ===
app.get("/api/health", async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.status(200).json({
      status: "OK",
      message: "SmartLab Server is running",
      timestamp: new Date().toISOString(),
      environment: process.env.NODE_ENV || "development",
      database: "connected",
      websocket: "active",
    });
  } catch (error) {
    res.status(500).json({
      status: "ERROR",
      message: "SmartLab Server is running but database connection failed",
      timestamp: new Date().toISOString(),
      environment: process.env.NODE_ENV || "development",
      database: "disconnected",
      websocket: "active",
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
});

// === Root Endpoint ===
app.get("/", (req, res) => {
  res.json({
    message: "SmartLab API Server",
    version: "1.0.0",
    websocket: "enabled",
    endpoints: {
      auth: "/api/auth",
      students: "/api/students",
      users: "/api/users",
      jadwal: "/api/jadwal",
      anggaran: "/api/anggaran",
      labPolicy: "/api/lab-policies",
      equipment: "/api/equipment",
      jadwalWargaLab: "/api/jadwal-warga-lab",
      reservations: "/api/reservations",
      approvals: "/api/approvals",
      labs: "/api/labs",
      health: "/api/health",
    },
  });
});

// === Error Handling Middleware ===
app.use(notFound);
app.use(errorHandler);

// === Initialize Token Cleanup ===
setTimeout(async () => {
  try {
    const isConnected = await testConnection();
    if (isConnected) {
      console.log("🔄 Starting initial token cleanup...");
      await cleanupExpiredTokens();
    } else {
      console.log("⚠️ Skipping token cleanup - database not connected");
    }
  } catch (error) {
    console.log(
      "⚠️ Token cleanup skipped:",
      error instanceof Error ? error.message : "Unknown error"
    );
  }
}, 15000);

// === Graceful Shutdown ===
process.on("SIGINT", async () => {
  console.log("🛑 Received SIGINT. Shutting down gracefully...");
  await prisma.$disconnect();
  process.exit(0);
});

process.on("SIGTERM", async () => {
  console.log("🛑 Received SIGTERM. Shutting down gracefully...");
  await prisma.$disconnect();
  process.exit(0);
});

// === Start Server ===
const PORT = process.env.PORT || 3000;

// Gunakan httpServer dari websocket.ts, BUKAN app.listen()
httpServer.listen(PORT, async () => {
  console.log(`🚀 SmartLab Server running on port ${PORT}`);
  console.log(`📊 Environment: ${process.env.NODE_ENV || "development"}`);
  console.log(`🔗 Health check: http://localhost:${PORT}/api/health`);
  console.log(`🏠 API Server: http://localhost:${PORT}/`);
  console.log(`🔌 WebSocket Server: ws://localhost:${PORT}`);
  console.log(
    `🌐 CORS Enabled for: localhost:3000, localhost:3001, localhost:5173`
  );

  console.log("DATABASE_URL:", process.env.DATABASE_URL);

  // Test database connection
  await testConnection();
});

export default app;
