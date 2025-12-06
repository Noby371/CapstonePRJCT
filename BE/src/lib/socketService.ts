// src/lib/socketService.ts
import { io } from "../server/websocket";
import { LabStatus, UserRole } from "../../lib/prisma";

class SocketService {
  private static instance: SocketService;

  private constructor() {}

  public static getInstance(): SocketService {
    if (!SocketService.instance) {
      SocketService.instance = new SocketService();
    }
    return SocketService.instance;
  }

  // Broadcast ke semua client di lab tertentu
  public broadcastToLab(labId: string, event: string, data: any) {
    const roomName = `lab:${labId}`;
    const message = {
      ...data,
      event,
      timestamp: new Date().toISOString(),
    };

    io.to(roomName).emit(event, message);
    console.log(`📢 [SOCKET] Broadcast ${event} to ${roomName}`);
    return message;
  }

  // Broadcast ke semua lab (global update)
  public broadcastToAllLabs(event: string, data: any) {
    const message = {
      ...data,
      event,
      timestamp: new Date().toISOString(),
    };

    io.emit(event, message);
    console.log(`📢 [SOCKET] Broadcast ${event} to all labs`);
    return message;
  }

  // Kirim notifikasi ke user tertentu
  public sendUserNotification(userId: string, notification: any) {
    const roomName = `user:${userId}`;
    const message = {
      ...notification,
      type: "USER_NOTIFICATION",
      timestamp: new Date().toISOString(),
    };

    io.to(roomName).emit("notification", message);
    console.log(`📢 [SOCKET] Notification sent to user:${userId}`);
    return message;
  }

  // Broadcast lab info update
  public broadcastLabInfo(lab: any) {
    return this.broadcastToLab(lab.id, "lab-info-update", {
      type: "LAB_INFO_UPDATE",
      labId: lab.id,
      data: lab,
    });
  }

  // Broadcast lab status change
  public broadcastLabStatusUpdate(
    labId: string,
    oldStatus: LabStatus,
    newStatus: LabStatus,
    updatedBy: any,
    reason?: string
  ) {
    const message = this.broadcastToLab(labId, "lab-status-changed", {
      type: "LAB_STATUS_CHANGED",
      labId,
      oldStatus,
      newStatus,
      updatedBy,
      reason,
    });

    this.broadcastToAllLabs("global-lab-status-update", {
      type: "GLOBAL_LAB_STATUS_UPDATE",
      labId,
      oldStatus,
      newStatus,
      updatedBy,
    });

    return message;
  }

  // Broadcast availability check
  public broadcastAvailabilityCheck(data: any) {
    return this.broadcastToLab(data.labId, "availability-checked", {
      type: "AVAILABILITY_CHECKED",
      data,
    });
  }

  // Broadcast equipment status
  public broadcastEquipmentStatus(labId: string, data: any) {
    return this.broadcastToLab(labId, "equipment-status-update", {
      type: "EQUIPMENT_STATUS_UPDATE",
      labId,
      data,
    });
  }

  // Broadcast today's schedule
  public broadcastTodaySchedule(labId: string, data: any) {
    return this.broadcastToLab(labId, "today-schedule-update", {
      type: "TODAY_SCHEDULE_UPDATE",
      labId,
      data,
    });
  }

  // Broadcast current status
  public broadcastCurrentStatus(labId: string, data: any) {
    return this.broadcastToLab(labId, "current-status-update", {
      type: "CURRENT_STATUS_UPDATE",
      labId,
      data,
    });
  }

  // Broadcast facilities update
  public broadcastFacilitiesUpdate(
    labId: string,
    facilities: any,
    updatedBy: any
  ) {
    return this.broadcastToLab(labId, "facilities-updated", {
      type: "FACILITIES_UPDATED",
      labId,
      facilities,
      updatedBy,
    });
  }

  // Broadcast rules update
  public broadcastRulesUpdate(labId: string, rules: any, updatedBy: any) {
    return this.broadcastToLab(labId, "rules-updated", {
      type: "RULES_UPDATED",
      labId,
      rules,
      updatedBy,
    });
  }

  // Broadcast lab update (general)
  public broadcastLabUpdate(labId: string, data: any, updatedBy?: any) {
    return this.broadcastToLab(labId, "lab-updated", {
      type: "LAB_UPDATED",
      labId,
      data,
      updatedBy,
    });
  }

  // Request data refresh
  public requestDataRefresh(labId: string, type: string, requestedBy: any) {
    return this.broadcastToLab(labId, "data-refresh-requested", {
      type: type.toUpperCase(),
      labId,
      requestedBy,
      message: `Data ${type} perlu di-refresh`,
    });
  }

  // Get active sockets in room
  public getRoomSockets(roomName: string): any[] {
    const room = io.sockets.adapter.rooms.get(roomName);
    if (!room) return [];

    const sockets = Array.from(room)
      .map((socketId) => {
        const socket = io.sockets.sockets.get(socketId);
        return socket
          ? {
              id: socket.id,
              userId: socket.data.user?.id,
              userName: socket.data.user?.name,
              userRole: socket.data.user?.role,
            }
          : null;
      })
      .filter(Boolean);

    return sockets;
  }

  // Get all connected users
  public getAllConnectedUsers() {
    const users = new Map();

    io.sockets.sockets.forEach((socket, id) => {
      if (socket.data.user) {
        users.set(socket.data.user.id, {
          socketId: id,
          ...socket.data.user,
          rooms: Array.from(socket.rooms).filter((room) => room !== id),
        });
      }
    });

    return Array.from(users.values());
  }
}

export default SocketService.getInstance();
