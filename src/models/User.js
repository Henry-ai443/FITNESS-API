import mongoose, { mongo } from "mongoose";

const userSchema = new mongoose.Schema({
    name: {
    type: String,
    required: true
  },
  email: {
    type: String,
    required: true,
    unique: true
  },
  password: {
    type: String,
    required: true
  },

  age: Number,
  gender: {
    type: String,
    enum: ['male', 'female', 'other']
  },
  weight: Number,
  height: Number,
  goal: {
    type: String,
    enum: ['lose_weight', 'gain_muscle', 'maintain']
  },
  activityLevel: {
    type: String,
    enum: ['beginner', 'intermediate', 'advanced']
  },
  profilePicture: {
    type: String,
    default: ""
  },

  profilePicture: {
  type: String,
  default: ""
  },

  isProfileComplete: {
    type: Boolean,
    default: false
  }

},{timestamps: true})

const User = mongoose.model('User', userSchema);
export default User;