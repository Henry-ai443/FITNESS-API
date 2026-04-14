import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';

dotenv.config();
//MODULE IMPORTS
import connectDB from './config/db.js';
const app = express();

//MIDDLEWARE
app.use(cors());
app.use(express.json());

//ROUTES
app.get('/', (req, res) => {
    res.send('Welcome to the Fitness Tracker API');
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
    connectDB();
    console.log(`Server is running on port ${PORT}`);
});