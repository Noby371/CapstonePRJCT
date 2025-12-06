// types/labPolicy.ts
export interface LabPolicy {
  id: string;
  name: string;
  value: any;
  description?: string;
  category: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  createdById?: string;
  createdBy?: {
    id: string;
    name: string;
    username: string;
  };
}

export interface CreateLabPolicyInput {
  name: string;
  value: any;
  description?: string;
  category: string;
  isActive?: boolean;
  createdById?: string;
}

export interface UpdateLabPolicyInput {
  name?: string;
  value?: any;
  description?: string;
  category?: string;
  isActive?: boolean;
}

export interface OperationalHours {
  buka: string;
  tutup: string;
  hariOperasional: string[];
  weekendSpecial: boolean;
  weekend: {
    sabtu: { buka: string; tutup: string };
    minggu: { buka: string; tutup: string };
  };
}

export interface CapacitySettings {
  totalKomputer: number;
  maxPerUser: number;
  durasiMinimal: number;
  durasiMaksimal: number;
  bufferTime: number;
  maxBookingPerHari: number;
}

export interface ApprovalSettings {
  wajibApproval: boolean;
  levelApproval: string;
  waktuResponse: number;
  autoApproval: boolean;
  durasiAutoApproval: number;
}

export interface NotificationSettings {
  email: {
    aktif: boolean;
    template: string;
  };
  sms: { aktif: boolean };
  reminder: { aktif: boolean };
  notifAdmin: boolean;
}

export interface SanctionSettings {
  dendaPerMenit: number;
  toleransiMenit: number;
  sanksiNoShow: string;
  maxNoShow: number;
  sistemBlacklist: boolean;
}

export interface SpecialNotes {
  syaratKetentuan: string;
  prosedurDarurat: string;
  kontakPenting: string;
  wajibBaca: boolean;
}

export interface LabSettings {
  jamOperasional: OperationalHours;
  kapasitas: CapacitySettings;
  approval: ApprovalSettings;
  notifikasi: NotificationSettings;
  sanksi: SanctionSettings;
  catatanKhusus: SpecialNotes;
}