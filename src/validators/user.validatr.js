import { body } from 'express-validator';

export const profileValidation = [
  body('age')
    .optional()
    .isInt({ min: 1 }).withMessage('Age must be positive'),

  body('weight')
    .optional()
    .isFloat({ min: 1 }).withMessage('Weight must be positive'),

  body('height')
    .optional()
    .isFloat({ min: 1 }).withMessage('Height must be positive'),

  body('goal')
    .optional()
    .isIn(['lose_weight', 'gain_muscle', 'maintain']),

  body('activityLevel')
    .optional()
    .isIn(['beginner', 'intermediate', 'advanced'])
];