import { prisma, UserRole, UserJabatan } from "../lib/prisma";
import bcrypt from "bcryptjs";

async function main() {
  console.log("🌱 Seeding default data...");

  const hashedPassword = await bcrypt.hash("password123", 12);

  try {
    // 🗑️ Hapus data dengan urutan yang benar
    console.log("🗑️ Clearing existing data...");

    await prisma.blacklistedToken.deleteMany();
    await prisma.reservation.deleteMany();
    await prisma.equipment.deleteMany();
    await prisma.jadwalWargaLab.deleteMany();
    await prisma.jadwal.deleteMany();
    await prisma.anggaran.deleteMany();
    await prisma.labPolicy.deleteMany();
    await prisma.user.deleteMany();

    console.log("🗑️  Cleared existing data");

    // --- 1. Admin IT ---
    console.log("👨‍💼 Creating admin user...");
    const adminIT = await prisma.user.create({
      data: {
        name: "Administrator IT",
        username: "adminit",
        email: "adminit@smartlab.com",
        password: hashedPassword,
        role: UserRole.ADMIN, // ← UPPERCASE
        jabatan: UserJabatan.ADMIN_IT,
        phone: "+6281234567890",
      },
    });

    // --- 2. Kepala Lab ---
    console.log("👨‍🏫 Creating kepala lab...");
    const kepalaLab = await prisma.user.create({
      data: {
        name: "Dr. Kepala Lab",
        username: "kpllab",
        nidn: "1234567890",
        email: "kepala@smartlab.com",
        password: hashedPassword,
        role: UserRole.DOSEN, // ← UPPERCASE
        jabatan: UserJabatan.DOSEN_KEPALA_LAB,
        phone: "+6281234567891",
      },
    });

    // --- 3. Dosen Pengajar ---
    console.log("👨‍🏫 Creating dosen pengajar...");
    const dosenPengajar = await prisma.user.create({
      data: {
        name: "Dr. Dosen Pengajar",
        username: "dsnpengajar",
        nidn: "0987654321",
        email: "dosen@smartlab.com",
        password: hashedPassword,
        role: UserRole.DOSEN, // ← UPPERCASE
        jabatan: UserJabatan.DOSEN_PENGAJAR,
        phone: "+6281234567893",
      },
    });

    // --- 4. Mahasiswa Warga Lab ---
    console.log("👨‍🎓 Creating mahasiswa warga lab...");
    const mhsWargaLab = await prisma.user.create({
      data: {
        name: "Mahasiswa Warga Lab",
        username: "mhswarga",
        npm: "20230001",
        email: "mhswarga@student.smartlab.com",
        password: hashedPassword,
        role: UserRole.MAHASISWA, // ← UPPERCASE
        jabatan: UserJabatan.MAHASISWA_WARGA_LAB,
        department: "Teknik Informatika",
        phone: "+6281234567892",
        prodi: "Teknik Informatika",
        angkatan: 2023,
      },
    });

    // --- 5. Mahasiswa Reguler ---
    console.log("👨‍🎓 Creating mahasiswa reguler...");
    const mhsReguler = await prisma.user.create({
      data: {
        name: "Mahasiswa Reguler",
        username: "mhsreguler",
        npm: "20230002",
        email: "mhsreguler@student.smartlab.com",
        password: hashedPassword,
        role: UserRole.MAHASISWA, // ← UPPERCASE
        jabatan: UserJabatan.MAHASISWA_REGULER,
        department: "Sistem Informasi",
        phone: "+6281234567894",
        prodi: "Sistem Informasi",
        angkatan: 2023,
      },
    });

    // --- 6. Guest User ---
    console.log("👤 Creating guest user...");
    const guestUser = await prisma.user.create({
      data: {
        name: "Guest User",
        username: "guest",
        email: "guest@smartlab.com",
        password: hashedPassword,
        role: UserRole.GUEST, // ← UPPERCASE
        jabatan: UserJabatan.GUEST,
        phone: "+6281234567895",
      },
    });

    console.log(`✅ Default users created: 
- Admin IT: ${adminIT.username}
- Kepala Lab: ${kepalaLab.username}
- Dosen Pengajar: ${dosenPengajar.username}
- Mahasiswa Warga Lab: ${mhsWargaLab.username}
- Mahasiswa Reguler: ${mhsReguler.username}
- Guest: ${guestUser.username}`);
  } catch (err) {
    console.error("❌ Seeding error:", err);
    throw err;
  }
}

// Jalankan seeder
main()
  .catch((e) => {
    console.error("❌ Seeding failed", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
