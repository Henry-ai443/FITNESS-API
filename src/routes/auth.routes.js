import express from 'express';
import { signup,login,getMe,verifyToken} from '../controllers/auth.controller.js';

import authMiddleware from '../middleware/auth.middleware.js';
import validate from '../middleware/validation.middleware.js';
import { signupValidation, loginValidation} from '../validators/auth.validators.js';
const router = express.Router();

router.post('/signup', signupValidation, validate, signup);
router.post('/login', loginValidation, validate, login);
router.get('/me', authMiddleware, getMe);
router.get('/verify', authMiddleware, verifyToken);

export default router;