import express from 'express';
import authMiddleware from '../middleware/auth.middleware.js';

import upload from '../middleware/upload.middleware.js';
import { uploadProfilePicture } from '../controllers/userController.js';


import {
  setupProfile,
  updateProfile,
  getProfile
} from '../controllers/user.controller.js';

import { profileValidation } from '../validators/userValidator.js';
import validate from '../middleware/validationMiddleware.js';


const router = express.Router();

router.post('/setup', authMiddleware, setupProfile);
router.patch('/update', authMiddleware, profileValidation, validate, updateProfile);
router.get('/', authMiddleware, getProfile);
router.post('/upload-photo',authMiddleware,upload.single('image'),uploadProfilePicture);

export default router;