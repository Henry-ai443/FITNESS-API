import mongoose from 'mongoose';

const connectDB = async () => {
    if (!process.env.MONGO_URI) {
        console.error('MONGODB CONNECTION FAILED: MONGO_URI is required.');
        process.exit(1);
        return;
    }

    try {
        await mongoose.connect(process.env.MONGO_URI);
        console.log('MONGODB CONNECTED SUCCESSFULLY');
        return mongoose;
    } catch (error) {
        console.error('MONGODB CONNECTION FAILED:', error.message);
        process.exit(1);
    }
};

export default connectDB;