import { prisma } from "../lib/prisma";

async function main() {
  try {
    // Test dengan field yang sesuai schema final
    const users = await prisma.user.findMany({
      select: {
        id: true,
        name: true,
        username: true,
        email: true,
        role: true,
        nidn: true,
        npm: true,
        createdAt: true,
      },
    });

    const equipment = await prisma.equipment.findMany({
      include: {
        createdBy: {
          select: {
            name: true,
          },
        },
      },
    });

    // ✅ Tambahkan tes untuk model lain (misalnya Anggaran) untuk pengujian yang lebih lengkap
    const anggaran = await prisma.anggaran.findMany({
      select: {
        tanggal: true,
        jumlah: true,
        status: true,
      },
    });

    console.log("✅ Final schema test successful!");
    console.log(`👥 Users: ${users.length}`);
    console.log(`🔬 Equipment: ${equipment.length}`);
    console.log(`💰 Anggaran: ${anggaran.length}`); // Log Anggaran

    // Log data secara terstruktur (lebih baik daripada logging seluruh array)
    console.log("\n--- Sample Data ---");
    if (users.length > 0) console.log("User Sample:", users[0]);
    if (equipment.length > 0) console.log("Equipment Sample:", equipment[0]);
  } catch (error) {
    // Memperbaiki error handling agar lebih detail
    console.error("❌ Final schema test failed:");
    console.error(error);
  } finally {
    // Disconnect tetap dipertahankan
    await prisma.$disconnect();
  }
}

main();
