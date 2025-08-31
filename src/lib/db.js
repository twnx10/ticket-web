const mongoose = require('mongoose');

module.exports = async function connectDB() {
  const uri = process.env.MONGO_URI;
  if (!uri) {
    console.error('MONGO_URI .env dosyasında eksik.');
    process.exit(1);
  }
  await mongoose.connect(uri, { autoIndex: true });
  console.log('[DB] MongoDB connected');
};