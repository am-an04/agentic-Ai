import mongoose from 'mongoose';

export const connectDB = async () => {
  try {
    const connStr = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/datapilot';
    await mongoose.connect(connStr);
    console.log("MongoDB connected");
  } catch (err: any) {
    throw new Error("Cannot connect to MongoDB. Check MONGODB_URI.");
  }
};
