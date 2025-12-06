import { Server } from "socket.io";
import { createServer } from "http";
import express from "express";
import jwt from "jsonwebtoken";
import { prisma } from "../../lib/prisma";

const app = express();
const httpServer = createServer(app);

const JWT_SECRET = process.env.JWT_SECRET || "your-secret-key";

// Setup WebSocket Server
const io = new Server(httpServer, {
  cors: {
    origin: [
      "http://localhost:3001",
      "http://localhost:3000",
      "http://localhost:8080",
    ],
    credentials: true,
  },
  connectionStateRecovery: {
    maxDisconnectionDuration: 2 * 60 * 1000,
    skipMiddlewares: true,
  },
});

// Middleware untuk authentication - FIXED!
io.use(async (socket, next) => {
  try {
    const token = socket.handshake.auth.token;

    if (!token) {
      console.log("⚠️ No WebSocket token provided");
      return next(new Error("Authentication error: Token required"));
    }

    const decoded = jwt.verify(token, JWT_SECRET) as any;

    // ✅ FIX: Pakai 'userId' sesuai dengan token payload
    const userId = decoded.userId;

    console.log("🔑 WebSocket Auth:", {
      hasUserId: !!userId,
      userId: userId,
      tokenKeys: Object.keys(decoded),
    });

    if (!userId) {
      console.error("❌ No userId in token. Token payload:", decoded);
      return next(
        new Error("Authentication error: User ID not found in token")
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, email: true, role: true, username: true },
    });

    if (!user) {
      console.error("❌ User not found for ID:", userId);
      return next(new Error("Authentication error: User not found"));
    }

    console.log(
      `✅ [${user.role.toUpperCase()}] ${user.name} WebSocket connected:`,
      socket.id
    );
    socket.data.user = user;
    next();
  } catch (error) {
    console.error("❌ WebSocket auth error:", error);
    next(new Error("Authentication error: Invalid token"));
  }
});

// Event Handlers (sama seperti sebelumnya)
io.on("connection", (socket) => {
  const user = socket.data.user;
  console.log(
    `[${user.role.toUpperCase()}] ${user.name} connected:`,
    socket.id
  );

  // Join lab room berdasarkan lab yang diakses
  socket.on("join-lab", (labId: string) => {
    const roomName = `lab:${labId}`;
    socket.join(roomName);
    console.log(`[${user.role.toUpperCase()}] ${user.name} joined ${roomName}`);

    // Kirim konfirmasi
    socket.emit("lab-joined", {
      labId,
      room: roomName,
      message: `Berhasil bergabung ke lab ${labId}`,
      timestamp: new Date().toISOString(),
    });

    // Broadcast ke room bahwa user baru bergabung
    socket.to(roomName).emit("user-joined", {
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      timestamp: new Date().toISOString(),
    });
  });

  // Join user room untuk personal updates
  socket.on("join-user", () => {
    const roomName = `user:${user.id}`;
    socket.join(roomName);
    console.log(`${user.name} joined personal room: ${roomName}`);
  });

  // Event untuk refresh data manual dari client
  socket.on("refresh-data", async (data: { labId: string; type: string }) => {
    console.log(`${user.name} requested refresh:`, data);

    // Broadcast ke semua user di lab yang sama
    io.to(`lab:${data.labId}`).emit("data-refresh-requested", {
      type: data.type,
      requestedBy: {
        id: user.id,
        name: user.name,
        role: user.role,
      },
      labId: data.labId,
      timestamp: new Date().toISOString(),
    });
  });

  // Handle disconnection
  socket.on("disconnect", (reason) => {
    console.log(`${user.name} disconnected:`, reason);

    // Broadcast ke semua room yang user ikuti
    socket.rooms.forEach((room) => {
      if (room !== socket.id) {
        socket.to(room).emit("user-left", {
          userId: user.id,
          userName: user.name,
          userRole: user.role,
          reason,
          timestamp: new Date().toISOString(),
        });
      }
    });
  });

  // Error handling
  socket.on("error", (error) => {
    console.error(`Socket error from ${user.name}:`, error);
  });
});

// Helper functions untuk broadcast events dari controller
export const broadcastEquipmentUpdate = (labId: string, equipmentData: any) => {
  const roomName = `lab:${labId}`;
  io.to(roomName).emit("equipment-updated", {
    type: "EQUIPMENT_UPDATE",
    labId,
    data: equipmentData,
    timestamp: new Date().toISOString(),
  });
  console.log(`📢 Broadcast equipment update to ${roomName}`);
};

export const broadcastReservationUpdate = (
  labId: string,
  reservationData: any
) => {
  const roomName = `lab:${labId}`;
  io.to(roomName).emit("reservation-updated", {
    type: "RESERVATION_UPDATE",
    labId,
    data: reservationData,
    timestamp: new Date().toISOString(),
  });
  console.log(`📢 Broadcast reservation update to ${roomName}`);
};

export const broadcastUserNotification = (
  userId: string,
  notificationData: any
) => {
  const roomName = `user:${userId}`;
  io.to(roomName).emit("notification", {
    type: "USER_NOTIFICATION",
    data: notificationData,
    timestamp: new Date().toISOString(),
  });
  console.log(`📢 Broadcast notification to user:${userId}`);
};

export const broadcastLabUpdate = (
  labId: string,
  updateType: string,
  data: any
) => {
  const roomName = `lab:${labId}`;
  io.to(roomName).emit("lab-updated", {
    type: updateType,
    labId,
    data,
    timestamp: new Date().toISOString(),
  });
  console.log(`📢 Broadcast ${updateType} to ${roomName}`);
};

export { io, httpServer, app };
