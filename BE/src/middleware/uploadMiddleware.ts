import multer from "multer";
import { Request } from "express";

const storage = multer.memoryStorage();

const fileFilter = (
  req: Request,
  file: Express.Multer.File,
  cb: multer.FileFilterCallback
) => {
  // DEBUGGING: Untuk melacak file yang diterima
  console.log("📁 File received:", {
    originalname: file.originalname,
    mimetype: file.mimetype,
    size: file.size,
  });

  const isExcelMimeType =
    file.mimetype ===
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" || // .xlsx
    file.mimetype === "application/vnd.ms-excel"; // .xls

  const isExcelExtension = file.originalname.match(/\.(xlsx|xls)$/i); // Ditambahkan 'i' untuk case-insensitive

  if (isExcelMimeType || isExcelExtension) {
    cb(null, true);
  } else {
    // Pesan error ini akan dikembalikan oleh Multer jika filter gagal
    cb(new Error("Hanya file Excel (.xlsx, .xls) yang diizinkan"));
  }
};

const upload = multer({
  storage: storage,
  fileFilter: fileFilter,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB
  },
});

export default upload;
