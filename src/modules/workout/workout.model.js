import mongoose from 'mongoose';

const workoutTypes = ['strength', 'cardio', 'hiit', 'running', 'walking', 'cycling', 'swimming', 'yoga', 'flexibility', 'sports', 'other'];

const setSchema = new mongoose.Schema({
    reps: { type: Number, required: true, min: 0, max: 1000, validate: Number.isInteger },
    weightKg: { type: Number, required: true, min: 0, max: 1000 },
    durationSeconds: { type: Number, min: 0, validate: Number.isInteger },
    restSeconds: { type: Number, min: 0, validate: Number.isInteger },
    isWarmup: { type: Boolean, default: false },
}, { _id: false });

const exerciseSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true, maxlength: 100 },
    order: { type: Number, min: 0, validate: Number.isInteger },
    sets: { type: [setSchema], default: [], validate: (sets) => sets.length <= 50 },
}, { _id: false });

const cardioSchema = new mongoose.Schema({
    distanceKm: { type: Number, min: 0, max: 1000 },
    avgHeartRate: { type: Number, min: 30, max: 250, validate: Number.isInteger },
    maxHeartRate: { type: Number, min: 30, max: 250, validate: Number.isInteger },
    elevationGainM: { type: Number, min: 0 },
    avgPaceSecPerKm: { type: Number, min: 0 },
}, { _id: false });

const workoutSchema = new mongoose.Schema({
    account: { type: mongoose.Schema.Types.ObjectId, ref: 'Account', required: true, index: true },
    title: { type: String, trim: true, maxlength: 100 },
    type: { type: String, required: true, enum: workoutTypes },
    startedAt: { type: Date, required: true, default: Date.now, validate: {
        validator: (date) => date <= new Date(Date.now() + 24 * 60 * 60 * 1000),
        message: 'startedAt cannot be more than 24 hours in the future',
    } },
    durationMinutes: { type: Number, required: true, min: 1, max: 1440 },
    caloriesBurned: { type: Number, min: 0, max: 20000 },
    perceivedEffort: { type: Number, min: 1, max: 10, validate: Number.isInteger },
    notes: { type: String, trim: true, maxlength: 1000 },
    exercises: { type: [exerciseSchema], default: undefined, validate: (exercises) => exercises === undefined || exercises.length <= 50 },
    cardio: { type: cardioSchema, default: undefined },
    totals: {
        totalSets: { type: Number, required: true, default: 0 },
        totalReps: { type: Number, required: true, default: 0 },
        totalVolumeKg: { type: Number, required: true, default: 0 },
    },
}, { timestamps: true, versionKey: false });

workoutSchema.pre('validate', function calculateWorkoutFields() {
    const workingSets = (this.exercises || []).flatMap((exercise) => exercise.sets.filter((set) => !set.isWarmup));
    this.totals = {
        totalSets: workingSets.length,
        totalReps: workingSets.reduce((total, set) => total + set.reps, 0),
        totalVolumeKg: workingSets.reduce((total, set) => total + set.reps * set.weightKg, 0),
    };
    if (this.cardio?.distanceKm > 0 && this.cardio.avgPaceSecPerKm === undefined) {
        this.cardio.avgPaceSecPerKm = Math.round((this.durationMinutes * 60) / this.cardio.distanceKm);
    }
});

workoutSchema.index({ account: 1, startedAt: -1 });
workoutSchema.index({ account: 1, type: 1, startedAt: -1 });

const Workout = mongoose.models.Workout || mongoose.model('Workout', workoutSchema);
export { workoutTypes };
export default Workout;