import multer from 'multer';
import ApiError from '../utils/ApiError.js';

const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
const hasValidImageSignature = (buffer, mimeType) => {
    if (!Buffer.isBuffer(buffer)) return false;
    if (mimeType === 'image/jpeg') return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    if (mimeType === 'image/png') return buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    if (mimeType === 'image/webp') return buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP';
    return false;
};

const parser = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    fileFilter: (req, file, callback) => {
        if (!allowedTypes.has(file.mimetype)) {
            return callback(new ApiError(400, 'Only JPEG, PNG, and WebP image files are allowed'));
        }
        callback(null, true);
    },
}).single('photo');

const upload = (req, res, next) => parser(req, res, (error) => {
    if (error) return next(error);
    if (req.file && !hasValidImageSignature(req.file.buffer, req.file.mimetype)) {
        return next(new ApiError(400, 'Photo content does not match a supported image format'));
    }
    next();
});

export default upload;