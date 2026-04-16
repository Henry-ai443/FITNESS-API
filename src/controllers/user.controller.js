import User from '../models/User.js';
import cloudinary from '../config/cloudinary.js';

export const setupProfile = async (req, res) => {
  try {
    const userId = req.user;

    const {
      age,
      gender,
      weight,
      height,
      goal,
      activityLevel
    } = req.body;

    const existingUser = await User.findById(userId);

    if (existingUser.isProfileComplete) {
      return res.status(400).json({
        message: 'Profile already set up'
      });
    }

    const user = await User.findByIdAndUpdate(
      userId,
      {
        age,
        gender,
        weight,
        height,
        goal,
        activityLevel,
        isProfileComplete: true
      },
      { new: true }
    ).select('-password');

    res.json({
      message: 'Profile setup complete',
      user
    });

  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const updateProfile = async (req, res) => {
  try {
    const userId = req.user;

    const allowedFields = [
      'age',
      'gender',
      'weight',
      'height',
      'goal',
      'activityLevel'
    ];

    const updates = {};

    allowedFields.forEach(field => {
      if (req.body[field] !== undefined) {
        updates[field] = req.body[field];
      }
    });

    const user = await User.findByIdAndUpdate(
      userId,
      updates,
      { new: true }
    ).select('-password');

    res.json({
      message: 'Profile updated safely',
      user
    });

  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};


export const getProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user).select('-password');

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    res.json(user);

  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const uploadProfilePicture = async (req, res) => {
  try {
    const userId = req.user;

    if (!req.file) {
      return res.status(400).json({ message: 'No file uploaded' });
    }


    const streamUpload = () => {
      return new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          { folder: 'fitness_profiles' },
          (error, result) => {
            if (result) resolve(result);
            else reject(error);
          }
        );
        stream.end(req.file.buffer);
      });
    };

    const result = await streamUpload();

    const user = await User.findByIdAndUpdate(
      userId,
      { profilePicture: result.secure_url },
      { new: true }
    ).select('-password');

    res.json({
      message: 'Profile picture uploaded',
      profilePicture: result.secure_url,
      user
    });

  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};