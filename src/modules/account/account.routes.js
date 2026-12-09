import { Router } from 'express';
import * as controller from './account.controller.js';
import protect from './account.middleware.js';
import rateLimiter from '../../middleware/rateLimiter.js';
import uploadPhoto from '../../middleware/upload.js';
import { changeEmailSchema, changePasswordSchema, deleteAccountSchema, emailSchema, loginSchema, passwordSchema, profileSchema, registerSchema, validate } from './account.validators.js';

const router = Router();

router.post('/register', rateLimiter, validate(registerSchema), controller.register);
router.post('/login', rateLimiter, validate(loginSchema), controller.login);
router.post('/logout', protect, controller.logout);
router.post('/forgot-password', rateLimiter, validate(emailSchema), controller.forgotPassword);
router.post('/reset-password/:token', validate(passwordSchema), controller.resetPassword);
router.patch('/change-password', protect, validate(changePasswordSchema), controller.changePassword);
router.get('/me', protect, controller.getMe);
router.patch('/me', protect, validate(profileSchema), controller.patchMe);
router.patch('/me/email', protect, validate(changeEmailSchema), controller.patchEmail);
router.post('/me/photo', protect, uploadPhoto, controller.uploadPhoto);
router.delete('/me/photo', protect, controller.deletePhoto);
router.delete('/me', protect, validate(deleteAccountSchema), controller.deleteMe);
router.get('/me/export', protect, controller.exportMe);

export default router;