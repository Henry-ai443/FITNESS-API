import express from 'express';
import {
  signup,
  login,
  getMe,
  verifyToken
} from '../controllers/auth.controller.js';

import authMiddleware from '../middleware/auth.middleware.js';
const router = express.Router();

router.post('/signup', signup);
router.post('/login', login);
router.get('/me', authMiddleware, getMe);
router.get('/verify', authMiddleware, verifyToken);

export default router;